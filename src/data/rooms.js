// Допоміжні кімнати: вітрина меню та полігон.
import { box, disc, mirror, filter, poly, setMirror, normalFor, R, G, B, N_WATER } from '../core/optics.js';
const edge = (w, h) => { const X = w / 2, Y = h / 2; return [box('wall', 0, -Y - .6, w + 2.4, 1.2, 0, { v: 'edge' }), box('wall', 0, Y + .6, w + 2.4, 1.2, 0, { v: 'edge' }), box('wall', -X - .6, 0, 1.2, h, 0, { v: 'edge' }), box('wall', X + .6, 0, 1.2, h, 0, { v: 'edge' })]; };
const prism = (x, y, s, r) => poly('glass', [0, 1, 2].map(i => { const a = r + i * 2.0944; return [x + s * Math.cos(a), y + s * Math.sin(a)]; }), { prism: true, v: 'prism', x, y });
export function lobbyMap() {
  const M = mirror(-3.9, -6.1, 2.4, .5, { key: 'm' }), P = prism(.2, -2.6, 1.15, 1.95); const m = { id: 'lobby', name: '', theme: 'works', w: 34, h: 16, star: false, obs: [...edge(34, 16), M, P, disc('wall', 12, -4.4, .9, 14, { v: 'pillar' }), disc('wall', -9, -2, .9, 14, { v: 'pillar' }), box('wall', 9.4, -5.8, 2, 2, .3, { v: 'crate' })], mirrors: { m: M }, links: [], emitters: [{ x: -13, y: -6.1, ang: 0, mask: 7, star: true }], crucs: [], lamps: [{ x: 1, y: 7.2, r: .9, range: 26, color: [1, .86, .68], I: .95, hide: true }, { x: 11, y: 5, r: .7, range: 20, color: [1, .6, .36], I: .6, hide: true }], routes: [] };
  m.anim = t => setMirror(M, normalFor(M, 1, 0, .14, -2.5 + Math.sin(t * .4) * .08)); m.anim(0); return m;
}
export const rangeMap = () => {
  const mir = { a: mirror(0, -6.4, 2.6, 1.57, { key: 'a' }), b: mirror(11, 0, 2.6, 3.14, { key: 'b' }), c: mirror(-3, 7, 2.6, -1.2, { key: 'c' }) }; const o = [...edge(30, 19), box('wall', 3, -1, 1.1, 4.4, 0, { v: 'brick' }), box('wall', -10.4, -1.4, 1.1, 4, 0, { v: 'brick' }), box('glass', 6.6, 6, 3.4, 1.4, 0, { n: 1.5, v: 'glass' }), box('glass', -6.2, -4.6, 2.2, 2.2, 0, { n: N_WATER, v: 'water' }), prism(-1, 1.6, 1.3, .3), filter(6, -4.6, 6, -1.8, R), filter(1.4, 4.4, 1.4, 7.4, B), disc('wall', 11.6, -7, .8, 14, { v: 'pillar' }), ...Object.values(mir)]; void G;
  return { id: 'range', name: 'Полігон', theme: 'works', w: 30, h: 19, star: false, obs: o, mirrors: mir, links: [], emitters: [{ x: -13.4, y: 7, ang: 0, mask: 7, star: true }], crucs: [], lamps: [{ x: -7, y: 1, r: 1.1, range: 24, color: [1, .82, .6], I: 1, move: { ax: 0, ay: 3, T: 18 } }, { x: 8, y: -6, r: .8, range: 20, color: [1, .7, .46], I: 1 }], routes: [] };
};
