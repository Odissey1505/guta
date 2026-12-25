// Пошук шляху: сітка + A*, далі спрямлення прямою видимістю.
import { pushOut, cast } from '../core/optics.js';
const C = .8;
export class Nav {
  constructor(map) { this.w = Math.ceil(map.w / C); this.h = Math.ceil(map.h / C); this.ox = -map.w / 2; this.oy = -map.h / 2; this.obs = map.obs; this.bake(map); }
  bake(map) {
    const n = this.w * this.h; this.b = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const p = this.pt(i), q = { x: p.x, y: p.y }; pushOut(map.obs, q, .62); for (const e of map.emitters || []) if (e.turret && Math.hypot(q.x - e.x, q.y - e.y) < e.r + .6) q.x += 9; for (const c of map.crucs || []) if (Math.hypot(q.x - c.x, q.y - c.y) < c.r + .6) q.x += 9; this.b[i] = Math.hypot(q.x - p.x, q.y - p.y) > .28 ? 1 : 0; }
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.tick = 0;
  }
  pt(i) { return { x: this.ox + (i % this.w + .5) * C, y: this.oy + ((i / this.w | 0) + .5) * C }; }
  cell(x, y) { const cx = Math.max(0, Math.min(this.w - 1, Math.floor((x - this.ox) / C))), cy = Math.max(0, Math.min(this.h - 1, Math.floor((y - this.oy) / C))); let i = cy * this.w + cx; if (!this.b[i]) return i; for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const a = cx + dx, b = cy + dy; if (a < 0 || b < 0 || a >= this.w || b >= this.h) continue; i = b * this.w + a; if (!this.b[i]) return i; } return i; }
  free(x, y) { const cx = Math.floor((x - this.ox) / C), cy = Math.floor((y - this.oy) / C); return cx >= 0 && cy >= 0 && cx < this.w && cy < this.h && !this.b[cy * this.w + cx]; }
  /** Чи може пройти коло по прямій. */
  line(ax, ay, bx, by) { const l = Math.hypot(bx - ax, by - ay), n = Math.ceil(l / .4); for (let i = 1; i <= n; i++) if (!this.free(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false; return true; }
  /** Перша точка, до якої слід іти. cost(i) — додаткова ціна клітинки. */
  path(ax, ay, bx, by, cost) {
    if (!cost && this.line(ax, ay, bx, by)) return [{ x: bx, y: by }];
    const s = this.cell(ax, ay), t = this.cell(bx, by), W = this.w, T = ++this.tick, tx = t % W, ty = t / W | 0, heap = [[0, s]]; this.g[s] = 0; this.from[s] = -1; this.seen[s] = T; let it = 0;
    const push = e => { let i = heap.length; heap.push(e); while (i > 0) { const p = i - 1 >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    while (heap.length && it++ < 2600) {
      const i = pop()[1]; if (i === t) break; const x = i % W, y = i / W | 0;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { if (!dx && !dy) continue; const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= this.h) continue; const j = b * W + a; if (this.b[j] || (dx && dy && (this.b[y * W + a] || this.b[b * W + x]))) continue; const g = this.g[i] + (dx && dy ? 1.414 : 1) + (cost ? cost(j) : 0); if (this.seen[j] === T && this.g[j] <= g) continue; this.seen[j] = T; this.g[j] = g; this.from[j] = i; push([g + Math.hypot(a - tx, b - ty), j]); }
    }
    if (this.seen[t] !== T) return null; const cells = []; for (let i = t; i !== -1 && i !== s; i = this.from[i]) cells.push(i); cells.reverse(); if (!cells.length) return [{ x: bx, y: by }];
    const out = []; let cx = ax, cy = ay, k = 0; while (k < cells.length) { let m = k; if (!cost) for (let j = Math.min(cells.length - 1, k + 14); j > k; j--) { const p = this.pt(cells[j]); if (this.line(cx, cy, p.x, p.y)) { m = j; break; } } const p = this.pt(cells[m]); out.push(p); cx = p.x; cy = p.y; k = m + 1; } return out;
  }
}
export const sees = (obs, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); return l < .01 || !cast(obs, a.x, a.y, dx / l, dy / l, l, o => o.kind === 'wall' || o.kind === 'mirror'); };
