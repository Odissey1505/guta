/* Геометрична оптика гри. Чистий модуль без графіки: його використовують
   симуляція бою, боти, місії та автотести.

   Реальне: перетин променів з об'єктами, закон відбивання, закон Снелліуса,
   повне внутрішнє відбивання, v = c/n у склі, дисперсія n(λ), фільтри, тінь і півтінь.
   Умовне: пульси летять повільно, розкид n(λ) у призмі збільшено, Френелеве часткове
   відбивання й поглинання в склі не враховано. */
import { clamp, closest } from './math.js';

export const R = 1, G = 2, B = 4, W = 7;
export const N_AIR = 1, N_GLASS = 1.5, N_WATER = 1.33;
export const N_PRISM = { [R]: 1.42, [G]: 1.54, [B]: 1.68 }; // справжній кронглас: 1.514 / 1.519 / 1.528

/* ---------- Об'єкти ---------- */
let uid = 1;
const finish = o => {
  o.id = uid++;
  o.edges = [];
  const p = o.pts, m = o.open ? p.length - 1 : p.length;
  for (let i = 0; i < m; i++) {
    const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    o.edges.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], nx: dy / l, ny: -dx / l });
  }
  o.box = p.reduce((q, [x, y]) => [Math.min(q[0], x), Math.min(q[1], y), Math.max(q[2], x), Math.max(q[3], y)], [1e9, 1e9, -1e9, -1e9]);
  return o;
};
/** Вершини йдуть так, щоб нормаль (dy,-dx) дивилася назовні. */
function orient(pts) { let s = 0; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }); return s < 0 ? pts.slice().reverse() : pts; }
export function poly(kind, pts, extra = {}) { return finish({ kind, ...extra, pts: orient(pts) }); }
export function box(kind, x, y, w, h, rot = 0, extra = {}) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return poly(kind, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), { x, y, w, h, rot, ...extra });
}
export function disc(kind, x, y, r, n = 14, extra = {}) { return poly(kind, Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 6.28318), y + r * Math.sin(i / n * 6.28318)]), { x, y, r, round: true, ...extra }); }
/** Двоопукла лінза: перетин двох кіл радіуса rad, діаметр d, головна оптична вісь — кут ang. */
export function lens(x, y, d, rad, ang, extra = {}) {
  const half = Math.asin(d / 2 / rad), off = rad * Math.cos(half), k = 14, pts = [];
  for (let i = 0; i <= k; i++) { const a = -half + 2 * half * i / k; pts.push([rad * Math.cos(a) - off, rad * Math.sin(a)]); }
  for (let i = 1; i < k; i++) { const a = -half + 2 * half * i / k; pts.push([-(rad * Math.cos(a) - off), -rad * Math.sin(a)]); }
  const c = Math.cos(ang), s = Math.sin(ang);
  return poly('glass', pts.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), { x, y, r: d / 2, n: N_GLASS, lens: true, ang, c1: [x - off * c, y - off * s], c2: [x + off * c, y + off * s], ...extra });
}
/** Дзеркало: двобічний відрізок. ang — напрям нормалі. */
export function mirror(x, y, len, ang, extra = {}) { const m = { kind: 'mirror', x, y, len, open: true, turnable: true, ...extra }; m.pts = [[0, 0], [0, 0]]; finish(m); setMirror(m, ang); return m; }
export function setMirror(m, ang) {
  m.ang = ang; const tx = -Math.sin(ang), ty = Math.cos(ang), h = m.len / 2, e = m.edges[0];
  m.pts[0][0] = e.ax = m.x - tx * h; m.pts[0][1] = e.ay = m.y - ty * h; m.pts[1][0] = e.bx = m.x + tx * h; m.pts[1][1] = e.by = m.y + ty * h;
  e.nx = Math.cos(ang); e.ny = Math.sin(ang);
  m.box = [Math.min(e.ax, e.bx) - .01, Math.min(e.ay, e.by) - .01, Math.max(e.ax, e.bx) + .01, Math.max(e.ay, e.by) + .01];
}
export function filter(x1, y1, x2, y2, color, extra = {}) { return finish({ kind: 'filter', open: true, color, pts: [[x1, y1], [x2, y2]], x: (x1 + x2) / 2, y: (y1 + y2) / 2, ...extra }); }

