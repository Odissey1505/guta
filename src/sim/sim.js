/* Правила бою. Не знає про графіку, звук і мережу: лише стан + черга подій ev.
   Крок фіксований (1/60 с). Той самий код працює в браузері, у Node-тестах і на хості мережевої гри. */
import { tune } from '../data/grow.js';
import * as O from '../core/optics.js';
import { clamp, turn, wrapA, closest, rng, dist } from '../core/math.js';
import { BEASTS } from './beasts.js';
import { Nav } from './nav.js';
import { plain } from '../data/maps.js';

export const DT = 1 / 60;
export const RULES = { goal: 100, time: 240, fill: 1.3, ko: 1, respawn: 5, overtime: 60, hide: .2, see: 3, duel: 10, duelTime: 180, duelRespawn: 3, bossTime: 300, manaTime: 240 };
/** Мана й Академія. Час у секундах. part — частка повної мани за правильну відповідь, складна дає дві. */
export const MANA = { stay: 60, cool: 30, hold: .7, r: 1.35, part: .25, spare: 3, drip: 3 };
export const manaOf = a => a.mana || 24; // кратне чотирьом: одна відповідь — рівно чверть
export const THEMES6 = ['nature', 'shadow', 'mirror', 'refract', 'wave', 'color'];
const popc = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1);

