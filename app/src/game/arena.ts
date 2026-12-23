import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, woodTexture } from './textures';
import { rnd, HALF_W, BASE_Z, FT_Z, THREE_R } from './constants';
export const NO_MIRROR = 1; // 不进入地板倒影的图层
const RED = '#7d0f1d';
interface CrowdMesh { name: string; p: number[]; n: number[]; r: number[]; i: number[] }
/** 地板倒影：把相机镜像到地板下方渲染一次，带 mipmap，着色器按距离取模糊级别 */
export class Mirror {
  rt = new T.WebGLRenderTarget(512, 512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  matrix = new T.Matrix4(); on = { value: 1 }; private cam = new T.PerspectiveCamera();
  render(r: T.WebGLRenderer, scene: T.Scene, cam: T.PerspectiveCamera, hide: T.Object3D[]) {
    const c = this.cam, p = new T.Vector3().setFromMatrixPosition(cam.matrixWorld), rot = new T.Matrix4().extractRotation(cam.matrixWorld), look = new T.Vector3(0, 0, -1).applyMatrix4(rot).add(p);
    c.position.set(p.x, -p.y, p.z); c.up.set(0, 1, 0).applyMatrix4(rot); c.up.y *= -1; c.lookAt(look.x, -look.y, look.z); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // 斜裁剪面，去掉地板以下的物体
    const pl = new T.Plane(new T.Vector3(0, 1, 0), .003).applyMatrix4(c.matrixWorldInverse), k = new T.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = c.projectionMatrix.elements;
    const q = new T.Vector4((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    const was = hide.map(o => o.visible), au = r.shadowMap.autoUpdate; hide.forEach(o => o.visible = false); r.shadowMap.autoUpdate = false; c.layers.set(0);
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.shadowMap.autoUpdate = au; hide.forEach((o, i) => o.visible = was[i]);
  }
}
export class Arena {
  group = new T.Group(); mirror = new Mirror(); floor!: T.Mesh; cheer = { value: 0 }; time = { value: 0 };
  private crowd: { m: T.InstancedMesh; ids: number[] }[] = []; private led: T.CanvasTexture[] = []; flashes: (T.Sprite & { t?: number })[] = []; keys: T.SpotLight[] = []; private seats!: T.InstancedMesh; private seatN = 0; private people = 0; board!: T.CanvasTexture; private boardC!: HTMLCanvasElement; lamps: T.Object3D[] = [];
  constructor(crowd: CrowdMesh[]) { this.buildFloor(); this.buildStands(crowd); this.buildLights(); this.buildScreens(); }
  private buildFloor() {
    const m = new T.MeshStandardMaterial({ color: '#fff', roughness: .3, envMapIntensity: .55 }), wood = woodTexture();
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { wood: { value: wood }, mir: { value: this.mirror.rt.texture }, mm: { value: this.mirror.matrix }, mon: this.mirror.on });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mm;varying vec3 wp;varying vec4 mq;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;mq=mm*vec4(wp,1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D wood,mir;uniform float mon;varying vec3 wp;varying vec4 mq;float gRough=0.;float gB=0.;
float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ln(float d,float w){float a=fwidth(d)*.75;return 1.-smoothstep(w*.5-a,w*.5+a,abs(d));}
float bx(vec2 p,vec2 b){vec2 d=abs(p)-b;return max(d.x,d.y);}
float st(float a){float f=fwidth(a);return smoothstep(-f,f,a);}`)
        .replace('#include <map_fragment>', `
vec2 P=wp.xz;float W=.0571;float si=floor(P.x/W),u=fract(P.x/W);float r1=h1(vec2(si,1.));float Lz=1.35+r1*.9;float zz=P.y/Lz+r1*7.;float sg=floor(zz),fz=fract(zz);float r2=h1(vec2(si,sg));
vec2 uv0=vec2((floor(r2*8.)+.06+u*.88)/8.,P.y*.42+r2*9.);vec3 wd=textureGrad(wood,uv0,dFdx(P)*vec2(2.19,.42),dFdy(P)*vec2(2.19,.42)).rgb;
wd=pow(wd,vec3(1.12))*mix(.8,1.1,h1(vec2(si*1.7,sg+3.)))*mix(vec3(1.),vec3(1.04,.97,.86),h1(vec2(sg,si)));
float fx=fwidth(P.x)/W,ga=(1.-smoothstep(.08,.42,fx));float gap=max(1.-smoothstep(.0,.045,min(u,1.-u)),1.-smoothstep(0.,.0018,min(fz,1.-fz)*Lz*.5))*ga;wd*=1.-gap*.5;
vec3 paint=vec3(.255,.008,.02);
float inC=step(bx(P-vec2(0.,12.75),vec2(${HALF_W},14.325)),0.);
float key=bx(P-vec2(0.,(${BASE_Z}+${FT_Z})*.5),vec2(2.4384,(${FT_Z}-(${BASE_Z}))*.5));
float rr=length(P),ftc=length(P-vec2(0.,${FT_Z}));
float pa=1.-inC;
vec3 al=mix(wd,wd*vec3(.52,.36,.27),st(-key)*.85);al=mix(al,mix(paint,paint*wd*2.2,.45),pa*.93);
float L=0.;L=max(L,ln(bx(P-vec2(0.,12.75),vec2(${HALF_W}+.025,14.35)),.05));L=max(L,ln(key,.05));
L=max(L,ln(ftc-1.8288,.05)*(P.y>${FT_Z}?1.:step(.5,fract(atan(P.x,P.y-${FT_Z})*4.6))));
L=max(L,ln(rr-1.2192,.05)*step(0.,P.y));L=max(L,ln(abs(P.x)-1.2192,.05)*step(P.y,0.)*step(-.38,P.y));
float cz=2.75;L=max(L,ln(rr-${THREE_R},.05)*step(cz,P.y));L=max(L,ln(abs(P.x)-6.7056,.05)*step(P.y,cz)*step(${BASE_Z},P.y));
float hk=0.;for(int i=0;i<4;i++){float z=i==0?.55:i==1?1.45:i==2?2.35:3.25;hk=max(hk,ln(P.y-z,i==0?.18:.05)*step(2.4384,abs(P.x))*step(abs(P.x),2.62));}L=max(L,hk*step(.5,1.));
L=max(L,ln(P.y-12.75,.05)*inC);L=max(L,ln(length(P-vec2(0.,12.75))-1.8288,.05));
al=mix(al,vec3(.84,.83,.8),clamp(L,0.,1.)*.95);diffuseColor.rgb=al;gB=gap*(1.-L);
gRough=h1(vec2(si,sg+9.))*.06;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=.27+gRough+gB*.35;')
        .replace('#include <opaque_fragment>', `
{float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);float F=.035+.55*pow(1.-nv,4.2);vec2 q=mq.xy/mq.w;float b=h1(vec2(floor(wp.x/.0571),floor(wp.z*.7)))-.5;q+=vec2(b*.0035,b*.002);
vec3 c=textureLod(mir,q,2.2).rgb*.4;for(int i=-2;i<=2;i++){c+=textureLod(mir,q+vec2(0.,float(i)*.011),3.1).rgb*.12;}
outgoingLight+=min(c,vec3(3.))*F*mon*(1.-gB*.7);}
#include <opaque_fragment>`);
    };
    const f = new T.Mesh(new T.PlaneGeometry(21.5, 32, 1, 1), m); f.rotation.x = -Math.PI / 2; f.position.set(0, 0, 11.1); f.receiveShadow = true; this.floor = f; this.group.add(f);
    const g = new T.Mesh(new T.PlaneGeometry(90, 90), new T.MeshStandardMaterial({ color: '#0c0b0e', roughness: .85 })); g.rotation.x = -Math.PI / 2; g.position.y = -.02; this.group.add(g);
  }
  private buildStands(src: CrowdMesh[]) {
    // 每排：台阶、座椅、观众
    type S = { x: number; y: number; z: number; r: number }; const seats: S[] = [], steps: T.BufferGeometry[] = [];
    const bank = (cx: number, cz: number, ry: number, width: number, rows: number, y0: number) => {
      const R = new T.Matrix4().makeRotationY(ry).setPosition(cx, 0, cz);
      for (let i = 0; i < rows; i++) { const y = y0 + i * .4, z = -i * .82; const b = new T.BoxGeometry(width, .4 + (i ? 0 : y0), .84); b.translate(0, y - (.4 + (i ? 0 : y0)) / 2, z); steps.push(b.applyMatrix4(R));
        for (let x = -width / 2 + .35; x < width / 2 - .2; x += .56) { const a = ((x + width / 2) % 7.4); if (a < .95) continue; const q = new T.Vector3(x, y, z - .1).applyMatrix4(R); seats.push({ x: q.x, y: q.y, z: q.z, r: ry }); } } };
    bank(0, -5.7, 0, 24, 17, .5); bank(-11.6, 7.5, Math.PI / 2, 27, 13, .5); bank(11.6, 7.5, -Math.PI / 2, 27, 13, .5);
    const st = new T.Mesh(mergeGeometries(steps)!, new T.MeshStandardMaterial({ color: '#1b1a1f', roughness: .9 })); st.receiveShadow = false; st.layers.set(0); this.group.add(st);
    const sc = [new T.BoxGeometry(.48, .07, .42).translate(0, .43, 0), new T.BoxGeometry(.48, .5, .06).rotateX(-.16).translate(0, .7, -.24), new T.BoxGeometry(.07, .42, .3).translate(0, .21, 0)];
    this.seats = new T.InstancedMesh(mergeGeometries(sc)!, new T.MeshStandardMaterial({ color: RED, roughness: .6 }), seats.length); const o = new T.Object3D(); seats.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.y = s.r; o.scale.setScalar(1); o.updateMatrix(); this.seats.setMatrixAt(i, o.matrix); }); this.seats.layers.set(NO_MIRROR); this.group.add(this.seats); this.seatN = seats.length;
    // 观众：六种低模，颜色按实例随机
    const people = seats.filter(() => Math.random() < .93).sort(() => Math.random() - .5), groups: { s: S; thr: number; id: number }[][] = src.map(() => []);
    this.people = people.length; people.forEach((s, id) => { const stand = Math.random() < .45, thr = stand ? rnd(.15, .75) : 9; groups[Math.floor(Math.random() * 3)].push({ s, thr, id }); if (stand) groups[3 + Math.floor(Math.random() * 3)].push({ s, thr, id }); });
    const skins = ['#c98f6b', '#a86f4c', '#dcae8d', '#6b432c', '#4a2d1e', '#b98060'], tops = [RED, '#a3142a', '#8e1120', '#d8d5cf', '#1d1f27', '#2c3a55', '#5b5f66', '#b9a37e', '#33463c', '#e6e3dd', '#111216', '#6d2f3a'], legs = ['#1c2230', '#23262e', '#3a4458', '#6d624f', '#111114'], hair = ['#0f0b09', '#1c120c', '#3a2413', '#5b3c1f', '#8a8580'], pick = (a: string[]) => new T.Color(a[Math.floor(Math.random() * a.length)]);
    src.forEach((c, k) => { const g = new T.BufferGeometry(); g.setIndex(c.i); g.setAttribute('position', new T.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(c.n, 3)); g.setAttribute('reg', new T.Float32BufferAttribute(c.r, 1));
      const L = groups[k], n = L.length, at = (name: string, sz: number, fn: (i: number) => number[]) => { const a = new Float32Array(n * sz); for (let i = 0; i < n; i++) a.set(fn(i), i * sz); g.setAttribute(name, new T.InstancedBufferAttribute(a, sz)); };
      at('cS', 3, () => pick(skins).toArray()); at('cT', 3, () => pick(tops).multiplyScalar(rnd(.7, 1.1)).toArray()); at('cL', 3, () => pick(legs).toArray()); at('cH', 3, () => pick(hair).toArray()); at('ph', 2, i => [Math.random() * 6.28, L[i].thr]);
      const m = new T.MeshLambertMaterial({ color: '#fff' }), seated = k < 3;
      m.onBeforeCompile = s => { s.uniforms.ch = this.cheer; s.uniforms.tm = this.time;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float reg;attribute vec3 cS,cT,cL,cH;attribute vec2 ph;uniform float ch,tm;varying vec3 vC;').replace('#include <begin_vertex>', `#include <begin_vertex>
vC=reg<.5?cS:reg<1.5?cT:reg<2.5?cL:reg<4.5?cL*.4:cH;vC*=mix(.55,1.,smoothstep(.3,1.3,position.y));
float up=step(ph.y,ch);${seated ? 'transformed.y-=up*60.;transformed.y+=(sin(tm*1.3+ph.x)*.006+abs(sin(tm*6.+ph.x))*.03*ch)*(1.-up);transformed.x+=sin(tm*.7+ph.x*3.)*.012*smoothstep(.5,1.2,position.y);' : 'transformed.y-=(1.-up)*60.;transformed.y+=up*(abs(sin(tm*7.5+ph.x))*.11*ch);transformed.x+=sin(tm*5.+ph.x)*.03*position.y*up;'}`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vC*1.35;'); };
      const I = new T.InstancedMesh(g, m, n); L.forEach(({ s }, i) => { o.position.set(s.x + rnd(-.05, .05), s.y + (seated ? -.03 : 0), s.z + (seated ? 0 : .12)); o.rotation.y = s.r + rnd(-.22, .22) + Math.atan2(-s.x, 3 - s.z) * 0; o.scale.setScalar(rnd(.92, 1.06)); o.updateMatrix(); I.setMatrixAt(i, o.matrix); }); I.frustumCulled = false; I.layers.set(NO_MIRROR); this.group.add(I); this.crowd.push({ m: I, ids: L.map(l => l.id) }); });
    // 上层看台：暗处的点点人影
    const pc: number[] = [], pp: number[] = [], cc = new T.Color(); const far = (cx: number, cz: number, ry: number, w: number) => { const R = new T.Matrix4().makeRotationY(ry).setPosition(cx, 0, cz); for (let i = 0; i < 12; i++) for (let x = -w / 2; x < w / 2; x += .6) if (Math.random() < .8) { const q = new T.Vector3(x + rnd(-.1, .1), 10.1 + i * .55, -i * .85).applyMatrix4(R); pp.push(q.x, q.y, q.z); cc.set(pick(Math.random() < .5 ? skins : tops)).multiplyScalar(.2 - i * .008); pc.push(cc.r, cc.g, cc.b); } };
    far(0, -21, 0, 46); far(-26, 7, Math.PI / 2, 46); far(26, 7, -Math.PI / 2, 46);
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pp, 3)); pg.setAttribute('color', new T.Float32BufferAttribute(pc, 3)); const P = new T.Points(pg, new T.PointsMaterial({ size: .42, vertexColors: true, map: this.dot(), alphaTest: .4 })); P.layers.set(NO_MIRROR); this.group.add(P);
    const wall = new T.MeshStandardMaterial({ color: '#131217', roughness: .8, side: T.DoubleSide }); for (const [x, z, r, w] of [[0, -20.2, 0, 50], [-25.2, 7, Math.PI / 2, 60], [25.2, 7, -Math.PI / 2, 60]] as const) { const b = new T.Mesh(new T.PlaneGeometry(w, 2.4), wall); b.position.set(x, 8.7, z); b.rotation.y = r; this.group.add(b); }
  }
  private dot() { return canvasTex(32, 32, c => { c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 11, 6, 0, 7); c.fill(); c.beginPath(); c.ellipse(16, 27, 11, 11, 0, 0, 7); c.fill(); }); }
  private buildLights() {
    const key = (x: number, y: number, z: number, i: number, c: string, tz: number) => { const l = new T.SpotLight(c, i, 40, .72, .75, 2); l.position.set(x, y, z); l.target.position.set(0, 0, tz); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0003; l.shadow.normalBias = .02; l.shadow.radius = 4; l.shadow.camera.near = 4; l.shadow.camera.far = 24; this.group.add(l, l.target); this.keys.push(l); return l; };
    key(-4.5, 13, 7.5, 640, '#fff4e4', 2.4).castShadow = true; key(5.5, 13, 1, 430, '#f3f5ff', 3.4); key(0, 12, -6.5, 300, '#e6ecff', 3);
    this.group.add(new T.HemisphereLight('#fff3e2', '#7a5636', .62));
    const glow = canvasTex(128, 128, c => { const a = c.createRadialGradient(64, 64, 0, 64, 64, 64); a.addColorStop(0, 'rgba(255,252,244,1)'); a.addColorStop(.1, 'rgba(255,246,230,.8)'); a.addColorStop(.3, 'rgba(255,230,200,.12)'); a.addColorStop(1, 'rgba(255,220,190,0)'); c.fillStyle = a; c.fillRect(0, 0, 128, 128); });
    const steel = new T.MeshStandardMaterial({ color: '#26262c', roughness: .6, metalness: .5 }), truss: T.BufferGeometry[] = [];
    for (const z of [-9, -2, 5, 12]) { for (const y of [14.2, 15]) truss.push(new T.BoxGeometry(34, .1, .1).translate(0, y, z)); for (let x = -17; x < 17; x += 1.6) truss.push(new T.BoxGeometry(.06, 1.05, .06).rotateZ(.75).translate(x + .4, 14.6, z)); }
    for (const x of [-15, -8, 8, 15]) truss.push(new T.BoxGeometry(.1, .1, 24).translate(x, 15.05, 1.5)); this.group.add(new T.Mesh(mergeGeometries(truss)!, steel));
    const lampG: T.BufferGeometry[] = []; const sm = new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, color: new T.Color(2.2, 2.1, 2) });
    for (const z of [-9, -2, 5, 12]) for (let x = -15; x <= 15; x += 3) { lampG.push(new T.CylinderGeometry(.3, .34, .5, 14).rotateX(z < 0 ? -.35 : .2).translate(x, 13.8, z)); const s = new T.Sprite(sm); s.position.set(x, 13.5, z); s.scale.setScalar(1.7); s.layers.set(0); this.group.add(s); }
    this.group.add(new T.Mesh(mergeGeometries(lampG)!, new T.MeshBasicMaterial({ color: new T.Color(6, 5.8, 5.4) })));
    // 体积光束
    const bt = canvasTex(64, 256, (c, w, h) => { const a = c.createLinearGradient(0, 0, 0, h); a.addColorStop(0, 'rgba(255,244,226,.55)'); a.addColorStop(1, 'rgba(255,244,226,0)'); c.fillStyle = a; c.fillRect(0, 0, w, h); const b = c.createLinearGradient(0, 0, w, 0); b.addColorStop(0, '#000'); b.addColorStop(.5, 'rgba(0,0,0,0)'); b.addColorStop(1, '#000'); c.fillStyle = b; c.fillRect(0, 0, w, h); });
    for (const [x, a] of [[-9, .3], [-3, .1], [3, -.1], [9, -.3]]) { const m = new T.Mesh(new T.PlaneGeometry(3.4, 11), new T.MeshBasicMaterial({ map: bt, transparent: true, opacity: .09, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.position.set(x, 8.4, -5); m.rotation.z = a; m.layers.set(NO_MIRROR); this.group.add(m); }
    const fm = () => new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, color: new T.Color(3, 3.1, 3.3) }); for (let i = 0; i < 10; i++) { const s = new T.Sprite(fm()); s.scale.setScalar(1.2); s.layers.set(NO_MIRROR); this.group.add(s); this.flashes.push(s); }
  }
  private buildScreens() {
    const F = '"Barlow Condensed",sans-serif', strip = (txt: string[], n: number) => { const t = canvasTex(4096, 96, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#5b0713' : '#a10d22'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.textBaseline = 'middle'; for (let i = 0; i < n; i++) { const s = txt[i % txt.length]; c.fillStyle = '#fff'; c.font = `700 66px ${F}`; c.fillText(s, i * w / n + 40, h / 2 + 4); } }); t.wrapS = T.RepeatWrapping; this.led.push(t); return t; };
    const lit = (map: T.Texture, k: number) => new T.MeshBasicMaterial({ map, color: new T.Color(k, k, k) }), t1 = strip(['STREET HOOPS', 'SHOOT YOUR SHOT', '街头投篮', 'EVERY SHOT COUNTS'], 8), box = new T.MeshStandardMaterial({ color: '#0d0d10', roughness: .5 });
    const pan = (x: number, z: number, r: number, w: number, y: number, h: number, t: T.Texture, k: number) => { const u = t.clone(); u.repeat.x = w / (h * 42.7); u.needsUpdate = true; this.led.push(u as T.CanvasTexture); const m = new T.Mesh(new T.PlaneGeometry(w, h), lit(u, k)); m.position.set(x, y, z); m.rotation.y = r; this.group.add(m); if (y < 2) { const b = new T.Mesh(new T.BoxGeometry(w, h + .06, .16), box); b.position.set(x - Math.sin(r) * .09, y, z - Math.cos(r) * .09); b.rotation.y = r; this.group.add(b); } };
    for (const s of [-1, 1]) pan(s * 5.6, -4.55, 0, 7.6, .46, .84, t1, 1.15); pan(-10.2, 8.5, Math.PI / 2, 22, .46, .84, t1, 1.1); pan(10.2, 8.5, -Math.PI / 2, 22, .46, .84, t1, 1.1);
    pan(0, -20, 0, 50, 8.9, .9, t1, 1.3); pan(-25, 7, Math.PI / 2, 60, 8.9, .9, t1, 1.3); pan(25, 7, -Math.PI / 2, 60, 8.9, .9, t1, 1.3);
    // 端线大屏
    this.boardC = document.createElement('canvas'); this.boardC.width = 768; this.boardC.height = 432; this.board = new T.CanvasTexture(this.boardC); this.board.colorSpace = T.SRGBColorSpace; const m = new T.Mesh(new T.PlaneGeometry(6.4, 3.6), lit(this.board, 1.25)); m.position.set(0, 12.2, -14.5); m.rotation.x = .14; this.group.add(m); const b = new T.Mesh(new T.BoxGeometry(6.7, 3.9, .3), box); b.position.set(0, 12.2, -14.68); b.rotation.x = .14; this.group.add(b);
    this.setBoard('STREET', 'HOOPS');
  }
  setBoard(a: string, b: string) { const c = this.boardC.getContext('2d')!, F = '"Barlow Condensed",sans-serif'; c.fillStyle = '#16060a'; c.fillRect(0, 0, 768, 432); c.fillStyle = '#a10d22'; c.fillRect(0, 0, 768, 14); c.fillRect(0, 418, 768, 14); c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `600 100px ${F}`; c.fillText(a, 384, 140); c.font = `700 230px ${F}`; c.fillText(b, 384, 350, 720); this.board.needsUpdate = true; }
  setDensity(k: number) { this.crowd.forEach(c => { const n = c.ids.findIndex(i => i >= this.people * k); c.m.count = n < 0 ? c.ids.length : n; }); this.seats.count = this.seatN; }
  flash() { this.flashes.forEach(f => { const side = Math.random(), i = Math.random() * 14, y = .5 + i * .4 + 1; side < .6 ? f.position.set(rnd(-11, 11), y, -5.4 - i * .82) : f.position.set((side < .8 ? -1 : 1) * (11.3 + i * .82), y, rnd(-3, 14)); f.t = rnd(0, .9); }); }
  update(dt: number) { this.time.value += dt; this.led.forEach(t => { t.offset.x += dt * .012; }); this.flashes.forEach(f => { f.t = (f.t ?? -1) - dt; f.material.opacity = f.t > 0 && f.t < .07 ? 1 : 0; }); }
}
