import * as T from 'three';
import { RIM_Y, RIM_R, BALL_R, BALL_M, STEP } from './constants';
export interface NetBody { x: number; y: number; z: number; vx: number; vy: number; vz: number; ix: number; iy: number; iz: number }
/** 质点-约束篮网，与刚体球双向作用：球推开网线，网线的反作用冲量加回球上 */
const NC = 12, NR = 9, LEN = .45, NODE_M = .0021;
export class Net {
  n = NC * NR; p = new Float32Array(this.n * 3); q = new Float32Array(this.n * 3); rest = new Float32Array(this.n * 3); links: [number, number, number][] = []; mesh: T.InstancedMesh; touch = 0;
  constructor() {
    for (let k = 0; k < NR; k++) for (let c = 0; c < NC; c++) { const a = (c + (k % 2) / 2) / NC * Math.PI * 2, f = k / (NR - 1), r = RIM_R * (1.02 - .47 * Math.pow(f, .62)), i = (k * NC + c) * 3; this.rest.set([r * Math.cos(a), RIM_Y - .026 - f * LEN, r * Math.sin(a)], i);
      if (k < NR - 1) { const s = k % 2 ? 1 : -1, j = (k + 1) * NC; this.links.push([k * NC + c, j + c, 0], [k * NC + c, j + (c + s + NC) % NC, 0]); } }
    for (let c = 0; c < NC; c++) this.links.push([(NR - 1) * NC + c, (NR - 1) * NC + (c + 1) % NC, 0]);
    this.p.set(this.rest); this.q.set(this.rest); this.links.forEach(l => { const a = l[0] * 3, b = l[1] * 3; l[2] = Math.hypot(this.p[a] - this.p[b], this.p[a + 1] - this.p[b + 1], this.p[a + 2] - this.p[b + 2]) * 1.015; });
    const g = new T.CylinderGeometry(.0036, .0036, 1, 6, 1); this.mesh = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: '#eceae4', roughness: .92 }), this.links.length + this.n); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; for (let i = 0; i < 200; i++) this.step([]); this.draw();
  }
  step(balls: NetBody[]) {
    const { p, q, rest } = this, h2 = STEP * STEP; this.touch = 0;
    for (let i = NC; i < this.n; i++) { const o = i * 3; for (let k = 0; k < 3; k++) { const v = (p[o + k] - q[o + k]) * .9865; q[o + k] = p[o + k]; p[o + k] += v + (rest[o + k] - p[o + k]) * .0011 - (k === 1 ? 9.81 * h2 : 0); } }
    const near = balls.filter(b => b.y < RIM_Y + BALL_R && b.y > RIM_Y - LEN - BALL_R - .25 && Math.hypot(b.x, b.z) < .6);
    // 网兜张力：球在网内偏离轴线时，被绷紧的网线拉回；同时有纵向摩擦
    for (const b of near) { const r = Math.hypot(b.x, b.z), f = (RIM_Y - .03 - b.y) / LEN; if (f < 0 || f > 1.12 || r > .36) continue; const lim = Math.max(.012, RIM_R * (1.02 - .47 * Math.pow(Math.min(1, f), .62)) + .035 - BALL_R), ux = b.x / (r || 1), uz = b.z / (r || 1), vr = b.vx * ux + b.vz * uz; if (r > lim) { const F = Math.max(0, 480 * (r - lim) + 17 * vr) * STEP; b.ix -= ux * F; b.iz -= uz * F; } if (f > .12) b.iy -= Math.min(0, b.vy) * 2.1 * STEP; }
    for (let it = 0; it < 5; it++) {
      for (const [a, b, d] of this.links) { const i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.hypot(x, y, z) || 1e-6; if (l < d && a >= NC) { if (l > d * .55) continue; } const pin = a < NC, k = (l - d) / l * (pin ? 1 : .5); if (!pin) { p[i] += x * k; p[i + 1] += y * k; p[i + 2] += z * k; } p[j] -= x * k; p[j + 1] -= y * k; p[j + 2] -= z * k; }
      for (const b of near) for (let i = NC; i < this.n; i++) { const o = i * 3, x = p[o] - b.x, y = p[o + 1] - b.y, z = p[o + 2] - b.z, l = Math.hypot(x, y, z) || 1e-6, R = BALL_R + .005;
        if (l < R) { const k = (R - l) / l, dx = x * k, dy = y * k, dz = z * k; p[o] += dx; p[o + 1] += dy; p[o + 2] += dz; this.touch++; const s = NODE_M / STEP * .55; b.ix -= dx * s * 7; b.iy -= dy * s; b.iz -= dz * s * 7;
          // 网线摩擦：把球的下落速度带一点给网
          q[o] += (p[o] - q[o] - b.vx * STEP) * .05; q[o + 1] += (p[o + 1] - q[o + 1] - b.vy * STEP) * .05; q[o + 2] += (p[o + 2] - q[o + 2] - b.vz * STEP) * .05; b.iy -= Math.min(0, b.vy) * BALL_M * .00042; } }
    }
  }
  private M = new T.Matrix4(); private Q = new T.Quaternion(); private A = new T.Vector3(); private B = new T.Vector3(); private U = new T.Vector3(0, 1, 0); private S = new T.Vector3(1, 1, 1);
  draw(p: Float32Array = this.p) { const { A, B, S, Q, M } = this; let i = 0; for (const [a, b] of this.links) { A.fromArray(p, a * 3); B.fromArray(p, b * 3); const d = B.clone().sub(A); S.set(1, d.length(), 1); Q.setFromUnitVectors(this.U, d.normalize()); this.mesh.setMatrixAt(i++, M.compose(A.add(B).multiplyScalar(.5), Q, S)); }
    Q.identity(); for (let k = 0; k < this.n; k++) { A.fromArray(p, k * 3); S.set(1.7, .013, 1.7); this.mesh.setMatrixAt(i++, M.compose(A, Q, S)); } this.mesh.instanceMatrix.needsUpdate = true; }
}
