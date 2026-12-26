/* Боти. Знають лише те, що бачить їхня команда (sim.visible), пам'ятають останнє місце ворога 2 с,
   реагують із затримкою та цілять із похибкою, яка залежить від рівня. */
import * as O from '../core/optics.js';
import { wrapA, clamp, closest } from '../core/math.js';
import { sees } from './nav.js';
import { BEASTS } from './beasts.js';
/* err — похибка прицілу, react — затримка, think — як часто обирає хід, optics — рикошети, dodge — ухиляння, sup — здібність, fire — охота стріляти.
   gap — зайва пауза після пострілу, с. lead — наскільки цілить на випередження. weave — наскільки жваво рухається під вогнем.
   polite — на одного гравця одночасно полює лише один такий бот. Здоров'я, шкода й швидкість у всіх рівнів однакові. */
export const LEVELS = [
  { name: 'Учень', err: .3, react: .9, think: .75, optics: 0, dodge: 0, sup: .12, fire: .4, hold: 1.8, gap: .6, lead: .15, weave: .5, polite: true },
  { name: 'Підмайстер', err: .1, react: .32, think: .34, optics: .55, dodge: .3, sup: .7, fire: .8, hold: .7, gap: 0, lead: .8, weave: .8 },
  { name: 'Майстер', err: .045, react: .19, think: .22, optics: 1, dodge: .62, sup: 1, fire: 1, hold: .35, gap: 0, lead: .8, weave: .8 }
];
export class Bots {
  constructor(sim) { this.s = sim; this.mem = Array.from({ length: Math.max(6, sim.teams) }, () => ({})); this.b = {}; this.hunt = {}; }
  brain(p) { return this.b[p.id] || (this.b[p.id] = { t: this.s.rand() * .3, path: null, goal: null, job: 'fight', tgt: -1, seenT: 0, err: 0, errT: 0, str: 1, strT: 0, stuck: 0, lx: p.x, ly: p.y, pause: 0 }); }
  step(dt) {
    const s = this.s; if (s.over || s.count > 0) return;
    for (const p of s.ps) if (p.alive) for (let t = 0; t < s.teams; t++) if (p.team !== t) { const m = this.mem[t][p.id] || (this.mem[t][p.id] = { t: 0, seen: false }); if (s.visible(p, t)) { m.x = p.x; m.y = p.y; m.vx = p.vx; m.vy = p.vy; m.at = s.t; m.t = m.seen ? m.t + dt * 1.5 : 0; m.seen = true; } else m.seen = false; }
    if (s.mode === 'zoria') this.assign(dt);
    for (const p of s.ps) if (p.bot && p.alive) this.one(p, dt);
  }
  /** Розподіл ролей: один веде світло, один заважає чужому, решта воює. */
  assign(dt) {
    const s = this.s; this.at = (this.at || 0) - dt; if (this.at > 0) return; this.at = .5;
    for (const t of [0, 1]) {
      const bots = s.ps.filter(p => p.team === t && p.bot && p.alive); if (!bots.length) continue; for (const p of bots) this.brain(p).job = 'fight';
      const mine = s.flux[t], opp = s.flux[1 - t], need = s.map.multi ? 2 : 1; const free = new Set(bots);
      const take = (job, x, y, extra) => { let b = null, bd = 1e9; for (const p of free) { const d = Math.hypot(p.x - x, p.y - y) - (this.brain(p).last === job ? 5 : 0) + (p.hp / p.max < .35 ? 14 : 0); if (d < bd) { bd = d; b = p; } } if (b) { const q = this.brain(b); q.job = q.last = job; Object.assign(q, extra); free.delete(b); } };
      const jobs = this.lightJobs(t); let n = 0; for (const j of jobs) { if (n >= need) break; const human = s.ps.some(p => p.human && p.team === t && p.alive && (p.grab === j.dev.did || Math.hypot(p.x - j.dev.x, p.y - j.dev.y) < 2)); if (human) { n++; continue; } take('light', j.dev.x, j.dev.y, { dev: j.dev, to: j.to, from: j.from }); n++; }
      if (opp > 0 && free.size) { const seg = s.beams.filter(b => b.ev === 'circle' && b.circle.team === 1 - t)[0]; if (seg) take('block', (seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, { seg }); }
      if (mine > 0 && free.size > 1) { const seg = s.beams.filter(b => b.ev === 'circle' && b.circle.team === t)[0]; if (seg) take('guard', seg.x1, seg.y1, { gx: seg.x1, gy: seg.y1 }); }
    }
  }
  /** Які пристрої треба повернути, щоб світло дійшло до нашого горна. */
  lightJobs(t) {
    const s = this.s, out = []; const R = s.map.routes[t];
    if (s.map.multi) { for (const r of R) { const st = r[0]; if (!this.good(st)) out.push(st); } const b = s.beams; out.sort((a, c) => a.dev.did - c.dev.did); const order = out.slice(); if (this.pref == null) this.pref = [s.rand() < .5, s.rand() < .5]; if (this.pref[t]) order.reverse(); const have = R.length - out.length; return have >= 2 && s.score[t] >= s.score[1 - t] ? order.slice(0, 1) : order; }
    // Обираємо маршрут, у якому лишилося найменше роботи
    let best = null, bc = 1e9; this.rt = this.rt || [0, 0]; for (let i = 0; i < R.length; i++) { let c = i === this.rt[t] ? 0 : 1.2, f = null; for (const st of R[i]) if (!this.good(st)) { c += 1; f = f || st; } if (c < bc) { bc = c; best = f; this.nr = i; } } if (this.nr != null && s.rand() < .1) this.rt[t] = s.rand() < .5 ? this.nr : (s.rand() * R.length | 0); return best ? [best] : [];
  }
  want(st) { if (st.dev.turret) return Math.atan2(st.to.y - st.dev.y, st.to.x - st.dev.x); const h = this.s.hitDir[st.dev.did]; let dx, dy; if (h) [dx, dy] = h; else { dx = st.dev.x - st.from.x; dy = st.dev.y - st.from.y; const l = Math.hypot(dx, dy); dx /= l; dy /= l; } return O.normalFor(st.dev, dx, dy, st.to.x, st.to.y); }
  good(st) { const d = wrapA(this.want(st) - st.dev.ang); return Math.abs(d) < .03 || (!st.dev.turret && Math.abs(Math.abs(d) - Math.PI) < .03); }

  one(p, dt) {
    const s = this.s, b = this.brain(p), L = LEVELS[p.level ?? 1], I = p.in; I.fire = false; I.grab = false;
    if (p.path) return; b.t -= dt; b.strT -= dt; if (b.strT <= 0) { b.strT = .5 + s.rand() * .9; b.str = s.rand() < .5 ? -1 : 1; }
    b.errT -= dt; if (b.errT <= 0) { b.errT = .25; b.errG = (s.rand() + s.rand() + s.rand() - 1.5) * 1.5 * L.err; } b.err += ((b.errG || 0) - b.err) * dt * 6;
    // Ціль — серед видимих
    let tgt = null, bd = 1e9; const mem = this.mem[p.team]; const rng = p.spec.atk.range;
    for (const q of s.ps) if (q.alive && q.team !== p.team) { const m = mem[q.id]; if (!m || m.at == null || s.t - m.at > 2) continue; const d = Math.hypot(m.x - p.x, m.y - p.y), k = d + q.hp / q.max * 4 + (sees(s.obs, p, m) ? 0 : 7) - (b.tgt === q.id ? 2 : 0) + (m.seen ? 0 : 4); if (k < bd) { bd = k; tgt = q; } }
    b.tgt = tgt ? tgt.id : -1; const m = tgt && mem[tgt.id], d = m ? Math.hypot(m.x - p.x, m.y - p.y) : 99, los = m && sees(s.obs, p, m), low = p.hp / p.max;
    // Куди йти
    if (b.t <= 0) {
      b.t = L.think * (.8 + s.rand() * .4); let g = null;
      if (s.mode === 'eclipse') { const z = s.zone; if (Math.hypot(p.x - z.x, p.y - z.y) > z.r - z.band - 1) g = { x: z.x + (s.rand() - .5) * z.r, y: z.y + (s.rand() - .5) * z.r * .7 }; }
      // Мана скінчується: бот іде до воріт так само, як гравець
      if (!g && s.mana && s.canEnter(p) && (p.mana < 3 || !tgt && p.mana < p.mm * .5)) { let c = null, cs = 1e9; for (const q of s.gates) { let k = Math.hypot(q.x - p.x, q.y - p.y); if (m) k += Math.max(0, 9 - Math.hypot(q.x - m.x, q.y - m.y)) * 1.5; if (k < cs) { cs = k; c = q; } } if (c) g = Math.hypot(c.x - p.x, c.y - p.y) < .8 ? { x: p.x, y: p.y, stay: 1, gate: 1 } : { x: c.x, y: c.y, gate: 1 }; }
      b.gate = !!g?.gate;
      if (!g && s.mana && p.mana < 1 && m && d < 10) g = this.retreat(p, m);
      if (!g && low < .32 && d < 9 && b.job !== 'light') g = this.retreat(p, m);
      else if (!g && b.job === 'light') { const a = Math.atan2(p.y - b.dev.y, p.x - b.dev.x), k = b.dev.turret ? 2 : 1.7; if (Math.hypot(p.x - b.dev.x, p.y - b.dev.y) > 2.2) g = { x: b.dev.x + Math.cos(a) * k, y: b.dev.y + Math.sin(a) * k }; else g = { x: p.x, y: p.y, stay: 1 }; }
      else if (!g && b.job === 'block' && s.rand() < L.optics + .25) { const c = closest(p.x, p.y, b.seg.x1, b.seg.y1, b.seg.x2, b.seg.y2), k = clamp(c.t, .3, .85); g = { x: b.seg.x1 + (b.seg.x2 - b.seg.x1) * k, y: b.seg.y1 + (b.seg.y2 - b.seg.y1) * k }; }
      else if (!g && b.job === 'guard' && d > 8) g = { x: b.gx + (s.rand() - .5) * 5, y: b.gy + (s.rand() - .5) * 5 };
      if (!g && tgt) g = this.stance(p, m, d, los, b);
      if (!g) { const dv = s.adv && s.devs.length ? s.devs[s.rand() * s.devs.length | 0] : { x: (s.rand() - .5) * s.map.w * .4, y: (s.rand() - .5) * s.map.h * .5 }; if (!b.goal || Math.hypot(b.goal.x - p.x, b.goal.y - p.y) < 1.5) g = s.mode === 'eclipse' ? { x: s.zone.x + (s.rand() - .5) * s.zone.r, y: s.zone.y + (s.rand() - .5) * s.zone.r } : { x: dv.x + (s.rand() - .5) * 6, y: dv.y + (s.rand() - .5) * 6 }; else g = b.goal; }
      g.x = clamp(g.x, -s.map.w / 2 + 1, s.map.w / 2 - 1); g.y = clamp(g.y, -s.map.h / 2 + 1, s.map.h / 2 - 1);
      b.goal = g; b.path = g.stay ? [] : s.nav.path(p.x, p.y, g.x, g.y) || [];
      if (Math.hypot(p.x - b.lx, p.y - b.ly) < .15 && b.path.length && !g.stay) { if (++b.stuck > 3) { b.stuck = 0; b.goal = null; I.mx = s.rand() - .5; I.my = s.rand() - .5; b.str = -b.str; } } else b.stuck = 0; b.lx = p.x; b.ly = p.y;
    }
    while (b.path && b.path.length && Math.hypot(b.path[0].x - p.x, b.path[0].y - p.y) < .5) b.path.shift();
    if (b.path && b.path.length) { const q = b.path[0], l = Math.hypot(q.x - p.x, q.y - p.y); I.mx = (q.x - p.x) / l; I.my = (q.y - p.y) / l; } else { I.mx = I.my = 0; if (tgt && los && b.job !== 'light' && !b.gate) { const a = Math.atan2(m.y - p.y, m.x - p.x) + Math.PI / 2 * b.str; I.mx = Math.cos(a) * L.weave; I.my = Math.sin(a) * L.weave; } }
    // Ухиляння
    if (p.dash <= 0) for (const q of s.shots) if (q.team !== p.team && Math.abs(q.x - p.x) < 5 && Math.abs(q.y - p.y) < 5) { const t = (p.x - q.x) * q.dx + (p.y - q.y) * q.dy; if (t < 0 || t > 5) continue; const off = Math.abs((p.x - q.x) * q.dy - (p.y - q.y) * q.dx); if (off < p.r + q.size && s.rand() < L.dodge * .06) { const sg = s.rand() < .5 ? -1 : 1; I.mx = -q.dy * sg; I.my = q.dx * sg; I.dash = true; break; } }
    if (low < .25 && d < 5 && p.dash <= 0 && s.rand() < .02 * L.sup) { const a = Math.atan2(p.y - m.y, p.x - m.x); I.mx = Math.cos(a); I.my = Math.sin(a); I.dash = true; }
    // Дзеркало
    if (b.job === 'light' && Math.hypot(p.x - b.dev.x, p.y - b.dev.y) < 2.45 && !(d < 4.5 && los && low < .8)) {
      const st = { dev: b.dev, to: b.to, from: b.from }; if (!this.good(st)) { b.pause += dt; if (b.pause > L.hold) { I.grab = true; let w = this.want(st); if (!b.dev.turret && Math.abs(wrapA(w - b.dev.ang)) > Math.PI / 2) w += Math.PI; I.a = w; I.mx = I.my = 0; } return; } else b.pause = 0;
    }
    // Стрільба
    if (!tgt) { if (Math.hypot(I.mx, I.my) > .2) I.a = Math.atan2(I.my, I.mx); return; }
    const ready = m.seen && m.t > L.react; const lead = d / p.spec.atk.speed * L.lead, tx = m.x + (m.vx || 0) * lead, ty = m.y + (m.vy || 0) * lead; let a = Math.atan2(ty - p.y, tx - p.x), ok = los && d < rng + .6;
    // Постріл в уявне зображення: дзеркало «показує» ворога за рогом
    if (!los && ready && s.rand() < L.optics && p.beast !== 'bear') { const k = this.bank(p, m, rng); if (k != null) { a = k; ok = true; } }
    I.a = a + b.err; I.d = d; 
    if (tgt.shield > 0 && ok && s.rand() < L.optics + .3 && Math.abs(wrapA(Math.atan2(p.y - m.y, p.x - m.x) - tgt.aim)) < 1.25) ok = false;
    if (L.polite && tgt.human && ok) { const h = this.hunt[tgt.id]; if (h && h.id !== p.id && s.t < h.t && s.ps[h.id].alive) ok = false; else if (ready) this.hunt[tgt.id] = { id: p.id, t: s.t + 2.6 }; }
    if (L.gap) { b.rest = Math.max(0, (b.rest || 0) - dt); if (p.rate > 0 && !b.shot) { b.shot = 1; b.rest = p.rate + L.gap * (.6 + s.rand() * .8); } if (p.rate <= 0) b.shot = 0; }
    if (ready && ok && !(L.gap && b.rest) && Math.abs(wrapA(p.aim - I.a)) < .25 && s.rand() < L.fire * .35) I.fire = true;
    if (!I.fire && p.beast === 'snail') { let w = null; for (const q of s.ps) if (q.alive && q !== p && q.team === p.team && q.hp / q.max < .7 && Math.hypot(q.x - p.x, q.y - p.y) < rng && sees(s.obs, p, q)) w = q; if (w && s.rand() < .5) { I.a = Math.atan2(w.y - p.y, w.x - p.x); if (Math.abs(wrapA(p.aim - I.a)) < .2) I.fire = true; } }
    if (p.charge >= 100 && ready && s.rand() < L.sup * .05) this.useSuper(p, tgt, m, d, los);
  }
  useSuper(p, q, m, d, los) { const s = this.s, k = p.beast; if (k === 'fox' && los && d < 9) p.in.sup = true; if (k === 'bear' && los && d < 9) p.in.sup = true; if (k === 'owl' && d < 12) { p.in.d = d; p.in.sup = true; } if (k === 'stag' && los && d < 8) p.in.sup = true; if (k === 'hog' && d < 13) { p.in.d = Math.max(4, d - 3); p.in.sup = true; } if (k === 'snail' && (s.ps.some(z => z.team === p.team && z.alive && z.hp / z.max < .65 && Math.hypot(z.x - p.x, z.y - p.y) < 6) || los)) { p.in.d = 2.6; p.in.sup = true; } }
  bank(p, m, rng) { return bank(this.s, p, m, rng); }
  stance(p, m, d, los, b) {
    const s = this.s; { const q = s.ps[b.tgt]; if (q && q.beast === 'boss') { const a = q.aim + Math.PI + (p.id % 2 ? .7 : -.7) + b.str * .25, r = Math.min(7, Math.max(3.4, p.spec.atk.range * .6)); return { x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r }; } }
    const pref = { fox: 7.5, bear: 3, owl: 13, stag: 6, hog: 8, snail: 7.5 }[p.beast]; if (!los) return { x: m.x, y: m.y };
    let best = null, bs = -1e9; const hot = p.rate > .5; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + s.rand() * .8, r = 1.8 + s.rand() * 2.4, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (!s.nav.free(x, y)) continue; const dd = Math.hypot(x - m.x, y - m.y); let v = -Math.abs(dd - pref) + s.rand() * 1.4; if (sees(s.obs, { x, y }, m)) v += hot ? -1 : 2; if (hot || p.beast === 'owl') v += 2.4 * (1 - Math.min(1, O.lightAt(s.obs, s.lamps, x, y, 2))); if (v > bs) { bs = v; best = { x, y }; } } return best || { x: p.x, y: p.y };
  }
  retreat(p, m) {
    const s = this.s; let best = null, bs = -1e9; for (let i = 0; i < 12; i++) { const a = s.rand() * 6.283, r = 4 + s.rand() * 7, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (!s.nav.free(x, y)) continue; let v = Math.hypot(x - m.x, y - m.y) + (sees(s.obs, { x, y }, m) ? 0 : 6) + s.rand() * 2; v += (1 - Math.min(1, O.lightAt(s.obs, s.lamps, x, y, 2))) * 3; if (v > bs) { bs = v; best = { x, y }; } } return best;
  }
}
/** Напрям на уявне зображення цілі: постріл туди відіб'ється від дзеркала просто в неї. */
export function bank(s, p, m, rng) {
  for (const d of s.devs) { if (d.kind !== 'mirror') continue; const e = d.edges[0], sp = (p.x - d.x) * e.nx + (p.y - d.y) * e.ny, sm = (m.x - d.x) * e.nx + (m.y - d.y) * e.ny; if (sp * sm <= 0) continue; const i = O.image(d, m.x, m.y), L = Math.hypot(i.x - p.x, i.y - p.y); if (L > rng) continue; const a = Math.atan2(i.y - p.y, i.x - p.x), h = O.cast(s.obs, p.x, p.y, Math.cos(a), Math.sin(a), L); if (h && h.o === d && sees(s.obs, { x: h.x + e.nx * Math.sign(sp) * .02, y: h.y + e.ny * Math.sign(sp) * .02 }, m)) return a; } return null;
  }
export { BEASTS };
