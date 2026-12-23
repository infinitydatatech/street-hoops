import type { Quality } from './constants';
export type Mode = 'play' | 'free' | 'three'; export type Screen = 'loading' | 'menu' | 'game' | 'over' | 'error';
export type View = 'first' | 'third' | 'side'; export type Assist = 'high' | 'std' | 'real';
export interface Settings { quality: Quality | 'auto'; view: View; slow: boolean; assist: Assist; sfx: number; music: number }
export interface Hud { screen: Screen; mode: Mode; score: number; shots: number; makes: number; streak: number; best: number; dist: number; label: string; time: number; arc: number; rack: number[]; rackAt: number; cine: boolean; replay: boolean; canReplay: boolean; paused: boolean; spot: number; range: number; toast: { id: number; text: string; sub: string; kind: 'swish' | 'make' | 'miss' | 'info' } | null; hint: { id: number; text: string; good: boolean } | null; high: number; record: boolean; progress: number; error: string }
const S0: Settings = { quality: 'auto', view: 'first', slow: true, assist: 'std', sfx: .9, music: .4 };
const load = () => { try { return { ...S0, ...JSON.parse(localStorage.getItem('hoops2-settings') ?? '{}') } as Settings; } catch { return S0; } };
class Store {
  settings = load(); hud: Hud = { screen: 'loading', mode: 'play', score: 0, shots: 0, makes: 0, streak: 0, best: 0, dist: 0, label: '', time: 0, arc: 52, rack: [], rackAt: 0, cine: false, replay: false, canReplay: false, paused: false, spot: 2, range: 1, toast: null, hint: null, high: 0, record: false, progress: 0, error: '' };
  snap = { hud: this.hud, settings: this.settings }; private L = new Set<() => void>();
  subscribe = (f: () => void) => { this.L.add(f); return () => { this.L.delete(f); }; }; get = () => this.snap;
  private emit() { this.snap = { hud: this.hud, settings: this.settings }; this.L.forEach(f => f()); }
  set(h: Partial<Hud>) { let ch = false; for (const k in h) if ((this.hud as never)[k] !== (h as never)[k]) ch = true; if (ch) { this.hud = { ...this.hud, ...h }; this.emit(); } }
  config(s: Partial<Settings>) { this.settings = { ...this.settings, ...s }; try { localStorage.setItem('hoops2-settings', JSON.stringify(this.settings)); } catch { /* 无痕模式 */ } this.emit(); }
  highOf(m: Mode) { try { return +(localStorage.getItem('hoops2-' + m) ?? 0); } catch { return 0; } }
  saveHigh(m: Mode, v: number) { try { localStorage.setItem('hoops2-' + m, String(v)); } catch { /* 无痕模式 */ } }
}
export const store = new Store();
