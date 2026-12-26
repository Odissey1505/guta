/* Кімната: до 30 гравців, кілька арен одночасно, рахунок між раундами.
   Не знає, чим передають дані: той самий код працює в Node (класний сервер) і в браузері ведучого.
   З'єднання — об'єкт { text(s), bin(buf), close() }. Правила рахує лише кімната, гравці надсилають намір. */
import { Sim, DT } from '../sim/sim.js';
import { Bots } from '../sim/bots.js';
import { Aim } from '../sim/aim.js';
import { ORDER } from '../sim/beasts.js';
import { wear } from '../data/seasons.js';
import { MAPS, BATTLE_MAPS } from '../data/maps.js';
import { BOT_NAMES, short } from '../data/grow.js';
export { short };
import { talOk } from '../data/grow.js';
import { decInput, encSnap, setAck, newer, pack, K_IN } from './codec.js';
export const MAX = 30, SEATS = 8;
/** Формати: size — людей у команді, teams — найбільше команд на арені, goal — скільки розбити. */
export const FORMATS = { solo: { name: 'Кожен за себе', size: 1, teams: 8, goal: 8 }, two: { name: 'Команди по 2', size: 2, teams: 4, goal: 10 }, four: { name: 'Команди по 4', size: 4, teams: 2, goal: 16 } };
const tx = (c, o) => c && c.text(pack(o));
const SNAP = 3; // кожен третій крок = 20 знімків/с
const shuffle = (a, r = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const TOP = /^(all|nature|shadow|mirror|refract|wave|color|l:[a-z0-9]{6,20})$/;
const long = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 28);
const title = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 60);
const clean = (s, d) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 14) || d;

