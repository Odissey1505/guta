/* Банк запитань. Самі запитання лежать у файлах розділів (r4.js — розділ IV), тут вони складаються докупи.
   lv — рівень від 1 до 3, d: 2 — складне (★, подвійна мана). Правильна відповідь у рядку завжди перша, на екрані варіанти перемішуються. */
import { ATLAS } from './atlas.js';
import { R4, PICS } from './r4.js';
export const LEVEL = ['', 'просте', 'середнє', 'складне'];
/** Варіант словами, навіть якщо це малюнок: для звітів учителя. */
export const say = (q, i) => (i ? q.no[i - 1] : q.ok) || PICS[q.oi?.[i]?.slice(4)]?.[0] || 'варіант-малюнок';
const cnt = {}, opt = s => { const [t, f] = s.split('@'); return [t, f ? 'fig:' + f : '']; };
const row = s => { const [k, lv, q, ok, a, b, w, f] = s.split('|'), O = [ok, a, b].map(opt), id = k + (cnt[k] = (cnt[k] || 0) + 1); const n = parseInt(lv), far = +lv.split('>')[1] || 0; return { id, k, topic: ATLAS[k].k, q, ok: O[0][0], no: [O[1][0], O[2][0]], w, lv: n, d: n === 3 ? 2 : 1, ...(lv.includes('+') ? { ex: 1 } : {}), ...(far ? { far } : {}), ...(f ? { img: 'fig:' + f } : {}), ...(O.some(o => o[1]) ? { oi: O.map(o => o[1]) } : {}) }; };
/** ALL — усе, на що могли відповідати. QUESTIONS — те, що випадає зараз: без тем наступних параграфів (far). ex — понад підручник. */
export const ALL = [R4].flatMap(t => t.trim().split('\n').map(row)), QUESTIONS = ALL.filter(q => !q.far);
/* Уроки вчителя. Тема такого уроку — рядок «l:ідентифікатор». OWN: тема → { name, L: запитання }. */
export const OWN = new Map(), isOwn = t => typeof t === 'string' && t.startsWith('l:');
/** Скільки разів відповідали на власні запитання вчителя. Живе лише на цьому пристрої, щоб не роздувати профіль. */
const UK = 'guta.uq', uq = (() => { try { return JSON.parse(localStorage.getItem(UK) || '{}'); } catch { return {}; } })();
/** Наскільки учень готовий до рівнів 2 і 3 теми: спершу прості запитання, далі складніші. */
const READY = [0, 3, 4]; const ready = (save, L) => { const n = {}; for (const q of L) { const s = save.q[q.id]; if (s?.[0]) (n[q.topic] ||= [0, 0, 0, 0])[q.lv]++; } return q => { const c = n[q.topic] || [0, 0, 0, 0], up = !!save.lessons[q.topic]; return q.lv === 1 || q.lv === 2 && (up || c[1] >= READY[1]) || q.lv === 3 && c[2] >= READY[2] * (q.ex ? 2 : 1); }; };
/** Вибір запитання. Третина спроб повертає те, де була помилка; решта — нові за готовністю, а знайомі зрідка для повторення. Недавні не повторюються. */
export function pick(save, topic = 'all', recent = []) {
  const own = OWN.get(topic)?.L, L = own?.length ? own : QUESTIONS.filter(q => topic === 'all' || isOwn(topic) || q.topic === topic), last = recent.slice(-Math.min(recent.length, Math.max(1, L.length - 1))), st = q => q.les ? uq[q.id] : save.q[q.id], ok = own ? () => true : ready(save, L);
  const bad = L.filter(q => { const s = st(q); return s && s[1] > s[0] && !last.includes(q.id); }); if (bad.length && Math.random() < .34) return bad[Math.random() * bad.length | 0];
  const W = L.map(q => { if (last.includes(q.id)) return 1e-5; const s = st(q); return s ? s[1] > s[0] ? 3 : own ? 1 : .5 : ok(q) ? q.ex ? 1.2 : 3 : q.lv === 2 ? .3 : q.ex ? .01 : .05; }); let r = Math.random() * W.reduce((a, b) => a + b, 0); for (let i = 0; i < L.length; i++) if ((r -= W[i]) <= 0) return L[i]; return L[0];
}
/** Варіанти впереміш: [текст, чи правильний, номер для журналу (0 — правильна), малюнок]. «Точка 1, Точка 2…» лишаються за порядком номерів. */
const num = /^[А-Яа-яІіЇїЄєҐґ’]+ \d$/;
export const shuffle = q => { const o = [[q.ok, 1, 0, q.oi?.[0]], ...q.no.map((t, i) => [t, 0, i + 1, q.oi?.[i + 1]])]; for (let i = o.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [o[i], o[j]] = [o[j], o[i]]; } if (o.every(a => num.test(a[0]))) o.sort((a, b) => a[0].slice(-1) - b[0].slice(-1)); return o; };
export function mark(save, q, ok) { const m = q.les ? uq : save.q, s = m[q.id] || (m[q.id] = [0, 0]); s[ok ? 0 : 1]++; if (q.les) try { localStorage.setItem(UK, JSON.stringify(uq)); } catch { } if (ok && save.topics[q.topic] != null) save.topics[q.topic] = Math.min(100, save.topics[q.topic] + 2); }