/* ---------- Перетин променя з об'єктами ---------- */
export function rayBox(ox, oy, ix, iy, b, max) {
  let t0 = 0, t1 = max, a = (b[0] - ox) * ix, c = (b[2] - ox) * ix;
  if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return false;
  a = (b[1] - oy) * iy; c = (b[3] - oy) * iy;
  if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c;
  return t0 <= t1;
}
const EPS = 1e-4;
const inv = d => Math.abs(d) < 1e-9 ? 1e9 * (d < 0 ? -1 : 1) : 1 / d;
/** Найближчий перетин. pick(o) відсіює зайві об'єкти. */
export function cast(obs, ox, oy, dx, dy, max, pick) {
  const ix = inv(dx), iy = inv(dy); let bt = max, bo = null, be = null;
  for (let k = 0; k < obs.length; k++) {
    const o = obs[k]; if (o.off || o.ghost || (pick && !pick(o)) || !rayBox(ox, oy, ix, iy, o.box, bt)) continue;
    for (let j = 0; j < o.edges.length; j++) {
      const e = o.edges[j], ex = e.bx - e.ax, ey = e.by - e.ay, den = dx * ey - dy * ex;
      if (den > -1e-12 && den < 1e-12) continue;
      const qx = e.ax - ox, qy = e.ay - oy, t = (qx * ey - qy * ex) / den; if (t < EPS || t >= bt) continue;
      const u = (qx * dy - qy * dx) / den; if (u < 0 || u > 1) continue;
      bt = t; bo = o; be = e;
    }
  }
  if (!bo) return null;
  const h = { t: bt, o: bo, nx: be.nx, ny: be.ny, x: ox + dx * bt, y: oy + dy * bt };
  if (bo.lens) { // нормаль гладкої сферичної поверхні, а не грані
    const c = be.nx * Math.cos(bo.ang) + be.ny * Math.sin(bo.ang) > 0 ? bo.c1 : bo.c2, l = Math.hypot(h.x - c[0], h.y - c[1]); h.nx = (h.x - c[0]) / l; h.ny = (h.y - c[1]) / l;
  }
  return h;
}
export function castCircle(ox, oy, dx, dy, cx, cy, r) { const fx = cx - ox, fy = cy - oy, p = fx * dx + fy * dy; if (p < 0) return Infinity; const q = fx * fx + fy * fy - p * p; if (q > r * r) return Infinity; return Math.max(0, p - Math.sqrt(r * r - q)); }

/* ---------- Закони на межі ---------- */
export function reflect(dx, dy, nx, ny) { const k = 2 * (dx * nx + dy * ny); return [dx - k * nx, dy - k * ny]; }
/** Закон Снелліуса у векторній формі. n1 → n2. Повертає null при повному внутрішньому відбиванні. */
export function refract(dx, dy, nx, ny, n1, n2) {
  let c = -(dx * nx + dy * ny); if (c < 0) { nx = -nx; ny = -ny; c = -c; }
  const e = n1 / n2, s2 = e * e * (1 - c * c); if (s2 > 1) return null;
  const k = e * c - Math.sqrt(1 - s2); return [e * dx + k * nx, e * dy + k * ny];
}
export const critical = (n1, n2 = 1) => n1 > n2 ? Math.asin(n2 / n1) : null;
export const indexOf = (o, mask) => o.prism ? (N_PRISM[mask] || N_PRISM[G]) : (o.n || N_GLASS);
/** Кут падіння, рад. */
export const incidence = (dx, dy, nx, ny) => Math.acos(clamp(Math.abs(dx * nx + dy * ny), 0, 1));

/**
 * Взаємодія променя з поверхнею. ray: {dx,dy,mask,inside}. Змінює ray,
 * повертає: 'stop' | 'mirror' | 'tir' | 'in' | 'out' | 'filter' | 'split' (біле світло в призмі).
 */
export function interact(hit, ray) {
  const o = hit.o;
  if (o.kind === 'mirror') { [ray.dx, ray.dy] = reflect(ray.dx, ray.dy, hit.nx, hit.ny); return 'mirror'; }
  if (o.kind === 'filter') { const m = ray.mask & o.color; if (!m) return 'stop'; ray.mask = m; return 'filter'; }
  if (o.kind === 'glass') {
    const entering = ray.dx * hit.nx + ray.dy * hit.ny < 0;
    if (entering && o.prism && ray.mask !== R && ray.mask !== G && ray.mask !== B) return 'split';
    const n = indexOf(o, ray.mask), d = entering ? refract(ray.dx, ray.dy, hit.nx, hit.ny, 1, n) : refract(ray.dx, ray.dy, hit.nx, hit.ny, n, 1);
    if (!d) { [ray.dx, ray.dy] = reflect(ray.dx, ray.dy, hit.nx, hit.ny); return 'tir'; }
    ray.dx = d[0]; ray.dy = d[1]; ray.inside = entering ? o : null; return entering ? 'in' : 'out';
  }
  return 'stop';
}