/** Одна арена: бій, боти, знімки. */
class Arena {
  constructor(room, n, teams) {
    const F = FORMATS[room.fmt], names = shuffle(BOT_NAMES), map = BATTLE_MAPS[(room.round + n) % BATTLE_MAPS.length]; this.room = room; this.n = n; this.map = map; this.seed = Math.random() * 1e9 | 0; this.tick = 0; this.done = false; this.seats = []; const pl = [];
    teams.forEach((T, t) => { const used = T.map(m => m.beast), pool = shuffle(ORDER.filter(b => !used.includes(b))); for (let i = 0; i < F.size; i++) { const m = T[i]; if (m) { pl.push({ beast: m.beast, team: t, human: true, name: m.name, cos: m.cos, tal: m.tal }); this.seats.push(m.id); m.arena = this; m.seat = pl.length - 1; } else { pl.push({ beast: pool.pop() || ORDER[i % 6], team: t, bot: true, level: room.level, name: names.pop() + ' (бот)' }); this.seats.push(null); } } });
    this.players = pl; this.sim = new Sim({ map: MAPS[map](), mode: 'duel', seed: this.seed, players: pl.map(p => ({ ...p })), goal: F.goal, count: 4, mana: room.mana, qn: room.quiz, topic: room.topic }); this.sim.netq = !room.mana && room.quiz > 0; this.bots = new Bots(this.sim); this.ctl = pl.map(() => ({ aim: new Aim(), in: null, seq: 0, k: 0, dash: 0, sup: 0, t: 0 })); this.ev = [];
  }
  cfg(m) { return { mode: 'duel', map: this.map, seed: this.seed, players: this.sim.ps.map(p => ({ beast: p.beast, team: p.team, human: p.human, bot: p.bot, name: p.name, cos: this.players[p.id].cos, level: p.level, tal: p.tal })), me: m.seat, goal: this.sim.goal, fmt: this.room.fmt, q: this.room.quiz > 0, qn: this.room.quiz, mana: this.room.mana, topic: this.room.topic, tn: this.room.tn || '', arena: this.n + 1, tick: this.tick }; }
  members() { return this.seats.map(id => id && this.room.ms.get(id)).filter(Boolean); }
  /** Гравець зник: його звіра веде бот, поки той не повернеться. */
  bot(i) { const p = this.sim.ps[i]; p.bot = true; p.human = false; p.level = this.room.level; p.in.fire = false; }
  human(i, m) { const p = this.sim.ps[i]; this.seats[i] = m.id; p.bot = null; p.human = true; p.name = m.name; m.arena = this; m.seat = i; Object.assign(this.ctl[i], { in: null, seq: 0, k: this.tick, t: this.sim.t }); p.in.mx = p.in.my = 0; }
  input(m, v) { const c = this.ctl[m.seat], I = decInput(v); if (!I) return; if (c.in && !newer(I.seq, c.seq)) return; if (!c.in) { c.dash = I.dash; c.sup = I.sup; } c.in = I; c.seq = I.seq; c.t = this.sim.t; c.k = this.tick; const p = this.sim.ps[m.seat]; if (p.bot) { p.bot = null; p.human = true; } if (I.dash !== c.dash) { c.dash = I.dash; if (p.alive) p.in.dash = true; } if (I.sup !== c.sup) { c.sup = I.sup; if (p.alive) c.want = 1; } }
  apply(p, c) {
    const I = c.in, o = p.in, s = this.sim; if (!I) { o.mx = o.my = 0; o.fire = false; return; } if (s.t - c.t > 4 && !s.over) return this.bot(p.id); o.mx = I.mx; o.my = I.my;
    if (I.auto) { c.aim.step(p, s, I.mx, I.my, I.dir ? I.a : null); o.a = c.aim.a; o.d = c.aim.d; o.fire = I.fire && c.aim.tg != null; if (c.want) { const e = Aim.near(p, s, 13); if (e) { o.a = p.aim = Math.atan2(e.y - p.y, e.x - p.x); o.d = Math.hypot(e.x - p.x, e.y - p.y); } } } else { o.a = I.a; o.d = I.d; o.fire = I.fire; if (c.want) p.aim = I.a; }
    if (c.want) { c.want = 0; o.sup = p.charge >= 100; }
  }
  /** Відповідь в Академії. Частіше ніж раз на 0,7 с не приймаємо. */
  ans(m, d) { const p = this.sim.ps[m.seat]; if (!p?.away || this.tick - (m.at || 0) < 42 && this.tick > (m.at || 0)) return; m.at = this.tick; this.sim.answer(p, d.ok === true, d.h === true); }
  out(m) { const p = this.sim.ps[m.seat]; if (p?.away) this.sim.leave(p); }
  ask(m) { const p = this.sim.ps[m.seat]; if (p && !p.alive && p.dead < 8.2) p.dead = Math.min(p.dead, .3); }
  step() {
    const s = this.sim; this.tick++; s.ps.forEach((p, i) => { if (p.human && p.alive) this.apply(p, this.ctl[i]); }); this.bots.step(DT); s.step(); const L = s.ev; s.ev = []; for (const e of L) { if (e.t === 'glass' || e.t === 'fade' || e.t === 'wall' || e.t === 'fiber' || e.t === 'unthing' || (e.t === 'bounce' && !e.sh)) continue; e.k_ = this.tick; this.ev.push(e); }
    if (this.tick % 2 === 0 && this.ev.length) { const m = pack({ t: 'e', e: this.ev }); this.ev = []; for (const q of this.members()) q.c?.text(m); }
    if (this.tick % SNAP === 0 || s.over && !this.fin) { const b = encSnap(s, this.tick); for (const q of this.members()) { const c = this.ctl[q.seat]; q.c?.bin(setAck(b, c.seq + Math.min(30, this.tick - c.k))); } }
    if (s.over && !this.fin) { this.fin = this.tick; const rk = this.rank(); this.room.award(this, rk); for (const q of this.members()) tx(q.c, { t: 'end', win: s.over.win, st: s.ps.map(p => p.st), rank: rk, score: s.score }); } if (this.fin && this.tick - this.fin > 60) this.done = true;
  }
  /** Місця команд: спершу розбиті суперники, далі завдана шкода. */
  rank() { const s = this.sim, d = s.score.map((v, t) => ({ t, v: v + (s.over?.win === t ? .5 : 0), d: s.ps.filter(p => p.team === t).reduce((a, p) => a + p.st.dmg, 0) })).sort((a, b) => b.v - a.v || b.d - a.d); const r = []; d.forEach((x, i) => r[x.t] = i + 1); return r; }
}

