// Матчі «боти проти ботів» без графіки: стабільність, тривалість, баланс. node tests/match.test.mjs [кількість]
import { Sim, DT } from '../src/sim/sim.js'; import { Bots } from '../src/sim/bots.js'; import { MAPS, BATTLE_MAPS } from '../src/data/maps.js'; import { ORDER } from '../src/sim/beasts.js'; import { rng } from '../src/core/math.js';
const N = +process.argv[2] || 12, rnd = rng(7), w = {}, g = {}, st = {}; let bad = 0, worst = 0;
const pick = n => { const a = ORDER.slice(), o = []; while (o.length < n) o.push(a.splice(rnd() * a.length | 0, 1)[0]); return o; };
function run(mapId, mode, level, seed) {
  const teams = mode === 'eclipse' ? ORDER.map((b, i) => ({ beast: b, team: i })) : [...pick(3).map(b => ({ beast: b, team: 0 })), ...pick(3).map(b => ({ beast: b, team: 1 }))];
  const s = new Sim({ map: MAPS[mapId](), mode, seed, mana: mode === 'duel', players: teams.map(p => ({ ...p, bot: true, level: Array.isArray(level) ? level[p.team] : level })) }), b = new Bots(s); let n = 0; const t0 = performance.now();
  while (!s.over && n < 60 * 340) { b.step(DT); s.step(); s.ev.length = 0; n++; if (n % 300 === 0) for (const p of s.ps) if (!(isFinite(p.x) && isFinite(p.y)) || Math.abs(p.x) > s.map.w / 2 + .1 || Math.abs(p.y) > s.map.h / 2 + .1) { bad++; } }
  const ms = (performance.now() - t0) / n; worst = Math.max(worst, ms); if (!s.over) bad++; return { s, t: s.t, ms };
}
for (const mode of ['duel', 'zoria']) { console.log(mode === 'duel' ? '\nБій із маною: до 10 розбитих' : '\nЛовці зорі'); for (const k in g) { delete g[k]; delete w[k]; delete st[k]; }
for (const id of BATTLE_MAPS) { const T = [], W = [0, 0, 0], K = [], F = [0, 0]; for (let i = 0; i < N; i++) { const r = run(id, mode, 1, i * 31 + 5); T.push(r.t); W[r.s.over ? r.s.over.win + (r.s.over.win < 0 ? 3 : 0) : 2]++; K.push(r.s.ps.reduce((a, p) => a + p.st.ko, 0)); F[0] += r.s.score[0]; F[1] += r.s.score[1]; for (const p of r.s.ps) { g[p.beast] = (g[p.beast] || 0) + 1; if (r.s.over && r.s.over.win === p.team) w[p.beast] = (w[p.beast] || 0) + 1; const q = st[p.beast] = st[p.beast] || { dmg: 0, ko: 0, dead: 0, sup: 0, ric: 0 }; q.dmg += p.st.dmg; q.ko += p.st.ko; q.dead += p.st.dead; q.ric += p.st.ric; } } console.log(id.padEnd(7), 'тривалість', (T.reduce((a, b) => a + b) / N).toFixed(0) + 'с', `[${Math.min(...T).toFixed(0)}–${Math.max(...T).toFixed(0)}]`, 'перемоги', W.join('/'), 'рахунок', F.map(x => (x / N).toFixed(0)).join(':'), 'нокаутів', (K.reduce((a, b) => a + b) / N).toFixed(1)); }
console.table(Object.fromEntries(ORDER.map(b => [b, { матчів: g[b], 'перемог %': Math.round(100 * (w[b] || 0) / g[b]), шкода: Math.round(st[b].dmg / g[b]), нокаути: +(st[b].ko / g[b]).toFixed(1), поразки: +(st[b].dead / g[b]).toFixed(1), рикошети: +(st[b].ric / g[b]).toFixed(1) }])));
}
{ let a = 0; const M = Math.max(6, N / 2 | 0); for (let i = 0; i < M; i++) { const r = run('works', 'duel', i % 2 ? [0, 2] : [2, 0], i + 77); if (r.s.over && r.s.over.win === (i % 2 ? 1 : 0)) a++; } console.log(`Майстер проти Учня: ${a}/${M}`); }
{ const T = []; for (let i = 0; i < 6; i++) T.push(run('roof', 'eclipse', 1, i + 3).t); console.log('Затемнення:', T.map(x => x.toFixed(0) + 'с').join(' ')); }
console.log(`Найповільніший крок симуляції: ${worst.toFixed(2)} мс; збоїв: ${bad}`); if (bad) process.exit(1);
