import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTex } from './textures';
import { RIM_Y, RIM_R, RIM_TUBE, BOARD_Z, BOARD_W, BOARD_H, BOARD_Y } from './constants';
export class Hoop {
  group = new T.Group(); rim = new T.Group(); private led = new T.Group(); private clk!: T.CanvasTexture; private cc!: HTMLCanvasElement; private shown = ''; private flex = 0; private fv = 0;
  constructor() {
    const std = (color: string, roughness: number, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness }), steel = std('#2b2c32', .42, .55), pad = std('#7a0d1b', .62), paint = new T.MeshPhysicalMaterial({ color: '#d8380f', roughness: .3, metalness: .35, clearcoat: .7, clearcoatRoughness: .25 }), alu = std('#b8bbc1', .34, .9), rubber = std('#16161a', .8);
    const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, p: T.Object3D = this.group, sh = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = sh; p.add(o); return o; };
    const beam = (a: number[], b: number[], w: number, h: number, m: T.Material, p: T.Object3D = this.group) => { const A = new T.Vector3(...a as [number, number, number]), B = new T.Vector3(...b as [number, number, number]), o = add(new RoundedBoxGeometry(w, h, A.distanceTo(B), 2, Math.min(w, h) * .18), m, 0, 0, 0, p); o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), B.clone().sub(A).normalize()); return o; };
    // 玻璃篮板
    const glass = canvasTex(1024, 600, (c, w, h) => { const k = w / BOARD_W; c.clearRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = .05 * k * 2; c.strokeRect(0, 0, w, h); c.lineWidth = .05 * k; c.strokeRect(w / 2 - .28 * k, h - (.148 + .457) * k + .02 * k, .56 * k, .43 * k); });
    const gm = new T.MeshPhysicalMaterial({ color: '#cfe0e6', transparent: true, opacity: .1, roughness: .03, metalness: 0, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: .03, depthWrite: false }); const G = add(new T.BoxGeometry(BOARD_W, BOARD_H, .012), gm, 0, BOARD_Y, BOARD_Z - .006, this.group, false); G.renderOrder = 2;
    const lines = add(new T.PlaneGeometry(BOARD_W, BOARD_H), new T.MeshStandardMaterial({ map: glass, transparent: true, roughness: .5, color: '#c9ccd0', depthWrite: false, side: T.DoubleSide }), 0, BOARD_Y, BOARD_Z + .002, this.group, false); lines.renderOrder = 3; lines.castShadow = true; lines.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: glass, alphaTest: .5 });
    for (const y of [-1, 1]) add(new T.BoxGeometry(BOARD_W + .05, .03, .045), alu, 0, BOARD_Y + y * (BOARD_H / 2 + .012), BOARD_Z - .012); for (const x of [-1, 1]) add(new T.BoxGeometry(.03, BOARD_H + .05, .045), alu, x * (BOARD_W / 2 + .012), BOARD_Y, BOARD_Z - .012);
    add(new RoundedBoxGeometry(BOARD_W + .09, .075, .1, 3, .02), pad, 0, BOARD_Y - BOARD_H / 2 - .035, BOARD_Z - .012); for (const x of [-1, 1]) add(new RoundedBoxGeometry(.065, .38, .1, 3, .02), pad, x * (BOARD_W / 2 + .035), BOARD_Y - BOARD_H / 2 + .12, BOARD_Z - .012);
    // 篮筐（带弹簧活动铰）
    this.rim.position.set(0, RIM_Y, BOARD_Z); this.group.add(this.rim); const R = this.rim, rz = -BOARD_Z;
    add(new T.TorusGeometry(RIM_R + RIM_TUBE, RIM_TUBE, 16, 96), paint, 0, 0, rz, R).rotation.x = Math.PI / 2;
    add(new RoundedBoxGeometry(.18, .15, .02, 2, .006), paint, 0, -.07, .012, R); add(new RoundedBoxGeometry(.13, .028, rz - RIM_R, 2, .005), paint, 0, -.012, (rz - RIM_R) / 2, R);
    for (const s of [-1, 1]) { beam([s * .075, -.115, .02], [s * .135, -.012, rz - .19], .012, .02, paint, R); beam([s * .06, -.01, .02], [s * .15, -.004, rz - .18], .012, .014, paint, R); }
    const hook = new T.TorusGeometry(.011, .0022, 6, 10, Math.PI * 1.4); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, h = add(hook, paint, Math.cos(a) * (RIM_R + RIM_TUBE), -.017, rz + Math.sin(a) * (RIM_R + RIM_TUBE), R); h.rotation.y = -a; }
    // 支架
    beam([0, 3.16, BOARD_Z - .03], [0, 3.12, -1.15], .17, .2, steel); for (const s of [-1, 1]) { beam([s * .72, 3.85, BOARD_Z - .04], [s * .08, 3.22, -1.12], .045, .045, steel); beam([s * .72, 2.95, BOARD_Z - .04], [s * .08, 3.05, -1.12], .045, .045, steel); }
    beam([0, 3.2, -1.02], [0, 1.05, -3.35], .24, .3, steel); beam([0, 2.62, -1.1], [0, .75, -3], .12, .12, steel); beam([0, 2.3, -1.3], [0, .85, -2.62], .34, .16, pad);
    add(new RoundedBoxGeometry(1.1, 1.25, 1.5, 4, .07), pad, 0, .66, -3.55); add(new RoundedBoxGeometry(1.16, .06, 1.56, 2, .02), rubber, 0, 1.31, -3.55); add(new T.BoxGeometry(1.0, .08, 1.4), rubber, 0, .04, -3.55);
    const logo = canvasTex(512, 512, c => { c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'italic 700 150px "Barlow Condensed",sans-serif'; c.fillText('STREET', 256, 230); c.fillText('HOOPS', 256, 360); }); const lo = add(new T.PlaneGeometry(.95, .95), new T.MeshStandardMaterial({ map: logo, transparent: true, roughness: .6, color: '#d9d6d2' }), 0, .68, -2.795, this.group, false); lo.receiveShadow = true;
    // 24 秒钟与灯条
    this.cc = document.createElement('canvas'); this.cc.width = 192; this.cc.height = 112; this.clk = new T.CanvasTexture(this.cc); this.clk.colorSpace = T.SRGBColorSpace; add(new RoundedBoxGeometry(.62, .38, .2, 2, .02), rubber, 0, 4.3, BOARD_Z - .2); add(new T.PlaneGeometry(.55, .31), new T.MeshBasicMaterial({ map: this.clk, color: new T.Color(3, 3, 3) }), 0, 4.3, BOARD_Z - .098, this.group, false); beam([0, 4.12, BOARD_Z - .2], [0, 3.2, BOARD_Z - .3], .05, .05, steel);
    const lm = new T.MeshBasicMaterial(); lm.color.setRGB(6, .35, .2); for (const y of [-1, 1]) add(new T.BoxGeometry(BOARD_W - .02, .014, .008), lm, 0, BOARD_Y + y * (BOARD_H / 2 - .008), BOARD_Z + .006, this.led, false); for (const x of [-1, 1]) add(new T.BoxGeometry(.014, BOARD_H - .02, .008), lm, x * (BOARD_W / 2 - .008), BOARD_Y, BOARD_Z + .006, this.led, false); this.led.visible = false; this.group.add(this.led); this.clock('24', false);
  }
  clock(s: string, red: boolean) { this.led.visible = red; if (s === this.shown) return; this.shown = s; const c = this.cc.getContext('2d')!, D: Record<string, number> = { 0: 119, 1: 36, 2: 93, 3: 109, 4: 46, 5: 107, 6: 123, 7: 37, 8: 127, 9: 111, '-': 8 }; c.fillStyle = '#070304'; c.fillRect(0, 0, 192, 112); c.fillStyle = '#ff3420';
    s.padStart(2, '0').slice(-2).split('').forEach((d, i) => { const b = D[d] ?? 0, x = 26 + i * 76, y = 12, w = 60, h = 86, t = 11; ([[x + t, y, w - 2 * t, t], [x, y + t, t, h / 2 - t - 2], [x + w - t, y + t, t, h / 2 - t - 2], [x + t, y + h / 2 - t / 2, w - 2 * t, t], [x, y + h / 2 + 2, t, h / 2 - t - 2], [x + w - t, y + h / 2 + 2, t, h / 2 - t - 2], [x + t, y + h - t, w - 2 * t, t]] as number[][]).forEach((q, k) => { if (b >> k & 1) c.fillRect(q[0], q[1], q[2], q[3]); }); }); this.clk.needsUpdate = true; }
  hit(v: number) { this.fv += Math.min(1.4, v * .28); }
  update(dt: number) { const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n; for (let i = 0; i < n; i++) { this.fv += (-this.flex * 2600 - this.fv * 16) * h; this.flex += this.fv * h; } this.rim.rotation.x = this.flex; }
}
