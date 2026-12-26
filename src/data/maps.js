/* Арени. Нова арена = нова функція в MAPS. Ліва половина описується вручну,
   права віддзеркалюється — це гарантує рівні умови команд. */
import { box, disc, mirror, filter, poly, trace, setMirror, normalFor, R, G, B, N_WATER } from '../core/optics.js';

/** Збирає симетричну арену з лівої половини. */
function build(def) {
  const obs = [], add = o => (obs.push(o), o), H = def.h / 2, X = def.w / 2, T = 1.2;
  for (const [x, y, w, h] of [[0, -H - T / 2, def.w + 2 * T, T], [0, H + T / 2, def.w + 2 * T, T], [-X - T / 2, 0, T, def.h], [X + T / 2, 0, T, def.h]]) add(box('wall', x, y, w, h, 0, { v: 'edge' }));
  for (const s of [-1, 1]) for (const b of def.half) {
    const x = b.x * -s, v = b.v; if (s === 1 && b.x === 0) continue;
    if (b.t === 'box') add(box(b.kind || 'wall', x, b.y, b.w, b.h, (b.rot || 0) * -s, { v, n: b.n, tall: b.tall, walk: b.walk }));
    if (b.t === 'disc') add(disc(b.kind || 'wall', x, b.y, b.r, 14, { v, n: b.n }));
    if (b.t === 'filter') add(filter(b.x1 * -s, b.y1, b.x2 * -s, b.y2, b.color));
  }
  const m = { ...def, obs, mirrors: {}, links: def.links || [] };
  for (const [k, a] of Object.entries(def.mirrors)) m.mirrors[k] = add(mirror(a[0], a[1], a[3] || 2.4, a[2], { key: k }));
  for (const o of def.extra || []) add(o);
  return m;
}
const S = (t, x, y, a, b, v, e = {}) => t === 'disc' ? { t, x, y, r: a, v: b, ...e } : { t, x, y, w: a, h: b, v, ...e };