export class Sim {
  constructor(o) {
    this.o = o; this.map = o.map; this.mode = o.mode || 'duel'; this.adv = this.mode === 'zoria'; this.hands = this.adv || this.mode === 'puzzle'; if (this.mode === 'duel' || this.mode === 'eclipse') plain(o.map); this.rand = rng(o.seed || 1);
    this.obs = o.map.obs; this.lamps = o.map.lamps.map((l, i) => ({ ...l, bx: l.x, by: l.y, id: i, rot: 0 })); this.crucs = (o.map.crucs || []).map(c => ({ ...c, got: 0, mask: 0 }));
    if (this.mode === 'eclipse') { this.crucs = []; }
    this.map.liveCrucs = this.crucs; this.emitters = o.map.emitters; this.links = (o.map.links || []).slice();
    this.nav = new Nav(o.map); this.t = 0; this.mana = o.mana ?? false; this.qn = o.qn || 0; this.gates = []; this.time = o.time ?? ({ duel: this.mana ? RULES.manaTime : RULES.duelTime, boss: RULES.bossTime }[this.mode] ?? RULES.time); this.over = null; this.count = o.count ?? 3; this.teams = Math.max(2, ...o.players.map(p => p.team + 1)); this.score = Array(this.teams).fill(0); this.goal = o.goal || RULES.duel; this.flux = [0, 0];
    this.ps = []; this.shots = []; this.things = []; this.ev = []; this.beams = []; this.hitDir = {}; this.sid = 1; this.remote = false; this.ot = false;
    this.devs0 = Object.values(o.map.mirrors || {}); this.devs = [...Object.values(o.map.mirrors || {}), ...this.emitters.filter(e => e.turnable)]; this.devs.forEach((d, i) => { d.did = i; d.by_ = null; });
    if (this.mana) this.gates = this.placeGates(o.map, o.topic, rng((o.seed || 1) + 77)); this.hpK = this.mode === 'eclipse' ? 2 : 1; for (const p of o.players) this.add(p);
    if (this.mode === 'eclipse') this.zone = { x: 0, y: 0, r: 26, band: 3.2 };
    this.traceStar();
  }
  add(d) {
    const s = tune(d.beast, d.tal, d.pow), i = this.ps.length, p = {
      id: i, name: d.name || s.name, beast: d.beast, spec: s, team: d.team, human: !!d.human, bot: d.bot || null, level: d.level, tal: d.tal || 0, pow: d.pow || 0, dummy: d.dummy, r: s.r, x: 0, y: 0, vx: 0, vy: 0, aim: 0, hp: d.hp || s.hp * this.hpK, max: d.hp || s.hp * this.hpK, charge: 0, dash: 0, dashT: 0, dashA: 0, rate: 0, burst: null, shield: 0, path: null, stun: 0, marks: {}, alive: true, dead: 0, hurt: 9, lit: 1, reveal: 0, inBeam: false, grab: -1, near: -1, mm: manaOf(s.atk), mana: manaOf(s.atk), gcd: 0, gate: 0, away: null, seen: [true, true], prev: {},
      in: { mx: 0, my: 0, a: 0, d: 6, fire: false, sup: false, dash: false, grab: false }, st: { dmg: 0, ko: 0, dead: 0, ric: 0, mix: 0, white: 0, heal: 0, beam: 0, turn: 0, block: 0, maxB: 0, glass: 0, shield: 0, dark: 0, fiber: 0 }, last: null
    };
    this.ps.push(p); this.place(p, d); return p;
  }
  place(p, d) {
    let q; if (d && d.x != null) q = [d.x, d.y];
    else if (this.mode === 'eclipse') { const n = this.o.players.length, a = p.id / n * 6.283 + .5; q = [Math.cos(a) * this.map.w * .4, Math.sin(a) * this.map.h * .38]; }
    else if (this.teams > 2) q = this.spot(p);
    else { const S = this.map.spawns[p.team % 2], k = this.ps.filter(z => z.team === p.team && z.id < p.id).length; q = S[k % S.length]; if (k >= S.length) q = [q[0] + (p.team ? -1.8 : 1.8), q[1] + 1.8]; }
    const c = this.nav.free(q[0], q[1]) ? { x: q[0], y: q[1] } : this.nav.pt(this.nav.cell(q[0], q[1])); p.x = c.x; p.y = c.y; p.aim = p.in.a = Math.atan2(-p.y, -p.x || 1); if (this.mode !== 'eclipse' && this.teams < 3) p.aim = p.in.a = p.team ? Math.PI : 0;
  }
  /* ---------- Мана й ворота Академії ---------- */
  /** Чотири ворота, симетрично для обох боків: вільне місце, подалі від дзеркал, ламп і стін. Тему видно згори. */
  placeGates(map, topic, r) {
    if (map.gates) return map.gates.map((g, i) => ({ i, x: g[0], y: g[1], topic: g[2] || (topic && topic !== 'all' ? topic : THEMES6[i % 6]) }));
    const W = map.w / 2, H = map.h / 2, out = [], ok = (x, y) => { for (let a = 0; a < 8; a++) for (const k of [.7, 1.4]) if (!this.nav.free(x + Math.cos(a * .785) * k, y + Math.sin(a * .785) * k)) return -1; let d = 9; for (const m of this.devs0 || []) d = Math.min(d, Math.hypot(m.x - x, m.y - y)); for (const l of map.lamps) { const X = l.move ? l.move.ax : 0, Y = l.move ? l.move.ay : 0; for (const k of [-1, 0, 1]) d = Math.min(d, Math.hypot(l.x + X * k - x, l.y + Y * k - y)); } return d < 2.3 ? -1 : d; };
    for (const wy of [-.56, .56]) { let b = null, bs = 1e9; for (let x = -W + 2.4; x < -2.6; x += .6) for (let y = -H + 2; y < H - 2; y += .6) { if (Math.sign(y) !== Math.sign(wy) || Math.abs(y) < 2 || ok(x, y) < 0 || ok(-x, y) < 0) continue; const s = Math.hypot((x + W * .46) * .8, y - H * wy); if (s < bs) { bs = s; b = [x, y]; } } if (b) out.push([b[0], b[1]], [-b[0], b[1]]); }
    const T = THEMES6.slice(); for (let i = 5; i > 0; i--) { const j = r() * (i + 1) | 0; [T[i], T[j]] = [T[j], T[i]]; } return out.map(([x, y], i) => ({ i, x, y, topic: topic && topic !== 'all' ? topic : T[i % 6] }));
  }
  /** Чи пустять ворота: витрачено хоча б чверть мани й минув час після минулого разу. */
  canEnter(p) { return p.alive && p.gcd <= 0 && p.mana <= p.mm * .75 && !this.gatesOff; }
  gateStep(p, dt) {
    p.gcd = Math.max(0, p.gcd - dt); if (p.mana < MANA.spare) p.mana = Math.min(MANA.spare, p.mana + dt / MANA.drip); if (this.remote) return; let g = null; for (const q of this.gates) if (Math.hypot(q.x - p.x, q.y - p.y) < MANA.r) g = q; if (!g || !this.canEnter(p) || p.hurt < .5) { p.gate = 0; return; } p.gate += dt; if (p.gate >= MANA.hold) this.enter(p, 'gate', g);
  }
  enter(p, k, g) { p.away = { k, t: MANA.stay, ok: 0, n: 0, need: k === 'ko' ? this.qn : 0, topic: g ? g.topic : this.o.topic || 'all', g: g ? g.i : -1, out: 0 }; p.gate = 0; if (k === 'gate') { p.alive = false; p.dead = 1e9; p.vx = p.vy = 0; p.burst = null; p.path = null; p.marks = {}; if (p.grab >= 0) this.release(p); this.emit('enter', { p: p.id, x: p.x, y: p.y, topic: p.away.topic }); } }
  freeToGo(p) { const a = p.away; return !!a && (a.k === 'gate' || a.ok >= a.need || a.n >= a.need + 2); }
  /** Відповідь в Академії. Повна мана — і за мить гравець знову в бою. */
  answer(p, ok, hard) { const a = p.away; if (!a || a.out > 0) return; a.n++; if (ok) { a.ok++; p.st.know = (p.st.know || 0) + 1; p.mana = Math.min(p.mm, Math.floor(p.mana) + p.mm * MANA.part * (hard ? 2 : 1)); } if (p.mana >= p.mm && this.freeToGo(p)) a.out = 1.1; }
  leave(p, force) { const a = p.away; if (!a || !force && !this.freeToGo(p)) return false; p.away = null; p.mana = Math.max(p.mana, MANA.spare); if (a.k === 'ko') this.respawn(p); else { p.gcd = MANA.cool; p.alive = true; p.dead = 0; p.stun = 0; p.safe = 1.5; p.hurt = 9; p.reveal = 0; p.hp = Math.min(p.max, p.hp + p.max * .25); let b = null, bs = -1; for (const g of this.gates) { let d = 30; for (const q of this.ps) if (q.alive && q.team !== p.team) d = Math.min(d, Math.hypot(q.x - g.x, q.y - g.y)); d += this.rand() * 3; if (d > bs) { bs = d; b = g; } } if (b) { p.x = b.x; p.y = b.y; } this.emit('spawn', { p: p.id }); } return true; }
  awayStep(p, dt) { const a = p.away; a.t -= dt; if (p.bot) { if (a.bt == null) a.bt = a.k === 'ko' ? RULES.duelRespawn : [15, 12, 9][p.level ?? 1]; a.bt -= dt; if (a.bt <= 0) { if (a.k === 'gate') p.mana = Math.max(p.mana, p.mm * [.6, .85, 1][p.level ?? 1]); else p.mana = Math.max(p.mana, p.mm / 2); this.leave(p, true); } return; } if (a.out > 0 && (a.out -= dt) <= 0) return void this.leave(p); if (a.t <= 0) this.leave(p, true); }
  /** Місце появи, коли команд більше двох: спершу рівномірно по колу, далі — подалі від ворогів, ближче до своїх. */
  spot(p) {
    const W = this.map.w * .42, H = this.map.h * .38, at = a => [Math.cos(a) * W, Math.sin(a) * H]; if (this.t < .1) { const k = this.ps.filter(z => z.team === p.team && z.id < p.id).length; const [x, y] = at(p.team / this.teams * 6.2832 + .5); return [x + k * 1.6, y]; }
    let b = null, bs = -1e9; for (let i = 0; i < 14; i++) { const [x, y] = at(i / 14 * 6.2832 + .2); if (!this.nav.free(x, y)) continue; let e = 30, m = 0; for (const q of this.ps) if (q.alive && q !== p) { const d = Math.hypot(q.x - x, q.y - y); if (q.team === p.team) m = Math.max(m, 6 - d * .3); else e = Math.min(e, d); } const s = Math.min(e, 14) + m + this.rand() * 2; if (s > bs) { bs = s; b = [x, y]; } } return b || at(0);
  }
  foe(a, b) { return a.team !== b.team; }
  emit(t, o) { this.ev.push({ t, ...o }); }

