/* Запасний шлях. Деякі домашні, мобільні й шкільні мережі не пускають прямого зв'язку між пристроями. Тоді той самий
   обмін іде через Supabase Realtime (broadcast): таблиць він не торкається й нічого не зберігає.
   Безкоштовний план дозволяє 100 повідомлень за секунду на ВЕСЬ проєкт Supabase, разом з іншими застосунками. Рахується
   і надсилання, і кожна доставка. Тому тексти й знімки складаємо в один пакет, темп падає з кількістю гравців,
   а більше CAP гравців сюди не пускаємо. Прямого зв'язку в решти це не стосується. */
import { cloud } from '../book/book.js';
export const CAP = 4;
/** За кількістю гравців тут: [пакетів від ведучого, пакетів від гравця] за секунду. Разом найбільше 75 повідомлень/с. */
export const RATE = [[10, 10], [10, 10], [9, 8], [8, 6], [7, 5]];
export const load = n => { const [d, u] = RATE[n]; return d + d * n + 2 * u * n; };
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); }, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const T = code => 'realtime:guta-' + code, now = () => performance.now();

/** Одне з'єднання з Realtime і його канали. Обірвалося — під'єднується знову й повертає канали. */
export class Wire {
  constructor(on) { this.on = on; this.ch = new Map(); this.n = 0; this.back = 600; this.open(); }
  open() {
    if (this.dead) return; const C = cloud(); let w; try { w = this.w = new WebSocket(C.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(C.key) + '&vsn=1.0.0'); } catch { return this.again(); }
    w.onopen = () => { this.back = 600; for (const t of this.ch.keys()) this.phx(t); this.hb = setInterval(() => this.raw('phoenix', 'heartbeat', {}), 20000); };
    w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } const c = this.ch.get(m.topic); if (!c) return; if (m.event === 'phx_reply') { if (m.ref === c.ref && !c.ok) { if (m.payload?.status === 'ok') { c.ok = true; for (const f of c.wait.splice(0)) f(); } else this.later(m.topic); } } else if (m.event === 'phx_error' || m.event === 'phx_close') { c.ok = false; this.later(m.topic); } else if (m.event === 'broadcast' && m.payload) this.on(m.topic, m.payload.event, m.payload.payload || {}); };
    w.onclose = () => { clearInterval(this.hb); for (const c of this.ch.values()) c.ok = false; this.again(); }; w.onerror = () => { };
  }
  again() { if (this.dead) return; setTimeout(() => this.open(), this.back); this.back = Math.min(15000, this.back * 2); }
  later(t) { setTimeout(() => { const c = this.ch.get(t); if (c && !c.ok) this.phx(t); }, 1500); }
  raw(topic, event, payload, join_ref) { const ref = String(++this.n); if (this.w?.readyState === 1) this.w.send(JSON.stringify({ topic, event, payload, ref, join_ref: join_ref ?? null })); return ref; }
  phx(t) { const c = this.ch.get(t); if (!c || this.w?.readyState !== 1) return; c.ref = String(this.n + 1); this.raw(t, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }, c.ref); }
  /** Обіцянка справджується, коли канал відкрито. */
  join(t) { let c = this.ch.get(t); if (!c) { c = { ok: false, wait: [] }; this.ch.set(t, c); this.phx(t); } return new Promise(ok => c.ok ? ok() : c.wait.push(ok)); }
  leave(t) { const c = this.ch.get(t); if (!c) return; this.ch.delete(t); this.raw(t, 'phx_leave', {}, c.ref); }
  send(t, event, payload) { const c = this.ch.get(t); if (!c?.ok || this.w?.readyState !== 1) return false; this.raw(t, 'broadcast', { type: 'broadcast', event, payload }, c.ref); return true; }
  close() { this.dead = true; clearInterval(this.hb); if (this.w) { this.w.onclose = null; try { this.w.close(); } catch { } } }
}

/** Черга одного напрямку. Тексти пронумеровано: отримувач складає їх за порядком і просить загублене. Двійкове (намір, знімок) — лише найсвіжіше. */
export class Link {
  constructor() { this.q = []; this.n = this.got = this.go = 0; this.b = null; this.ak = false; this.hold = new Map(); }
  text(s) { this.q.push({ n: ++this.n, s, at: -1e9 }); if (s.startsWith('{"t":"go"')) { this.go = this.n; this.b = null; } if (this.q.length > 900) this.over = true; }
  bin(b) { this.b = b; }
  /** Пакет або null, якщо сказати нічого. */
  take(t = now()) { const m = [], o = {}; for (const x of this.q) if (t - x.at > 1500 || x.re && t - x.at > 250) { x.at = t; x.re = 0; m.push([x.n, x.s]); } if (m.length) o.m = m; if (this.b) { o.b = b64(this.b); o.z = this.go; this.b = null; } if (!m.length && !o.b && !this.ak) return null; o.a = this.got; if (this.hold.size) o.g = Math.min(...this.hold.keys()); this.ak = this.hold.size > 0; return o; }
  give(o, h) {
    if (o.a != null) this.q = this.q.filter(x => x.n > o.a); if (o.g) for (const x of this.q) if (x.n < o.g) x.re = 1;
    if (Array.isArray(o.m)) for (const [n, s] of o.m) { this.ak = true; if (n > this.got && typeof s === 'string' && this.hold.size < 900) this.hold.set(n, s); }
    for (let s; (s = this.hold.get(this.got + 1)) != null;) { this.hold.delete(++this.got); h.text(s); }
    if (typeof o.b === 'string' && this.got >= (o.z | 0)) { let b; try { b = un64(o.b); } catch { return; } h.bin(b); }
  }
}