export const MAPS = {
  /* ЦЕХ. Одна зоря, центральне дзеркало, по два обхідні дзеркала на команду. */
  works() {
    const m = build({
      id: 'works', name: 'Гарячий цех', theme: 'works', w: 40, h: 26, about: 'Постав центральне дзеркало, а тоді бокове.',
      half: [
        S('box', -13.6, -.2, 1.1, 5, 'brick'), S('box', -7.6, -4.4, 3.4, 1.1, 'brick'), S('box', -9.4, 1.4, 1.1, 3, 'brick'),
        S('box', -5, 8.6, 1.1, 3.8, 'brick'), S('disc', -4.2, -9.2, .85, 'pillar'), S('box', -16.6, 8.6, 2, 2, 'crate', { rot: .2 }), S('box', -18, -8.6, 1.8, 1.8, 'crate', { rot: -.15 }), S('box', -15.9, -10.4, 1.7, 1.7, 'crate'),
        S('box', -4.4, 4.7, 3.2, 1.2, 'glass', { kind: 'glass', n: 1.5 }), { t: 'filter', x1: -7.6, y1: -3.8, x2: -7.6, y2: .1, color: R, x: -7.6 }, S('disc', -12.6, 11, .7, 'pillar')],
      mirrors: { M0: [0, -3, .8, 2.8], L1: [-11, -9, .8], L2: [-11, 7.2, -.6], R1: [11, -9, Math.PI - .8], R2: [11, 7.2, Math.PI + .6] },
      emitters: [{ x: 0, y: -12.3, ang: Math.PI / 2, mask: 7, star: true }],
      crucs: [{ x: -17.2, y: 0, r: 1.15, team: 0 }, { x: 17.2, y: 0, r: 1.15, team: 1 }],
      spawns: [[[-18, -4], [-18, 4], [-15.6, 5.4]], [[18, -4], [18, 4], [15.6, 5.4]]],
      lamps: [{ x: -11.2, y: -2, r: .75, range: 19, color: [1, .8, .57], I: 1, move: { ax: 0, ay: 4.2, T: 26 } }, { x: 11.2, y: -2, r: .75, range: 19, color: [1, .8, .57], I: 1, move: { ax: 0, ay: 4.2, T: 26 } }, { x: 0, y: 11.6, r: .9, range: 17, color: [1, .66, .42], I: 1 }]
    });
    const M = m.mirrors, star = { x: 0, y: -12.3 };
    const rt = (t, s) => [[{ dev: M.M0, from: star, to: M[s + '1'] }, { dev: M[s + '1'], from: M.M0, to: m.crucs[t] }], [{ dev: M.M0, from: star, to: M[s + '2'] }, { dev: M[s + '2'], from: M.M0, to: m.crucs[t] }]];
    m.routes = [rt(0, 'L'), rt(1, 'R')]; return m;
  },
  /* ОРАНЖЕРЕЯ. Призма ділить зорю на три кольори, у кожного — своє дзеркало. */
  garden() {
    const px = 1, py = -8.6, s = 1.7, tri = [0, 1, 2].map(i => { const a = -.4 + i * 2.0944; return [px + s * Math.cos(a), py + s * Math.sin(a)]; });
    const prism = poly('glass', tri, { prism: true, v: 'prism', x: px, y: py });
    // Шукаємо напрям входу, за якого зелений промінь виходить рівно вниз
    let best = null; for (let a = .3; a < 1.3; a += .004) for (const off of [-.5, -.25, 0, .25]) { const ex = px - Math.cos(a) * 2.6 - Math.sin(a) * off, ey = py - Math.sin(a) * 2.6 + Math.cos(a) * off, sg = trace([prism], ex, ey, a, { len: 20 }), last = c => sg.filter(q => q.mask === c).at(-1), g = last(G), r = last(R), b = last(B); if (!g || !r || !b || sg.some(q => q.ev === 'tir')) continue; const e = Math.abs(Math.atan2(g.dy, g.dx) - Math.PI / 2) + Math.abs(off) * .02; if (!best || e < best.e) best = { e, a, ex, ey, r, g, b }; }
    const at = (q, y) => { const k = (y - q.y1) / q.dy; return q.x1 + q.dx * k; };
    const rows = [[best.r, 'r', -.6], [best.g, 'g', 2], [best.b, 'b', 4.6]], mir = {}; for (const [q, k, y] of rows) mir[k] = [at(q, y), y, Math.PI / 2, 2.2];
    const m = build({
      id: 'garden', name: 'Оранжерея', theme: 'garden', w: 42, h: 27, about: 'Призма дала три промені. Утримай хоча б два.',
      half: [
        S('box', -10.6, -7.2, 1.1, 5, 'hedge'), S('box', -6.4, -4.6, 3.6, 1.1, 'hedge'), S('box', -12.4, 8.4, 5, 1.2, 'hedge'), S('disc', -8.6, 6.9, .9, 'planter'), S('disc', -15.8, -6.2, 1.1, 'planter'),
        S('box', -5.4, 8.8, 2.6, 2.6, 'water', { kind: 'glass', n: N_WATER }), S('box', -17.4, 7.4, 1.8, 1.8, 'crate'), { t: 'filter', x1: -10.6, y1: 9.1, x2: -10.6, y2: 13.4, color: B, x: -10.6 }, S('box', -15.6, 2.0, .9, 1.6, 'iron', { off: 1 }), S('disc', -5.6, -11.4, .8, 'planter')].filter(q => !q.off),
      mirrors: mir, extra: [prism, box('wall', px - 2.6, -11.9, 3.4, 1.6, 0, { v: 'iron' })],
      emitters: [{ x: best.ex, y: best.ey, ang: best.a, mask: 7, star: true }],
      crucs: [{ x: -18.2, y: 2, r: 1.2, team: 0 }, { x: 18.2, y: 2, r: 1.2, team: 1 }],
      spawns: [[[-19, -3], [-19, 6], [-16.4, -2]], [[19, -3], [19, 6], [16.4, -2]]],
      lamps: [{ x: -14, y: -11.4, r: 1, range: 21, color: [1, .93, .74], I: 1, move: { ax: 3.4, ay: 0, T: 34 } }, { x: 14, y: -11.4, r: 1, range: 21, color: [1, .93, .74], I: 1, move: { ax: -3.4, ay: 0, T: 34 } }, { x: 0, y: 11.4, r: 1, range: 18, color: [.86, .95, .8], I: 1 }]
    });
    const M = m.mirrors; m.routes = [0, 1].map(t => ['r', 'g', 'b'].map(k => [{ dev: M[k], from: { x: px, y: py }, to: m.crucs[t] }])); m.multi = true; return m;
  },
  /* ДАХ. Поворотний телескоп, оптичне волокно й бокове дзеркало. */
  roof() {
    const m = build({
      id: 'roof', name: 'Дах обсерваторії', theme: 'roof', w: 40, h: 28, about: 'Поверни телескоп: у волокно або на дзеркало.',
      half: [
        S('box', -13, 0, 1.1, 8.4, 'stone'), S('box', -7.4, -2.6, 1.1, 3.4, 'stone'), S('box', -4, 8.4, 3, 1.1, 'stone'), S('disc', -3, -8.4, .9, 'pillar'), S('disc', -8.2, 3.4, .8, 'pillar'), S('box', -16.4, 9.8, 2, 2, 'crate', { rot: .3 }), S('box', -12.4, -11, 1.1, 3.4, 'stone'),
        S('box', -10, -5.6, 1.2, 2.6, 'glass', { kind: 'glass', n: 1.5 }), { t: 'filter', x1: -13, y1: -9.4, x2: -13, y2: -4.2, color: G, x: -13 }, S('disc', -2.6, 11, .7, 'pillar')],
      mirrors: { L: [-11, 9.6, -.4], R: [11, 9.6, Math.PI + .4] },
      links: [{ a: { x: -7.6, y: -11.2 }, b: { x: -17, y: -8.8 }, db: Math.PI / 2, fixed: true }, { a: { x: 7.6, y: -11.2 }, b: { x: 17, y: -8.8 }, db: Math.PI / 2, fixed: true }],
      emitters: [{ x: 0, y: -.4, ang: Math.PI / 2, mask: 7, star: true, turret: true, turnable: true, r: 1.1, key: 'T' }], extra: [],
      crucs: [{ x: -17, y: 1.2, r: 1.2, team: 0 }, { x: 17, y: 1.2, r: 1.2, team: 1 }],
      spawns: [[[-18.4, -4], [-18.4, 6], [-15.4, 4.6]], [[18.4, -4], [18.4, 6], [15.4, 4.6]]],
      lamps: [{ x: -10, y: .6, r: .7, range: 20, color: [.62, .74, 1], I: 1, move: { ax: 0, ay: 2.2, T: 22 } }, { x: 10, y: .6, r: .7, range: 20, color: [.62, .74, 1], I: 1, move: { ax: 0, ay: 2.2, T: 22 } }, { x: 0, y: 12.6, r: .8, range: 16, color: [1, .7, .42], I: 1 }, { x: 0, y: -12.6, r: .8, range: 14, color: [1, .7, .42], I: 1 }]
    });
    const T = m.emitters[0], M = m.mirrors;
    m.routes = [['L', 0], ['R', 1]].map(([k, t]) => [[{ dev: T, to: m.links[t].a }], [{ dev: T, to: M[k] }, { dev: M[k], from: T, to: m.crucs[t] }]]); return m;
  }
};
/* Звичайний бій: без зоряного променя, горен, призм, вітражів і волокна.
   Лишаються стіни, тіні, скляні блоки та нерухомі дзеркала, розставлені симетрично. */