export class Room {
  constructor(code, o = {}) { this.code = code; this.ms = new Map(); this.fmt = 'solo'; this.level = 0; this.fill = true; this.mana = true; this.quiz = 2; this.topic = 'all'; this.state = 'lobby'; this.arenas = []; this.round = Math.random() * 3 | 0; this.owner = null; this.o = o; this.acc = 0; this.rounds = 0; }
  get online() { return [...this.ms.values()].filter(m => m.c); }
  get players() { return this.online.filter(m => m.play); }
  get F() { return FORMATS[this.fmt]; }
  /** Повертає помилку рядком або null. uid дає змогу повернутися після обриву. */
  join(c, d) {
    const uid = String(d.uid || '').slice(0, 24); let m = uid && this.ms.get(uid); if (!m) { if (this.online.length >= MAX) return 'У грі вже 30 гравців, вільних місць немає'; for (const q of this.ms.values()) if (!q.c && this.ms.size >= MAX * 2) this.ms.delete(q.id); m = { id: uid || 'g' + Math.random().toString(36).slice(2, 10), pts: 0, wins: 0, ko: 0, play: true, team: -1 }; this.ms.set(m.id, m); } else if (m.c) { tx(m.c, { t: 'err', m: 'Гру відкрито в іншому вікні' }); m.c.m = null; m.c.close?.(); }
    m.c = c; c.m = m; m.gone = 0; m.saw = null; m.name = clean(d.name, 'Гравець'); m.beast = ORDER.includes(d.beast) ? d.beast : 'fox'; this.look(m, d); if (d.owner) { this.owner = m.id; if (d.quiz != null) this.quiz = Math.max(0, Math.min(3, d.quiz | 0)); if (typeof d.mana === 'boolean') this.mana = d.mana; if (TOP.test(d.topic)) { this.topic = d.topic; this.tn = title(d.tn); } } if (!this.owner) this.owner = m.id; this.seat(m); this.push();
    if (this.state === 'play') { const back = this.arenas.find(a => !a.fin && a.seats.includes(m.id)); if (back) { back.human(back.seats.indexOf(m.id), m); tx(c, { t: 'go', cfg: back.cfg(m) }); } else if (m.play) this.dropIn(m); } return null;
  }
  /** Запізнився — сідає на місце бота в арені, де найменше людей. */
  dropIn(m) { let b = null, bn = 99; for (const a of this.arenas) if (!a.fin) { const i = a.seats.findIndex((id, k) => id == null && a.sim.ps[k].bot); const n = a.members().length; if (i >= 0 && n < bn) { bn = n; b = [a, i]; } } if (!b) return false; const [a, i] = b; m.beast0 = m.beast; a.human(i, m); tx(m.c, { t: 'go', cfg: a.cfg(m) }); for (const q of a.members()) if (q !== m) tx(q.c, { t: 'nm', i, name: m.name }); return true; }
  leave(c) { const m = c.m; if (!m || m.c !== c) return; m.c = null; m.gone = Date.now(); c.m = null; if (m.arena && !m.arena.fin) m.arena.bot(m.seat); if (this.state === 'lobby' && !m.pts) this.ms.delete(m.id); if (this.owner === m.id) this.lost = Date.now(); this.push(); }
  /* ---------- Команди ---------- */
  count() { const n = this.players.length, F = this.F; return F.size === 1 ? 0 : F.size === 2 ? Math.max(2, Math.ceil(n / 2)) : 2 * Math.max(1, Math.ceil(n / 8)); }
  seat(m) { if (this.F.size === 1) { m.team = -1; return; } const T = this.count(), sz = Array(T).fill(0); for (const q of this.players) if (q !== m && q.team >= 0 && q.team < T) sz[q.team]++; if (m.team >= 0 && m.team < T && sz[m.team] < this.F.size) return; m.team = sz.indexOf(Math.min(...sz)); }
  reseat(all) { if (all) for (const m of this.ms.values()) m.team = -1; const L = all ? shuffle(this.players) : this.players; for (const m of L) this.seat(m); }
  /** Справжнє ім'я з профілю бачить лише ведучий, решта — нікнейм. */
  view(own) { const lim = [...this.ms.values()].filter(m => m.c || m.pts); return { code: this.code, owner: this.owner, fmt: this.fmt, level: this.level, fill: this.fill, mana: this.mana, quiz: this.quiz, topic: this.topic, tn: this.tn || '', state: this.state, jr: this.jr?.live ? this.jr.id : null, gc: this.gc || [], rounds: this.rounds, teams: this.count(), max: MAX, ps: lim.map(m => ({ id: m.id, name: m.name, ...(own && m.pf ? { pn: m.pf.name, g: m.pf.g } : {}), beast: m.beast, lv: m.lv, team: m.team, play: m.play, on: !!m.c, pts: m.pts, wins: m.wins, ko: m.ko, a: this.state === 'play' && m.arena ? m.arena.n + 1 : 0 })), ar: this.arenas.map(a => ({ n: a.n + 1, map: a.map, fin: !!a.fin, time: Math.max(0, Math.round(a.sim.time)), ot: a.sim.ot, score: a.sim.score, who: a.sim.ps.map(p => ({ n: p.name, t: p.team, b: !!p.bot })) })) }; }
  push() { this.dirty = true; }
  flush() { if (!this.dirty) return; this.dirty = false; const v = this.view(), w = this.view(true); for (const m of this.online) if (!(this.state === 'play' && m.arena && !m.arena.fin && m.saw === 'play')) { m.saw = this.state; tx(m.c, { t: 'room', you: m.id, room: m.id === this.owner ? w : v }); } }
  msg(c, d) {
    const m = c.m; if (!m || !d || typeof d !== 'object') return; const own = m.id === this.owner;
    switch (d.t) {
      case 'me': if (ORDER.includes(d.beast)) m.beast = d.beast; if (d.cos) this.look(m, d); if (d.name != null) m.name = clean(d.name, m.name); if (d.pf !== undefined && !this.jr) m.pf = d.pf ? { name: long(d.pf.name), g: long(d.pf.g) } : null; if (typeof d.play === 'boolean') { m.play = d.play; if (!m.play) m.team = -1; this.reseat(); } return this.push();
      case 'team': { const t = d.team | 0; if (this.state !== 'lobby' || this.F.size === 1 || t < 0 || t >= this.count() || this.players.filter(q => q.team === t && q !== m).length >= this.F.size) return; m.team = t; return this.push(); }
      case 'jr': return this.book(m, d);
      case 'log': return this.log(m, d.r);
      case 'ask': return m.arena?.ask(m);
      case 'ans': return m.arena?.ans(m, d);
      case 'out': return m.arena?.out(m);
      case 'ping': return tx(c, { t: 'pong', n: d.n });
    } if (!own) return;
    if (d.t === 'opt') { if (FORMATS[d.fmt] && this.state === 'lobby') { this.fmt = d.fmt; this.reseat(true); } if ([0, 1, 2].includes(d.level)) this.level = d.level; if (typeof d.fill === 'boolean') this.fill = d.fill; if (typeof d.mana === 'boolean') this.mana = d.mana; if ([0, 1, 2, 3].includes(d.quiz)) this.quiz = d.quiz; if (TOP.test(d.topic)) { this.topic = d.topic; this.tn = title(d.tn); } if (Array.isArray(d.gc)) this.gc = d.gc.map(String).filter(c => /^[A-Z0-9]{8}$/.test(c)).slice(0, 40); return this.push(); }
    if (d.t === 'mix' && this.state === 'lobby') { this.reseat(true); return this.push(); } if (d.t === 'start') return this.start(); if (d.t === 'stop' && this.state === 'play') { for (const a of this.arenas) if (!a.fin && !a.sim.over) { const S = a.sim.score, k = Math.max(...S); a.sim.end(S.indexOf(k) === S.lastIndexOf(k) ? S.indexOf(k) : -1); } return; }
    if (d.t === 'kick') { const q = this.ms.get(d.id); if (q && q !== m) { tx(q.c, { t: 'err', m: 'Ведучий прибрав тебе з гри' }); const k = q.c; if (q.arena && !q.arena.fin) q.arena.bot(q.seat); this.ms.delete(q.id); if (k) { k.m = null; k.close?.(); } this.reseat(); this.push(); } }
  }
  /** Вигляд, рівень і хист звіра. Рівень лише для показу: сили в спільній грі рівні. */
  look(m, d) { const c = d.cos || {}, z = (v, a, b) => Math.max(a, Math.min(b, v | 0)); m.lv = z(d.lv, 1, 10); m.cos = { scarf: z(c.scarf, 0, 3), tint: z(c.tint, 0, 3), st: z(c.st, 0, 3), gl: wear(c.gl, 'gl'), ex: wear(c.ex, 'ex'), sf: wear(c.sf, 'sf') }; m.tal = talOk(m.beast, d.tal, m.lv); }
  /** Профіль і журнал. Увійшов — усі відповіді в цій грі йдуть у його профіль. */
  book(m, d) {
    const op = String(d.op || ''), x = d.x && typeof d.x === 'object' ? d.x : {}, r = this.jr ? this.jr.pub(op, x) : { err: 'У цій грі журналу немає' }; if (r.ok && (op === 'login' || op === 'reg')) { m.pf = { id: r.id, name: r.name, g: r.g }; m.name = r.nick || short(r.name); if (m.gl?.length) this.jr.add(r.id, m.gl); m.gl = null; if (m.arena && !m.arena.fin) { const i = m.seat; m.arena.sim.ps[i].name = m.name; for (const q of m.arena.members()) tx(q.c, { t: 'nm', i, name: m.name }); } this.push(); }
    if (op === 'bye') { m.pf = null; m.gl = null; this.push(); } m.c?.text(JSON.stringify({ t: 'jr', i: d.i, r }));
  }
  /** Відповідь: [час, запитання, вибір, мс, звідки]. Гостеві тримаємо їх до кінця гри, раптом він увійде в профіль. */
  log(m, r) { const t = Date.now(); if (!this.jr || !Array.isArray(r) || r.length > 6 || t - (m.lt || 0) < 250) return; m.lt = t; if (m.pf) this.jr.add(m.pf.id, [r]); else { (m.gl = m.gl || []).push(r); if (m.gl.length > 200) m.gl.shift(); } }
  bin(c, buf) { const m = c.m; if (!m?.arena || m.arena.fin) return; const v = new DataView(buf); if (v.byteLength && v.getUint8(0) === K_IN) m.arena.input(m, v); }
  /** Розкладає людей по аренах. Не більше 8 звірів на арені, скільки б людей не прийшло. */
  plan() {
    const F = this.F, P = shuffle(this.players), out = []; if (!P.length) return out;
    if (F.size === 1) { const k = Math.ceil(P.length / SEATS); for (let i = 0; i < k; i++) out.push([]); P.forEach((m, i) => out[i % k].push([m])); for (const a of out) while (a.length < (this.fill ? 6 : 2)) a.push([]); return out; }
    this.reseat(); const T = this.count(), G = Array.from({ length: T }, (_, t) => P.filter(m => m.team === t)); if (F.size === 4) { for (let i = 0; i < T; i += 2) if (G[i].length + G[i + 1].length) out.push([G[i], G[i + 1]]); return out; }
    const L = shuffle(G.filter(g => g.length)), k = Math.ceil(L.length / F.teams); for (let i = 0; i < k; i++) out.push([]); L.forEach((g, i) => out[i % k].push(g)); for (const a of out) while (a.length < (this.fill ? 3 : 2)) a.push([]); return out;
  }
  start() { if (this.state === 'play') return; const plan = this.plan(); if (!plan.length) return; for (const m of this.ms.values()) { m.arena = null; m.last = null; } this.round++; this.rounds++; this.state = 'play'; this.arenas = plan.map((t, i) => new Arena(this, i, t)); this.acc = 0; for (const a of this.arenas) for (const m of a.members()) tx(m.c, { t: 'go', cfg: a.cfg(m) }); this.push(); }
  award(a, rk) { const P = this.fmt === 'four' ? [5, 2] : [5, 3, 2]; a.seats.forEach((id, i) => { const m = id && this.ms.get(id); if (!m) return; const p = a.sim.ps[i], r = rk[p.team]; m.last = P[r - 1] ?? 1; m.pts += m.last; m.ko += p.st.ko; if (r === 1) m.wins++; }); this.push(); }
  /** dt — справжній час. Повертає false, коли кімнату можна прибрати. */
  step(dt) {
    if (this.jr && this.jl !== this.jr.live) { this.jl = this.jr.live; this.push(); }
    if (this.state === 'play') { this.acc = Math.min(.25, this.acc + dt); while (this.acc >= DT) { this.acc -= DT; for (const a of this.arenas) if (!a.done) a.step(); } if (this.arenas.every(a => a.done)) { this.state = 'lobby'; this.arenas = []; for (const m of this.ms.values()) m.arena = null; this.reseat(); this.push(); } else if ((this.sec = (this.sec || 0) + dt) > 1) { this.sec = 0; const o = this.ms.get(this.owner); if (o?.c && !(o.arena && !o.arena.fin)) this.push(); } }
    if (this.lost && Date.now() - this.lost > 20000) { this.lost = 0; if (!this.ms.get(this.owner)?.c) { const n = this.players[0] || this.online[0]; if (n) { this.owner = n.id; this.push(); } } } this.flush(); if (this.online.length) { this.empty = 0; return true; } this.empty = this.empty || Date.now(); return Date.now() - this.empty < 60000;
  }
}
