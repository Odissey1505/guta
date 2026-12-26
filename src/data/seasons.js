/* Навчальний рік — сезон, розділ підручника — підсезон. Тут назви, теми, нагороди й підрахунок балів.
   Новий розділ: дописати його теми та нагороди й поставити ready. Екрани й база зміняться самі. */
import { ALL } from './questions.js';
export const SEASONS = {
  r4: { n: 'Скляні звірі', ch: 'Розділ IV', t: 'Світлові явища', ready: 1, topics: ['nature', 'shadow', 'mirror', 'refract', 'wave', 'color'], aw: { a: ['Веселкове скло', 'Колір переливається, коли герой повертається. Наче світло у призмі.'], b: ['Кришталева огранка', 'Тіло вкривається гранями, і кожна ловить світло по-своєму.'], c: ['Світлячок', 'Маленький супутник, який літає поруч.'], g: ['Жива іскра', 'Довкола героя здіймаються теплі іскри.'], t: ['Печатка майстра', 'Під ногами світиться коло з клеймом Гути.'] },
    st: [[25, 'Шарф-спектр', 'Смуги йдуть від червоної до фіолетової, як у веселці.', 'sf'], [50, 'Вечірнє скло', 'Унизу бурштинове, угорі синє. Наче небо після заходу сонця.', 'gl'], [75, 'Мале затемнення', 'Темний диск із сяйвом довкола. Так виглядає Сонце під час повного затемнення.', 'ex']] },
  r5: { n: 'Далекий зір', ch: 'Розділ V', t: 'Оптичні прилади', topics: [], aw: {} },
  r6: { n: 'Серце атома', ch: 'Розділ VI', t: 'Атомна і ядерна фізика', topics: [], aw: {} },
  r7: { n: 'Живе місто', ch: 'Розділ VII', t: 'Фізика в житті', topics: [], aw: {} }
};
export const CHS = Object.keys(SEASONS), NOW = 'r4', chOf = t => CHS.find(c => SEASONS[c].topics.includes(t)) || NOW;
/** Вид нагороди: за що дають, наскільки рідкісна, куди вдягається (gl — скло, ex — супутник). */
export const KIND = { a: ['Перше місце', 'Унікальна', 'gl'], b: ['Призове місце', 'Рідкісна', 'gl'], g: ['Найбільший поступ', 'Рідкісна', 'ex'], t: ['Відзнака вчителя', 'Рідкісна', 'ex'], c: ['За розділ', 'Нагорода розділу', 'ex'] };
/** Код речі: розділ і вид, наприклад r4a. Цифра — сходинка: r41 відкривається сама, щойно набрано st[0][0] балів. sf — шарф. */
export const thing = id => { const s = SEASONS[String(id).slice(0, 2)], k = String(id).slice(2), u = /^[1-9]$/.test(k) && s?.st?.[k - 1]; if (u) return { id, ch: id.slice(0, 2), k, at: u[0], name: u[1], text: u[2], slot: u[3] }; return s?.aw[k] && KIND[k] ? { id, ch: id.slice(0, 2), k, name: s.aw[k][0], text: s.aw[k][1], slot: KIND[k][2] } : null; };
export const wear = (v, slot) => { const t = typeof v === 'string' && v ? thing(v) : null; return t && t.slot === slot ? v : ''; };
/** Сходинки розділу: [код, скільки балів]. */
export const steps = (ch = NOW) => (SEASONS[ch].st || []).map((u, i) => thing(ch + (i + 1)));
export const MIN = 25, LATE = 14 * 86400;
/** Сума ваг запитань розділу: просте 1, середнє 2, складне 3. Те, що понад підручник, до суми не входить. */
const W = {}; const whole = ch => W[ch] ||= ALL.filter(q => SEASONS[ch].topics.includes(q.topic) && !q.ex && !q.far).reduce((s, q) => s + q.lv, 0);
/** Бали одного учня за розділ. L — його розібрані відповіді (stats.read), [from, to] — межі розділу в секундах. */
export function score(L, ch = NOW, from = 0, to = 1e11) {
  const T = new Set(SEASONS[ch].topics), Q = new Map(), D = new Map(); let n = 0, ok = 0, tm = 0; const half = [[0, 0], [0, 0]], X = L.filter(x => T.has(x.k) && x.t >= from && x.t <= to);
  X.forEach((x, i) => { n++; if (x.ok) ok++; const h = half[i < X.length / 2 ? 0 : 1]; h[1]++; if (x.ok) h[0]++; if (x.src === 1) tm++; D.set(x.day, (D.get(x.day) || 0) + 1); const s = Q.get(x.id) || [x.q, 0, 0]; s[x.ok ? 1 : 2]++; Q.set(x.id, s); });
  let w = 0, kn = 0; for (const [q, a, b] of Q.values()) if (a > b) { kn++; if (q.lv) w += q.lv; } // засвоєне: правильних більше, ніж помилок
  const know = Math.min(60, 60 * w / whole(ch)), days = [...D.values()].filter(v => v >= 10).length, keep = Math.min(20, days * 2), team = Math.min(20, tm / 5), r = v => Math.round(v);
  return { n, ok, kn, days, tm, know: r(know), keep: r(keep), team: r(team), pts: r(know) + r(keep) + r(team), up: n >= 40 ? half[1][0] / half[1][1] - half[0][0] / half[0][1] : 0 };
}
/** Таблиця групи: від найкращого. Однакові бали — однакове місце. Місце мають лише ті, хто набрав MIN. */
export function table(pp, L, ch, from, to, out = []) {
  const m = new Map(); for (const x of L) (m.get(x.p) || m.set(x.p, []).get(x.p)).push(x);
  const R = pp.map(p => ({ p, off: out.includes(p.id), ...score(m.get(p.id) || [], ch, from, to) })).sort((a, b) => a.off - b.off || b.pts - a.pts || b.kn - a.kn || a.p.name.localeCompare(b.p.name, 'uk')); let i = 0, pl = 0, last = -1; for (const r of R) { i++; if (r.off || r.pts < MIN) { r.place = 0; continue; } if (r.pts !== last) pl = i; last = r.pts; r.place = pl; } return R;
}
/** Найбільший поступ: точність другої половини відповідей проти першої. Лише поза трійкою, хоча б +5 пунктів. */
export const riser = R => R.filter(r => !r.off && r.pts >= MIN && r.place > 3 && r.up >= .05).sort((a, b) => b.up - a.up)[0] || null;
/** Кому що вручити: [учень, вид, місце, бали]. Нагороду розділу отримують усі, хто набрав MIN, і призери теж. */
export function gifts(R, mark) {
  const out = [], up = riser(R); for (const r of R) { if (!r.place) continue; const g = k => out.push([r.p.id, k, r.place, r.pts]); if (r.place === 1) g('a'); else if (r.place <= 3) g('b'); if (r === up) g('g'); g('c'); } const m = mark && R.find(r => r.p.id === mark && !r.off); if (m) out.push([m.p.id, 't', m.place, m.pts]); return out;
}
/** Що бачить клас: трійка й власне місце кожного. Повна таблиця лишається в учителя. */
export const snap = R => ({ n: R.filter(r => r.place).length, top: R.filter(r => r.place && r.place <= 3).slice(0, 6).map(r => [r.place, r.p.name, r.pts]), r: Object.fromEntries(R.filter(r => r.n && !r.off).map(r => [r.p.id, [r.place, r.pts]])) });
