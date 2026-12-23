import * as T from 'three';
import { clamp, lerp, smooth, BALL_R } from './constants';
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const COL = ['#6d4029', '#dedbd4', '#8e1020', '#e4e3e0', '#f4f4f2', '#0d0a09', '#c01a2c', '#e8e4de', '#120a06', '#b9b6b0', '#a81425'];
const ROUGH = [.52, .82, .74, .42, .9, .95, .88, .12, .08, .6, .8];
interface Hdr { bones: string[]; parents: number[]; joints: number[][]; nv: number; nt: number }
/** 双骨 IK：返回肘/膝位置，并把超出臂展的目标拉回 */
function ik(a: T.Vector3, target: T.Vector3, l1: number, l2: number, pole: T.Vector3) {
  const d = target.clone().sub(a); let L = d.length(); const max = (l1 + l2) * .999;
  if (L > max) { d.multiplyScalar(max / L); L = max; }
  const end = a.clone().add(d), dir = d.clone().divideScalar(L), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1);
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return { mid: a.clone().addScaledVector(dir, l1 * c).addScaledVector(p, l1 * Math.sqrt(1 - c * c)), end };
}
export interface HandPose { wrist: T.Vector3; f: T.Vector3; n: T.Vector3; curl: number }
export class Player {
  group = new T.Group(); mesh!: T.SkinnedMesh; hideHead = { value: 0 };
  private bones: T.Bone[] = []; private J: T.Vector3[] = []; private id: Record<string, number> = {}; private par: number[] = []; private g: T.Quaternion[] = []; private p: T.Vector3[] = [];
  private hand: Record<string, { f: T.Vector3; n: T.Vector3 }> = {};
  ball = v(); eye = v();
  async load(url: string) {
    const { b64 } = await (await fetch(url)).json() as { b64: string };
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer; const n = new Uint32Array(bin, 0, 1)[0];
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n))) as Hdr; let o = 4 + n; const pad = (x: number) => x + (4 - x % 4) % 4;
    const pos = new Float32Array(bin, o, h.nv * 3); o += h.nv * 12; const nor = new Int8Array(bin, o, h.nv * 3); o += pad(h.nv * 3);
    const wt = new Uint8Array(bin, o, h.nv * 4); o += h.nv * 4; const ix = new Uint8Array(bin, o, h.nv * 4); o += h.nv * 4; const reg = new Uint8Array(bin, o, h.nv); o += pad(h.nv); const tri = new Uint32Array(bin, o, h.nt * 3);
    const geo = new T.BufferGeometry(); geo.setIndex(new T.BufferAttribute(tri, 1)); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3, true));
    geo.setAttribute('skinWeight', new T.BufferAttribute(wt, 4, true)); geo.setAttribute('skinIndex', new T.BufferAttribute(ix, 4)); geo.setAttribute('rest', new T.BufferAttribute(pos.slice(), 3));
    const col = new Float32Array(h.nv * 3), ro = new Float32Array(h.nv * 2), c = COL.map(x => new T.Color(x));
    for (let i = 0; i < h.nv; i++) { const r = reg[i]; c[r].toArray(col, i * 3); ro[i * 2] = ROUGH[r]; ro[i * 2 + 1] = r === 0 ? 1 : r === 1 || r === 2 || r === 4 || r === 6 || r === 10 ? 2 : 0;
      if (r === 0) { const y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (y > 1.80 && y < 1.815 && z > .13 && Math.abs(pos[i * 3]) < .024) { col[i * 3] *= 1.15; col[i * 3 + 1] *= .8; } } }
    geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setAttribute('rk', new T.BufferAttribute(ro, 2));
    const num = document.createElement('canvas'); num.width = 512; num.height = 512; const x = num.getContext('2d')!; x.textAlign = 'center'; x.lineJoin = 'round';
    x.font = '700 78px "Barlow Condensed",sans-serif'; x.fillStyle = '#fff'; x.fillText('HOOPS', 256, 100); x.font = '700 330px "Barlow Condensed",sans-serif'; x.strokeStyle = '#8f8f8f'; x.lineWidth = 14; x.strokeText('23', 256, 400); x.fillText('23', 256, 400);
    const nt = new T.CanvasTexture(num); nt.anisotropy = 4;
    const mat = new T.MeshStandardMaterial({ vertexColors: true, envMapIntensity: .9 });
    mat.onBeforeCompile = s => { s.uniforms.num = { value: nt }; s.uniforms.hh = this.hideHead;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest;attribute vec2 rk;varying vec3 vR;varying vec3 vRN;varying vec2 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=rest;vK=rk;vRN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D num;uniform float hh;varying vec3 vR;varying vec3 vRN;varying vec2 vK;
float hs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
if(hh>.5&&vR.y>1.66&&abs(vR.x)<.2)discard;
float sk=1.-smoothstep(0.,.6,abs(vK.y-1.)),fb=smoothstep(1.4,2.,vK.y);
float jr=fb*step(1.12,vR.y)*(1.-step(1.7,vR.y));
if(jr>.5){vec2 u=vRN.z<0.?vec2(.5-vR.x/.36,(vR.y-1.17)/.36):vec2(.5+vR.x/.27,(vR.y-1.2)/.27);if(abs(vRN.z)>.3&&u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 q=texture2D(num,u);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.012,.03)*mix(1.,.6,1.-q.r),q.a);}}
float w1=ns(vR*vec3(9.,3.5,9.)),w2=ns(vR*420.);
diffuseColor.rgb*=mix(1.,.86+.2*w1,fb)*mix(1.,.9+.2*w2,fb)*mix(1.,.84+.3*ns(vR*14.),sk);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vK.x-sk*.1*ns(vR*22.);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{float h=fb*(ns(vR*vec3(13.,4.,13.))*.0075+ns(vR*vec3(30.,9.,30.))*.002)+sk*ns(vR*260.)*.00025;vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec3 gd=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2);normal=normalize(abs(dt)*normal-gd);}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sk*vec3(.05,.012,.006)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);`);
    };
    this.J = h.joints.map(j => v(...j as [number, number, number])); this.par = h.parents; h.bones.forEach((b, i) => { this.id[b] = i; });
    this.bones = h.bones.map((b, i) => { const q = new T.Bone(); q.name = b; const P = h.parents[i]; q.position.copy(this.J[i]); if (P >= 0) q.position.sub(this.J[P]); this.g.push(new T.Quaternion()); this.p.push(v()); return q; });
    this.bones.forEach((b, i) => h.parents[i] >= 0 ? this.bones[h.parents[i]].add(b) : 0);
    this.mesh = new T.SkinnedMesh(geo, mat); this.mesh.add(this.bones[0]);
    this.mesh.bind(new T.Skeleton(this.bones, this.J.map(j => new T.Matrix4().makeTranslation(-j.x, -j.y, -j.z))), new T.Matrix4()); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.group.add(this.mesh);
    for (const s of ['L', 'R']) { const w = this.j('wrist.' + s), f = this.j('finger3-1.' + s).clone().sub(w).normalize(), a = this.j('finger2-1.' + s).clone().sub(w), b = this.j('finger5-1.' + s).clone().sub(w), n = a.cross(b).normalize();
      const tip = this.j('finger3-3.' + s).clone().sub(this.j('finger3-1.' + s)); if (tip.dot(n) < 0) n.negate(); n.addScaledVector(f, -n.dot(f)).normalize(); this.hand[s] = { f, n }; }
  }
  private j(n: string) { return this.J[this.id[n]]; }
  private set(n: string, q: T.Quaternion) { this.g[this.id[n]].copy(q); }
  private pos(n: string) { // 由父骨骼的全局姿态推出本骨骼位置
    const i = this.id[n], P = this.par[i]; return this.p[i].copy(this.J[i]).sub(this.J[P]).applyQuaternion(this.g[P]).add(this.p[P]); }
  private aim(a: string, b: string, dir: T.Vector3) { return new T.Quaternion().setFromUnitVectors(this.j(b).clone().sub(this.j(a)).normalize(), dir.clone().normalize()); }
  /**
   * @param c 下蹲 0..1  @param jump 离地高度  @param toe 踮脚 0..1  @param look 抬头角
   * 所有手部目标都在球员局部坐标系（+z 朝向篮筐）
   */
  pose(c: number, jump: number, toe: number, look: number, R: HandPose, L: HandPose, raise: number) {
    const X = v(1, 0, 0), q = (a: number, ax = X) => new T.Quaternion().setFromAxisAngle(ax, a), id = new T.Quaternion();
    const root = this.p[0].copy(this.J[0]); root.y += -.03 - c * .2 + jump + toe * .03; root.z += -c * .1; this.set('root', q(.05 + c * .22));
    this.set('spine04', q(.04 + c * .2 - raise * .1)); this.set('spine02', q(.03 + c * .1 - raise * .12)); this.pos('spine04'); this.pos('spine02'); this.pos('neck01'); this.set('neck01', q(-look * .4)); this.pos('head'); this.set('head', q(-look));
    this.eye.copy(this.p[this.id.head]).add(v(0, .075, .1));
    for (const s of ['L', 'R']) { const m = s === 'L' ? 1 : -1, H = s === 'L' ? L : R;
      // 腿
      const hip = this.pos('upperleg01.' + s).clone(), an = this.j('foot.' + s), l1 = this.j('lowerleg01.' + s).distanceTo(this.j('upperleg01.' + s)), l2 = an.distanceTo(this.j('lowerleg01.' + s));
      const lift = toe * .075, tgt = v(m * .15, an.y + jump + lift, (s === 'R' ? .07 : -.07) + lift * .25), K = ik(hip, tgt, l1, l2, v(m * .22, 0, 1));
      this.set('upperleg01.' + s, this.aim('upperleg01.' + s, 'lowerleg01.' + s, K.mid.clone().sub(hip))); this.p[this.id['lowerleg01.' + s]].copy(K.mid);
      this.set('lowerleg01.' + s, this.aim('lowerleg01.' + s, 'foot.' + s, K.end.clone().sub(K.mid))); this.p[this.id['foot.' + s]].copy(K.end);
      const yaw = q(m * .06, v(0, 1, 0)); this.set('foot.' + s, yaw.clone().multiply(q(toe * .55 + clamp(jump * 2.2, 0, .5)))); this.set('toe1-1.' + s, yaw.clone().multiply(q(clamp(jump * 1.5, 0, .4))));
      // 手臂
      this.pos('clavicle.' + s); this.set('clavicle.' + s, q(m * (.05 + raise * .42), v(0, 0, 1)).multiply(q(-m * .12, v(0, 1, 0))));
      const sh = this.pos('upperarm01.' + s).clone(), a1 = this.j('lowerarm01.' + s).distanceTo(this.j('upperarm01.' + s)), a2 = this.j('wrist.' + s).distanceTo(this.j('lowerarm01.' + s));
      const A = ik(sh, H.wrist, a1, a2, v(m * lerp(.75, .5, raise), -1, -.1 + raise * .7)), ud = A.mid.clone().sub(sh), fd = A.end.clone().sub(A.mid).normalize();
      this.set('upperarm01.' + s, this.aim('upperarm01.' + s, 'lowerarm01.' + s, ud)); this.p[this.id['lowerarm01.' + s]].copy(A.mid);
      const fq = this.aim('lowerarm01.' + s, 'wrist.' + s, fd); this.set('lowerarm01.' + s, fq); this.p[this.id['wrist.' + s]].copy(A.end);
      const h0 = this.hand[s], basis = (f: T.Vector3, n: T.Vector3) => { const z = n.clone().addScaledVector(f, -n.dot(f)).normalize(); return new T.Matrix4().makeBasis(f, z, f.clone().cross(z)); };
      const hq = new T.Quaternion().setFromRotationMatrix(basis(H.f.clone().normalize(), H.n).multiply(basis(h0.f, h0.n).transpose())); this.set('wrist.' + s, hq);
      // 前臂扭转均摊，避免手腕像糖纸一样拧
      const rel = fq.clone().invert().premultiply(hq), tw = 2 * Math.atan2(v(rel.x, rel.y, rel.z).dot(fd), rel.w), t2 = Math.atan2(Math.sin(tw), Math.cos(tw)); this.pos('lowerarm02.' + s); this.set('lowerarm02.' + s, q(t2 * .55, fd).multiply(fq));
      this.set('lowerarm01.' + s, q(t2 * .15, fd).multiply(fq));
      const ax = H.f.clone().normalize().cross(H.n).normalize(), side = H.n.clone().normalize();
      for (let k = 1; k <= 5; k++) { let acc = hq.clone(); for (let i = 1; i <= 3; i++) { const b = `finger${k}-${i}.${s}`; if (k === 1) { if (i === 1) acc = q(m * .25, side).multiply(acc); acc = q(H.curl * .25, ax).multiply(acc); } else { if (i === 1) acc = q(-m * (k - 3.4) * .1, side).multiply(acc); acc = q((i === 1 ? .1 : .42) * H.curl - (i === 1 ? .22 : .16), ax).multiply(acc); } this.pos(b); this.set(b, acc); } }
    }
    const inv = new T.Quaternion(); this.bones.forEach((b, i) => { const P = this.par[i]; if (P < 0) { b.position.copy(this.p[0]); b.quaternion.copy(this.g[0]); } else b.quaternion.copy(inv.copy(this.g[P]).invert()).multiply(this.g[i]); }); void id;
  }
  /** 手掌贴住球面某方向 */
  grip(ball: T.Vector3, dir: T.Vector3, up: T.Vector3, curl = 1): HandPose {
    const n = dir.clone().normalize(), f = up.clone().addScaledVector(n, -up.dot(n)).normalize(); const palm = ball.clone().addScaledVector(n, BALL_R + .028);
    return { wrist: palm.addScaledVector(f, -.085).addScaledVector(n, .012), f: f.clone().addScaledVector(n, -.12).normalize(), n: n.clone().negate(), curl };
  }
  static mix(a: HandPose, b: HandPose, t: number): HandPose { t = smooth(t); return { wrist: a.wrist.clone().lerp(b.wrist, t), f: a.f.clone().lerp(b.f, t).normalize(), n: a.n.clone().lerp(b.n, t).normalize(), curl: lerp(a.curl, b.curl, t) }; }
}