/**
 * Трасування неперервного променя. circles — непрозорі круги (звірі, приймачі).
 * Повертає ламані: [{x1,y1,x2,y2,mask,I,ev,ang,hit,circle}], ev — що сталося в кінці відрізка.
 */
export function trace(obs, x, y, ang, o = {}) {
  const out = [], q = [{ x, y, dx: Math.cos(ang), dy: Math.sin(ang), mask: o.mask ?? W, I: o.I ?? 1, inside: null, len: o.len ?? 90, n: 0 }];
  const maxN = o.bounces ?? 14, circles = o.circles || [], links = o.links || [];
  while (q.length && out.length < 80) {
    const r = q.pop(); let guard = 0;
    while (guard++ < 60) {
      const h = cast(obs, r.x, r.y, r.dx, r.dy, r.len, o.pick); let t = h ? h.t : r.len, circ = null, link = null;
      for (const c of circles) { if (c === r.skip) continue; const k = castCircle(r.x, r.y, r.dx, r.dy, c.x, c.y, c.r); if (k < t) { t = k; circ = c; } }
      for (const l of links) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) { if (r.skipL === l) continue; const k = castCircle(r.x, r.y, r.dx, r.dy, a.x, a.y, .6); if (k < t) { t = k; circ = null; link = [l, a, b]; } }
      const s = { x1: r.x, y1: r.y, x2: r.x + r.dx * t, y2: r.y + r.dy * t, mask: r.mask, I: r.I, ev: null, dx: r.dx, dy: r.dy, inside: !!r.inside };
      out.push(s); r.len -= t;
      if (link) { s.ev = 'fiber'; s.x2 = link[1].x; s.y2 = link[1].y; r.x = link[2].x; r.y = link[2].y; r.skipL = link[0]; const da = link[1] === link[0].a ? link[0].db : link[0].da; if (da != null) { r.dx = Math.cos(da); r.dy = Math.sin(da); } if (++r.n > maxN) break; continue; }
      if (circ) { s.ev = 'circle'; s.circle = circ; break; }
      if (!h) { s.ev = 'far'; break; }
      s.hit = h.o; s.nx = h.nx; s.ny = h.ny; s.ang = incidence(r.dx, r.dy, h.nx, h.ny);
      const ev = interact(h, r); s.ev = ev; r.x = s.x2; r.y = s.y2; r.skipL = null;
      if (ev === 'stop') break;
      if (ev === 'split') { for (const m of [R, G, B]) if (r.mask & m) { const c = { ...r, mask: m, I: r.I / 3 * (r.mask === W ? 1 : 1.5) }; interact(h, c); q.push(c); } break; }
      if (ev === 'filter') { let a = 0, b = 0; for (const m of [1, 2, 4]) { if (s.mask & m) a++; if (r.mask & m) b++; } r.I *= b / a; }
      if (++r.n > maxN || r.len <= .01) break;
    }
  }
  return out;
}

/* ---------- Протяжне джерело: тінь і півтінь ---------- */
const opaque = o => o.kind === 'wall';
/** Частка диска лампи (0..1), яку видно з точки: 0 — повна тінь, 0<v<1 — півтінь. */
export function lampVisible(obs, L, x, y, samples = 7) {
  const dx = L.x - x, dy = L.y - y, d = Math.hypot(dx, dy); if (d > L.range) return 0; if (d < L.r + .05) return 1;
  const tx = -dy / d, ty = dx / d; let v = 0;
  for (let i = 0; i < samples; i++) { const k = ((i + .5) / samples * 2 - 1) * L.r, ex = dx + tx * k, ey = dy + ty * k, l = Math.hypot(ex, ey); if (!cast(obs, x, y, ex / l, ey / l, l - .02, opaque)) v++; }
  return v / samples;
}
export const falloff = (L, d) => { const k = clamp(1 - d / L.range, 0, 1); return k * k * (3 - 2 * k); };
export function lightAt(obs, lamps, x, y, samples = 7) { let s = 0; for (const L of lamps) { const f = falloff(L, Math.hypot(L.x - x, L.y - y)) * (L.I ?? 1); if (f > .02) s += f * lampVisible(obs, L, x, y, samples); } return s; }
/** Многокутник видимості з точки (для карти освітлення). Ребра стін, звернені до лампи,
    розкладено по 96 кутових секторах, тож кожен промінь перевіряє лише кілька ребер. */
