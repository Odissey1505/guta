/* Підрахунки журналу. Рядок відповіді: [учень, час у секундах, запитання, вибір, мс, звідки].
   Вибір 0 — правильна відповідь, 1 і 2 — перша й друга хибні в тому порядку, як у банку запитань. */
import { ALL } from '../data/questions.js';
import { TOPICS } from '../data/atlas.js';
/** Назва теми. У власного запитання вчителя без розділу — назва його уроку. */
export const tname = q => TOPICS[q.topic]?.[0] || q.ln || 'Урок учителя';
export const KEYS = Object.keys(TOPICS), SRC = { 1: 'гра разом', 2: 'бій', 3: 'урок', 4: 'вправа', 5: 'промінь' };
const RAY = { mirror: ['mirror', 'Малюнок: куди відіб’ється промінь?'], two: ['mirror', 'Малюнок: промінь між двома дзеркалами'], slab: ['refract', 'Малюнок: промінь крізь скло'], tir: ['refract', 'Малюнок: промінь на межі скла й повітря'] };
export const ASK = new Map([...ALL.map(q => [q.id, q]), ...Object.entries(RAY).map(([k, [topic, q]]) => ['ray.' + k, { id: 'ray.' + k, topic, q, ok: 'правильний напрям', no: ['інший напрям', 'інший напрям'], d: 1 }])]);
/** Бали. Те саме запитання вдруге за день дає менше, щоб бали не можна було накрутити. */
export const PTS = { ok: 10, hard: 15, again: 2, fixed: 5 };
/** Орієнтовний рівень за 12-бальною шкалою: від якого відсотка правильних починається бал. Можна змінити під свої вимоги. */
export const SCALE = [[97, 12], [92, 11], [86, 10], [79, 9], [72, 8], [65, 7], [57, 6], [49, 5], [41, 4], [33, 3], [20, 2], [0, 1]], NEED = 10, TNEED = 5;
export const grade = (ok, n) => { if (n < NEED) return null; const p = ok / n * 100; return SCALE.find(([a]) => p >= a)[1]; };
/** Стан теми: знак і слово, а не лише колір. */
export const state = (ok, n) => n < TNEED ? ['none', '·', 'мало відповідей'] : ok / n >= .8 ? ['good', '✓', 'засвоєно'] : ok / n >= .55 ? ['mid', '~', 'майже'] : ['bad', '!', 'повторити'];
export const dayOf = t => { const d = new Date(t * 1000); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };
export const dayTime = k => new Date(k / 1e4 | 0, (k / 100 | 0) % 100 - 1, k % 100).getTime() / 1000;
/** Додає до відповідей те, що видно лише з повної історії: чи це перша спроба і скільки балів. */
export function read(rows) {
  const seen = new Map(), out = []; for (const r of rows.slice().sort((a, b) => a[1] - b[1])) {
    const q = ASK.get(r[2]); if (!q) continue; const day = dayOf(r[1]), k = r[0] + '|' + r[2], s = seen.get(k), ok = r[3] === 0; let pts = 0; if (ok) pts = s?.day === day && s.okDay ? PTS.again : (q.d === 2 ? PTS.hard : PTS.ok) + (s && !s.ok ? PTS.fixed : 0);
    out.push({ p: r[0], t: r[1], id: r[2], q, k: q.topic, ok, pick: r[3], ms: r[4], src: r[5], first: !s, n: (s?.n || 0) + 1, pts, day }); seen.set(k, { n: (s?.n || 0) + 1, ok, day, okDay: ok || s?.day === day && s.okDay });
  } return out;
}
const med = a => { if (!a.length) return 0; a.sort((x, y) => x - y); return a[a.length >> 1]; };
export function sum(L) {
  const r = { n: L.length, ok: 0, pts: 0, f: 0, fok: 0, last: 0, topics: Object.fromEntries(KEYS.map(k => [k, { n: 0, ok: 0 }])), who: new Set(), days: new Map(), fixed: 0 }, T = [];
  for (const x of L) { r.pts += x.pts; r.who.add(x.p); if (x.t > r.last) r.last = x.t; const t = r.topics[x.k] || { n: 0, ok: 0 }, d = r.days.get(x.day) || { d: x.day, n: 0, ok: 0, pts: 0 }; t.n++; d.n++; d.pts += x.pts; if (x.first) r.f++; if (x.ok) { r.ok++; t.ok++; d.ok++; if (x.first) r.fok++; } if (x.ms > 0 && x.ms < 12e4) T.push(x.ms); r.days.set(x.day, d); }
  r.days = [...r.days.values()].sort((a, b) => a.d - b.d); r.acc = r.n ? r.ok / r.n : 0; r.facc = r.f ? r.fok / r.f : 0; r.ms = med(T); r.grade = grade(r.ok, r.n); r.weak = KEYS.filter(k => r.topics[k].n >= TNEED && state(r.topics[k].ok, r.topics[k].n)[0] !== 'good').sort((a, b) => r.topics[a].ok / r.topics[a].n - r.topics[b].ok / r.topics[b].n); return r;
}
/** За учнями: ключ учня → підсумок. */
export const byPupil = L => { const m = new Map(); for (const x of L) (m.get(x.p) || m.set(x.p, []).get(x.p)).push(x); return new Map([...m].map(([k, v]) => [k, sum(v)])); };
/** Запитання від найважчого. pick — як часто обирали кожен варіант. */
export function byAsk(L, min = 3) { const m = new Map(); for (const x of L) { const a = m.get(x.id) || { q: x.q, n: 0, ok: 0, pick: [0, 0, 0, 0] }; a.n++; if (x.ok) a.ok++; a.pick[x.pick]++; m.set(x.id, a); } return [...m.values()].filter(a => a.n >= min).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n); }
/** Якщо днів забагато для стовпчиків, складаємо їх у тижні. */
export function slots(days, max = 31) { if (days.length <= max) return { week: false, L: days }; const m = new Map(); for (const d of days) { const t = new Date(dayTime(d.d) * 1000); t.setDate(t.getDate() - (t.getDay() + 6) % 7); const k = dayOf(t / 1000 + 7200), s = m.get(k) || { d: k, n: 0, ok: 0, pts: 0 }; s.n += d.n; s.ok += d.ok; s.pts += d.pts; m.set(k, s); } return { week: true, L: [...m.values()].slice(-max) }; }
/** Остання помилка в кожному запитанні, яке учень досі не виправив. */
export const open = L => { const m = new Map(); for (const x of L) m.set(x.p + x.id, x); return [...m.values()].filter(x => !x.ok).sort((a, b) => b.t - a.t); };
/** Сигнали для вчителя: хто просів, кому важко, хто зник, хто росте. По одному, найважливішому, на учня. */
export function signals(pp, L, t = Date.now() / 1000) {
  const D = 86400, m = new Map(); for (const x of L) (m.get(x.p) || m.set(x.p, []).get(x.p)).push(x); const out = [], ac = l => l.filter(x => x.ok).length / l.length, pr = v => Math.round(v * 100);
  for (const p of pp) { const l = m.get(p.id) || [], a = l.filter(x => x.t > t - 7 * D), b = l.filter(x => x.t <= t - 7 * D && x.t > t - 37 * D), c = l.filter(x => x.t > t - 30 * D), last = l.reduce((q, x) => Math.max(q, x.t), 0), d = a.length >= NEED && b.length >= NEED ? ac(a) - ac(b) : 0;
    if (d <= -.15) out.push({ p, k: 'drop', s: 3 - d, w: `точність впала: було ${pr(ac(b))} %, за тиждень ${pr(ac(a))} %` }); else if (c.length >= NEED && ac(c) < .5) out.push({ p, k: 'low', s: 2 + (.5 - ac(c)), w: `правильних лише ${pr(ac(c))} % за місяць` }); else if (last && t - last > 14 * D) out.push({ p, k: 'idle', s: 1 + Math.min(.9, (t - last) / D / 400), w: `не відповідає вже ${Math.floor((t - last) / D)} дн.` }); else if (!last && t - (p.at || t) > 7 * D) out.push({ p, k: 'idle', s: 1, w: 'ще не відповідав' }); else if (d >= .15) out.push({ p, k: 'grow', s: d, w: `зростає: було ${pr(ac(b))} %, за тиждень ${pr(ac(a))} %` }); }
  return out.sort((x, y) => y.s - x.s);
}
/** Зміна точності за тиждень проти попереднього місяця, у відсоткових пунктах. null — даних замало. */
export function trend(l, t = Date.now() / 1000) { const D = 86400, a = l.filter(x => x.t > t - 7 * D), b = l.filter(x => x.t <= t - 7 * D && x.t > t - 37 * D); if (a.length < 5 || b.length < 5) return null; const q = z => z.filter(x => x.ok).length / z.length; return Math.round((q(a) - q(b)) * 100); }