const PLAIN = {
  works: [[0, -3, Math.PI / 2, 3], [-11, -9, .8], [11, -9, Math.PI - .8], [-11, 7.2, -.6], [11, 7.2, Math.PI + .6]],
  garden: [[-5, -.5, .5, 2.8], [5, -.5, Math.PI - .5, 2.8], [0, 4.4, Math.PI / 2, 3], [0, -8.4, Math.PI / 2, 3]],
  roof: [[0, -.4, 0, 3.2], [-11, 9.6, -.5], [11, 9.6, Math.PI + .5], [0, -9.4, Math.PI / 2, 3]]
};
export function plain(m) {
  if (m.plain || !PLAIN[m.id]) return m; m.plain = true; m.obs = m.obs.filter(o => o.kind !== 'mirror' && o.kind !== 'filter' && !o.prism && !(m.id === 'garden' && o.v === 'iron')); m.mirrors = {}; PLAIN[m.id].forEach((a, i) => m.obs.push(m.mirrors['f' + i] = mirror(a[0], a[1], a[3] || 2.4, a[2], { key: 'f' + i }))); m.emitters = []; m.crucs = []; m.links = []; m.routes = []; return m;
}
/* Яма для боса: кругла відкрита арена, вісім дзеркал по краю, чотири колони. */
MAPS.pit = () => {
  const m = build({ id: 'pit', name: 'Димар', theme: 'works', w: 32, h: 22, half: [S('disc', -6.4, -5, .9, 'pillar'), S('disc', -6.4, 5, .9, 'pillar'), S('box', -14.4, -9.4, 1.8, 1.8, 'crate', { rot: .2 }), S('box', -14.6, 9.4, 1.8, 1.8, 'crate', { rot: -.2 })].map(o => o),
    mirrors: { a: [-12.6, -5.6, .5, 2.8], b: [12.6, -5.6, Math.PI - .5, 2.8], c: [-12.6, 5.6, -.5, 2.8], d: [12.6, 5.6, Math.PI + .5, 2.8], e: [0, -9.2, Math.PI / 2, 3], f: [0, 9.2, Math.PI / 2, 3] }, emitters: [], crucs: [], spawns: [[[-13, 0], [-12, 2.4], [-12, -2.4]], [[7, 0]]],
    lamps: [{ x: -4, y: -9.6, r: 1, range: 26, color: [1, .72, .46], I: 1, move: { ax: 5, ay: 0, T: 28 } }, { x: 4, y: 9.6, r: 1, range: 26, color: [1, .5, .3], I: .9, move: { ax: -5, ay: 0, T: 28 } }] });
  return m;
};
export const BATTLE_MAPS = ['works', 'garden', 'roof'];
/* Допоміжні кімнати: вітрина меню та полігон. */
const roomEdge = (w, h) => { const X = w / 2, Y = h / 2; return [box('wall', 0, -Y - .6, w + 2.4, 1.2, 0, { v: 'edge' }), box('wall', 0, Y + .6, w + 2.4, 1.2, 0, { v: 'edge' }), box('wall', -X - .6, 0, 1.2, h, 0, { v: 'edge' }), box('wall', X + .6, 0, 1.2, h, 0, { v: 'edge' })]; };
const roomPrism = (x, y, s, r) => poly('glass', [0, 1, 2].map(i => { const a = r + i * 2.0944; return [x + s * Math.cos(a), y + s * Math.sin(a)]; }), { prism: true, v: 'prism', x, y });
export function lobbyMap() {
  const M = mirror(-3.9, -6.1, 2.4, .5, { key: 'm' }), P = roomPrism(.2, -2.6, 1.15, 1.95); const m = { id: 'lobby', name: '', theme: 'works', w: 34, h: 16, star: false, obs: [...roomEdge(34, 16), M, P, disc('wall', 12, -4.4, .9, 14, { v: 'pillar' }), disc('wall', -9, -2, .9, 14, { v: 'pillar' }), box('wall', 9.4, -5.8, 2, 2, .3, { v: 'crate' })], mirrors: { m: M }, links: [], emitters: [{ x: -13, y: -6.1, ang: 0, mask: 7, star: true }], crucs: [], lamps: [{ x: 1, y: 7.2, r: .9, range: 26, color: [1, .86, .68], I: .95, hide: true }, { x: 11, y: 5, r: .7, range: 20, color: [1, .6, .36], I: .6, hide: true }], routes: [] };
  m.anim = t => setMirror(M, normalFor(M, 1, 0, .14, -2.5 + Math.sin(t * .4) * .08)); m.anim(0); return m;
}
export const rangeMap = () => {
  const mir = { a: mirror(0, -6.4, 2.6, 1.57, { key: 'a' }), b: mirror(11, 0, 2.6, 3.14, { key: 'b' }), c: mirror(-3, 7, 2.6, -1.2, { key: 'c' }) }; const o = [...roomEdge(30, 19), box('wall', 3, -1, 1.1, 4.4, 0, { v: 'brick' }), box('wall', -10.4, -1.4, 1.1, 4, 0, { v: 'brick' }), box('glass', 6.6, 6, 3.4, 1.4, 0, { n: 1.5, v: 'glass' }), box('glass', -6.2, -4.6, 2.2, 2.2, 0, { n: N_WATER, v: 'water' }), roomPrism(-1, 1.6, 1.3, .3), filter(6, -4.6, 6, -1.8, R), filter(1.4, 4.4, 1.4, 7.4, B), disc('wall', 11.6, -7, .8, 14, { v: 'pillar' }), ...Object.values(mir)];
  return { id: 'range', name: 'Полігон', theme: 'works', w: 30, h: 19, star: false, obs: o, mirrors: mir, links: [], emitters: [{ x: -13.4, y: 7, ang: 0, mask: 7, star: true }], crucs: [], lamps: [{ x: -7, y: 1, r: 1.1, range: 24, color: [1, .82, .6], I: 1, move: { ax: 0, ay: 3, T: 18 } }, { x: 8, y: -6, r: .8, range: 20, color: [1, .7, .46], I: 1 }], routes: [] };
};