const BN = 96, bins = Array.from({ length: BN }, () => []);
export function visFan(obs, x, y, range) {
  for (const b of bins) b.length = 0; const an = [], n = 28, K = BN / 6.2831853; for (let i = 0; i < n; i++) an.push(-Math.PI + i / n * 6.28318);
  for (const o of obs) {
    if (o.off || o.ghost || o.kind !== 'wall') continue; const P = o.pts, N = P.length, A = o._a || (o._a = new Float32Array(N)); for (let i = 0; i < N; i++) A[i] = Math.atan2(P[i][1] - y, P[i][0] - x);
    let front = false; for (let i = 0; i < N; i++) { const e = o.edges[i], f = (x - e.ax) * e.nx + (y - e.ay) * e.ny > 0; o._f = o._f || []; o._f[i] = f; if (f) front = true; } if (!front) continue;
    for (let i = 0; i < N; i++) { const pv = o._f[(i + N - 1) % N], f = o._f[i]; if (f || pv) { if (f !== pv) an.push(A[i] - 1e-3, A[i], A[i] + 1e-3); else an.push(A[i]); } if (!f) continue; const a0 = A[i], a1 = A[(i + 1) % N]; let d = a1 - a0; if (d > Math.PI) d -= 6.2831853; if (d < -Math.PI) d += 6.2831853; const s0 = d < 0 ? a0 + d : a0, w = Math.abs(d); const k0 = Math.floor((s0 + Math.PI - .004) * K), k1 = Math.floor((s0 + w + Math.PI + .004) * K); for (let k = k0; k <= k1; k++) bins[((k % BN) + BN) % BN].push(o.edges[i]); }
  }
  an.sort((a, b) => a - b); const out = new Float32Array(an.length * 2);
  for (let i = 0; i < an.length; i++) { const a = an[i], dx = Math.cos(a), dy = Math.sin(a), L = bins[((Math.floor((a + Math.PI) * K) % BN) + BN) % BN]; let bt = range; for (let j = 0; j < L.length; j++) { const e = L[j], ex = e.bx - e.ax, ey = e.by - e.ay, den = dx * ey - dy * ex; if (den > -1e-12 && den < 1e-12) continue; const qx = e.ax - x, qy = e.ay - y, t = (qx * ey - qy * ex) / den; if (t < 1e-4 || t >= bt) continue; const u = (qx * dy - qy * dx) / den; if (u >= 0 && u <= 1) bt = t; } out[i * 2] = x + dx * bt; out[i * 2 + 1] = y + dy * bt; }
  return out;
}

/* ---------- Дзеркальна наводка ---------- */
/** Яку нормаль має мати дзеркало, щоб промінь напряму d пішов у точку target (бісектриса). */
export function normalFor(m, dx, dy, tx, ty) { const ex = tx - m.x, ey = ty - m.y, l = Math.hypot(ex, ey) || 1; return Math.atan2(ey / l - dy, ex / l - dx); }
/** Уявне зображення точки в плоскому дзеркалі. */
export function image(m, x, y) { const e = m.edges[0], k = 2 * ((x - m.x) * e.nx + (y - m.y) * e.ny); return { x: x - k * e.nx, y: y - k * e.ny }; }

/** Виштовхнути коло з непрохідних об'єктів. */
export function pushOut(obs, p, r) {
  for (let it = 0; it < 2; it++) for (const o of obs) {
    if (o.off || o.walk) continue;
    if (o.kind === 'mirror') { const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), m = r + .42; if (d < m && d > 1e-6) { p.x = o.x + dx / d * m; p.y = o.y + dy / d * m; } continue; }
    const b = o.box; if (p.x < b[0] - r || p.x > b[2] + r || p.y < b[1] - r || p.y > b[3] + r) continue;
    if (o.round && !o.lens) { const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), m = r + o.r; if (d < m && d > 1e-6) { p.x = o.x + dx / d * m; p.y = o.y + dy / d * m; } continue; }
    let inside = !o.open, best = 1e9, bx = 0, by = 0, bn = null;
    for (const e of o.edges) { if ((p.x - e.ax) * e.nx + (p.y - e.ay) * e.ny > 0) inside = false; const c = closest(p.x, p.y, e.ax, e.ay, e.bx, e.by), d = Math.hypot(p.x - c.x, p.y - c.y); if (d < best) { best = d; bx = c.x; by = c.y; bn = e; } }
    if (inside) { p.x = bx + bn.nx * (r + .001); p.y = by + bn.ny * (r + .001); }
    else if (best < r) { const k = best > 1e-6 ? r / best : 0; if (k) { p.x = bx + (p.x - bx) * k; p.y = by + (p.y - by) * k; } }
  }
  return p;
}
