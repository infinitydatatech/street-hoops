import RAPIER from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { Net, type NetBody } from './net';
import { G, AIR, CD, MAGNUS, BALL_R, BALL_M, RIM_Y, RIM_R, RIM_TUBE, BOARD_Z, BOARD_W, BOARD_H, BOARD_Y, STEP } from './constants';
export type Surface = 'floor' | 'rim' | 'board' | 'metal' | 'pad' | 'ball';
export interface Ball { body: RAPIER.RigidBody; col: RAPIER.Collider; live: boolean; age: number; prev: T.Vector3; prevQ: T.Quaternion; rim: number; board: number; floor: number; entered: boolean; scored: boolean; dead: boolean; money: boolean; pts: number; id: number; minR: number }
const A = Math.PI * BALL_R * BALL_R;
/** 飞行中的外力：二次空气阻力 + 马格努斯升力（由角速度决定） */
export function aero(vx: number, vy: number, vz: number, wx: number, wy: number, wz: number, o: number[]) {
  const s = Math.hypot(vx, vy, vz), d = -.5 * AIR * CD * A * s, m = .5 * AIR * A * BALL_R * MAGNUS;
  o[0] = d * vx + m * (wy * vz - wz * vy); o[1] = d * vy + m * (wz * vx - wx * vz); o[2] = d * vz + m * (wx * vy - wy * vx);
}
const F = [0, 0, 0];
/** 与 Rapier 相同的半隐式欧拉积分，用来预测轨迹。cb 返回 true 时停止 */
export function fly(p: T.Vector3, v: T.Vector3, w: T.Vector3, cb: (x: number, y: number, z: number, vy: number, t: number) => boolean | void, max = 3) {
  let { x, y, z } = p, vx = v.x, vy = v.y, vz = v.z; const h = STEP;
  for (let t = 0; t < max; t += h) { aero(vx, vy, vz, w.x, w.y, w.z, F); vx += F[0] / BALL_M * h; vy += (F[1] / BALL_M - G) * h; vz += F[2] / BALL_M * h; x += vx * h; y += vy * h; z += vz * h; if (cb(x, y, z, vy, t)) return; }
}
export interface Launch { v: T.Vector3; w: T.Vector3 }
/** 求出从 p 以仰角 pitch 出手、刚好落在篮筐中心所需的速度（含空气阻力和旋转） */
export function solve(p: T.Vector3, pitch: number, spin = 15): { speed: number; dir: T.Vector3 } {
  const d = Math.hypot(p.x, p.z), f = new T.Vector3(-p.x / d, 0, -p.z / d); let lo = 3, hi = 16;
  for (let i = 0; i < 26; i++) { const s = (lo + hi) / 2, L = make(f, 0, pitch, s, spin); let r = 0; fly(p, L.v, L.w, (x, y, z, vy) => { r = (x - p.x) * f.x + (z - p.z) * f.z; return vy < 0 && y < RIM_Y; }); if (r < d) lo = s; else hi = s; }
  return { speed: (lo + hi) / 2, dir: f };
}
export function make(f: T.Vector3, yaw: number, pitch: number, speed: number, spin: number): Launch {
  const c = Math.cos(yaw), s = Math.sin(yaw), x = f.x * c - f.z * s, z = f.x * s + f.z * c; // yaw>0 向右
  return { v: new T.Vector3(x * Math.cos(pitch), Math.sin(pitch), z * Math.cos(pitch)).multiplyScalar(speed), w: new T.Vector3(-z, 0, x).multiplyScalar(spin) };
}
export class Physics {
  world!: RAPIER.World; private q!: RAPIER.EventQueue; private kind = new Map<number, Surface>(); balls: Ball[] = []; net = new Net(); acc = 0; alpha = 0;
  onHit: (s: Surface, speed: number, b: Ball) => void = () => {}; onEnter: (b: Ball) => void = () => {}; onScore: (b: Ball) => void = () => {}; onNet: (b: Ball, n: number) => void = () => {};
  async init() {
    await RAPIER.init(); const w = this.world = new RAPIER.World({ x: 0, y: -G, z: 0 }); w.timestep = STEP; w.numSolverIterations = 6; this.q = new RAPIER.EventQueue(true);
    const fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed()), add = (d: RAPIER.ColliderDesc, k: Surface, e: number, f: number) => { d.setRestitution(e).setFriction(f); this.kind.set(w.createCollider(d, fixed).handle, k); };
    const box = (x: number, y: number, z: number) => RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2);
    add(box(80, 1, 80).setTranslation(0, -.5, 0), 'floor', .83, .62); add(box(BOARD_W, BOARD_H, .05).setTranslation(0, BOARD_Y, BOARD_Z - .025), 'board', .72, .42); add(box(BOARD_W + .09, .09, .1).setTranslation(0, BOARD_Y - BOARD_H / 2 - .04, BOARD_Z - .012), 'pad', .5, .6);
    // 篮筐：64 段首尾相接的胶囊体，近似圆环
    const N = 64, R = RIM_R + RIM_TUBE, hl = R * Math.sin(Math.PI / N); for (let i = 0; i < N; i++) { const a = (i + .5) / N * Math.PI * 2, q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-Math.sin(a), 0, Math.cos(a))); add(RAPIER.ColliderDesc.capsule(hl, RIM_TUBE).setTranslation(Math.cos(a) * R, RIM_Y, Math.sin(a) * R).setRotation(q), 'rim', .62, .38); }
    add(box(.14, .03, .14).setTranslation(0, RIM_Y - .015, BOARD_Z + .07), 'metal', .5, .4);
    const beam = (a: T.Vector3, b: T.Vector3, x: number, y: number) => { const o = new T.Object3D(); o.position.copy(a).add(b).multiplyScalar(.5); o.lookAt(b); add(box(x, y, a.distanceTo(b)).setTranslation(o.position.x, o.position.y, o.position.z).setRotation(o.quaternion), 'metal', .5, .5); };
    beam(new T.Vector3(0, 3.16, BOARD_Z - .06), new T.Vector3(0, 3.12, -1.15), .17, .2); beam(new T.Vector3(0, 3.2, -1.02), new T.Vector3(0, 1.05, -3.35), .24, .3); add(box(1.12, 1.33, 1.52).setTranslation(0, .665, -3.55), 'pad', .45, .7);
    add(box(9, .9, .2).setTranslation(-5.6, .45, -4.6), 'pad', .5, .6); add(box(9, .9, .2).setTranslation(5.6, .45, -4.6), 'pad', .5, .6); add(box(24, 8, .3).setTranslation(0, 4, -6.2), 'pad', .2, .8); for (const s of [-1, 1]) add(box(.3, 8, 34).setTranslation(s * 10.4, 4, 8), 'pad', .3, .8);
    for (let i = 0; i < 6; i++) { const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setTranslation(0, -5 - i, 0).setAngularDamping(.06).setCanSleep(false)); const I = 2 / 3 * BALL_M * BALL_R * BALL_R; b.setAdditionalMassProperties(BALL_M, { x: 0, y: 0, z: 0 }, { x: I, y: I, z: I }, { x: 0, y: 0, z: 0, w: 1 }, false);
      const c = w.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setDensity(0).setRestitution(1).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setFriction(1).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), b); this.kind.set(c.handle, 'ball'); b.setEnabled(false);
      this.balls.push({ body: b, col: c, live: false, age: 0, prev: new T.Vector3(), prevQ: new T.Quaternion(), rim: 0, board: 0, floor: 0, entered: false, scored: false, dead: true, money: false, pts: 0, id: i, minR: 9 }); }
  }
  launch(p: T.Vector3, q: T.Quaternion, L: Launch, pts: number, money: boolean) {
    const b = this.balls.filter(b => !b.live)[0] ?? this.balls.reduce((a, c) => c.age > a.age ? c : a); Object.assign(b, { live: true, age: 0, rim: 0, board: 0, floor: 0, entered: false, scored: false, dead: false, pts, money, minR: 9 });
    b.body.setEnabled(true); b.body.setTranslation(p, true); b.body.setRotation(q, true); b.body.setLinvel(L.v, true); b.body.setAngvel(L.w, true); b.prev.copy(p); b.prevQ.copy(q); return b;
  }
  kill(b: Ball) { b.live = false; b.body.setEnabled(false); b.body.setTranslation({ x: 0, y: -5 - b.id, z: 0 }, false); }
  clear() { this.balls.forEach(b => b.live && this.kill(b)); }
  private f = [0, 0, 0];
  step() {
    const live = this.balls.filter(b => b.live), pre = live.map(b => { const t = b.body.translation(), r = b.body.rotation(), v = b.body.linvel(), w = b.body.angvel(); b.prev.set(t.x, t.y, t.z); b.prevQ.set(r.x, r.y, r.z, r.w); aero(v.x, v.y, v.z, w.x, w.y, w.z, this.f); b.body.resetForces(false); b.body.addForce({ x: this.f[0], y: this.f[1], z: this.f[2] }, true); return v; });
    this.world.step(this.q);
    this.q.drainCollisionEvents((a, c, on) => { if (!on) return; const i = live.findIndex(b => b.col.handle === a || b.col.handle === c); if (i < 0) return; const b = live[i], s = this.kind.get(b.col.handle === a ? c : a)!, v = b.body.linvel(), d = Math.hypot(v.x - pre[i].x, v.y - pre[i].y, v.z - pre[i].z); if (s === 'rim' || s === 'metal') b.rim++; else if (s === 'board') b.board++; else if (s === 'floor') b.floor++; this.onHit(s, d, b); });
    const nb = live.map(b => { const t = b.body.translation(), v = b.body.linvel(); return { x: t.x, y: t.y, z: t.z, vx: v.x, vy: v.y, vz: v.z, ix: 0, iy: 0, iz: 0 } as NetBody; }); this.net.step(nb);
    nb.forEach((n, i) => { const b = live[i]; b.age += STEP; if (n.ix || n.iy || n.iz) { const k = Math.min(1, .22 / Math.hypot(n.ix, n.iy, n.iz)); b.body.applyImpulse({ x: n.ix * k, y: n.iy * k, z: n.iz * k }, true); const w = b.body.angvel(); b.body.setAngvel({ x: w.x * .992, y: w.y * .992, z: w.z * .992 }, true); this.onNet(b, this.net.touch); }
      const r = Math.hypot(n.x, n.z); b.minR = Math.min(b.minR, Math.hypot(n.x, n.y - RIM_Y, n.z)); if (!b.entered && b.prev.y >= RIM_Y && n.y < RIM_Y && r < RIM_R) { b.entered = true; this.onEnter(b); } else if (b.entered && !b.scored) { if (n.y > RIM_Y + .02) b.entered = false; else if (n.y < RIM_Y - .16 && r < .3) { b.scored = true; this.onScore(b); } } });
  }
  advance(dt: number) { this.acc += Math.min(dt, .06); let n = 0; while (this.acc >= STEP) { this.step(); this.acc -= STEP; n++; } this.alpha = this.acc / STEP; return n; }
  /** 渲染插值，避免慢动作时抖动 */
  sample(b: Ball, p: T.Vector3, q: T.Quaternion) { const t = b.body.translation(), r = b.body.rotation(); p.set(t.x, t.y, t.z).lerpVectors(b.prev, p.clone(), this.alpha); q.set(r.x, r.y, r.z, r.w); q.copy(b.prevQ.clone().slerp(q, this.alpha)); }
}
