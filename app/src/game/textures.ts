import * as T from 'three';
import { rnd } from './constants';
const TAU = Math.PI * 2;
export function canvasTex(w: number, h: number, fn: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d')!, w, h);
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** 枫木纹理：8 条木板并排，着色器里再随机错位，避免重复感 */
export function woodTexture() {
  const W = 512, H = 1024;
  const g = (() => { const n = 256, a = new Float32Array(n * n).map(() => Math.random()); return (x: number, y: number) => {
    const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), i = (p: number, q: number) => a[((q % n + n) % n) * n + ((p % n + n) % n)];
    return (i(X, Y) * (1 - s) + i(X + 1, Y) * s) * (1 - t) + (i(X, Y + 1) * (1 - s) + i(X + 1, Y + 1) * s) * t; }; })();
  const t = canvasTex(W, H, c => {
    const im = c.createImageData(W, H), d = im.data;
    for (let x = 0; x < W; x++) { const k = x >> 6, u = (x & 63) / 64;
      for (let y = 0; y < H; y++) {
        const yy = y / H * 16, wob = g(u * 2 + k * 31, yy * .6) * 1.3; // 16 整除，纵向可平铺
        const ring = Math.sin((u * (5 + k % 3 * 2) + wob * 3 + k) * 5) * .5 + .5;
        const fine = g(x * 1.7, y * .035 + k * 9), pore = g(x * 3.1, y * .11);
        let v = 1 - ring * .07 - fine * .1 - (pore > .82 ? (pore - .82) * .7 : 0);
        const o = (y * W + x) * 4; d[o] = 226 * v; d[o + 1] = 180 * v * (1 - ring * .02); d[o + 2] = 122 * v * (1 - ring * .05); d[o + 3] = 255;
      } }
    c.putImageData(im, 0, 0);
  });
  t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
/** 皮球：颜色 + 凹凸。沟槽由球面方程计算，保证没有接缝变形 */
export function ballTextures(size: number) {
  const W = size, H = size / 2, k = size / 1024;
  const seam = (x: number, y: number, z: number) => Math.min(Math.abs(y), Math.abs(x), Math.abs(Math.abs(x) - (.6 + .22 * z * z)) * .8);
  const each = (c: CanvasRenderingContext2D, fn: (d: Uint8ClampedArray, i: number, t: number) => void) => {
    const im = c.getImageData(0, 0, W, H);
    for (let j = 0; j < H; j++) { const th = (j + .5) / H * Math.PI, s = Math.sin(th), y = Math.cos(th);
      for (let i = 0; i < W; i++) { const p = i / W * TAU, m = seam(s * Math.cos(p), y, s * Math.sin(p)); fn(im.data, (j * W + i) * 4, Math.min(1, Math.max(0, (m - .014) / .012))); } }
    c.putImageData(im, 0, 0); };
  const pts: number[][] = []; const st = 5.4 * k;
  for (let j = 0, r = 0; j < H; j += st * .87, r++) { const s = Math.max(.05, Math.sin((j + 2) / H * Math.PI)), dx = st / s; for (let i = r % 2 * dx / 2; i < W; i += dx) pts.push([i + rnd(-.7, .7) * k / s, j + rnd(-.7, .7) * k, 2.35 * k / s, 2.35 * k]); }
  const dots = (c: CanvasRenderingContext2D, f: number, fill: (n: number) => string) => pts.forEach((p, n) => { c.fillStyle = fill(n); c.beginPath(); c.ellipse(p[0], p[1], p[2] * f, p[3] * f, 0, 0, TAU); c.fill(); });
  const stamp = (c: CanvasRenderingContext2D, col: string) => { c.fillStyle = col; c.textAlign = 'center'; c.font = `italic 700 ${44 * k}px "Barlow Condensed",sans-serif`; c.save(); c.translate(W * .125, H * .39); c.fillText('STREET HOOPS', 0, 0); c.font = `600 ${17 * k}px "Barlow Condensed",sans-serif`; c.fillText('OFFICIAL SIZE & WEIGHT', 0, 20 * k); c.restore(); };
  const map = canvasTex(W, H, c => { c.fillStyle = '#7a3010'; c.fillRect(0, 0, W, H); dots(c, 1, () => `hsl(${rnd(16, 20)} ${rnd(66, 74)}% ${rnd(32, 38)}%)`);
    stamp(c, 'rgba(28,14,8,.82)'); each(c, (d, i, t) => { d[i] = d[i] * t + 17 * (1 - t); d[i + 1] = d[i + 1] * t + 13 * (1 - t); d[i + 2] = d[i + 2] * t + 11 * (1 - t); }); });
  const bump = canvasTex(W, H, c => { c.fillStyle = '#707070'; c.fillRect(0, 0, W, H); dots(c, 1, () => '#a8a8a8'); dots(c, .6, () => '#d6d6d6'); each(c, (d, i, t) => { d[i] = d[i + 1] = d[i + 2] = d[i] * t; }); }, false);
  return { map, bump };
}
