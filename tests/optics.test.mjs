// Перевірка фізичного ядра проти аналітичних відповідей. node tests/optics.test.mjs
import * as O from '../src/core/optics.js';
let ok = 0, bad = 0; const deg = Math.PI / 180;
const near = (n, a, b, e = 1e-3) => { if (Math.abs(a - b) <= e) ok++; else { bad++; console.log('✗', n, a, '≠', b); } };
const is = (n, a, b) => { if (a === b) ok++; else { bad++; console.log('✗', n, a, '≠', b); } };
// Відбивання: кут падіння = куту відбивання для різних кутів
for (let a = 5; a < 85; a += 10) { const m = O.mirror(0, 0, 40, Math.PI / 2); const s = O.trace([m], -10 * Math.tan(a * deg), 10, Math.atan2(-10, 10 * Math.tan(a * deg)), { len: 60 }); near('кут падіння', s[0].ang, a * deg); near('кут відбивання', O.incidence(s[1].dx, s[1].dy, 0, 1), a * deg); is('відбивання', s[0].ev, 'mirror'); }
// Снелліус: n1 sin α = n2 sin β, вхід і вихід
for (let a = 0; a < 80; a += 10) for (const n of [1.33, 1.5, 2.42]) { const d = O.refract(Math.sin(a * deg), -Math.cos(a * deg), 0, 1, 1, n); near('Снелліус', d[0], Math.sin(a * deg) / n); const b = O.refract(d[0], d[1], 0, 1, n, 1); near('оборотність', b[0], Math.sin(a * deg)); }
// Критичний кут
near('крит. кут скла', O.critical(1.5) / deg, 41.81, .01); near('крит. кут води', O.critical(1.333) / deg, 48.61, .05);
is('до критичного', !!O.refract(Math.sin(41.5 * deg), -Math.cos(41.5 * deg), 0, 1, 1.5, 1), true); is('понад критичний', O.refract(Math.sin(42 * deg), -Math.cos(42 * deg), 0, 1, 1.5, 1), null);
// Плоскопаралельна пластина: промінь виходить паралельно вхідному
{ const s = O.trace([O.box('glass', 5, 0, 2, 20, 0, { n: 1.5 })], 0, 0, 30 * deg, { len: 40 }); const l = s.at(-1); near('пластина ∥', Math.atan2(l.dy, l.dx), 30 * deg); const y = l.y1 - l.x1 * Math.tan(30 * deg); const b = Math.asin(.5 / 1.5); near('зсув пластини', y, 2 * (Math.tan(b) - Math.tan(30 * deg))); }
// Прямокутна призма 45°: повне внутрішнє відбивання повертає на 90°
{ const s = O.trace([O.poly('glass', [[0, 0], [4, 0], [4, 4]], { n: 1.5 })], 2.2, -10, Math.PI / 2, { len: 60 }); is('ПВВ', s.some(q => q.ev === 'tir'), true); }
// Призма: біле розкладається, фіолетове відхиляється сильніше
{ const p = O.poly('glass', [[-1.5, 1.3], [1.5, 1.3], [0, -1.3]], { n: 1.5, prism: true }); const s = O.trace([p], -6, 2.2, -20 * deg, { len: 40 }); const e = m => s.filter(q => q.mask === m).at(-1); const dev = m => Math.atan2(e(m).dy, e(m).dx) + 20 * deg; is('три промені', !!(e(1) && e(2) && e(4)), true); is('порядок дисперсії', Math.abs(dev(4)) > Math.abs(dev(2)) && Math.abs(dev(2)) > Math.abs(dev(1)), true); near('енергія', e(1).I + e(2).I + e(4).I, 1); }
// Лінза: фокус тонкої двоопуклої f = R / (2(n-1))
{ const L = O.lens(0, 0, 3, 8, 0), f = 8; const s = O.trace([L], -10, .5, 0, { len: 40 }).at(-1); near('фокус лінзи', s.x1 - s.y1 * s.dx / s.dy, f, .2); }
// Фільтр
is('червоний крізь синій', O.trace([O.filter(3, -2, 3, 2, O.B)], 0, 0, 0, { mask: O.R }).length, 1); is('біле крізь синій', O.trace([O.filter(3, -2, 3, 2, O.B)], 0, 0, 0)[1].mask, O.B);
// Тінь і півтінь: стіна напівплощиною, лампа радіуса 1 на відстані 10, екран за 10 → півтінь шириною 2
{ const w = [O.box('wall', 10, 10.5, .02, 21)], L = { x: 0, y: 0, r: 1, range: 60 }; near('світло', O.lampVisible(w, L, 20, -2.2, 41), 1); near('тінь', O.lampVisible(w, L, 20, 2.2, 41), 0); near('півтінь', O.lampVisible(w, L, 20, 0, 41), .5, .06); }
// Карта світла: межа многокутника видимості збігається з прямим трасуванням у 720 напрямах
{ const { MAPS } = await import('../src/data/maps.js'); for (const k in MAPS) { const m = MAPS[k](); for (const [x, y] of [[-11.2, 3], [0, 11.5], [9, .3]]) { const f = O.visFan(m.obs, x, y, 30), A = []; for (let i = 0; i < f.length; i += 2) A.push([f[i], f[i + 1], Math.atan2(f[i + 1] - y, f[i] - x)]); let off = 0; for (let q = 0; q < 720; q++) { const a = -Math.PI + q / 720 * 6.2831853 + .0021, j = A.findIndex(z => z[2] > a); if (j < 1) continue; const P = A[j - 1], R = A[j], dx = Math.cos(a), dy = Math.sin(a), ex = R[0] - P[0], ey = R[1] - P[1], l = ((P[0] - x) * ey - (P[1] - y) * ex) / (dx * ey - dy * ex), h = O.cast(m.obs, x, y, dx, dy, 30, o => o.kind === 'wall'); if (Math.abs(l - (h ? h.t : 30)) > .3) off++; } is('видимість ' + k, off, 0); } } }
// Уявне зображення: шлях через дзеркало = відстань до зображення
{ const m = O.mirror(5, 0, 10, Math.PI), i = O.image(m, 2, 3); near('зображення x', i.x, 8); near('зображення y', i.y, 3); }
// Дзеркальна наводка
{ const m = O.mirror(0, 0, 3, 0); O.setMirror(m, O.normalFor(m, 0, 1, -7, 4)); const s = O.trace([m], 0, -9, Math.PI / 2, { len: 30 })[1]; near('наводка', s.dy / s.dx, -4 / 7); }
console.log(`Оптика: ${ok} перевірок пройдено, ${bad} помилок`); if (bad) process.exit(1);
