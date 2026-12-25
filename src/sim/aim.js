/* Автоприціл: спільний для клавіатури, сенсора й мережевого сервера.
   Ціль — найближчий видимий суперник, і приціл тримається її, поки вона не зникне. Якщо ціль за стіною,
   шукаємо рикошет: цілимося в уявне зображення у дзеркалі. По мережі рахує сервер, за справжніми
   позиціями, тому затримка зв'язку не псує влучності. */
import { wrapA } from '../core/math.js';
import { sees } from './nav.js';
import { bank } from './bots.js';
export function lead(p, q) { const v = p.spec.atk.speed, dx = q.x - p.x, dy = q.y - p.y; let t = Math.hypot(dx, dy) / v; for (let i = 0; i < 2; i++) t = Math.hypot(dx + q.vx * t, dy + q.vy * t) / v; return { x: q.x + q.vx * t * .85, y: q.y + q.vy * t * .85 }; }
export class Aim {
  constructor() { this.tg = null; this.why = null; this.a = 0; this.d = 6; this.reach = null; this.only = 0; this.k = 0; }
  target(p, sim, dir) {
    const rng = p.spec.atk.range + .6; let b = null, bd = 1e9, why = 'none', wd = 1e9; for (const q of sim.ps) {
      if (this.only && q.id !== this.only) continue; if (!q.alive || q.team === p.team || !sim.visible(q, p.team)) continue; const d = Math.hypot(q.x - p.x, q.y - p.y), m = lead(p, q), a0 = Math.atan2(m.y - p.y, m.x - p.x), los = sees(sim.obs, p, q), front = q.shield > 0 && Math.abs(wrapA(Math.atan2(p.y - q.y, p.x - q.x) - q.aim)) < 1.15; let a = null, c = d, ric = false;
      if (los && !this.only && !front && d < rng) a = a0; else { const k = bank(sim, p, q, rng); if (k != null) { a = k; c = d + 7; ric = true; } } if (a == null) { if (d < wd) { wd = d; why = los ? front ? 'front' : 'far' : 'wall'; } continue; }
      if (this.tg === q.id) c -= 4; if (dir != null) c += Math.abs(wrapA(a0 - dir)) * 9; if (c < bd) { bd = c; b = { a, d, id: q.id, ric }; } } this.why = b ? null : why; return b;
  }
  step(p, sim, mx, my, dir) {
    if (++this.k % 3 && this.last === sim && this.tg != null && sim.ps[this.tg]?.alive) return; this.last = sim;
    const t = this.target(p, sim, dir); this.tg = t ? t.id : null; this.reach = t && !t.ric ? t.d : null; if (t) { this.a = t.a; this.d = t.d; return; }
    if (this.only) { let b = null, bd = 11; for (const m of sim.devs) { const d = Math.hypot(m.x - p.x, m.y - p.y); if (m.kind === 'mirror' && d < bd) { bd = d; b = m; } } if (b) this.a = Math.atan2(b.y - p.y, b.x - p.x); } else { this.d = 6; if (Math.hypot(mx, my) > .1) this.a = Math.atan2(my, mx); }
  }
  /** Для здібності: найближчий видимий, навіть за стіною. */
  static near(p, sim, rng) { let b = null, bd = rng; for (const q of sim.ps) if (q.alive && q.team !== p.team && sim.visible(q, p.team)) { const d = Math.hypot(q.x - p.x, q.y - p.y) + (sees(sim.obs, p, q) ? 0 : 5); if (d < bd) { bd = d; b = q; } } return b; }
}
