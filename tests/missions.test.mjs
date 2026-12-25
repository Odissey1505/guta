// Чи можна пройти кожну місію на арені: перебираємо кути пристроїв і шукаємо розв'язок.
import { MISSIONS } from '../src/data/missions.js'; import * as O from '../src/core/optics.js';
let bad = 0; for (const m of MISSIONS.filter(q => q.map)) {
  let M, devs; const got = i => { let mask = 0, tir = 0; for (const e of M.emitters) for (const s of O.trace(M.obs, e.x + Math.cos(e.ang) * (e.r || 0), e.y + Math.sin(e.ang) * (e.r || 0), e.ang, { mask: e.mask, circles: M.crucs })) { if (s.ev === 'circle' && s.circle === M.crucs[i]) mask |= s.mask; if (s.ev === 'tir') tir++; } return [mask, tir]; };
  m.map().crucs.forEach((_, i) => {
    M = m.map(); devs = Object.values(M.mirrors); const c = M.crucs[i]; let ok = false, info = '';
    if (M.emitters[0]?.turret) { const e = M.emitters[0]; let lo = null, hi = null, t = 0; for (let a = -1.4; a < 1.4; a += .002) { e.ang = a; const [k, tir] = got(i); if (k === c.need) { lo ??= a; hi = a; t = tir; ok = true; } } info = ok ? `вікно ${((hi - lo) * 57.3).toFixed(1)}°, відбивань у склі: ${t}` : ''; }
    else { // жадібно: наводимо кожне освітлене дзеркало на ціль або на інше дзеркало
      const inc = d => { for (const e of M.emitters) for (const s of O.trace(M.obs, e.x, e.y, e.ang, { mask: e.mask, circles: M.crucs })) if (s.hit === d && s.ev === 'mirror') return s; return null; };
      const tg = [c, ...devs], rec = (k) => { const g = got(i)[0]; if (g === c.need) return true; if (k >= devs.length) return false; const d = devs[k]; for (const t of tg) { if (t === d) continue; const s = inc(d); if (!s) break; const old = d.ang; O.setMirror(d, O.normalFor(d, s.dx, s.dy, t.x, t.y)); if (rec(k + 1)) return true; O.setMirror(d, old); } return rec(k + 1); };
      ok = rec(0); if (!ok) { devs.reverse(); ok = rec(0); devs.reverse(); }
    }
    console.log(ok ? '✓' : '✗', m.id, 'горно', i + 1, info); if (!ok) bad++;
  });
} if (bad) process.exit(1);
