const rand = Math.random;
/** 全部声音由 Web Audio 实时合成，由物理事件触发 */
export class Sound {
  ac: AudioContext | null = null; sfx!: GainNode; mus!: GainNode; private noise!: AudioBuffer; private crowd!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private wet!: GainNode; private next = 0; private st = 0; vS = .9; vM = .45; hype = false; playing = false; private lastNet = 0;
  unlock() { try { if (!this.ac) { this.ac = new AudioContext(); this.wire(this.ac); this.next = this.ac.currentTime + .1; setInterval(() => this.seq(), 60); document.addEventListener('visibilitychange', () => document.hidden ? this.ac!.suspend() : this.ac!.resume()); } if (this.ac.state !== 'running') void this.ac.resume(); } catch { /* 没有声音也能玩 */ } }
  wire(a: BaseAudioContext) {
    this.ac = a as AudioContext; const n = this.noise = a.createBuffer(1, a.sampleRate * 3, a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
    const c = a.createDynamicsCompressor(); c.threshold.value = -15; c.ratio.value = 5; const m = a.createGain(); m.gain.value = .75; c.connect(m).connect(a.destination);
    // 球馆混响：早期反射 + 2.4 秒衰减尾音
    const L = a.sampleRate * 2.4 | 0, ir = a.createBuffer(2, L, a.sampleRate); for (let k = 0; k < 2; k++) { const x = ir.getChannelData(k); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L, w = rand() * 2 - 1; lp += (w - lp) * (1 - t * .85); x[i] = lp * Math.pow(1 - t, 3.6) * .8; } for (const e of [.023, .031, .047, .061, .083]) x[(e + k * .004) * a.sampleRate | 0] += .7 * (rand() < .5 ? -1 : 1); }
    const cv = a.createConvolver(); cv.buffer = ir; this.wet = a.createGain(); this.wet.gain.value = .3; this.wet.connect(cv).connect(c); this.sfx = a.createGain(); this.sfx.gain.value = this.vS; this.sfx.connect(c); this.sfx.connect(this.wet); this.mus = a.createGain(); this.mus.gain.value = this.vM; this.mus.connect(c);
    const loop = (f: number, q: number) => { const s = a.createBufferSource(), b = a.createBiquadFilter(), g = a.createGain(); s.buffer = n; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.sfx); s.start(); return [g, b] as const; };
    [this.crowd] = loop(620, .5); [this.wind, this.windF] = loop(900, 1.1);
  }
  volumes(s: number, m: number) { this.vS = s; this.vM = m; if (this.ac) { this.sfx.gain.setTargetAtTime(s, this.ac.currentTime, .05); this.mus.gain.setTargetAtTime(m, this.ac.currentTime, .05); } }
  private t0() { return this.ac!.currentTime; }
  private mode(f: number, d: number, v: number, type: OscillatorType = 'sine', to = f, t = this.t0(), out: AudioNode = this.sfx) { const o = this.ac!.createOscillator(), g = this.ac!.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0004, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d + .02); }
  private hiss(type: BiquadFilterType, f: number, d: number, v: number, q = .7, to = f, att = .002, t = this.t0(), out: AudioNode = this.sfx) { const s = this.ac!.createBufferSource(), b = this.ac!.createBiquadFilter(), g = this.ac!.createGain(); s.buffer = this.noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to !== f) b.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(b).connect(g).connect(out); s.start(t, rand() * 2); s.stop(t + d + .02); }
  /** 木地板：低频空腔 + 球体橡胶共鸣 + 表面拍击 */
  floor(v: number) { if (!this.ac || v < .35) return; const k = Math.min(1, v / 9), r = .96 + rand() * .08; this.mode(118 * r, .16, .75 * k, 'sine', 62); this.mode(240 * r, .07, .32 * k, 'sine', 190); this.mode(505 * r, .045, .16 * k); this.hiss('lowpass', 1500 + 2600 * k, .035, .5 * k); this.hiss('bandpass', 330, .12, .16 * k, 2); }
  /** 篮筐：非谐波金属模态，力度越大高频越多 */
  rim(v: number) { if (!this.ac || v < .25) return; const k = Math.min(1, v / 6), r = .985 + rand() * .03; [[312, .5, .3], [487, .42, .34], [834, .34, .26], [1290, .26, .2], [1975, .2, .14], [2870, .12, .09]].forEach(([f, d, a], i) => this.mode(f * r, d * (.5 + k * .8), a * k * (i > 2 ? k : 1) * .8)); this.mode(150, .1, .4 * k, 'sine', 85); this.hiss('bandpass', 2600, .03, .3 * k, .8); }
  board(v: number) { if (!this.ac || v < .3) return; const k = Math.min(1, v / 7), r = .97 + rand() * .06; this.mode(172 * r, .2, .6 * k, 'sine', 128); this.mode(388 * r, .13, .25 * k); this.mode(910 * r, .06, .12 * k); this.hiss('lowpass', 1200, .05, .45 * k); }
  pad(v: number) { if (this.ac && v > .4) { this.mode(95, .1, Math.min(.4, v * .06), 'sine', 60); this.hiss('lowpass', 500, .07, Math.min(.3, v * .05)); } }
  swish(v: number, clean: boolean) { if (!this.ac) return; const k = Math.min(1, .45 + v / 10) * (clean ? 1 : .6); this.hiss('bandpass', 5200, .17, .75 * k, .6, 2100, .018); this.hiss('highpass', 3600, .3, .28 * k, .5, 1800, .05, this.t0() + .035); this.hiss('bandpass', 850, .13, .25 * k, 1.2, 420, .02, this.t0() + .03); }
  graze(n: number) { if (!this.ac || this.t0() - this.lastNet < .07) return; this.lastNet = this.t0(); this.hiss('bandpass', 3000 + rand() * 1500, .06, Math.min(.12, n * .006), .8); }
  release() { if (this.ac) { this.hiss('bandpass', 1500, .13, .16, .7, 2600, .03); this.mode(420, .03, .05); } }
  catchBall() { if (this.ac) { this.mode(180, .06, .22, 'sine', 110); this.hiss('lowpass', 1600, .04, .25); } }
  flight(speed: number, spin: number) { if (!this.ac) return; const t = this.t0(); this.wind.gain.setTargetAtTime(speed > 1 ? Math.min(.05, speed * speed * .0005) * (1 + .3 * Math.sin(t * spin)) : 0, t, .03); this.windF.frequency.setTargetAtTime(500 + speed * 90, t, .05); }
  ambience(c: number, on: boolean) { if (this.ac) this.crowd.gain.setTargetAtTime(on ? .035 + c * .2 : .018, this.t0(), .15); }
  roar(v: number) { if (!this.ac) return; this.hiss('bandpass', 760, 1.5, .16 * v, .5, 560, .14); this.hiss('bandpass', 1500, .9, .06 * v, .8, 1100, .1); }
  aww() { if (this.ac) this.hiss('bandpass', 520, .9, .07, 1.2, 330, .15); }
  buzzer() { if (this.ac) for (const f of [233, 294, 349]) this.mode(f, 1.1, .13, 'sawtooth', f * .99); }
  tick() { if (this.ac) this.mode(980, .06, .08, 'square'); }
  ui() { if (this.ac) { this.mode(620, .05, .1, 'triangle', 880); } }
  /* 原创嘻哈节拍，92 BPM A 小调 8 小节 */
  private seq() { const a = this.ac; if (!a || a.state !== 'running') return; const s = 60 / 92 / 4; if (this.next < a.currentTime - .2) this.next = a.currentTime + .05; while (this.next < a.currentTime + .22) { if (this.vM > .01) this.note(this.next, this.st); this.st++; this.next += s; } }
  note(t: number, n: number) {
    const s = n % 16, bar = (n >> 4) % 8, c = bar % 4, S = 60 / 92 / 4, o = this.mus, hz = (m: number) => 440 * 2 ** ((m - 69) / 12); t += s % 2 ? S * .16 : 0;
    const KP = ['x......x..x.....', 'x..x...x..x.....'], BP = ['x..x..x...x...x.', 'x.....xx..x..x..'], CH = [[57, 60, 64, 67], [53, 57, 60, 64], [50, 57, 60, 65], [52, 56, 59, 62]], BS = [33, 29, 38, 28];
    if (KP[bar % 2][s] === 'x') { this.mode(150, .3, .9, 'sine', 42, t, o); this.hiss('lowpass', 3000, .015, .25, .7, 3000, .001, t, o); }
    if (s === 4 || s === 12 || (bar === 7 && s > 12)) { this.hiss('bandpass', 1900, .19, .7, .7, 1900, .001, t, o); this.mode(210, .1, .35, 'triangle', 150, t, o); }
    if (s % 2 === 0 || this.hype || (c === 3 && s > 11)) this.hiss('highpass', 8500, s % 4 === 2 ? .06 : .035, s % 4 === 2 ? .17 : .11, .7, 8500, .001, t, o); if (BP[bar % 2][s] === 'x') { this.mode(hz(BS[c] + (s === 14 ? 12 : 0)), s ? .24 : .42, .5, 'sine', undefined, t, o); this.mode(hz(BS[c]) * 2, .16, .09, 'triangle', undefined, t, o); }
    if (s === 0 || s === 7) CH[c].forEach((m, i) => this.mode(hz(m), s ? .5 : 1.1, s ? .08 : .11, 'triangle', undefined, t + i * .009, o)); if ((bar > 3 || this.hype) && this.playing) { const M: number[][][] = [[[0, 69], [3, 72], [6, 74], [8, 76], [11, 74], [14, 72]], [[2, 76], [4, 74], [7, 72], [10, 69]], [[0, 69], [3, 72], [6, 74], [8, 76], [11, 74], [14, 72]], [[0, 71], [3, 74], [6, 76], [10, 80]]]; for (const [a, p] of M[c]) if (a === s) this.mode(hz(p), .2, .07, 'square', undefined, t, o); }
  }
}
