import * as T from 'three';
import crowdData from './crowd.json';
import { Arena, NO_MIRROR } from './arena'; import { Hoop } from './hoop'; import { Player, type HandPose } from './player'; import { Physics, solve, make, fly, type Ball, type Surface } from './physics';
import { Post } from './post'; import { Sound } from './audio'; import { ballTextures } from './textures'; import { store, type Mode, type View } from './store';
import { BALL_R, RIM_Y, FT_Z, clamp, lerp, smooth, rnd, type Quality } from './constants';
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), TAU = Math.PI * 2, UP = V(0, 1, 0);
interface Spot { x: number; z: number; label: string; pts: number }
const polar = (d: number, deg: number, label: string, pts: number): Spot => ({ x: d * Math.sin(deg * Math.PI / 180), z: d * Math.cos(deg * Math.PI / 180), label, pts });
export const ANG = [-78, -42, 0, 42, 78];
export const RANGES = ['近距离', '罚球', '中距离', '三分'] as const;
/** 四类距离 × 五个方位；罚球固定在罚球线 */
export function spotOf(range: number, pos: number): Spot {
  if (range === 1) return { x: 0, z: FT_Z + .16, label: '罚球', pts: 1 };
  if (range === 0) return polar(2.75, ANG[pos] * .8, '近距离', 2);
  if (range === 2) return polar(5.2, ANG[pos], '中距离', 2);
  return pos === 0 || pos === 4 ? { x: pos ? 7.0 : -7.0, z: .35, label: '底角三分', pts: 3 } : polar(7.5, ANG[pos], pos === 2 ? '弧顶三分' : '侧翼三分', 3);
}
type Phase = 'receive' | 'hold' | 'shoot' | 'follow'; interface Rec { t: number; p: number[]; q: number[]; n: Float32Array }
const T_SHOOT = .46;
export class Game {
  private ren: T.WebGLRenderer; private scene = new T.Scene(); cam = new T.PerspectiveCamera(60, 1, .06, 90); private post: Post; arena!: Arena; hoop!: Hoop; player = new Player(); phys = new Physics(); snd = new Sound();
  private hand!: T.Mesh; private meshes: T.Mesh[] = []; private money!: T.Material; private leather!: T.Material; private g: CanvasRenderingContext2D; private W = 1; private H = 1; private scale = 1; private q: Quality = 'mid'; private blob!: T.Mesh;
  private spot = spotOf(1, 2); private phase: Phase = 'hold'; private t = 0; private crouch = 0; private pull = 0; private c0 = 0; private jump = 0; private jv = 0; private toe = 0; private raise = 0; private clock = 0; private ballL = V(); private ballV = V(); private spin = new T.Quaternion(); private launchArgs: { k: number; yaw: number } | null = null; private main: Ball | null = null; private lastL!: HandPose; private lastR!: HandPose; private relL = V();
  private drag: { id: number | string; x0: number; y0: number; x: number; y: number } | null = null; private keyT = 0; private keyYaw = 0; private keys: Record<string, boolean> = {};
  private camP = V(0, 3, 8); private camL = V(0, 2, 0); private camF = 60; private snap = true; private ts = 1; private cine = 0; private cineT = 0; private side = 1; private follow = V(); private fade = 0; private fadeTo: (() => void) | null = null; private cheer = 0; private wait = 0; private rackI = 0; private ballI = 0; private order: number[][] = []; private orderI = 0; private slowF = 0; private cnt = 0; private recs: Rec[] = []; private recId = -1; private rep: { t: number; i: number } | null = null; private ended = false; private last = 0; private uid = 1; private shake = 0; private resolved = true; private pk: { speed: number; dir: T.Vector3 } | null = null; private missAt = new Set<number>();
  constructor(private gl: HTMLCanvasElement, private ov: HTMLCanvasElement) {
    this.ren = new T.WebGLRenderer({ canvas: gl, antialias: false, powerPreference: 'high-performance', stencil: false }); this.ren.toneMapping = T.ACESFilmicToneMapping; this.ren.toneMappingExposure = 1.02; this.ren.shadowMap.enabled = true; this.ren.shadowMap.type = T.PCFSoftShadowMap; this.ren.info.autoReset = false; this.post = new Post(this.ren); this.g = ov.getContext('2d')!; this.cam.layers.enable(NO_MIRROR); this.scene.background = new T.Color('#08080c'); this.scene.fog = new T.Fog('#0b0b10', 18, 60);
  }
  private tick0 = () => new Promise<void>(r => setTimeout(r, 0));
  async init() {
    const step = async (p: number) => { store.set({ progress: p }); await this.tick0(); };
    await step(.05); await Promise.all([this.phys.init(), document.fonts.load('700 60px "Barlow Condensed"').catch(() => 0), this.player.load('./player.json')]); await step(.35);
    this.arena = new Arena(crowdData as never); this.scene.add(this.arena.group); await step(.6); this.hoop = new Hoop(); this.scene.add(this.hoop.group, this.phys.net.mesh, this.player.group);
    const small = Math.min(screen.width, screen.height) < 600, tx = ballTextures(small ? 1536 : 2048), mk = (o: T.MeshPhysicalMaterialParameters) => new T.MeshPhysicalMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale: 2.2, roughness: .5, clearcoat: .22, clearcoatRoughness: .42, envMapIntensity: 1.1, ...o }); this.leather = mk({}); this.money = mk({ color: '#ffe9a0', emissive: '#2c1400', map: tx.map }); const geo = new T.SphereGeometry(BALL_R, 64, 40);
    const mesh = () => { const m = new T.Mesh(geo, this.leather); m.castShadow = m.receiveShadow = true; m.visible = false; this.scene.add(m); return m; }; this.hand = mesh(); this.hand.visible = true; this.meshes = this.phys.balls.map(mesh);
    const bc = document.createElement('canvas'); bc.width = bc.height = 64; const x = bc.getContext('2d')!, a = x.createRadialGradient(32, 32, 2, 32, 32, 32); a.addColorStop(0, 'rgba(0,0,0,.6)'); a.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = a; x.fillRect(0, 0, 64, 64); this.blob = new T.Mesh(new T.PlaneGeometry(.95, .7), new T.MeshBasicMaterial({ map: new T.CanvasTexture(bc), transparent: true, depthWrite: false })); this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = .004; this.player.group.add(this.blob); await step(.75);
    this.phys.onHit = (s, v, b) => this.hit(s, v, b); this.phys.onEnter = b => { if (!b.rim && !b.board) return; }; this.phys.onScore = b => this.scored(b); this.phys.onNet = (b, n) => { if (!b.entered) this.snd.graze(n); };
    this.place(spotOf(1, 2)); this.phase = 'hold'; this.quality(); this.bindInput(); addEventListener('resize', () => this.size()); this.size(); this.update(1 / 60);
    // 用场馆自身生成环境反射
    this.player.group.visible = this.hand.visible = false; const pm = new T.PMREMGenerator(this.ren); this.scene.environment = pm.fromScene(this.scene, 0, .1, 80, { size: 256, position: V(0, 2.2, 3.5) }).texture; this.scene.environmentIntensity = 1.15; this.player.group.visible = this.hand.visible = true; await step(.9);
    this.draw(); store.set({ screen: 'menu', progress: 1 });
  }
  /* ---------- 画质 ---------- */
  quality() {
    const s = store.settings.quality, mobile = matchMedia('(pointer:coarse)').matches; this.q = s === 'auto' ? (mobile ? 'mid' : 'high') : s; const q = this.q; this.scale = 1; this.arena.setDensity(q === 'high' ? 1 : q === 'mid' ? .72 : .4); this.arena.mirror.on.value = q === 'low' ? 0 : 1; this.post.setup(this.scene, this.cam, q === 'high', q === 'low' ? 2 : 4);
    this.arena.keys.forEach((l, i) => { l.castShadow = i === 0 || (i === 1 && q === 'high'); const n = q === 'low' ? 1024 : 2048; if (l.shadow.mapSize.x !== n) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; } }); this.size();
  }
  size() {
    this.W = innerWidth; this.H = innerHeight; const d = Math.min(devicePixelRatio || 1, this.q === 'high' ? 2 : this.q === 'mid' ? 1.6 : 1.1) * this.scale; this.ren.setPixelRatio(d); this.ren.setSize(this.W, this.H, false); const w = Math.max(2, this.W * d | 0), h = Math.max(2, this.H * d | 0); this.post.size(w, h); const m = this.q === 'high' ? .6 : .42; this.arena.mirror.rt.setSize(w * m | 0, h * m | 0); const o = Math.min(devicePixelRatio || 1, 2); this.ov.width = this.W * o; this.ov.height = this.H * o; this.g.setTransform(o, 0, 0, o, 0, 0); this.cam.aspect = this.W / this.H; this.snap = true;
  }
  /* ---------- 流程 ---------- */
  private place(s: Spot) { this.spot = s; const d = Math.hypot(s.x, s.z); this.player.group.position.set(s.x, 0, s.z); this.player.group.rotation.y = Math.atan2(-s.x, -s.z); this.player.group.updateMatrixWorld(); this.phase = 'receive'; this.t = 0; this.crouch = this.jump = this.jv = this.toe = this.raise = 0; this.snap = true; this.pk = null; store.set({ dist: d, label: s.label }); }
  start(mode: Mode) {
    this.snd.unlock(); this.snd.ui(); this.phys.clear(); this.meshes.forEach(m => m.visible = false); this.ended = false; this.drag = null; this.rep = null; this.cine = 0; this.ts = 1; this.recs = []; this.main = null; this.resolved = true; this.wait = 0; this.missAt.clear(); this.fade = 0; this.fadeTo = null; this.rackI = this.ballI = this.orderI = 0;
    this.order = [[1, 2], [0, 1], [2, 3]]; let l = 2; for (let i = 0; i < 80; i++) { const r = [0, 2, 3, 3, 2, 1][Math.floor(rnd(0, 6))]; let p = Math.floor(rnd(0, 5)); if (p === l) p = (p + 2) % 5; l = p; this.order.push([r, p]); }
    store.set({ screen: 'game', mode, score: 0, shots: 0, makes: 0, streak: 0, best: 0, time: mode === 'play' ? 90 : mode === 'three' ? 70 : 0, rack: mode === 'three' ? Array(25).fill(0) : [], rackAt: 0, toast: null, hint: null, cine: false, replay: false, canReplay: false, paused: false, high: store.highOf(mode), record: false }); this.snd.playing = true; this.hoop.clock('24', false); this.arena.setBoard(mode === 'three' ? 'THREE POINT' : 'STREET', mode === 'three' ? 'CHALLENGE' : 'HOOPS'); this.goSpot(true);
  }
  menu() { this.snd.ui(); this.phys.clear(); this.drag = null; this.rep = null; this.cine = 0; this.snd.playing = this.snd.hype = false; this.place(spotOf(1, 2)); this.phase = 'hold'; this.fade = 0; this.fadeTo = null; this.hoop.clock('24', false); store.set({ screen: 'menu', cine: false, replay: false, canReplay: false, paused: false }); }
  pause(p: boolean) { if (store.hud.screen === 'game') { this.drag = null; store.set({ paused: p }); } }
  private goSpot(now = false) { const h = store.hud, s = h.mode === 'free' ? spotOf(h.range, h.spot) : h.mode === 'three' ? spotOf(3, this.rackI) : spotOf(this.order[this.orderI][0], this.order[this.orderI][1]); if (now) this.place(s); else this.transition(() => this.place(s)); }
  private transition(f: () => void) { this.fadeTo = f; }
  setSpot(range: number, spot: number) { store.set({ range, spot }); this.goSpot(); this.snd.ui(); }
  setArc(a: number) { store.set({ arc: clamp(Math.round(a), 42, 64) }); this.pk = null; }
  setView(v: View) { store.config({ view: v }); this.snap = true; }
  private toast(text: string, sub: string, kind: 'swish' | 'make' | 'miss' | 'info') { store.set({ toast: { id: this.uid++, text, sub, kind } }); }
  private hit(s: Surface, v: number, b: Ball) {
    if (this.rep) return; const S = this.snd; if (s === 'floor') S.floor(v); else if (s === 'rim' || s === 'metal') { S.rim(v); this.hoop.hit(v); if (b === this.main && !b.scored) this.shake = Math.min(.02, v * .003); } else if (s === 'board') S.board(v); else S.pad(v);
    if (s === 'floor' && !b.scored && !this.missAt.has(b.id) && !b.dead) this.missed(b);
  }
  private missed(b: Ball) { b.dead = true; const h = store.hud; if (h.screen !== 'game') return; store.set({ streak: 0 }); const air = !b.rim && !b.board; this.toast(air ? 'AIR BALL' : b.minR < .34 ? 'IN AND OUT' : 'MISS', air ? '三不沾' : b.minR < .34 ? '差一点，弹框而出' : '没进', 'miss'); if (air) this.snd.aww(); if (b === this.main) { this.resolved = true; this.wait = .35; } this.record(b, 0); this.boardStat(); }
  private record(b: Ball, v: number) { const h = store.hud; if (h.mode === 'three' && b.pts >= 100) { const r = h.rack.slice(); r[b.pts - 100] = v ? 2 : 1; store.set({ rack: r }); } }
  private scored(b: Ball) {
    const h = store.hud, clean = !b.rim && !b.board; b.dead = true; this.snd.swish(Math.abs(b.body.linvel().y), clean); if (h.screen !== 'game' || this.rep) return; const streak = h.streak + 1, base = h.mode === 'three' ? (b.money ? 2 : 1) : b.pts, bonus = h.mode === 'play' && streak >= 3 ? 1 : 0, pts = base + bonus;
    store.set({ score: h.score + pts, makes: h.makes + 1, streak, best: Math.max(h.best, streak) }); this.cheer = clamp(.55 + streak * .14 + (base === 3 ? .15 : 0), 0, 1.25); this.snd.roar(this.cheer); if (streak >= 2) this.arena.flash(); this.record(b, 1);
    const p = `+${pts}` + (bonus ? '  连中加分' : ''); clean ? this.toast('SWISH', p, 'swish') : this.toast(b.board ? 'BANK SHOT' : 'BUCKET', p, 'make'); if (b === this.main) { this.resolved = true; this.wait = this.cine ? .1 : .55; } this.boardStat();
  }
  private boardStat() { const h = store.hud; this.arena.setBoard(h.streak >= 3 ? `${h.streak} IN A ROW` : 'SCORE', String(h.score)); }
  private finish() { if (this.ended) return; this.ended = true; const h = store.hud, rec = h.score > h.high; if (rec) store.saveHigh(h.mode, h.score); this.snd.buzzer(); this.snd.playing = this.snd.hype = false; this.cheer = 1.2; store.set({ screen: 'over', record: rec, high: Math.max(h.high, h.score), cine: false }); this.drag = null; }
  /* ---------- 操控 ---------- */
  private need() { return clamp(Math.min(this.H * .2, this.W * .42), 80, 190); }
  private aim() { const d = this.drag!, dx = d.x0 - d.x, dy = d.y - d.y0; return { k: Math.hypot(dx, dy) / this.need(), yaw: dy > 4 ? clamp(Math.atan2(dx, dy), -1.2, 1.2) : 0, dy }; }
  zone() { const a = store.settings.assist, d = Math.hypot(this.spot.x, this.spot.z); return (a === 'high' ? .19 : a === 'std' ? .13 : .075) * (d > 6 ? .85 : 1); }
  /** 手势 → 出手参数。绿色区内误差被压缩，区外按真实比例放大 */
  private resolve(k: number, yaw: number, noise = true) {
    const rel = this.releasePoint(), pitch = store.hud.arc * Math.PI / 180; this.pk ??= solve(rel, pitch, 15); const z = this.zone(), e = k - 1, A = store.settings.assist, in_ = A === 'high' ? .02 : A === 'std' ? .035 : .07; let s = Math.abs(e) < z ? e * in_ : Math.sign(e) * (z * in_ + (Math.abs(e) - z) * .24); s = clamp(s, -.25, .2);
    const dead = A === 'high' ? .17 : A === 'std' ? .11 : .05; let y = Math.abs(yaw) < dead ? yaw * .05 : Math.sign(yaw) * (dead * .05 + (Math.abs(yaw) - dead) * .3); const good = Math.abs(e) < z && Math.abs(yaw) < dead; if (noise) { const n = good ? .0012 : .004; s += rnd(-n, n); y += rnd(-n, n); }
    return { L: make(this.pk.dir, y, pitch, this.pk.speed * (1 + s), noise ? rnd(13.5, 16.5) : 15), rel, good, e };
  }
  private releasePoint() { return this.player.group.localToWorld(this.relL.set(-.1, 2.62, .46).clone()); }
  private bindInput() {
    const o = this.ov, ok = () => store.hud.screen === 'game' && !store.hud.paused && this.phase === 'hold' && !this.cine && !this.rep && !this.fadeTo && !(store.hud.mode !== 'free' && store.hud.time <= 0);
    o.addEventListener('pointerdown', e => { this.snd.unlock(); if (this.rep) { this.endReplay(); return; } if (this.drag || !ok()) return; this.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; try { o.setPointerCapture(e.pointerId); } catch { /* 忽略 */ } });
    o.addEventListener('pointermove', e => { if (this.drag?.id === e.pointerId) { this.drag.x = e.clientX; this.drag.y = e.clientY; } });
    o.addEventListener('pointerup', e => { if (this.drag?.id === e.pointerId) { this.drag.x = e.clientX; this.drag.y = e.clientY; this.release(); } }); o.addEventListener('pointercancel', () => { this.drag = null; }); o.addEventListener('contextmenu', e => e.preventDefault());
    o.addEventListener('wheel', e => { if (store.hud.screen === 'game') { e.preventDefault(); this.setArc(store.hud.arc - Math.sign(e.deltaY)); } }, { passive: false });
    addEventListener('keydown', e => { const t = e.target as HTMLElement; if (store.hud.screen !== 'game' || /BUTTON|INPUT/.test(t.tagName)) return; this.keys[e.key] = true; if (e.key === ' ') { e.preventDefault(); if (!e.repeat && !this.drag && ok()) { this.snd.unlock(); this.keyT = this.keyYaw = 0; this.drag = { id: 'k', x0: this.W / 2, y0: this.H / 2, x: this.W / 2, y: this.H / 2 }; } } if (e.key === 'ArrowUp') this.setArc(store.hud.arc + 1); if (e.key === 'ArrowDown') this.setArc(store.hud.arc - 1); if (e.key === 'c') this.cycleView(); if (e.key === 'Escape') this.pause(!store.hud.paused); if (e.key === 'r') this.replay(); });
    addEventListener('keyup', e => { this.keys[e.key] = false; if (e.key === ' ' && this.drag?.id === 'k') { e.preventDefault(); this.release(); } });
  }
  cycleView() { const v: View[] = ['first', 'third', 'side']; this.setView(v[(v.indexOf(store.settings.view) + 1) % 3]); this.snd.ui(); }
  private release() { const a = this.aim(); this.drag = null; if (a.dy < this.need() * .25) return; this.launchArgs = { k: a.k, yaw: a.yaw }; this.phase = 'shoot'; this.t = 0; this.c0 = this.crouch; this.ballL0.copy(this.ballL); store.set({ shots: store.hud.shots + 1, canReplay: false }); }
  private ballL0 = V(); private spin0 = new T.Quaternion().setFromEuler(new T.Euler(.25, 2.35, 0));
  /* ---------- 球员动画 ---------- */
  private holdPoint(o: T.Vector3) { const first = store.settings.view === 'first' && store.hud.screen === 'game', c = this.crouch; return first ? o.set(-.03, 1.535 - c * .1 + (this.W > this.H ? .1 : 0), .72 - c * .04) : o.set(-.07, 1.42 - c * .16, .45 - c * .03); }
  private animate(dt: number) {
    const P = this.player, bob = Math.sin(this.clock * 1.8) * .006; this.t += dt; let kr = 0, kl = 0; const want = this.drag ? clamp(this.aim().k, 0, 1.4) / 1.4 : .12; const H = V(); this.pull = lerp(this.pull, want, 1 - Math.exp(-dt * 14));
    if (this.phase === 'hold' || this.phase === 'receive') { this.crouch = lerp(this.crouch, this.pull, 1 - Math.exp(-dt * 14)); this.toe = lerp(this.toe, 0, 1 - Math.exp(-dt * 10)); this.raise = lerp(this.raise, 0, 1 - Math.exp(-dt * 9)); this.holdPoint(H); H.y += bob; }
    if (this.phase === 'receive') { const u = clamp((this.t - .12) / .42, 0, 1), from = V(1.5, .85, 2.6); this.ballL.lerpVectors(from, H, u); this.ballL.y += Math.sin(u * Math.PI) * .32; this.hand.visible = this.t > .12 && !(this.ended); this.spin.premultiply(new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -dt * 9 * (1 - u))); if (u >= 1) { this.phase = 'hold'; this.snd.catchBall(); } }
    else if (this.phase === 'hold') { this.spin.slerp(this.spin0, 1 - Math.exp(-dt * 9)); this.ballL.lerp(H, 1 - Math.exp(-dt * 22)); this.hand.visible = true; }
    else if (this.phase === 'shoot') {
      const u = clamp(this.t / T_SHOOT, 0, 1), e = Math.pow(u, 1.75), S = V(-.2, 1.98, .5), E = this.relL.set(-.1, 2.62, .46), a = this.ballL0; this.crouch = this.c0 * (1 - smooth(u * 1.25)); this.toe = smooth((u - .45) / .5); this.raise = smooth(u * 1.1); if (u > .72) { this.jump = (u - .72) / .28 * .12; }
      const i = 1 - e; this.ballL.set(i * i * a.x + 2 * i * e * S.x + e * e * E.x, i * i * a.y + 2 * i * e * S.y + e * e * E.y, i * i * a.z + 2 * i * e * S.z + e * e * E.z); if (u >= 1) this.fire(); }
    else { // 跟随动作
      this.jv -= 9.81 * dt; this.jump = Math.max(0, this.jump + this.jv * dt); if (this.jump <= 0) this.jv = 0; this.toe = lerp(this.toe, this.jump > 0 ? 1 : 0, 1 - Math.exp(-dt * 9)); if (this.t > .1 && this.jump <= 0) this.crouch = lerp(this.crouch, .16, 1 - Math.exp(-dt * 7)); this.hand.visible = false; if (this.t > .62) this.raise = lerp(this.raise, 0, 1 - Math.exp(-dt * 5)); }
    const y = V(0, 1, 0), rb = this.ballL, up = smooth(this.raise); let R = P.grip(rb, V(-.38 + up * .3, -.62 + up * .05, -.62 - up * .1), V(-.1, 1, .25)), L = P.grip(rb, V(.93, -.15 - up * .1, -.3), V(-.05, 1, .3)); const fp = store.settings.view === 'first' && store.hud.screen === 'game'; if (fp && this.phase === 'shoot') L = Player.mix(L, { wrist: V(.44, 1.62, .5), f: V(-.05, .8, .6), n: V(-1, 0, .1), curl: .3 }, clamp((this.t / T_SHOOT - .3) / .4, 0, 1));
    const j = this.jump, fr: HandPose = { wrist: V(-.17, 2.2 + j, .42), f: V(.05, -.42, .9), n: V(0, -.9, -.42), curl: .5 }, fl: HandPose = { wrist: fp ? V(.44, 1.6 + j, .5) : V(.2, 2.02 + j, .4), f: V(-.05, .95, .3), n: V(-1, -.05, .1), curl: .25 }, dr: HandPose = { wrist: V(-.33, 1.24, .4), f: V(.1, .25, 1), n: V(.75, .5, 0), curl: .5 }, dl: HandPose = { wrist: V(.33, 1.24, .4), f: V(-.1, .25, 1), n: V(-.75, .5, 0), curl: .5 };
    if (this.phase === 'follow') { kr = clamp(this.t / .16, 0, 1); kl = clamp(this.t / .22, 0, 1); R = Player.mix(this.lastR, fr, kr); L = Player.mix(this.lastL, fl, kl); if (this.t > .62) { const m = (this.t - .62) / .45; R = Player.mix(fr, dr, m); L = Player.mix(fl, dl, m); } }
    else { if (this.phase === 'receive') { const u = clamp((this.t - .2) / .34, 0, 1); R = Player.mix(dr, P.grip(H, V(-.38, -.62, -.62), V(-.1, 1, .25)), u); L = Player.mix(dl, P.grip(H, V(.93, -.15, -.3), V(-.05, 1, .3)), u); } this.lastR = R; this.lastL = L; } void y;
    const d = Math.hypot(this.spot.x, this.spot.z); P.pose(this.crouch, this.jump, this.toe, Math.atan2(RIM_Y - 1.9, d) * .8, R, L, this.raise);
    P.group.updateMatrixWorld(); if (this.hand.visible) { const w = P.group.localToWorld(this.ballL.clone()); this.ballV.copy(w); this.hand.position.copy(w); this.hand.quaternion.copy(P.group.quaternion).multiply(this.spin); }
    (this.blob.material as T.MeshBasicMaterial).opacity = 1 - this.jump * 2;
  }
  private fire() {
    const a = this.launchArgs!, { L, rel, good, e } = this.resolve(a.k, a.yaw), h = store.hud, money = h.mode === 'three' && this.ballI === 4; this.main = this.phys.launch(rel, this.hand.quaternion.clone(), L, h.mode === 'three' ? 100 + this.rackI * 5 + this.ballI : this.spot.pts, money); const m = this.meshes[this.main.id]; m.material = money ? this.money : this.leather; m.visible = true; this.hand.visible = false; this.phase = 'follow'; this.t = 0; this.jv = 1.0; this.snd.release(); this.resolved = false; this.side = this.spot.x > .5 ? -1 : 1; this.recs = []; this.recId = this.main.id;
    store.set({ hint: { id: this.uid++, good, text: good ? '完美出手' : Math.abs(e) < this.zone() ? '方向偏了' : e < 0 ? '力度偏小' : '力度偏大' } }); this.missAt.delete(this.main.id);
    if (h.mode === 'three') { this.ballI++; this.wait = .4; if (this.ballI > 4) { this.ballI = 0; this.rackI++; } }
  }
  private flow(dt: number) {
    const h = store.hud; if (h.screen !== 'game' || this.ended) return;
    if (h.mode !== 'free') { const t0 = Math.ceil(h.time), t = Math.max(0, h.time - dt); store.hud.time = t; if (Math.ceil(t) !== t0) { store.set({ time: t - 1e-9 }); if (t <= 5) this.snd.tick(); } this.snd.hype = t < 15 || h.streak >= 3; if (t <= 0 && this.phase !== 'shoot') { this.drag = null; if (this.resolved || !this.main || this.main.age > 4) { if (!this.cine) this.finish(); } return; } this.hoop.clock(String(Math.ceil(t)), t <= 0); } else this.snd.hype = h.streak >= 3;
    if (this.main && !this.resolved && this.main.age > 4.5) { this.missed(this.main); }
    if (this.phase === 'follow' && !this.cine && !this.rep && !this.fadeTo) { this.wait -= dt; if (h.mode === 'three') { if (this.wait <= 0) { if (this.rackI > 4) { if (this.resolved) this.finish(); } else if (this.ballI === 0) { if (this.t > .75) this.transition(() => { store.set({ rackAt: this.rackI }); this.goSpot(true); }); } else { this.phase = 'receive'; this.t = 0; } } }
      else if (this.resolved && this.wait <= 0 && this.t > .8) { if (h.mode === 'play') { this.orderI++; this.goSpot(); } else { this.phase = 'receive'; this.t = 0; } store.set({ canReplay: this.recs.length > 20 }); } }
  }
  /* ---------- 回放 ---------- */
  replay() { if (this.recs.length < 20 || this.rep || this.phase === 'shoot' || this.cine || this.drag) return; this.rep = { t: this.recs[0].t, i: 0 }; this.snap = true; store.set({ replay: true, canReplay: false }); }
  private endReplay() { this.rep = null; this.snap = true; this.phys.net.draw(); store.set({ replay: false, canReplay: true }); }
  private runReplay(dt: number) { const r = this.rep!, R = this.recs, near = R[r.i], p = V(...near.p as [number, number, number]), slow = p.length() && Math.hypot(p.x, p.y - RIM_Y, p.z) < .75 ? .16 : .75; r.t += dt * slow; while (r.i < R.length - 2 && R[r.i + 1].t < r.t) r.i++; if (r.i >= R.length - 2) { this.endReplay(); return; } const a = R[r.i], b = R[r.i + 1], u = clamp((r.t - a.t) / (b.t - a.t || 1), 0, 1), m = this.meshes[this.recId]; m.visible = true; m.position.fromArray(a.p).lerp(V(...b.p as [number, number, number]), u); m.quaternion.fromArray(a.q).slerp(new T.Quaternion().fromArray(b.q), u); this.phys.net.draw(a.n); this.follow.copy(m.position); }
  /* ---------- 镜头 ---------- */
  private camera(dt: number, real: number) {
    const s = store.hud.screen, port = this.W < this.H, sp = this.player.group.position, view = store.settings.view, b = this.main; const P = V(), L = V(); let F = 60, k = 9, hide = 0; const d = Math.hypot(sp.x, sp.z), rimA = Math.atan2(RIM_Y - 1.86, d);
    const fly_ = b && b.live && !this.resolved && b.age < 2.4, fw = fly_ ? smooth(b.age * 2) : 0; if (fly_) { const t = b.body.translation(); this.follow.set(t.x, t.y, t.z); }
    if (s === 'menu' || s === 'loading') { const a = Math.sin(this.clock * .11) * .3; P.set(1.75 + a, 1.5, port ? 7.9 : 7.3); L.set(port ? .02 : -1.5, port ? .35 : 1.75, 1.6); F = port ? 58 : 44; k = 3; }
    else if (s === 'over') { const a = this.clock * .12; P.set(Math.sin(a) * 4.2, 2.3, 3.4 + Math.cos(a) * 1.6); L.set(0, 2.5, 0); F = port ? 66 : 48; k = 2; }
    else if (this.rep) { const t = smooth((this.rep.t - this.recs[0].t) / .9); P.set(this.side * lerp(3.4, 1.75, t), lerp(2.2, 3.28, t), lerp(3.2, .95, t)); L.lerpVectors(this.follow, V(0, 2.95, 0), t * .75); F = port ? 58 : 40; k = 8; }
    else if (this.cine || view === 'side') { const c = this.cineT * .1; if (this.cine) { P.set(this.side * (1.55 - c * .5), 3.34 - c * .3, .95 + c * .4); L.set(0, 2.9, 0).lerp(this.follow, .22); F = port ? 56 : 38; } else { const m = this.spot.x > .5 ? 1 : -1; if (port) { P.copy(this.player.group.localToWorld(V(m * 1.45, 1.7, -3.7))); L.copy(sp).multiplyScalar(.5).setY(1.35).lerp(this.follow, fw * .15); F = 62; } else { const f = V(sp.x, 0, sp.z).divideScalar(d); P.copy(sp).multiplyScalar(.55).add(V(-f.z, 0, f.x).multiplyScalar(m * (d * .62 + 2.4))).setY(1.9); P.x = clamp(P.x, -9.4, 9.4); P.z = Math.max(P.z, -3.6); L.copy(sp).multiplyScalar(.5).setY(1.95).lerp(this.follow, fw * .15); F = 50; } k = 5; } }
    else if (view === 'first') { P.copy(this.player.group.localToWorld(this.player.eye.clone())); P.y -= .01; const pitch = rimA - (port ? 19 : 13) * Math.PI / 180, f = V(-sp.x, 0, -sp.z).normalize(); P.addScaledVector(f, -.17); L.copy(P).addScaledVector(f, Math.cos(pitch) * 5).add(V(0, Math.sin(pitch) * 5, 0)); if (fly_ || (this.phase === 'follow' && b)) L.lerp(P.clone().add(this.follow.clone().sub(P).setLength(5)), .34 * (this.resolved ? 0 : fw)); F = port ? 70 : 56; k = 16; hide = 1; }
    else { P.copy(this.player.group.localToWorld(V(port ? -.5 : -.95, 2.25, port ? -3 : -2.7))); L.set(0, port ? 1.55 : 1.9, 0).lerp(this.follow, fw * .22); F = port ? 58 : 46; k = 8; }
    this.player.hideHead.value = hide; if (this.snap) { this.camP.copy(P); this.camL.copy(L); this.camF = F; this.snap = false; } const e = 1 - Math.exp(-real * k); this.camP.lerp(P, hide ? 1 : e); this.camL.lerp(L, 1 - Math.exp(-real * (hide ? 10 : k))); this.camF = lerp(this.camF, F, e); void dt;
    this.shake *= Math.exp(-real * 9); this.cam.position.copy(this.camP).add(V(Math.sin(this.clock * 61) * this.shake, Math.cos(this.clock * 53) * this.shake, 0)); this.cam.fov = this.camF; this.cam.lookAt(this.camL); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  private cinematic(real: number) {
    const b = this.main, h = store.hud; if (this.cine) { this.cineT += real; const t = b!.body.translation(); this.follow.set(t.x, t.y, t.z); if (t.y < 2.15 || this.cineT > 3.2 || !b!.live || (!b!.entered && t.y < RIM_Y - .1)) { this.cine = 0; this.snap = true; store.set({ cine: false }); } }
    else if (b && b.live && !b.entered && !b.scored && h.screen === 'game' && store.settings.slow && !this.rep && !this.fadeTo && this.phase === 'follow' && (h.mode !== 'three' || b.money)) { const t = b.body.translation(), v = b.body.linvel(); if (v.y < 0 && t.y < RIM_Y + .62 && t.y > RIM_Y + .02) { const q = (-v.y - Math.sqrt(Math.max(0, v.y * v.y + 19.62 * (t.y - RIM_Y)))) / -9.81, T1 = Math.abs(q), r = Math.hypot(t.x + v.x * T1, t.z + v.z * T1); if (r < .165) { this.cine = 1; this.cineT = 0; this.snap = true; store.set({ cine: true }); } } }
    this.ts = this.cine ? lerp(this.ts, .15, 1 - Math.exp(-real * 14)) : lerp(this.ts, 1, 1 - Math.exp(-real * 12));
  }
  /* ---------- 主循环 ---------- */
  update(real: number) {
    if (store.hud.paused) return; const dt = real * (this.rep ? 0 : this.ts); this.clock += real;
    if (this.fadeTo) { this.fade += real / .14; if (this.fade >= 1) { this.fade = 1; const f = this.fadeTo; this.fadeTo = null; f(); } } else this.fade = Math.max(0, this.fade - real / .2);
    if (this.drag?.id === 'k') { this.keyT += real; this.keyYaw += ((this.keys.ArrowRight ? 1 : 0) - (this.keys.ArrowLeft ? 1 : 0)) * real * .5; const k = this.need() * 1.5 * (1 - Math.abs(1 - (this.keyT * .75) % 2)); this.drag.x = this.drag.x0 - Math.sin(this.keyYaw) * k; this.drag.y = this.drag.y0 + Math.cos(this.keyYaw) * k; }
    if (this.rep) this.runReplay(real); else {
      this.cinematic(real); this.phys.advance(dt); this.animate(dt); this.flow(dt); const M = this.main;
      this.phys.balls.forEach((b, i) => { const m = this.meshes[i]; m.visible = b.live; if (!b.live) return; this.phys.sample(b, m.position, m.quaternion); if (b.age > (store.hud.mode === 'three' ? 3.4 : 7)) this.phys.kill(b); }); if (M?.live && this.recs.length < 420 && M.id === this.recId && !(M.scored && M.body.translation().y < .3) && M.age < 4) { const m = this.meshes[M.id]; this.recs.push({ t: M.age, p: m.position.toArray(), q: m.quaternion.toArray() as number[], n: this.phys.net.p.slice() }); } this.phys.net.draw();
      if (M?.live && M.floor === 0) { const v = M.body.linvel(), w = M.body.angvel(); this.snd.flight(Math.hypot(v.x, v.y, v.z) * (this.cine ? .6 : 1), Math.hypot(w.x, w.y, w.z)); } else this.snd.flight(0, 0);
    }
    this.hoop.update(dt || real * .2); this.cheer = Math.max(0, this.cheer - real * .42); this.arena.cheer.value = lerp(this.arena.cheer.value, Math.min(1, this.cheer), 1 - Math.exp(-real * 5)); this.arena.update(real); this.snd.ambience(this.arena.cheer.value, store.hud.screen === 'game' || store.hud.screen === 'over'); this.camera(dt, real);
  }
  draw() {
    this.ren.info.reset(); if (this.arena.mirror.on.value) this.arena.mirror.render(this.ren, this.scene, this.cam, [this.arena.floor]); const u = this.post.out.uniforms; u.fade.value = smooth(this.fade); u.bars.value = lerp(u.bars.value, this.cine || this.rep ? 1 : 0, .2); this.post.render(this.scene, this.cam, this.clock); this.overlay();
  }
  private project(p: T.Vector3) { const v = p.clone().project(this.cam); return [(v.x * .5 + .5) * this.W, (.5 - v.y * .5) * this.H, v.z] as const; }
  private overlay() {
    const g = this.g; g.clearRect(0, 0, this.W, this.H); if (!this.drag || this.phase !== 'hold') return; const a = this.aim(); if (a.dy < 6) return; const z = this.zone(), { L, rel, good } = this.resolve(a.k, a.yaw, false), col = good ? '#6dff93' : '#fff', A = store.settings.assist;
    if (A !== 'real' && a.dy > this.need() * .25) { const pts: T.Vector3[] = []; let n = 0; fly(rel, L.v, L.w, (x, y, zz, vy) => { if (n++ % 9 === 0) pts.push(V(x, y, zz)); return vy < 0 && y < RIM_Y; }); const m = Math.floor(pts.length * (A === 'high' ? 1 : .62)); g.fillStyle = col; const first = store.settings.view === 'first'; for (let i = first ? Math.floor(pts.length * .5) : 1; i < (first ? pts.length : m); i++) { const [x, y, d] = this.project(pts[i]); if (d > 1) continue; g.globalAlpha = .9 * (1 - i / m * .75); g.beginPath(); g.arc(x, y, clamp(30 / this.cam.position.distanceTo(pts[i]) / 2.4, 1.4, 4.5), 0, TAU); g.fill(); } g.globalAlpha = 1; }
    const [bx, by] = this.project(this.hand.position), [tx, ty] = this.project(this.hand.position.clone().add(V(0, BALL_R, 0))), r = clamp(Math.hypot(tx - bx, ty - by), 26, this.W * .33) + 16, cx = Math.min(bx, this.W - r - 14), cy = Math.min(by, this.H - r * .8), ang = (k: number) => 1 - clamp(k, 0, 1.5) / 1.5 * 2; g.lineCap = 'round'; const arc = (k0: number, k1: number, w: number, c: string) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(cx, cy, r, ang(k0), ang(k1), true); g.stroke(); };
    arc(0, 1.5, 13, 'rgba(8,8,11,.72)'); g.lineCap = 'butt'; arc(1 - z, 1 + z, 9, '#1c9a45'); g.lineCap = 'round'; arc(0, Math.max(.02, a.k), 5, col);
  }
  loop = (now: number) => {
    const raw = (now - this.last) / 1000 || 0; this.last = now; this.update(Math.min(raw, .05)); this.draw();
    if (raw < .25 && store.hud.screen !== 'loading') { this.slowF += raw; if (++this.cnt >= 45) { const f = this.slowF / this.cnt; if (f > .0225 && this.scale > .55) { this.scale = Math.max(.55, this.scale * .86); this.size(); } else if (f > .024 && store.settings.quality === 'auto' && this.q !== 'low') { const n: Quality = this.q === 'high' ? 'mid' : 'low'; this.forceQ(n); } this.slowF = this.cnt = 0; } }
    requestAnimationFrame(this.loop);
  };
  private forceQ(q: Quality) { const s = store.settings; store.settings = { ...s, quality: q }; this.quality(); store.settings = s; }
  /** 供自动化测试读取 */
  state() { return store.hud; }
  run() { requestAnimationFrame(this.loop); }
}
