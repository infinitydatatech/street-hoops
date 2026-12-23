/** 单位：米、千克、秒。原点在篮筐中心的地面投影，+z 指向球场内，篮板在 -z 侧。 */
export const RIM_Y = 3.048, RIM_R = 0.2286, RIM_TUBE = 0.009;
export const BALL_R = 0.12, BALL_M = 0.62;
export const BOARD_Z = -0.381, BOARD_W = 1.83, BOARD_H = 1.07, BOARD_Y = 2.9 + BOARD_H / 2;
export const BASE_Z = -1.575, HALF_W = 7.62, FT_Z = 4.191, THREE_R = 7.24;
export const G = 9.81, AIR = 1.2, CD = 0.5, MAGNUS = 0.9;
export const STEP = 1 / 240;
export type Quality = 'low' | 'mid' | 'high';
export type V3 = [number, number, number];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