  /* ---------- Крок ---------- */
  step() {
    const dt = DT; this.t += dt; this.moveLamps(dt);
    if (this.over) { this.shotsStep(dt); return; }
    if (this.count > 0) { const c = Math.ceil(this.count); this.count -= dt; if (Math.ceil(this.count) !== c) this.emit('count', { n: Math.ceil(this.count) }); for (const p of this.ps) this.light(p, dt); this.traceStar(); return; }
    if (this.remote) { this.shotsStep(dt); this.thingsStep(dt); return; }
    for (const p of this.ps) this.player(p, dt);
    for (let i = 0; i < this.ps.length; i++) for (let j = i + 1; j < this.ps.length; j++) { const a = this.ps[i], b = this.ps[j]; if (!a.alive || !b.alive || a.path || b.path) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r; if (d < m && d > 1e-5) { const k = (m - d) / d / 2; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; } }
    this.traceStar(dt); this.shotsStep(dt); this.thingsStep(dt); this.rules(dt);
  }
  moveLamps() { for (const l of this.lamps) if (l.move) { const s = Math.sin(this.t / l.move.T * 6.28318); l.x = l.bx + l.move.ax * s; l.y = l.by + l.move.ay * s; } }

  light(p, dt) {
    p._l = (p._l || 0) - dt; if (p._l <= 0) { p._l = .1; p.litRaw = O.lightAt(this.obs, this.lamps, p.x, p.y, 5); if (p.inBeam || (this.beams.some(s => { const c = closest(p.x, p.y, s.x1, s.y1, s.x2, s.y2); return Math.hypot(c.x - p.x, c.y - p.y) < 1.3; }))) p.litRaw = 1; }
    p.lit += (clamp(p.litRaw, 0, 1) - p.lit) * Math.min(1, dt * 7);
  }
  /** Чи видно гравця p команді t. Тінь ховає, півтінь ховає частково, поруч видно завжди. */
  calcSeen(p, t) {
    if (p.team === t || p.reveal > 0) return true; if (p.lit > RULES.hide) return true; const R0 = RULES.see;
    for (const q of this.ps) if (q.team === t && q.alive && Math.hypot(q.x - p.x, q.y - p.y) < R0 * (q.beast === 'owl' ? 2 : 1)) return true; return false;
  }
  slowed(p) { return p.slow > 0 ? .7 : 1; }

