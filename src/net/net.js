/* Клієнт мережевої гри. Правила рахує кімната (net/room.js) на класному сервері або в браузері ведучого.
   Свій рух передбачаємо одразу тим самим кодом, що й сервер, і потроху звіряємо. Інших показуємо
   трохи в минулому, між двома знімками: рух виходить рівний, навіть коли Wi-Fi присилає їх нерівно. */
import { DT } from '../sim/sim.js';
import * as O from '../core/optics.js';
import { lerp, lerpA, clamp } from '../core/math.js';
import { encInput, decSnap, newer, K_SNAP } from './codec.js';
const uid = () => { try { return sessionStorage.gutaUid || (sessionStorage.gutaUid = Math.random().toString(36).slice(2, 12) + Date.now().toString(36)); } catch { return globalThis.__gutaUid || (globalThis.__gutaUid = Math.random().toString(36).slice(2, 14)); } };
/* Для перевірки: ?relay=1 — одразу запасний шлях, ?turn=1 — лише через TURN. */
if (/[?&]turn=1\b/.test(globalThis.location?.search || '')) globalThis.__GUTA_TURN = 1;
if (/[?&]relay=1\b/.test(globalThis.location?.search || '')) globalThis.__GUTA_RELAY = true;
export class Net {
  constructor() { this.sn = []; this.ev = []; this.hist = []; this.seq = 0; this.dn = this.sup = 0; this.rtt = 0; this.jit = []; this.kn = 0; this.delay = 6; this.off = null; }
  static get lan() { return globalThis.__GUTA_LAN || null; }
  /** Адреса, яку відкривають гравці. null — сторінку відкрито з диска, ділитися нічим. */
  static link(code) { const L = Net.lan; let b = location.protocol === 'file:' ? null : location.origin + location.pathname; if (L && /^(localhost|127\.)/.test(location.hostname) && L.ips[0]) b = `http://${L.ips[0]}:${L.port}/`; return b && { base: b.replace(/index\.html$/, ''), full: b.replace(/index\.html$/, '') + '?k=' + code }; }
  /** Готовий текст запрошення. Без адреси (гру відкрито з диска) лишається сам код. */
  static invite(code) { const L = Net.link(code), c = `${code.slice(0, 2)} ${code.slice(2)}`; return { url: L?.full || null, text: L ? `Заходь до мене в «Гуту»! ${L.full}\nКод гри: ${c}${Net.lan ? '\nПотрібен той самий Wi-Fi, що й у мене' : ''}` : `Заходь до мене в «Гуту»! Відкрий гру, натисни «Разом» і введи код: ${c}` }; }
  /** Запрошення у групу: відкриває список групи, де учень вибирає себе. */
  static group(code, name) { const c = `${code.slice(0, 4)}-${code.slice(4)}`, L = Net.link('0'); return `Твій профіль у грі «Гута», ${name}.\n${L ? `${L.base}?g=${code}\n` : 'Відкрий гру, натисни «Прогрес» → «Увійти в профіль».\n'}Код групи: ${c}`; }
  /** Код із посилання або тексту запрошення. */
  static codeOf(s) { const m = /[?&]k=(\d{5})\b/.exec(s) || /(?:^|\D)(\d{2}) ?(\d{3})(?!\d)/.exec(s); return m ? m.slice(1).join('') : null; }
  /** Прибрати код з адреси, щоб оновлення сторінки не повертало в гру, з якої вийшли. */
  static unlink() { try { if (/[?&][kg]=/.test(location.search)) history.replaceState(null, '', location.pathname); } catch { } }
  /** code == null — створити гру. */
  async connect(d) {
    this.d = { ...d, uid: uid() }; const h = { text: s => this.text(s), bin: b => this.bin(b), down: () => this.down() }; if (Net.lan) await this.ws(h, d.code); else { const R = await import('./rtc.js'); this.c = d.code ? await R.join(d.code, this.d, h) : await R.host(this.d, h); this.local = !!this.c.local; this.slow = !!this.c.slow; }
    await new Promise((ok, no) => { if (this.room) return ok(); this.ok = ok; this.no = no; setTimeout(() => no(new Error('Гра не відповідає')), 6000); }); this.up = true; this.pi = setInterval(() => { if (!this.c) return; this.send({ t: 'ping', n: Math.round(performance.now()) }); }, 2000);
  }
  ws(h, code) { return new Promise((ok, no) => { const w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); w.binaryType = 'arraybuffer'; const to = setTimeout(() => { w.close(); no(new Error('Класний сервер не відповідає')); }, 6000); w.onopen = () => { clearTimeout(to); this.c = { text: s => w.readyState === 1 && w.send(s), bin: b => { if (w.readyState === 1 && w.bufferedAmount < 4000) w.send(b); }, close: () => { w.onclose = null; w.close(); } }; w.send(JSON.stringify({ t: 'join', ...this.d, code })); ok(); }; w.onmessage = e => typeof e.data === 'string' ? h.text(e.data) : h.bin(e.data); w.onerror = () => { clearTimeout(to); no(new Error('Класний сервер не відповідає')); }; w.onclose = () => h.down(); }); }
  send(o) { this.c?.text(JSON.stringify(o)); }
  /** Запит до журналу кімнати: вхід у профіль, домашні відповіді. */
  book(op, x) { return new Promise(ok => { const i = this.ji = (this.ji || 0) + 1, W = this.jw = this.jw || new Map(), t = setTimeout(() => { W.delete(i); ok({ err: 'Журнал не відповідає' }); }, 7000); W.set(i, r => { clearTimeout(t); W.delete(i); ok(r); }); this.send({ t: 'jr', i, op, x }); }); }
  close() { this.bye = true; clearInterval(this.pi); this.c?.close(); this.c = null; this.onclose = null; }
  /** Обрив: пробуємо повернутися на те саме місце 25 секунд. */
  async down() {
    if (this.bye || this.fatal || !this.up || this.re) return; this.re = true; clearInterval(this.pi); this.onstate?.('lost'); const t0 = Date.now(), code = this.room?.code; while (Date.now() - t0 < 25000 && !this.bye) { await new Promise(r => setTimeout(r, 900)); try { this.room0 = this.room; this.room = null; await this.connect({ ...this.d, code }); this.re = false; this.onstate?.('back'); this.onlobby?.(); return; } catch (e) { if (this.fatal) break; this.room = this.room0; } } this.re = false; if (!this.bye) { const f = this.onclose; this.close(); f?.(this.fatal || 'З’єднання втрачено'); }
  }
  text(s) {
    let m; try { m = JSON.parse(s); } catch { return; } switch (m.t) {
      case 'err': if (m.bad || this.up) this.fatal = m.m; if (this.no && !this.up) return this.no(new Error(m.m)); { const f = this.onclose; this.close(); f?.(m.m); } return;
      case 'room': this.id = m.you; this.room = m.room; this.owner = m.room.owner === m.you; this.me = m.room.ps.find(p => p.id === m.you); this.ok?.(); this.onlobby?.(); return;
      case 'go': this.sn = []; this.ev = []; this.hist = []; this.rt = null; this.off = null; this.gone = null; this.jit = []; this.onstart?.({ ...m.cfg, role: 'client' }); return;
      case 'e': for (const e of m.e) this.ev.push(e); return;
      case 'end': this.fin = m; return;
      case 'jr': this.jw?.get(m.i)?.(m.r || {}); return;
      case 'nm': { const G = globalThis.guta; this.rename(G, m.i, m.name); return; }
      case 'pong': { const r = Math.max(0, performance.now() - m.n); this.rtt = this.rtt ? this.rtt * .7 + r * .3 : r; }
    }
  }
  bin(b) { const v = new DataView(b); if (v.byteLength < 14 || v.getUint8(0) !== K_SNAP) return; const s = decSnap(v), now = performance.now() * .06, L = this.sn; if (L.length && s.tick <= L.at(-1).tick) return; if (L.length) this.gap = (this.gap ?? 3) * .9 + Math.min(12, s.tick - L.at(-1).tick) * .1; L.push(s); if (L.length > 40) L.shift(); this.at = performance.now();
    // Найшвидший знімок показує справжній хід часу сервера, решта — наскільки мережа тремтить
    const o = s.tick - now; this.off = this.off == null || o > this.off ? o : this.off - .004; this.jit.push(this.off - o); if (this.jit.length > 60) this.jit.shift(); if (++this.kn % 5 === 0) { const j = this.jit.slice().sort((x, y) => x - y)[Math.floor(this.jit.length * .95)]; const g = Math.max(3, this.gap ?? 3), w = clamp(g + 1 + j * 1.15, g + 1.5, 15 + g * 1.5); this.delay += (w - this.delay) * (w > this.delay ? .5 : .08); } this.fresh = true; }
  rename(G, i, n) { const p = G.sim?.ps[i]; if (!p || G.state !== 'play' || p.name === n) return; p.name = n; const e = G.hud.plates?.[i]?.e.querySelector('span'); if (e) e.textContent = n; }
  /** Перед кроком симуляції: свій намір і передбачення. */
  pre(G) {
    const s = G.sim, p = s.ps[G.me], I = p.in, In = G.input; if (!p) return; In.apply(p, s); const n = ++this.seq, dash = I.dash && p.dash <= 0 && p.alive, sup = I.sup; if (dash) this.dn = this.dn + 1 & 3; if (sup) this.sup = this.sup + 1 & 3;
    const auto = In.isAuto, fire = In.on && (auto ? !!In.held : I.fire), key = (fire ? 1 : 0) + (Math.abs(I.mx) + Math.abs(I.my) > .05 ? 2 : 0), edge = dash || sup || key !== this.key, act = key > 0 || !auto; this.key = key; if (edge || (act ? n % 3 === 0 : n % 15 === 0)) this.c?.bin(encInput({ seq: n, mx: I.mx, my: I.my, a: auto && In.dir != null ? In.dir : I.a, d: I.d, fire, auto, dir: auto && In.dir != null, dash: this.dn, sup: this.sup }));
    p.dash = Math.max(0, p.dash - DT); if (p.rate > 0) p.rate -= DT; if (s.mana) { p.gate = s.canEnter(p) && s.gates.some(g => Math.hypot(g.x - p.x, g.y - p.y) < 1.35) ? Math.min(.7, p.gate + DT) : 0; } if (p.alive && !(s.count > 0) && !s.over && !p.path && p.stun <= 0) { if (!dash) I.dash = false; s.move(p, DT); if (!(this.eN > .6)) for (const q of s.ps) if (q !== p && q.alive && !q.path) { const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy), m = p.r + q.r; if (d < m && d > 1e-4) { p.x += dx / d * (m - d) * .5; p.y += dy / d * (m - d) * .5; } } p.aim = lerpA(p.aim, I.a, .4); } I.dash = I.sup = false; this.hist[n & 127] = { n, x: p.x, y: p.y };
  }
  post(G) {
    const s = G.sim, L = this.sn; if (!L.length) return; const N = L.at(-1), now = performance.now() * .06, want = Math.min(now + this.off - this.delay, N.tick + 8); if (this.rt == null || Math.abs(want - this.rt) > 40) this.rt = want; else this.rt += 1 + clamp((want - this.rt) * .03, -.12, .12); const rt = this.rt; while (L.length > 2 && L[1].tick < rt - 30) L.shift(); s.t = rt * DT; let a = L[0], b = null; for (const q of L) { if (q.tick <= rt) a = q; else { b = q; break; } } const u = b ? clamp((rt - a.tick) / (b.tick - a.tick), 0, 1) : 0, ex = b ? 0 : clamp(rt - a.tick, 0, 7) * DT;
    if (this.fresh) { this.fresh = false; s.time = N.time; s.ot = N.ot; s.score = N.score; if (N.count > 0 || s.count > 0) { if (Math.abs(s.count - N.count) > .25) s.count = N.count; } this.self(s, s.ps[G.me], N, G); }
    s.ps.forEach((p, i) => { const A = a.ps[i], B = b ? b.ps[i] : null; if (!A) return; if (i === G.me) { if (p.path) { const M = N.ps[i]; p.x = lerp(p.x, M.x, .4); p.y = lerp(p.y, M.y, .4); p.aim = lerpA(p.aim, M.aim, .4); } return; } const j = B && (A.alive !== B.alive || Math.hypot(A.x - B.x, A.y - B.y) > 3.2), al = A.alive; if (al && !p.alive) { p.ox = A.x; p.oy = A.y; } p.alive = al; if (B && !j) { p.x = lerp(A.x, B.x, u); p.y = lerp(A.y, B.y, u); p.vx = lerp(A.vx, B.vx, u); p.vy = lerp(A.vy, B.vy, u); p.aim = lerpA(A.aim, B.aim, u); } else { p.x = A.x + A.vx * ex; p.y = A.y + A.vy * ex; p.vx = A.vx; p.vy = A.vy; p.aim = A.aim; if (ex) s.collide(p); } this.state(p, A); });
    // Події: свої — одразу, чужі — тоді, коли їхні автори дійшли до цієї миті на екрані
    if (this.ev.length) { const me = G.me, K = []; for (const e of this.ev) if (e.k_ <= rt || e.p === me || e.by === me || e.own === me || e.s?.own === me || e.t === 'end') this.apply(e, s, me); else K.push(e); this.ev = K; } if (this.fin && s.over) { this.fin.st.forEach((q, i) => s.ps[i].st = q); s.rank = this.fin.rank; s.score = this.fin.score; this.fin = null; }
    if (s.ps.length === N.ps.length) N.ps.forEach((q, i) => { if (i === G.me) return; const p = s.ps[i], t = ' (бот)', bn = p.name.endsWith(t); if (q.bot && !bn) this.rename(G, i, p.name + t); else if (!q.bot && bn && p.human) this.rename(G, i, p.name.slice(0, -t.length)); });
  }
  state(p, q) { p.hp = q.hp * p.max; p.charge = q.charge; p.lit = q.lit; p.reveal = q.reveal; p.stun = q.stun ? .2 : 0; p.shield = q.shield ? .3 : 0; p.safe = q.safe ? .3 : 0; p.dead = q.dead; p.dashT = q.dashing ? .1 : 0; p.mana = q.mana; p.gcd = q.gcd; p.path = q.path ? p.path || { segs: [], i: 0 } : null; }
  /** Звірка себе: порівнюємо, де ми були за номером наміру, а не де ми зараз. */
  self(s, p, N, G) {
    const q = N.ps[G.me]; if (!q) return; const was = p.alive, dT = p.dashT, ds = p.dash; this.state(p, q); p.dashT = dT; p.dash = Math.abs(ds - q.dash) > .4 ? q.dash : ds; p.alive = q.alive; if (q.away) { p.away = p.away || { k: p.awk || 'gate', ok: 0, n: 0, need: p.awk === 'ko' ? s.qn : 0, topic: p.awt || s.o.topic || 'all', out: 0 }; p.away.t = q.dead; } else p.away = null; if (!q.alive) { p.dashT = 0; return; } if (!was || this.sn.length < 3) { p.x = p.ox = q.x; p.y = p.oy = q.y; this.hist = []; return; } if (q.path) return; const ack = newer(N.ack, this.seq & 65535) ? this.seq & 65535 : N.ack, d = (this.seq - ack) & 65535; if (d > 120) return; const h = this.hist[(this.seq - d) & 127]; if (!h || h.n !== this.seq - d) return; const ex = q.x - h.x, ey = q.y - h.y, e = Math.hypot(ex, ey); this.eN = e; this.err = (this.err || 0) * .9 + e * .1; const k = e > 2.6 ? 1 : e < .05 ? 0 : e > .6 ? .3 : .16; if (!k) return; p.x += ex * k; p.y += ey * k; if (k === 1) { p.ox = p.x; p.oy = p.y; } for (const H of this.hist) if (H) { H.x += ex * k; H.y += ey * k; }
  }
  apply(e, s, me) {
    if (e.p === me && (e.t === 'ko' || e.t === 'enter')) { s.ps[me].awk = e.t === 'ko' ? 'ko' : 'gate'; s.ps[me].awt = e.topic || null; const a = s.ps[me].away; if (a && !a.n) Object.assign(a, { k: s.ps[me].awk, need: a.k === 'ko' || e.t === 'ko' ? s.qn : 0, topic: e.topic || s.o.topic || 'all' }); }
    if (e.t === 'count' || e.t === 'dash' && e.p === me) return; if (e.t === 'fire' && e.p === me) s.ps[me].rate = s.ps[me].spec.atk.rate;
    if (e.t === 'shot') { const q = e.s; s.shots.push({ ...q, dx: Math.cos(q.a), dy: Math.sin(q.a), px: q.x, py: q.y, inside: null, len: q.range, b: 0, wb: 0, boost: 1, up: 0, born: s.t }); return; } if (e.t === 'hit' && e.id) { const i = s.shots.findIndex(q => q.id === e.id); if (i >= 0 && !s.shots[i].pierce) s.shots.splice(i, 1); }
    if (e.t === 'bounce' && e.sh) { let b = null, bd = 2.5; for (const q of s.shots) { const d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; b = q; } } if (b) { const p = s.ps[e.own]; [b.dx, b.dy] = O.reflect(b.dx, b.dy, Math.cos(e.a), Math.sin(e.a)); b.x = e.x; b.y = e.y; b.own = e.own; b.team = p.team; b.len = Math.max(b.len, 9); } }
    if (e.t === 'thing') { const o = { id: e.id, k: e.k, x: e.x, y: e.y, x2: e.x2, y2: e.y2, a: e.a, t: e.time, team: e.team }; if (e.k === 'flare') { o.lamp = { x: e.x, y: e.y, bx: e.x, by: e.y, r: .35, range: 11, color: [.62, .8, 1], I: 1.2, flare: true, id: e.id }; s.lamps.push(o.lamp); } if (e.k === 'fiber') { o.link = { a: { x: e.x, y: e.y }, b: { x: e.x2, y: e.y2 }, team: e.team }; s.links.push(o.link); } if (e.k === 'lens') { o.ob = O.lens(e.x, e.y, 3.4, 3.4, e.a, { team: e.team, walk: true, dyn: true }); s.obs.push(o.ob); } s.things.push(o); }
    if (e.t === 'end') s.over = { win: e.win }; s.ev.push(e);
  }
  /** Скільки мілісекунд немає знімків. */
  get silent() { return this.at ? performance.now() - this.at : 0; }
}