/** Бік ведучого. Гравці з'являються в кімнаті так само, як і з прямим зв'язком. take(c, s) — розбір текстів. */
export function relayHost(code, room, take) {
  const D = T(code), cl = new Map(), rate = () => RATE[Math.min(CAP, cl.size)];
  const drop = k => { const q = cl.get(k); if (!q) return; cl.delete(k); room.leave(q.c); W.leave(q.up); };
  const W = new Wire((t, e, p) => {
    if (e === 'hello' && t === D) { const i = String(p.i || ''); if (!/^[a-z0-9]{8,16}$/.test(i)) return; let q = cl.get(i); if (!q) { if (cl.size >= CAP) return void W.send(D, 'no', { i, m: `Запасним шляхом уже грають ${CAP} гравці. Спробуй з іншої мережі` }); const L = new Link(); q = { L, up: D + '-' + i, seen: now(), c: { slow: true, text: s => L.text(s), bin: b => L.bin(b), close: () => { setTimeout(() => drop(i), 1500); } } }; cl.set(i, q); } W.join(q.up).then(() => cl.has(i) && W.send(D, 'hi', { i })); return; }
    if (e === 'u') for (const q of cl.values()) if (q.up === t) { q.seen = now(); if (p.x) return drop(t.slice(D.length + 1)); return q.L.give(p, { text: s => take(q.c, s), bin: b => room.bin(q.c, b) }); }
  }); W.join(D); let acc = 0;
  return {
    size: () => cl.size, ready: () => W.join(D),
    step(dt) { if (!cl.size) return; const [d, u] = rate(); acc += dt; if (acc < 1 / d) return; acc = Math.min(acc - 1 / d, 1 / d); const t = now(), r = {}; let any = false; for (const [i, q] of cl) { if (t - q.seen > 9000 || q.L.over) { drop(i); continue; } if (W.ch.get(D)?.ok) { const o = q.L.take(t); if (o) { r[i] = o; any = true; } } } if (any) W.send(D, 'd', { u, r }); },
    close() { this.step(1); W.close(); }
  };
}

/** Бік гравця. Обіцяє { text, bin, close }, коли ведучий відповів. ctl.kill() скасовує спробу. */
export function relayJoin(code, h, ctl, ms = 11000) {
  return new Promise((ok, no) => {
    const D = T(code), i = Math.random().toString(36).slice(2, 10).padEnd(8, '0') + Math.random().toString(36).slice(2, 5), U = D + '-' + i, L = new Link(); let on = false, seen = 0, dead = false, tm = 0, hi = 0, u = 8;
    const stop = () => { dead = true; clearTimeout(to); clearTimeout(tm); clearInterval(hi); W.close(); }, fail = e => { if (dead) return; stop(); no(e); };
    const beat = () => { if (dead) return; if (now() - seen > 10000) { stop(); return h.down(); } if (W.ch.get(U)?.ok) { const o = L.take(); if (o) W.send(U, 'u', o); } tm = setTimeout(beat, 1000 / u); };
    const W = new Wire((t, e, p) => { if (dead || t !== D) return; if (e === 'no' && p.i === i) return fail({ type: 'full', m: String(p.m || '') }); if (e === 'hi' && p.i === i && !on) { on = true; clearInterval(hi); clearTimeout(to); seen = now(); beat(); return ok({ slow: true, text: s => L.text(s), bin: b => L.bin(b), close: () => { if (dead) return; const o = L.take(); if (o) W.send(U, 'u', o); W.send(U, 'u', { x: 1 }); setTimeout(stop, 200); dead = true; } }); } if (e === 'd') { if (p.u) u = Math.max(2, Math.min(15, +p.u || 8)); const o = p.r?.[i]; if (o && on) { seen = now(); L.give(o, h); } } });
    const to = setTimeout(() => fail({ type: 'relay' }), ms); ctl.kill = () => fail({ type: 'stop' }); Promise.all([W.join(D), W.join(U)]).then(() => { if (dead) return; const f = () => W.send(D, 'hello', { i }); f(); hi = setInterval(f, 1500); });
  });
}