  player(p, dt) {
    const I = p.in, s = p.spec;
    if (p.away) return this.awayStep(p, dt); if (!p.alive) { if (this.mode === 'eclipse' && !(p.second && !p.place)) return; p.dead -= dt; if (p.dead <= 0) this.respawn(p); return; }
    p.hurt += dt; p.reveal = Math.max(0, p.reveal - dt); p.rate -= dt; p.dash = Math.max(0, p.dash - dt); p.shield = Math.max(0, p.shield - dt); p.slow = Math.max(0, (p.slow || 0) - dt); p.safe = Math.max(0, (p.safe || 0) - dt);
    for (const k in p.marks) if ((p.marks[k] -= dt) <= 0) delete p.marks[k];
    if (this.mana && s !== BEASTS.boss) this.gateStep(p, dt); this.light(p, dt); if (s === BEASTS.boss) this.bossStep(p, dt);
    if (p.hurt > 3 && p.hp < p.max && !s.noRegen) p.hp = Math.min(p.max, p.hp + p.max * dt * .1);
    p.charge = Math.min(100, p.charge + dt * (p.inBeam ? 11 : .9)); if (p.inBeam) p.st.beam += dt; if (p.lit < RULES.hide) p.st.dark += dt;
    if (p.stun > 0) { p.stun -= dt; p.vx *= .8; p.vy *= .8; p.grab = -1; return; }
    if (p.path) return this.rideLight(p, dt);
    // Найближчий пристрій
    p.near = -1; let bd = 2.5; if (this.hands) for (const d of this.devs) { const k = Math.hypot(d.x - p.x, d.y - p.y); if (k < bd) { bd = k; p.near = d.did; } }
    if (I.grab && p.near >= 0 && !p.burst) { const d = this.devs[p.near]; if (d.by_ == null || d.by_ === p.id || !this.ps[d.by_].alive) { if (p.grab !== p.near) { p.grab = p.near; this.emit('grab', { p: p.id, d: p.near }); } d.by_ = p.id; } } else if (p.grab >= 0) this.release(p);
    if (p.grab >= 0 && p.near !== p.grab) this.release(p);
    p.aim = turn(p.aim, I.a, dt * (s.turn || (p.grab >= 0 ? 6 : 22)));
    if (p.grab >= 0) this.turnDev(p, this.devs[p.grab], dt);
    this.move(p, dt);
    // Зброя
    if (p.burst) { p.burst.t -= dt; if (p.burst.t <= 0) { this.volley(p); if (--p.burst.n <= 0) p.burst = null; else p.burst.t = s.atk.gap; } }
    else if (I.fire && p.rate <= 0 && p.grab < 0) this.fire(p);
    if (I.sup) { I.sup = false; if (p.charge >= 100 && p.grab < 0) this.super(p); }
  }
  /** Рух гравця. Його ж кличе гість мережевої гри, щоб передбачити свій крок. */
  move(p, dt) {
    const I = p.in, s = p.spec; let ml = Math.hypot(I.mx, I.my), mx = I.mx, my = I.my; if (ml > 1) { mx /= ml; my /= ml; }
    let sp = s.speed * this.slowed(p) * (p.grab >= 0 ? .4 : 1) * (p.shield > 0 ? .8 : 1);
    if (I.dash && p.dash <= 0 && p.grab < 0) { p.dash = 4.5; p.dashT = .2; p.dashA = ml > .15 ? Math.atan2(my, mx) : p.aim; this.emit('dash', { p: p.id, a: p.dashA }); } I.dash = false;
    if (p.dashT > 0) { p.dashT -= dt; p.vx = Math.cos(p.dashA) * 17; p.vy = Math.sin(p.dashA) * 17; if (p.dashT <= 0) { p.vx *= .3; p.vy *= .3; } }
    else { const k = 1 - Math.exp(-dt * (ml > .05 ? 16 : 20)); p.vx += (mx * sp - p.vx) * k; p.vy += (my * sp - p.vy) * k; }
    p.x += p.vx * dt; p.y += p.vy * dt; this.collide(p);
  }
  /* Кіптява: повільно повертається до цілі, спереду — дзеркало. Перед кожною атакою є попередження. */
  bossStep(p, dt) {
    const B = p.bs || (p.bs = { t: 2.5, k: null, tg: null, tt: 0, n: 0 }), I = p.in, k = p.hp / p.max, rage = k < .33 ? .62 : k < .66 ? .8 : 1; p.shield = 1; p.reveal = 1; I.fire = I.sup = I.dash = I.grab = false; B.tt -= dt;
    let g = this.ps[B.tg]; if (!g || !g.alive || B.tt <= 0) { let bd = 1e9; const seen = this.ps.filter(q => q.team !== p.team && q.alive); g = null; for (const q of seen) { const d = Math.hypot(q.x - p.x, q.y - p.y) - (q.id === p.last ? 4 : 0) + this.rand() * 4; if (d < bd) { bd = d; g = q; } } B.tg = g ? g.id : null; B.tt = 6; }
    if (p.dashT > 0) { I.mx = I.my = 0; for (const q of this.ps) if (q.alive && q.team !== p.team && !B.hit.includes(q.id) && Math.hypot(q.x - p.x, q.y - p.y) < q.r + p.r + .3) { B.hit.push(q.id); this.hurt(q, p, p.spec.dash, 0, { dx: Math.cos(p.dashA), dy: Math.sin(p.dashA) }); } return; }
    if (g) { const dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy) || 1, go = !B.k && d > 4 ? 1 : 0; I.mx = dx / d * go; I.my = dy / d * go; if (!B.k) I.a = Math.atan2(dy, dx); } else I.mx = I.my = 0;
    B.t -= dt; if (B.t > 0) return;
    if (!B.k) { const o = ['ring', 'fan', 'dash']; B.k = o[B.n++ % 3]; B.a = p.aim; B.t = { ring: 1.1, fan: .9, dash: 1 }[B.k] * (.6 + .4 * rage); this.emit('tele', { p: p.id, k: B.k, a: B.a, time: B.t }); return; }
    const a = p.spec.atk, fire = (ang, rg) => this.shot(p, p.x + Math.cos(ang) * (p.r + .3), p.y + Math.sin(ang) * (p.r + .3), ang, { mask: 1, dmg: a.dmg, speed: a.speed, range: rg, size: a.size, up: 0, allB: 0, maxB: 3, heal: 0 });
    if (B.k === 'ring') { const n = rage < .7 ? 24 : 18, o = this.rand() * 6.28; for (let i = 0; i < n; i++) fire(o + i / n * 6.28318, 4.4); }
    if (B.k === 'fan') for (let i = -3; i <= 3; i++) fire(B.a + i * .16, 10.6); if (B.k === 'dash') { p.dashT = .55; p.dashA = B.a; B.hit = []; this.emit('dash', { p: p.id, a: B.a }); }
    this.emit('fire', { p: p.id, x: p.x, y: p.y, a: B.a, b: 'bear' }); B.k = null; B.t = 1.5 * rage;
  }
  collide(p) {
    O.pushOut(this.obs, p, p.r); const X = this.map.w / 2 - p.r, Y = this.map.h / 2 - p.r; p.x = clamp(p.x, -X, X); p.y = clamp(p.y, -Y, Y);
    const ring = (c, r) => { const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy), m = r + p.r; if (d < m && d > 1e-5) { p.x = c.x + dx / d * m; p.y = c.y + dy / d * m; } };
    for (const c of this.crucs) ring(c, c.r); for (const e of this.emitters) if (e.turret) ring(e, e.r);
  }
  release(p) { const d = this.devs[p.grab]; if (d && d.by_ === p.id) d.by_ = null; p.grab = -1; this.emit('ungrab', { p: p.id }); }

  /** Поворот дзеркала: нормаль тягнеться за прицілом. Поруч із корисним кутом — м'який магніт. */
  turnDev(p, d, dt) {
    let want = p.in.a; const cur = d.ang;
    if (d.kind === 'mirror') {
      const t = this.devWant(d, want); want = t; const k = wrapA(want - cur); if (Math.abs(k) > Math.PI / 2) want = cur + wrapA(k + Math.PI);
    } else want = this.devWant(d, want);
    const nx = turn(cur, want, dt * 2.6); if (Math.abs(wrapA(nx - cur)) > 1e-5) { d.kind === 'mirror' ? O.setMirror(d, nx) : d.ang = nx; p.st.turn += Math.abs(wrapA(nx - cur)); }
  }
  targets(d) { return [...this.crucs, ...this.devs.filter(q => q !== d), ...this.links.filter(l => l.fixed).map(l => l.a)]; }
  devWant(d, a) {
    let best = a, bd = d.kind === 'mirror' ? .085 : .13; const inc = this.hitDir[d.did]; if (d.kind === 'mirror' && !inc) return a;
    for (const t of this.targets(d)) for (const flip of d.kind === 'mirror' ? [0, Math.PI] : [0]) { const w = (d.kind === 'mirror' ? O.normalFor(d, inc[0], inc[1], t.x, t.y) : Math.atan2(t.y - d.y, t.x - d.x)) + flip, k = Math.abs(wrapA(w - a)); if (k < bd) { bd = k; best = w; } }
    return best;
  }

  /* ---------- Атаки ---------- */
  fire(p) {
    if (this.mana && p.beast !== 'boss') { if (p.mana < 1) { p.rate = .3; return; } p.mana--; p.st.shots = (p.st.shots || 0) + 1; }
    const a = p.spec.atk; p.rate = a.rate + (a.burst - 1) * (a.gap || 0); p.reveal = Math.max(p.reveal, 1.3);
    p.burst = { n: a.burst, t: 0 }; this.volley(p); if (--p.burst.n <= 0) p.burst = null; else p.burst.t = a.gap;
  }
  muzzle(p) { const d = p.r + .25, x = p.x + Math.cos(p.aim) * d, y = p.y + Math.sin(p.aim) * d, h = O.cast(this.obs, p.x, p.y, Math.cos(p.aim), Math.sin(p.aim), d); return h ? { x: p.x, y: p.y } : { x, y }; }
  volley(p) {
    const a = p.spec.atk, m = this.muzzle(p); let i = 0;
    for (; i < a.n; i++) { const off = a.n > 1 ? (i / (a.n - 1) - .5) * a.spread : (this.rand() - .5) * a.spread; this.shot(p, m.x, m.y, p.aim + off, { mask: a.fan ? [1, 2, 4][i] : p.spec.mask, dmg: this.adv ? a.dmg : a.plain || a.dmg, heal: a.heal || 0, speed: a.speed, range: a.range, size: a.size, up: a.bounceUp || 0, allB: a.allB || 0, maxB: a.maxB || 4 }); }
    this.emit('fire', { p: p.id, x: m.x, y: m.y, a: p.aim, b: p.beast });
  }
  shot(p, x, y, a, o) { const s = { id: this.sid++, own: p.id, team: p.team, x, y, dx: Math.cos(a), dy: Math.sin(a), px: x, py: y, inside: null, len: o.range, b: 0, wb: 0, hits: null, born: this.t, boost: 1, ...o }; this.shots.push(s); this.emit('shot', { s: { id: s.id, own: s.own, team: s.team, x, y, a, mask: s.mask, speed: s.speed, range: s.range, size: s.size, allB: s.allB, maxB: s.maxB, pierce: !!s.pierce } }); return s; }

  shotsStep(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) { const s = this.shots[i]; if (this.shotMove(s, dt)) { this.shots.splice(i, 1); } }
  }
  shotMove(s, dt) {
    s.px = s.x; s.py = s.y; let left = dt, g = 0;
    while (left > 1e-6 && g++ < 6) {
      const n = s.inside ? O.indexOf(s.inside, s.mask) : 1, v = s.speed / n, mv = Math.min(v * left, s.len), h = O.cast(this.obs, s.x, s.y, s.dx, s.dy, mv); const t = h ? h.t : mv;
      if (!this.remote && this.shotHit(s, t)) return true;
      if (s.linkT !== undefined || this.links.length) for (const l of this.links) { if (s.lk === l) continue; for (const [a, b, da] of [[l.a, l.b, l.db], [l.b, l.a, l.da]]) if (O.castCircle(s.x, s.y, s.dx, s.dy, a.x, a.y, .8) < t + .01) { this.emit('fiber', { x: a.x, y: a.y, x2: b.x, y2: b.y, m: s.mask }); s.x = b.x; s.y = b.y; if (da != null) { s.dx = Math.cos(da); s.dy = Math.sin(da); } s.lk = l; s.jump = true; const q = this.ps[s.own]; if (q) q.st.fiber++; return false; } }
      s.x += s.dx * t; s.y += s.dy * t; s.len -= t; left -= t / v; if (s.len <= .001) { this.emit('fade', { x: s.x, y: s.y, m: s.mask }); return true; }
      if (h) {
        const ox = s.dx, oy = s.dy, ev = O.interact(h, s);
        if (ev === 'stop') { if (h.o.kind === 'wall' && s.wb < s.allB) { [s.dx, s.dy] = O.reflect(ox, oy, h.nx, h.ny); s.wb++; this.emit('bounce', { x: s.x, y: s.y, m: s.mask, a: Math.atan2(h.ny, h.nx), w: 1 }); continue; } this.emit('wall', { x: s.x, y: s.y, m: s.mask, f: h.o.kind === 'filter', a: Math.atan2(h.ny, h.nx) }); return true; }
        if (ev === 'mirror') { if (++s.b > s.maxB) return true; if (s.up) { s.boost += s.up; s.size *= 1.12; } this.emit('bounce', { x: s.x, y: s.y, m: s.mask, a: Math.atan2(h.ny, h.nx), ang: O.incidence(ox, oy, h.nx, h.ny), n: s.b, own: s.own }); const q = this.ps[s.own]; if (q) { q.st.ric++; q.st.maxB = Math.max(q.st.maxB, s.b); } }
        else { if (ev === 'in') { s.gl = 1; if (h.o.lens && h.o.team === s.team && !s.foc) { s.foc = 1; s.boost += .5; s.size *= 1.25; } } this.emit('glass', { x: s.x, y: s.y, m: s.mask, k: ev }); }
        s.x += s.dx * 2e-4; s.y += s.dy * 2e-4; continue;
      } break;
    } return false;
  }
  shotHit(s, t) {
    const own = this.ps[s.own];
    for (const p of this.ps) {
      if (!p.alive || p.id === s.own && s.b + s.wb === 0 || p.path || (s.hits && s.hits.includes(p.id))) continue; const ally = p.team === s.team; if (p.id === s.own) continue; if (ally && !s.heal) continue; if (ally && p.hp >= p.max) continue;
      const k = O.castCircle(s.x, s.y, s.dx, s.dy, p.x, p.y, p.r + s.size); if (k > t) continue;
      if (!ally && p.shield > 0) { const hx = s.x + s.dx * k, hy = s.y + s.dy * k, a = Math.atan2(hy - p.y, hx - p.x); if (Math.abs(wrapA(a - p.aim)) < 1.15) { [s.dx, s.dy] = O.reflect(s.dx, s.dy, Math.cos(p.aim), Math.sin(p.aim)); s.x = hx; s.y = hy; s.own = p.id; s.team = p.team; s.len = Math.max(s.len, 9); s.heal = 0; s.hits = null; s.b++; p.st.shield++; this.emit('bounce', { x: hx, y: hy, m: s.mask, a: p.aim, sh: 1, own: p.id }); return false; } }
      const hx = s.x + s.dx * k, hy = s.y + s.dy * k;
      if (ally) { const h = Math.min(p.max - p.hp, s.heal * s.boost); p.hp += h; own.st.heal += h; own.charge = Math.min(100, own.charge + h / 34); this.emit('heal', { p: p.id, n: Math.round(h) }); return true; }
      if (s.gl) own.st.glass++; this.hurt(p, own, s.dmg * s.boost, s.mask, { x: hx, y: hy, dx: s.dx, dy: s.dy, b: s.b + s.wb, id: s.id });
      if (!s.pierce) return true; (s.hits = s.hits || []).push(p.id);
    } return false;
  }
  hurt(p, src, dmg, mask, h = {}) {
    if (!p.alive || p.safe > 0) return; let mix = 0;
    if (this.adv && mask && popc(mask) === 1) { const had = Object.keys(p.marks).length; const fresh = !p.marks[mask]; p.marks[mask] = 2.6; const ks = Object.keys(p.marks); if (fresh && had) mix = ks.reduce((a, k) => a | +k, 0); }
    if (mix && mix !== 7) { dmg += 220; if (src) src.st.mix++; }
    if (mix === 7) { dmg += 520; p.marks = {}; p.stun = Math.max(p.stun, .55); p.reveal = 3; if (src) src.st.white++; }
    p.hp -= dmg; p.hurt = 0; p.reveal = Math.max(p.reveal, .8); p.last = src ? src.id : null; if (src && src !== p) { src.st.dmg += dmg; src.charge = Math.min(100, src.charge + dmg / 34); }
    this.emit('hit', { p: p.id, by: src ? src.id : -1, n: Math.round(dmg), m: mask, mix, x: h.x ?? p.x, y: h.y ?? p.y, dx: h.dx || 0, dy: h.dy || 0, b: h.b || 0, id: h.id });
    if (p.grab >= 0 && dmg > 700) this.release(p);
    if (p.hp <= 0) this.ko(p, src);
  }
  ko(p, src) {
    if (p.dummy) { p.hp = p.max; this.emit('dummy', { p: p.id }); return; }
    p.alive = false; p.hp = 0; p.dead = this.mode === 'duel' || this.mode === 'boss' ? RULES.duelRespawn : RULES.respawn; if (p.quiz) p.dead = 1e9; if (this.netq && p.human) p.dead = 9; p.burst = null; p.path = null; p.shield = 0; p.marks = {}; if (p.grab >= 0) this.release(p); p.st.dead++; p.vx = p.vy = 0;
    if (src && src !== p) { src.st.ko++; if (this.mode === 'zoria') { this.score[src.team] = Math.min(RULES.goal, this.score[src.team] + RULES.ko); } if (this.mode === 'duel') this.score[src.team]++; }
    if (p.beast === 'boss') { this.emit('ko', { p: p.id, by: src ? src.id : -1, x: p.x, y: p.y }); return this.end(0); }
    if (this.mode === 'eclipse' && p.quiz && !p.second) { p.second = true; this.emit('ko', { p: p.id, by: src ? src.id : -1, x: p.x, y: p.y }); return; }
    if (this.mode === 'eclipse') { p.place = this.ps.filter(q => q.alive).length + 1; }
    if (this.mana) { if (p.human && this.qn > 0) this.enter(p, 'ko'); else p.mana = Math.max(p.mana, p.mm / 2); }
    this.emit('ko', { p: p.id, by: src ? src.id : -1, x: p.x, y: p.y });
  }
  respawn(p) { p.alive = true; p.hp = p.max; p.stun = 0; p.safe = 1.5; p.hurt = 9; p.reveal = 0; this.place(p); this.emit('spawn', { p: p.id }); }

  /* ---------- Особливі здібності ---------- */
  super(p) {
    const s = p.spec.sup, a = p.aim, d = clamp(p.in.d || 6, 2.5, 13); p.charge = 0; p.reveal = Math.max(p.reveal, 1.5); this.emit('super', { p: p.id, b: p.beast, a });
    if (p.beast === 'fox') { const tr = O.trace(this.obs, p.x, p.y, a, { len: s.len, mask: 1, bounces: 6, pick: o => o.kind !== 'filter' || !(o.color & 1) }).filter(q => !q.inside); p.path = { segs: [], i: 0, k: 0, hit: [] }; for (const q of tr) { let x2 = q.x2, y2 = q.y2; const L = Math.hypot(x2 - q.x1, y2 - q.y1); if (q.ev === 'stop' || q.ev === 'in') { const k = Math.max(0, L - p.r - .05) / (L || 1); x2 = q.x1 + (x2 - q.x1) * k; y2 = q.y1 + (y2 - q.y1) * k; } p.path.segs.push([q.x1, q.y1, x2, y2]); if (q.ev !== 'mirror') break; } if (p.path.segs.length > 1) p.st.ric += p.path.segs.length - 1; this.emit('ride', { p: p.id, segs: p.path.segs }); }
    if (p.beast === 'bear') { p.shield = s.time; }
    if (p.beast === 'owl') { const h = O.cast(this.obs, p.x, p.y, Math.cos(a), Math.sin(a), d, o => o.kind === 'wall'), k = h ? h.t - .5 : d; const x = p.x + Math.cos(a) * k, y = p.y + Math.sin(a) * k; this.thing({ k: 'flare', x, y, t: s.time, own: p.id, team: p.team }); const L = { x, y, bx: x, by: y, r: .35, range: 11, color: [.62, .8, 1], I: 1.2, flare: true, id: 90 + this.sid }; this.lamps.push(L); this.things.at(-1).lamp = L; for (const q of this.ps) if (q.alive && q.team !== p.team && Math.hypot(q.x - x, q.y - y) < 3.4) { this.hurt(q, p, s.dmg, 4); q.reveal = 4; } }
    if (p.beast === 'stag') for (let i = 0; i < s.n; i++) this.shot(p, p.x + Math.cos(a) * .7, p.y + Math.sin(a) * .7, a + (i / (s.n - 1) - .5) * s.spread, { mask: [1, 2, 4][i % 3], dmg: s.dmg, speed: 15, range: s.range, size: .34, pierce: true, up: 0, allB: 0, maxB: 4, heal: 0 });
    if (p.beast === 'hog') { const L = Math.min(s.len, Math.max(4, d)); let x = p.x, y = p.y; for (let k = L; k > 2; k -= .5) { const qx = p.x + Math.cos(a) * k, qy = p.y + Math.sin(a) * k; if (this.nav.free(qx, qy)) { x = qx; y = qy; break; } } const l = { a: { x: p.x + Math.cos(a) * .9, y: p.y + Math.sin(a) * .9 }, b: { x, y }, team: p.team }; if (!this.nav.free(l.a.x, l.a.y)) l.a = { x: p.x, y: p.y }; this.links.push(l); this.thing({ k: 'fiber', x: l.a.x, y: l.a.y, x2: x, y2: y, t: s.time, own: p.id, team: p.team, link: l }); }
    if (p.beast === 'snail') { const k = clamp(d, 2.4, 5); let x = p.x, y = p.y; for (let q = k; q > 1.8; q -= .3) { x = p.x + Math.cos(a) * q; y = p.y + Math.sin(a) * q; if (this.nav.free(x, y)) break; } const o = O.lens(x, y, 3.4, 3.4, a, { team: p.team, walk: true, dyn: true }); this.obs.push(o); this.thing({ k: 'lens', x, y, a, t: s.time, own: p.id, team: p.team, ob: o }); }
  }
  thing(o) { o.id = this.sid++; this.things.push(o); this.emit('thing', { id: o.id, k: o.k, x: o.x, y: o.y, x2: o.x2, y2: o.y2, a: o.a, time: o.t, team: o.team }); }
  thingsStep(dt) {
    for (let i = this.things.length - 1; i >= 0; i--) {
      const o = this.things[i]; o.t -= dt;
      if (o.k === 'lens' && !this.remote) for (const p of this.ps) if (p.alive && p.team === o.team && p.hp < p.max && Math.hypot(p.x - o.x, p.y - o.y) < 3.6) { const h = Math.min(p.max - p.hp, BEASTS.snail.sup.heal * dt); p.hp += h; this.ps[o.own].st.heal += h; }
      if (o.lamp) o.lamp.I = 1.2 * clamp(o.t / .8, 0, 1);
      if (o.t <= 0) { this.things.splice(i, 1); if (o.lamp) this.lamps.splice(this.lamps.indexOf(o.lamp), 1); if (o.ob) this.obs.splice(this.obs.indexOf(o.ob), 1); if (o.link) this.links.splice(this.links.indexOf(o.link), 1); this.emit('unthing', { id: o.id, k: o.k, x: o.x, y: o.y }); }
    }
  }
  rideLight(p, dt) {
    const P = p.path; let left = BEASTS.fox.sup.speed * dt; p.reveal = 1;
    while (left > 0 && P.i < P.segs.length) { const s = P.segs[P.i], L = Math.hypot(s[2] - s[0], s[3] - s[1]), m = Math.min(left, L - P.k); P.k += m; left -= m; const k = L ? P.k / L : 1; p.x = s[0] + (s[2] - s[0]) * k; p.y = s[1] + (s[3] - s[1]) * k; if (L > .01) p.aim = p.in.a = Math.atan2(s[3] - s[1], s[2] - s[0]); if (P.k >= L - 1e-6) { P.i++; P.k = 0; if (P.i < P.segs.length) this.emit('bounce', { x: p.x, y: p.y, m: 1, a: 0, own: p.id }); } }
    for (const q of this.ps) if (q.alive && q.team !== p.team && !P.hit.includes(q.id) && Math.hypot(q.x - p.x, q.y - p.y) < q.r + p.r + .45) { P.hit.push(q.id); this.hurt(q, p, BEASTS.fox.sup.dmg * (1 + .35 * P.i), 1); }
    if (P.i >= P.segs.length) { p.path = null; p.vx = p.vy = 0; const c = { x: p.x, y: p.y }; this.collide(p); if (dist(c, p) > 2) { p.x = c.x; p.y = c.y; } }
  }

  /* ---------- Зоряний промінь ---------- */
  traceStar(dt = 0) {
    const cir = this.ps.filter(p => p.alive && !p.path).concat(this.crucs); for (const p of this.ps) p.inBeam = false; for (const c of this.crucs) { c.got = 0; c.mask = 0; } this.hitDir = {}; this.beams = []; this.flux = [0, 0];
    for (const e of this.emitters) { if (e.off) continue; const tr = O.trace(this.obs, e.x + Math.cos(e.ang) * (e.r || 0), e.y + Math.sin(e.ang) * (e.r || 0), e.ang, { mask: e.mask, circles: cir, links: this.links, len: 110 }); for (const s of tr) { s.em = e; this.beams.push(s); if (s.ev === 'mirror') this.hitDir[s.hit.did] = [s.dx, s.dy]; if (s.ev === 'circle') { const c = s.circle; if (c.spec) { if (!c.inBeam) { c.inBeam = true; if (dt) c.st.block += dt; } } else { c.got += s.I; c.mask |= s.mask; if (c.team != null) this.flux[c.team] += s.I; } } } }
  }

  /* ---------- Умови перемоги ---------- */
  rules(dt) {
    this.time -= dt;
    if (this.mode === 'duel') { const S = this.score, m = Math.max(...S), w = S.indexOf(m), one = S.lastIndexOf(m) === w; if (one && (m >= this.goal || this.time <= 0)) return this.end(w); if (this.time <= 0) { if (this.ot && this.time < -40) return this.end(-1); if (!this.ot) { this.ot = true; this.emit('overtime', {}); } } }
    if (this.mode === 'boss' && this.time <= 0) return this.end(1);
    if (this.mode === 'zoria') {
      for (const t of [0, 1]) if (this.flux[t] > 0) this.score[t] = Math.min(RULES.goal, this.score[t] + this.flux[t] * RULES.fill * dt * (this.ot ? 1.6 : 1));
      const [a, b] = this.score; if (a >= RULES.goal || b >= RULES.goal) return this.end(a >= b ? 0 : 1);
      if (this.time <= 0) { if (Math.abs(a - b) >= 5 || this.ot) return this.end(a === b ? -1 : a > b ? 0 : 1); this.ot = true; this.time = RULES.overtime; this.emit('overtime', {}); }
    }
    if (this.mode === 'eclipse') {
      const z = this.zone, k = clamp((this.t - 12) / 110, 0, 1); z.r = 25 - 22.5 * k; z.x = Math.sin(this.t * .05) * 5 * (1 - k * .5); z.y = Math.sin(this.t * .037 + 1) * 3.4;
      for (const p of this.ps) if (p.alive) { const d = Math.hypot(p.x - z.x, p.y - z.y); p.dark = d > z.r ? 2 : d > z.r - z.band ? 1 : 0; if (p.dark === 2) { p.zt = (p.zt || 0) + dt; if (p.zt > .5) { p.zt = 0; this.hurt(p, null, 130 + k * 260, 0); } p.slow = .1; } }
      const al = this.ps.filter(p => p.alive || (p.second && !p.place)); const hu = this.ps.find(p => p.human && p.place); if (hu && al.length > 1) return this.end(-1); if (al.length <= 1) { if (al[0]) al[0].place = 1; return this.end(al[0] ? al[0].team : -1); }
    }
    if (this.mode === 'puzzle' && this.o.check) this.o.check(this, dt);
  }
  end(w) { this.over = { win: w }; for (const p of this.ps) { p.in.fire = false; } this.emit('end', { win: w }); }
  visible(p, t) { return p.alive && this.calcSeen(p, t); }
}
