// Спільна 2D-математика. Площина бою: x — праворуч, y — «до глядача» (у 3D це вісь z).
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const wrapA = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const turn = (a, b, max) => { const d = wrapA(b - a); return Math.abs(d) <= max ? b : wrapA(a + Math.sign(d) * max); };
export const lerpA = (a, b, t) => a + wrapA(b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/** Найближча точка відрізка до точки p; повертає {x,y,t}. */
export function closest(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1e-9; const t = clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1); return { x: ax + dx * t, y: ay + dy * t, t }; }
