import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Game, RANGES } from '../game/Game';
import { store, type Settings, type Mode } from '../game/store';
const POS = ['左底角', '左侧', '正面', '右侧', '右底角'];
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const I = { pause: 'M8 5v14M16 5v14', cam: 'M3 8h3l2-3h8l2 3h3v11H3zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7', replay: 'M4 12a8 8 0 1 0 3-6.2L4 8M4 3v5h5' };
function Seg<K extends string>({ label, value, opts, on }: { label: string; value: K; opts: [K, string][]; on: (k: K) => void }) { return <div className="row"><span>{label}</span><div className="seg" role="group" aria-label={label}>{opts.map(([k, t]) => <button key={k} aria-pressed={k === value} onClick={() => on(k)}>{t}</button>)}</div></div>; }
function SettingsPanel({ game, close }: { game: Game; close: () => void }) {
  const { settings: s } = useSyncExternalStore(store.subscribe, store.get); const set = (c: Partial<Settings>) => { store.config(c); if (c.quality) game.quality(); if (c.view) game.setView(c.view); game.snd.volumes(store.settings.sfx, store.settings.music); };
  return <div className="sheet" role="dialog" aria-label="设置"><h2>SETTINGS</h2>
    <Seg label="画质" value={s.quality} opts={[['auto', '自动'], ['low', '低'], ['mid', '中'], ['high', '高']]} on={quality => set({ quality })} />
    <Seg label="视角" value={s.view} opts={[['first', '第一人称'], ['third', '第三人称'], ['side', '侧面']]} on={view => set({ view })} />
    <Seg label="投篮辅助" value={s.assist} opts={[['high', '轻松'], ['std', '标准'], ['real', '写实']]} on={assist => set({ assist })} />
    <Seg label="命中慢动作" value={s.slow ? 'on' : 'off'} opts={[['on', '开'], ['off', '关']]} on={k => set({ slow: k === 'on' })} />
    <label className="row"><span>音效</span><input id="sfx" type="range" min="0" max="1" step=".05" value={s.sfx} onChange={e => set({ sfx: +e.target.value })} /></label>
    <label className="row"><span>音乐</span><input id="music" type="range" min="0" max="1" step=".05" value={s.music} onChange={e => set({ music: +e.target.value })} /></label>
    <button className="main" onClick={close}>完成</button></div>;
}
const Stat = ({ k, children, c }: { k: string; children: ReactNode; c?: string }) => <div className={c}><b>{children}</b><span>{k}</span></div>;
export function App() {
  const gl = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null), [game, setGame] = useState<Game | null>(null), [set, setSet] = useState(false), { hud: h } = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => { let g: Game; try { g = new Game(gl.current!, ov.current!); } catch { store.set({ screen: 'error', error: '这个浏览器不支持 WebGL 2，请换用新版 Safari 或 Chrome。' }); return; } (window as unknown as { __game: Game }).__game = g; g.init().then(() => { g.snd.volumes(store.settings.sfx, store.settings.music); setGame(g); if (!(window as unknown as { __manual?: boolean }).__manual) g.run(); }).catch(e => { console.error(e); store.set({ screen: 'error', error: '加载失败，请刷新重试。' }); }); }, []);
  const go = (m: Mode) => { setSet(false); game?.start(m); }, pct = h.shots ? Math.round(h.makes / h.shots * 100) : 0, inGame = h.screen === 'game' && !h.replay;
  return <>
    <canvas ref={gl} className="fill" /><canvas ref={ov} className="fill touch" aria-label="球场：按住往下拉，松手投篮" />
    {h.screen === 'loading' && <div className="load"><h1>STREET HOOPS</h1><div className="bar"><i style={{ width: `${h.progress * 100}%` }} /></div><p>正在布置球馆</p></div>}
    {h.screen === 'error' && <div className="load"><h1>STREET HOOPS</h1><p>{h.error}</p></div>}
    {h.screen === 'menu' && !set && <nav className="menu"><h1>STREET<br />HOOPS</h1>
      <button onClick={() => go('play')}><b>PLAY</b><span>90 秒，全场各点位得分</span></button><button onClick={() => go('free')}><b>FREE SHOOTING</b><span>自由练习，自选距离和位置</span></button><button onClick={() => go('three')}><b>THREE POINT CHALLENGE</b><span>5 个点位，25 球，70 秒</span></button><button onClick={() => { game?.snd.unlock(); setSet(true); }}><b>SETTINGS</b><span>画质、视角、辅助、声音</span></button></nav>}
    {set && game && <SettingsPanel game={game} close={() => setSet(false)} />}
    {inGame && <div className={'hud' + (h.cine ? ' dim' : '')}>
      <div className="top"><Stat k="得分" c="score">{h.score}</Stat>{h.mode !== 'free' && <Stat k="时间" c={h.time <= 10 ? 'low' : ''}>{Math.max(0, Math.ceil(h.time))}</Stat>}<Stat k="命中/出手">{h.makes}/{h.shots}</Stat><Stat k="命中率">{pct}%</Stat><Stat k="连中">{h.streak}</Stat></div>
      <div className="dist"><b>{h.dist.toFixed(1)} m</b> {h.label}</div>
      {h.mode === 'three' && <div className="racks" aria-label="球架进度">{[0, 1, 2, 3, 4].map(r => <div key={r} className={r === h.rackAt ? 'on' : ''}>{h.rack.slice(r * 5, r * 5 + 5).map((v, i) => <i key={i} className={(i === 4 ? 'm ' : '') + ['', 'x', 'o'][v]} />)}</div>)}</div>}
      <div className="tools"><button aria-label="暂停" onClick={() => game?.pause(true)}><Icon d={I.pause} /></button><button aria-label="切换视角" onClick={() => game?.cycleView()}><Icon d={I.cam} /></button>{h.canReplay && h.mode === 'free' && <button aria-label="慢动作回放" onClick={() => game?.replay()}><Icon d={I.replay} /></button>}</div>
      <div className="arc"><button aria-label="弧度加" onClick={() => game?.setArc(h.arc + 2)}>+</button><b>{h.arc}°</b><span>弧度</span><button aria-label="弧度减" onClick={() => game?.setArc(h.arc - 2)}>−</button></div>
      {h.mode === 'free' && <div className="pick"><div className="seg">{RANGES.map((r, i) => <button key={r} aria-pressed={i === h.range} onClick={() => game?.setSpot(i, h.spot)}>{r}</button>)}</div>{h.range !== 1 && <div className="seg">{POS.map((r, i) => <button key={r} aria-pressed={i === h.spot} onClick={() => game?.setSpot(h.range, i)}>{r}</button>)}</div>}</div>}
      {h.shots === 0 && !h.cine && <div className="tip">按住往下拉，力度到绿色区松手</div>}
      {h.hint && <div key={h.hint.id} className={'hint' + (h.hint.good ? ' good' : '')}>{h.hint.text}</div>}
    </div>}
    {(h.screen === 'game') && h.toast && <div key={h.toast.id} className={'toast ' + h.toast.kind}><b>{h.toast.kind === 'swish' ? h.toast.text.split('').map((c, i) => <i key={i} style={{ animationDelay: `${i * 45}ms` }}>{c}</i>) : h.toast.text}</b><span>{h.toast.sub}</span></div>}
    {h.replay && <div className="rep">慢动作回放<small>点屏幕退出</small></div>}
    {h.paused && !set && <div className="sheet" role="dialog" aria-label="暂停"><h2>PAUSED</h2><button className="main" onClick={() => game?.pause(false)}>继续</button><button className="alt" onClick={() => setSet(true)}>设置</button><button className="alt" onClick={() => go(h.mode)}>重新开始</button><button className="alt" onClick={() => game?.menu()}>回到首页</button></div>}
    {h.screen === 'over' && !set && <div className="sheet" role="dialog" aria-label="结束"><h2>{h.record ? 'NEW RECORD' : 'FINAL'}</h2><div className="final"><strong>{h.score}</strong><span>{h.mode === 'three' ? '满分 30' : `最高分 ${h.high}`}</span></div><div className="top flat"><Stat k="命中/出手">{h.makes}/{h.shots}</Stat><Stat k="命中率">{pct}%</Stat><Stat k="最长连中">{h.best}</Stat></div><button className="main" onClick={() => go(h.mode)}>再来一局</button><button className="alt" onClick={() => game?.menu()}>回到首页</button></div>}
  </>;
}
