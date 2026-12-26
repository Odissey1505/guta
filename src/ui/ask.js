/* «Переплавка»: поки звір відновлюється, можна передбачити шлях променя. Не обов'язково.
   Картинку й правильну відповідь рахує той самий фізичний рушій, що й бій. */
import * as O from '../core/optics.js';
import { pick, shuffle, mark, OWN, isOwn } from '../data/questions.js';
import { FIG } from '../data/atlas.js';
import { esc } from './hud.js';
import { pic } from '../book/les.js';
const D = Math.PI / 180;
export function makeAsk(rnd = Math.random, only) {
  const kind = only || ['mirror', 'mirror', 'slab', 'tir', 'two'][rnd() * 5 | 0], W = 10, H = 6; let obs = [], e, q, why; const wall = [O.box('wall', 5, -.3, 12, .6), O.box('wall', 5, 6.3, 12, .6), O.box('wall', 10.3, 3, .6, 8), O.box('wall', -.3, 3, .6, 8)];
  if (kind === 'mirror') { const a = (24 + rnd() * 24) * D, up = rnd() < .5; obs = [O.mirror(5, up ? .7 : 5.3, 7, Math.PI / 2)]; e = { x: 5 - Math.tan(a) * 4, y: up ? 4.7 : 1.3, a: Math.atan2(up ? -4 : 4, Math.tan(a) * 4) }; q = 'Куди відіб’ється промінь?'; why = 'Кут відбивання дорівнює куту падіння.'; }
  if (kind === 'two') { obs = [O.mirror(6.4, 1.4, 2.6, Math.PI * .75), O.mirror(6.4, 4.8, 2.6, Math.PI * 1.25 + (rnd() - .5) * .5)]; e = { x: .4, y: 1.4, a: 0 }; q = 'Два дзеркала. Де вийде промінь?'; why = 'Закон відбивання працює на кожному дзеркалі окремо.'; }
  if (kind === 'slab') { obs = [O.box('glass', 5, 3, 2.6, 6.4, 0, { n: 1.5 })]; const a = (28 + rnd() * 22) * D * (rnd() < .5 ? 1 : -1); e = { x: .4, y: a > 0 ? .9 : 5.1, a }; q = 'Промінь іде крізь скло. Де вийде?'; why = 'Після плоскої шибки промінь паралельний початковому, лише трохи зсунутий.'; }
  if (kind === 'tir') { obs = [O.box('glass', 5, 4.3, 11, 3.4, 0, { n: 1.5 })]; const a = -(28 + rnd() * 12) * D; e = { x: 1.2, y: 5.4, a, inside: 1 }; q = 'Промінь у склі дійшов до межі з повітрям. Куди далі?'; why = 'Кут до перпендикуляра більший за 42°, тож світло повністю відбивається.'; }
  const tr = (ob, ang = e.a) => O.trace([...ob, ...wall], e.x, e.y, ang, { len: 40, bounces: 5 }); let T; if (kind === 'tir') { const dx = Math.cos(e.a), dy = Math.sin(e.a), k = (2.6 - e.y) / dy; T = [{ x1: e.x, y1: e.y, x2: e.x + dx * k, y2: 2.6 }, { x1: e.x + dx * k, y1: 2.6, x2: Math.min(9.7, e.x + dx * k * 2), y2: 5.4 }]; } else T = tr(obs).map(s => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));
  const end = T.at(-1), P = { x: end.x2, y: end.y2 }, o = { x: end.x1, y: end.y1 }, base = Math.atan2(P.y - o.y, P.x - o.x), hit = a => { const h = O.cast(wall, o.x, o.y, Math.cos(a), Math.sin(a), 30); return { x: h.x, y: h.y }; }; const dl = kind === 'tir' ? [-(base) * 2.1, -base * .9] : kind === 'slab' ? [.34, -.34] : [.42, -.42]; let opts = [{ ...P, ok: 1 }, { ...hit(base + dl[0]) }, { ...hit(base + dl[1]) }]; if (kind === 'tir') { opts = [{ ...P, ok: 1 }, { x: 9.6, y: 1.9 }, { x: o.x + 1.2, y: .4 }]; }
  opts.sort((a, b) => a.y - b.y || a.x - b.x); return { kind, q, why, obs, e, T, opts };
}
export function drawAsk(cv, A, show, t = 1) {
  const c = cv.getContext('2d'), r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(100, r.width * d); cv.height = cv.width * .6; const k = cv.width / 10; c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#150d19'; c.fillRect(0, 0, 10, 6);
  for (const o of A.obs) { c.beginPath(); o.pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); if (o.kind === 'mirror') { c.strokeStyle = '#d2904a'; c.lineWidth = .3; c.stroke(); c.strokeStyle = '#e8f2ff'; c.lineWidth = .14; c.stroke(); } else { c.closePath(); c.fillStyle = 'rgba(170,235,220,.24)'; c.fill(); c.strokeStyle = 'rgba(220,255,245,.7)'; c.lineWidth = .06; c.stroke(); } }
  const segs = show ? A.T : A.T.slice(0, 1); c.lineCap = 'round'; for (const [w, s] of [[.34, 'rgba(255,120,60,.3)'], [.1, '#ffd9a0']]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); segs.forEach((g, i) => { if (!i) c.moveTo(g.x1, g.y1); c.lineTo(g.x2, g.y2); }); c.stroke(); } void t; c.fillStyle = '#d2904a'; c.beginPath(); c.arc(A.e.x, A.e.y, .28, 0, 7); c.fill();
  A.opts.forEach((o, i) => { const x = Math.min(9.45, Math.max(.55, o.x)), y = Math.min(5.45, Math.max(.55, o.y)); c.fillStyle = show && o.ok ? '#9be24a' : '#f7ead2'; c.beginPath(); c.arc(x, y, .5, 0, 7); c.fill(); c.fillStyle = '#1c1220'; c.font = '700 .72px Sofia,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('АБВ'[i], x, y + .04); });
}

/* ---------- Спільний показ запитання: бій, Академія, вправи, перегляд у кабінеті ---------- */
/** Наступне запитання. q0 — конкретне (вправа за уроком), інакше вибираємо за темою. */
export function nextAsk(G, topic, recent, q0) {
  const T = topic || 'all'; let q = q0, A = null; if (!q && ['all', 'mirror', 'refract'].includes(T) && Math.random() < (T === 'all' ? .08 : .18)) do A = makeAsk(); while (T === 'mirror' && !['mirror', 'two'].includes(A.kind) || T === 'refract' && ['mirror', 'two'].includes(A.kind));
  if (!A && !q) q = pick(G.save, T, recent); const key = q ? q.id : 'ray.' + A.kind; if (q?.id.startsWith('ray.')) { A = makeAsk(Math.random, q.id.slice(4)); q = null; }
  const opts = A ? A.opts.map((o, i) => ['АБВ'[i], o.ok ? 1 : 0, o.ok ? 0 : 1]) : shuffle(q); return { q, A, key, opts, hard: q?.d === 2, text: A ? A.q : q.q, why: A ? A.why : q.w || (q.ok ? 'Правильно: ' + q.ok : ''), miss: q || { q: A.q, ok: 'Промінь ' + opts.find(o => o[1])[0], w: A.why, topic: ['mirror', 'two'].includes(A.kind) ? 'mirror' : 'refract' } };
}
/** Малюнок: із бази (ідентифікатор), щойно вибраний (data:) або схема з Атласу (fig:). */
export const figure = (v, cls = '') => !v ? '' : v.startsWith('fig:') ? FIG[v.slice(4)] ? `<svg class="pim ${cls}" viewBox="0 0 240 130" role="img" aria-label="Малюнок до запитання">${FIG[v.slice(4)]()}</svg>` : '' : `<img class="pim ${cls}" ${v.startsWith('data:image/') ? `src="${esc(v)}"` : `data-pic="${esc(v)}"`} alt="Малюнок до запитання" draggable="false">`;
export const askHTML = (a, touch) => { const P = a.opts.some(o => o[3]); return `${a.A ? '<canvas></canvas>' : a.q.img ? `<button class="zmb" data-zm aria-label="Збільшити малюнок">${figure(a.q.img)}</button>` : ''}<h3>${esc(a.text)}</h3><div class="qo ${a.A ? 'row' : P ? 'pics' : ''}">${a.opts.map(([t, , , im], i) => `<button data-i="${i}"><kbd>${a.A && touch ? '' : i + 1}</kbd>${im ? figure(im) : ''}<span>${esc(t)}</span></button>`).join('')}</div><div class="qw" role="status"></div>`; };
/** Домальовує промінь, підвантажує малюнки, вмикає збільшення. */
export function askFill(e, a) {
  const cv = e.querySelector('canvas'); if (cv && a.A) requestAnimationFrame(() => drawAsk(cv, a.A, false)); fillPics(e); const z = e.querySelector('[data-zm]'); if (z) z.onclick = ev => { ev.stopPropagation(); zoom(z.innerHTML); }; return cv;
}
export function fillPics(e) { e.querySelectorAll('img[data-pic]').forEach(async m => { m.classList.add('wt'); const d = await pic(m.dataset.pic); if (d) m.src = d; else { m.replaceWith(Object.assign(document.createElement('em'), { className: 'nop', textContent: 'Малюнок не завантажився' })); return; } m.classList.remove('wt'); }); }
export function zoom(html) { const d = document.createElement('div'); d.className = 'zoom'; d.innerHTML = html; const off = e => { if (e.type === 'keydown' && !['Escape', 'Enter', 'Space'].includes(e.code)) return; e.preventDefault(); e.stopPropagation(); removeEventListener('keydown', off, true); d.remove(); }; d.onclick = off; addEventListener('keydown', off, true); document.body.append(d); }
/** Відповідь: фарбує варіанти й записує, куди слід. Повертає true, якщо правильно. */
export function askTake(G, e, a, i, ms, src, dry) {
  const ok = !!a.opts[i][1]; if (!dry) { G.know(a.key, a.opts[i][2], ms, src); if (a.q) mark(G.save, a.q, ok); else G.answer(ok, a.A.kind); } if (a.q || dry) G.audio.play(ok ? 'ok' : 'bad'); const cv = e.querySelector('canvas'); if (cv && a.A) drawAsk(cv, a.A, true);
  e.querySelectorAll('.qo button').forEach((x, j) => { x.disabled = true; x.className = a.opts[j][1] ? 'y' : j === i ? 'n' : 'z'; x.querySelector('kbd').textContent = a.opts[j][1] ? '✓' : j === i ? '✕' : ''; }); return ok;
}
/** Чи треба ще дочекатися уроку вчителя. */
export const waits = t => isOwn(t) && !OWN.get(t);
