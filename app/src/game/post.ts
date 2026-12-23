import * as T from 'three';
// @ts-expect-error n8ao 没有类型声明
import { N8AOPass } from 'n8ao';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
/** HDR 渲染 → 环境光遮蔽（高画质）→ 泛光 → ACES 调色 */
export class Post {
  rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); private aoOut = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false });
  private a = this.mk(); private b = this.mk(); private s = new T.Scene(); private c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); private q = new T.Mesh(new T.PlaneGeometry(2, 2)); private ao: any = null; useAO = false; bloom = true;
  private mk() { return [0, 1].map(() => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false })); }
  private m(u: Record<string, T.IUniform>, f: string, tm = false) { return new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 v;' + f, depthTest: false, depthWrite: false, toneMapped: tm }); }
  private bright = this.m({ t: { value: null } }, 'uniform sampler2D t;void main(){vec3 c=min(texture2D(t,v).rgb,vec3(7.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(1.1,2.4,l),1.);}');
  private blurM = this.m({ t: { value: null }, d: { value: new T.Vector2() } }, 'uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316;c+=(texture2D(t,v+d*3.231).rgb+texture2D(t,v-d*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}');
  out = this.m({ t: { value: null }, a: { value: null }, b: { value: null }, s: { value: 0 }, fade: { value: 0 }, bars: { value: 0 }, bl: { value: 1 } }, `uniform sampler2D t,a,b;uniform float s,fade,bars,bl;void main(){vec3 c=texture2D(t,v).rgb;c+=(texture2D(a,v).rgb*.22+texture2D(b,v).rgb*.32)*bl;float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.06);c*=mix(vec3(.93,.98,1.08),vec3(1.04,1.,.96),smoothstep(0.,.6,l));vec2 d=v-.5;c*=1.-dot(d,d)*.75;c*=1.-fade;gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy+s,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;gl_FragColor.rgb*=step(bars*.09,v.y)*step(bars*.09,1.-v.y);}`, true);
  constructor(private r: T.WebGLRenderer) { this.q.frustumCulled = false; this.s.add(this.q); }
  setup(scene: T.Scene, cam: T.Camera, ao: boolean, samples: number) { this.useAO = ao; if (this.rt.samples !== samples) { this.rt.dispose(); this.rt.samples = samples; } if (ao && !this.ao) { const p = this.ao = new N8AOPass(scene, cam, 4, 4); Object.assign(p.configuration, { aoRadius: .55, distanceFalloff: 1, intensity: 2.6, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10 }); if (p.beautyRenderTarget) p.beautyRenderTarget.samples = samples; } }
  size(w: number, h: number) { this.rt.setSize(w, h); this.aoOut.setSize(w, h); this.a.forEach(o => o.setSize(w >> 2, h >> 2)); this.b.forEach(o => o.setSize(w >> 3, h >> 3)); this.ao?.setSize(w, h); }
  private pass(m: T.Material, to: T.WebGLRenderTarget | null) { this.q.material = m as never; this.r.setRenderTarget(to); this.r.render(this.s, this.c); }
  private blur(p: T.WebGLRenderTarget[], src: T.Texture, n: number) { const u = this.blurM.uniforms; for (let i = 0; i < n; i++) { u.t.value = i ? p[0].texture : src; u.d.value.set(1 / p[0].width, 0); this.pass(this.blurM, p[1]); u.t.value = p[1].texture; u.d.value.set(0, 1 / p[0].height); this.pass(this.blurM, p[0]); } }
  render(scene: T.Scene, cam: T.Camera, t: number) {
    let src = this.rt; if (this.useAO && this.ao) { this.ao.render(this.r, this.aoOut, this.aoOut, 0, false); src = this.aoOut; } else { this.r.setRenderTarget(this.rt); this.r.render(scene, cam); }
    if (this.bloom) { this.bright.uniforms.t.value = src.texture; this.pass(this.bright, this.a[0]); this.blur(this.a, this.a[0].texture, 1); this.blur(this.b, this.a[0].texture, 2); }
    const u = this.out.uniforms; u.t.value = src.texture; u.a.value = this.a[0].texture; u.b.value = this.b[0].texture; u.bl.value = this.bloom ? 1 : 0; u.s.value = t * 60 % 97; this.pass(this.out, null);
  }
}
