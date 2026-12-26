/* «Як грати»: коротка демонстрація на справжньому рушії гри, з підписами й голосом.
   Це не відео: арена, звірі, постріли й дзеркала справжні, лише керує ними сценарій. Тому демонстрація важить мало
   й не розходиться з правилами. Голос — один запис assets/voice/tour.mp3; немає файла — лишаються підписи.
   Час фраз (від і до, с) знято із запису. Зміниш запис — онови числа в SAY. */
import { box, disc, mirror } from '../core/optics.js';
import { Aim } from '../sim/aim.js';
import { store } from '../save.js';
import { I } from './icons.js';
const el = (c, h = '') => { const d = document.createElement('div'); d.className = c; d.innerHTML = h; return d; };
const K = { move: { kb: 'Стрілки або WASD', mouse: 'WASD', touch: 'Лівий палець' }, fire: { kb: 'Пробіл', mouse: 'Ліва кнопка миші', touch: 'Велика кнопка справа' }, dash: { kb: 'Shift', mouse: 'Shift', touch: 'Мала кнопка зі стрілками' }, sup: { kb: 'Q', mouse: 'Q', touch: 'Кнопка із зіркою' } };
/** [початок у записі, кінець, запас після фрази, [[коли, підпис], …]] */
export const SAY = [
  [0, 7.6, .7, [[0, 'Привіт! Зараз швидко покажу, як тут грати.'], [3.1, 'Мета проста: розбивай суперників і не дай розбити себе.']]],
  [8.55, 16.7, .7, [[8.55, 'Біле коло — це ти.'], [10.3, 'Жовте — свої,'], [11.8, 'синє — суперники.'], [13.55, 'Постійно рухайся: у рухливого важче влучити.']]],
  [17.45, 27.4, 1, [[17.45, 'Цілитися не треба.'], [19.05, 'Гра сама бере найближчого суперника, якого видно, і малює довкола нього червоне кільце.'], [24.8, 'Тобі лишається тримати кнопку пострілу.']]],
  [28.2, 34.6, .9, [[28.2, 'Смужка над звіром — це здоров’я.'], [30.65, 'Приблизно десять влучних пострілів — і суперника розбито!']]],
  [35.35, 44.1, 1.2, [[35.35, 'Він сховався за стіною?'], [37.25, 'Шукай дзеркало.'], [38.45, 'Світло відбивається під тим самим кутом, під яким падає.'], [42.15, 'Тож дістати можна й за рогом.']]],
  [44.62, 54.4, .9, [[44.62, 'Тебе поранили?'], [45.8, 'Відбіжи й сховайся.'], [47.4, 'Якщо три секунди в тебе не влучають, здоров’я повертається саме.'], [51.55, 'А в темній тіні тебе майже не видно.']]],
  [54.95, 64.5, .9, [[54.95, 'Кожен постріл забирає одну ману.'], [57.4, 'Скінчилася — біжи у фіолетові ворота.'], [60.3, 'Це Академія: відповідай на запитання, і мана повернеться.']]],
  [65.15, 70.5, .9, [[65.15, 'Тебе розбили? Не біда.'], [67.3, 'Дай правильні відповіді — і ти знову в бою.']]],
  [71.05, 78.9, 1, [[71.05, 'Ривок допоможе втекти від пострілу.'], [73.5, 'А коли засвітиться зірка, вмикай здібність.'], [76.5, 'У кожного звіра вона своя.']]],
  [79.3, 85.04, .6, [[79.3, 'Оце й усе!'], [80.6, 'Рухайся, стріляй, шукай дзеркала й бережи ману.'], [84.2, 'Успіху!']]]
];
const edge = (w, h) => { const X = w / 2, Y = h / 2, v = { v: 'edge' }; return [box('wall', 0, -Y - .6, w + 2.4, 1.2, 0, v), box('wall', 0, Y + .6, w + 2.4, 1.2, 0, v), box('wall', -X - .6, 0, 1.2, h, 0, v), box('wall', X + .6, 0, 1.2, h, 0, v)]; };
const lamp = (x, y, k, c) => ({ x, y, r: 1, range: 30, color: c, I: k, hide: true });
const map = () => { const M = mirror(3.4, -5.6, 3.8, Math.PI / 2, { key: 'A' }); return { id: 'tour', name: 'Учнівський двір', theme: 'works', w: 28, h: 18, star: false, spawns: [[[-7, 2]], [[2, 2]]], links: [], routes: [], emitters: [], crucs: [], mirrors: { A: M }, gates: [[-4, -4.6, 'mirror']], obs: [...edge(28, 18), box('wall', 3.4, 1.8, 1.1, 5.6, 0, { v: 'brick' }), box('wall', -12, -7, 1.8, 1.8, .2, { v: 'crate' }), disc('wall', 11.4, 6.4, .85, 14, { v: 'pillar' }), M], lamps: [lamp(-9, 1, 1.35, [1, .84, .64]), lamp(8.6, 2.6, 1.05, [1, .82, .62])] }; };
const WHO = [{ beast: 'fox', team: 0, human: true, name: 'Ти', x: -9, y: 3 }, { beast: 'snail', team: 0, name: 'Союзниця', x: -11, y: 5 }, { beast: 'bear', team: 1, name: 'Суперник', x: 0, y: 3 }, { beast: 'owl', team: 1, name: 'Суперниця', x: 1, y: -3 }];

/* ---------- Сцени: set — розставити, run — що роблять щомиті (t — секунди від початку сцени) ---------- */
const S = [
  { // бій
    at: [[-7, 2], [-9, 5], [-.5, 4], [0, -2]], set(o) { o.s.ps[3].hp = 1500; o.s.ps[2].hp = 5200; },
    run(o, t) { const w = Math.sin(t * 1.7); o.mine(.2, w, true, true); o.foe(1, .3, -w, t > .6); o.foe(2, 0, w * .8, t > 1.4 && t % 2.6 < .4); o.foe(3, 0, -w * .8, false); }
  },
  { // хто є хто
    at: [[-6, 1.4], [-9, 3.6], [.4, 3], [.8, -.9]], cam: [-3.4, -.7], keys: [['move', 5]],
    run(o, t) { o.tag(0, t > .3 && t < 5, 'Ти', 'w'); o.tag(1, t > 1.8 && t < 5, 'Своя', 'a'); for (const i of [2, 3]) o.tag(i, t > 3.3 && t < 5, 'Суперник', 'b'); o.lock(t < 5 ? 1 : 0); if (t > 5) { const k = Math.floor((t - 5) / .75) % 2 ? 1 : -1; o.mine(0, k, false, false); const q = o.s.ps[0], p = o.s.ps[3]; p.in.a = Math.atan2(q.y - p.y, q.x - p.x); p.in.fire = t > 5.3; } }
  },
  { // приціл
    at: [[-8.5, 1.8], null, [-2.4, 2.4], [1.4, -.8]], cam: [-3.2, -.7], keys: [['fire', 7.2]], hl: [['fire', 7.2, 99]],
    run(o, t) { o.mine(0, t < 1.8 || t > 7.2 ? 0 : Math.cos((t - 1.8) * 1.75) * .45, t > 7.2, t > 1.7); o.tag(2, t > 2 && t < 7.2, `${Math.round(o.far(2))} м`, 'r'); o.tag(3, t > 2 && t < 7.2, `${Math.round(o.far(3))} м`, 'b'); }
  },
  { // здоров'я
    at: [[-7, 2], null, [-1, 2], null], hl: [['fire', .5, 6]], set(o) { const p = o.s.ps[2]; p.hp = 4500; p.hurt = 0; o.n = 0; },
    run(o, t) { for (const e of o.ev) if (e.t === 'hit' && e.p === 2) o.n++; const p = o.s.ps[2]; o.mine(0, 0, p.alive && t > .35, true); o.tag(2, p.alive && o.n > 0, `Влучань: ${5 + Math.floor(o.n / 3)}`, 'r'); }
  },
  { // дзеркало
    at: [[-.6, 1.6], null, [6.9, .3], null], cam: [3.2, -2.9], hl: [['fire', 2.4, 99]],
    run(o, t) { const p = o.s.ps[0]; if (t < 2) { o.go(0, .1, .3); o.aimAt(0, 6.9, .3); } else o.mine(0, 0, true, true); o.tag(2, t < 2, 'За стіною', 'b'); for (const e of o.ev) if (e.t === 'bounce' && e.own === 0) o.ang = Math.round((e.ang || 0) * 57.3); o.spot('mir', 3.4, 1.9, -5.1, t > 3.1 && o.ang, `${o.ang}° = ${o.ang}°`); void p; }
  },
  { // сховатися
    at: [[-2.2, -1.6], null, null, [-8.4, 1.6]], keys: [['move', 1.2]], dark: true, cam: [1, -.4], set(o) { const p = o.s.ps[0]; p.hp = p.max * .62; },
    run(o, t) { const p = o.s.ps[0], q = o.s.ps[3]; if (t < .5) { q.in.a = Math.atan2(p.y - q.y, p.x - q.x); q.in.fire = t > .1; o.lock(1); return; } if (t < 1) { o.go(0, 1.4, -2.4); q.in.fire = false; return; } if (p.x < 4.2 && !o.in) o.go(0, 4.8, -2.3); else { o.in = 1; o.go(0, 6.2, 1.6); } q.in.a = Math.atan2(p.y - q.y, p.x - q.x) + Math.sin(t * 1.6) * .7; q.in.fire = false; o.go(3, -6.5, 1.6 + Math.sin(t) * 1.2, 1); o.tag(0, t > 5 && t < 6.9, 'Лікуюся', 'g'); }
  },
  { // мана
    at: [[-9, -1.6], null, [-2.4, .8], null], cam: [-4.6, -4.4], keys: [['fire', .2, 2.6], ['move', 2.7, 5.2]], hl: [['fire', .2, 2.6]], set(o) { o.s.ps[0].mana = 2; o.s.ps[2].hp = o.s.ps[2].max; },
    run(o, t) { const p = o.s.ps[0]; if (p.away) { o.spot('gate'); o.quiz(t, 5.5, 'Під яким кутом світло відбивається від дзеркала?', ['Під яким упало, під таким і відбилося', 'Завжди під кутом 90°'], 8); return; } if (t < 2.6) o.mine(0, 0, true, true); else { o.go(0, -4, -4.6); o.tag(0, t < 3.6, 'Мани 0', 'v'); } o.spot('gate', -4, 3.6, -4.6, t > 2.6 && t < 4.2, 'Сюди', 'v'); }
  },
  { // відродження
    at: [[-5.6, 1.6], null, [-1, 3], [0, -1]], set(o) { o.s.ps[0].hp = 1300; },
    run(o, t) { const s = o.s, p = s.ps[0]; if (p.alive && !o.back) { o.lock(1); for (const i of [2, 3]) { const q = s.ps[i]; q.in.a = Math.atan2(p.y - q.y, p.x - q.x); q.in.fire = t > .15; } if (t > 1.6) s.hurt(p, s.ps[3], 9e3, 4); return; } if (p.away) { o.quiz(t, 1.9, 'Щоб повернутися в бій, дай 2 правильні відповіді', null, 0, t > 2.7 ? t > 3.6 ? 2 : 1 : 0); if (t > 4.3) { s.leave(p, true); p.x = -7; p.y = 2; o.back = 1; } return; } o.lock(1); o.quiz(0, 1); if (o.back) o.mine(0, Math.sin(t * 2) * .7, true, true); }
  },
  { // ривок і здібність
    at: [[-4.6, 1.8], [-8, 3], [.2, 1.6], [.6, -2.6]], cam: [-2.4, -.6], keys: [['dash', 0, 2.5], ['sup', 2.6]], hl: [['dash', 0, 2.4], ['sup', 2.5, 5.2]], set(o) { const p = o.s.ps[0]; p.charge = 10; o.s.ps[2].hp = 9200; },
    run(o, t) { const s = o.s, p = s.ps[0], q = s.ps[3]; q.in.a = Math.atan2(p.y - q.y, p.x - q.x); q.in.fire = t > .45 && t < .9; if (t < 2.4) { o.aimAt(0, 0, 1.6); if (t > .62 && !o.d) { o.d = 1; p.aim = p.in.a = Math.PI; p.in.mx = -.2; p.in.my = -1; p.in.dash = true; } else if (t < .6 || t > 1) { p.in.mx = p.in.my = 0; } return; } if (!o.c) { o.c = 1; p.charge = 100; } if (t < 3.9) { o.go(0, -5, 1.2); o.aimAt(0, .2, 1.6); return; } if (!o.u) { o.u = 1; const b = s.ps[2]; p.aim = p.in.a = Math.atan2(b.y - p.y, b.x - p.x); p.in.mx = p.in.my = 0; p.in.sup = true; } else if (t > 5.4 && !o.v) { o.v = 1; const m = s.ps[1]; m.charge = 100; m.aim = m.in.a = -.3; m.in.d = 4; m.in.sup = true; } else if (t > 5.2) o.mine(0, 0, false, false); }
  },
  { // фінал
    at: [[-6.6, 2], [-8.6, 5], [0, 3.6], [.4, -2.4]], set(o) { o.s.ps[2].hp = 2600; o.s.ps[3].hp = 1700; },
    run(o, t) { const w = Math.sin(t * 1.9); o.mine(0, w, true, true); o.foe(1, .2, -w, true); o.foe(2, 0, w * .7, t % 2.4 < .3); o.foe(3, 0, -w * .7, false); }
  }
];

export class Tour {
  /** done — куди повернутися, коли глядач закрив показ. */
  constructor(G, done) {
    this.G = G; this.done = done; this.k = -1; this.t = 0; this.tags = new Map(); this.ev = []; this.voice = G.save.set.voice !== false; this.aims = [0, 1, 2, 3].map(() => new Aim());
    G.match({ mode: 'puzzle', role: 'tour', mapFn: map, count: 0, mana: true, qn: 2, me: 0, seed: 7, players: WHO.map(p => ({ ...p })), check: () => { } }); G.tour = this; this.s = G.sim; G.input.enable(false); G.input.el.classList.add('show', 'demo'); document.body.classList.add('touring'); G.audio.duck?.(.35);
    const e = this.e = el('tour', `<div class="tc" role="region" aria-label="Як грати"><p class="tcap" aria-live="polite"></p><div class="tkey"></div><div class="trow"><button data-p aria-label="Попередня сцена">${I.back}</button><button data-h aria-label="Пауза"></button><button data-n aria-label="Наступна сцена" class="fl">${I.back}</button><div class="tseg">${S.map(() => '<i><u></u></i>').join('')}</div><button data-v aria-label="Голос"></button><button data-x class="tx2">Пропустити</button></div></div><div class="tq" hidden></div>`); document.body.insertBefore(e, document.getElementById('ui'));
    const q = s => e.querySelector(s); this.cap = q('.tcap'); this.key = q('.tkey'); this.seg = [...e.querySelectorAll('.tseg u')]; this.qe = q('.tq'); q('[data-p]').onclick = () => this.go2(this.t > 2 ? this.k : this.k - 1); q('[data-n]').onclick = () => this.go2(this.k + 1); q('[data-h]').onclick = () => this.hold(!G.paused); q('[data-x]').onclick = () => this.leave(); const vb = q('[data-v]'); vb.hidden = true; vb.onclick = () => { this.voice = G.save.set.voice = !this.voice; store.save(); this.icons(); this.sound(); }; this.hb = q('[data-h]'); this.vb = vb;
    this.onk = ev => { const f = { Escape: () => this.leave(), ArrowRight: () => this.go2(this.k + 1), ArrowLeft: () => this.go2(this.t > 2 ? this.k : this.k - 1), Space: () => this.hold(!G.paused) }[ev.code]; if (!f || this.over || ev.target.closest?.('.tour button') && ev.code === 'Space') return; ev.preventDefault(); ev.stopImmediatePropagation(); f(); }; addEventListener('keydown', this.onk, true);
    this.icons(); this.go2(0); G.audio.voice?.().then(ok => { if (!ok || this.gone) return; vb.hidden = false; this.sound(); });
  }
  icons() { this.hb.innerHTML = this.G.paused ? '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.500v15l13-7.500z"/></svg>' : I.pause; this.hb.setAttribute('aria-label', this.G.paused ? 'Далі' : 'Пауза'); this.vb.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h4l5 4.500v-14L8 9.500z"/>${this.voice ? '<path d="M16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>' : '<path d="m17 9.500 5 5m0-5-5 5"/>'}</svg>`; this.vb.setAttribute('aria-pressed', this.voice); }
  get len() { const [a, b, x] = SAY[this.k]; return b - a + x; }
  /** Перейти до сцени: усі на місця, цілі й живі. */
  go2(k) {
    if (k >= S.length) return this.end(); k = Math.max(0, k); const G = this.G, s = this.s, c = S[k]; if (this.over) { this.over.remove(); this.over = null; } this.k = k; this.t = 0; for (const n of ['n', 'ang', 'in', 'back', 'd', 'c', 'u', 'v']) this[n] = 0; this.qk = null; this.qe.hidden = true; if (G.paused) { G.paused = false; this.icons(); }
    s.shots.length = 0; for (const l of s.things.splice(0)) { if (l.lamp) s.lamps.splice(s.lamps.indexOf(l.lamp), 1); if (l.ob) s.obs.splice(s.obs.indexOf(l.ob), 1); } s.links.length = 0; s.ev.length = 0; s.gatesOff = k !== 6;
    s.ps.forEach((p, i) => { const A = c.at[i]; Object.assign(p, { alive: !!A, away: null, hp: p.max, mana: p.mm, x: A ? A[0] : 12, y: A ? A[1] : -7, vx: 0, vy: 0, dead: A ? 0 : 1e9, stun: 0, safe: 0, hurt: 9, reveal: 0, charge: 0, dash: 0, dashT: 0, rate: 0, gcd: 0, gate: 0, burst: null, path: null, shield: 0, marks: {}, slow: 0 }); p.ox = p.x; p.oy = p.y; p.aim = p.in.a = p.team ? Math.PI : 0; Object.assign(p.in, { mx: 0, my: 0, fire: false, sup: false, dash: false, grab: false }); });
    s.lamps[1].I = c.dark ? .02 : 1.05; G.stage.force = true; const L = G.stage.look, f = this.eye(); L.x = f.x; L.y = f.y; G.stage.trails?.clear(); c.set?.(this); G.input.am.tg = null; this.seg.forEach((u, i) => u.style.width = i < k ? '100%' : '0'); for (const x of this.tags.values()) x.style.display = 'none'; this.sound(); this.draw();
  }
  /** Куди дивиться камера: трохи вище за гравця, бо згори лежить підпис. */
  eye() { const c = S[this.k].cam, p = this.s.ps[0]; return c ? { x: c[0], y: c[1] } : { x: p.x + 4, y: p.y - 2.2 }; }
  sound() { const A = this.G.audio; A.hush?.(); if (!this.voice || this.G.paused || this.over || this.gone) return; const [a, b] = SAY[this.k]; if (a + this.t < b) A.speak?.(a + this.t, b - a - this.t); }
  hold(v) { this.G.paused = v; this.icons(); this.sound(); }

  /* ---------- Для сценаріїв ---------- */
  far(i) { const a = this.s.ps[0], b = this.s.ps[i]; return Math.hypot(a.x - b.x, a.y - b.y); }
  lock(v) { if (v) { const I = this.s.ps[0].in; I.mx = I.my = 0; I.fire = false; this.G.input.showAim = false; this.G.input.am.tg = null; } }
  aimAt(i, x, y) { const p = this.s.ps[i]; p.in.a = Math.atan2(y - p.y, x - p.x); if (!i) { this.G.input.showAim = false; this.G.input.am.tg = null; } }
  go(i, x, y, keep) { const p = this.s.ps[i], dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), k = d < .25 ? 0 : Math.min(1, d / .8); p.in.mx = d ? dx / d * k : 0; p.in.my = d ? dy / d * k : 0; if (!keep && k) p.in.a = Math.atan2(dy, dx); if (!i) { p.in.fire = false; this.G.input.showAim = false; this.G.input.am.tg = null; } }
  /** Гравець: той самий автоприціл, що й у бою. */
  mine(mx, my, fire, aim) { const p = this.s.ps[0], N = this.G.input; p.in.mx = mx; p.in.my = my; if (!aim) { p.in.fire = false; N.showAim = false; N.am.tg = null; if (Math.hypot(mx, my) > .1) p.in.a = Math.atan2(my, mx); return; } N.auto(p, this.s, mx, my, false); p.in.a = N.aimA; p.in.d = N.aimD; N.showAim = N.tg != null; p.in.fire = fire && N.tg != null && p.mana >= 1; }
  foe(i, mx, my, fire) { const p = this.s.ps[i], A = this.aims[i]; p.in.mx = mx; p.in.my = my; A.step(p, this.s, mx, my); p.in.a = A.a; p.in.d = A.d; p.in.fire = fire && A.tg != null; }
  tag(i, on, t, c) { const p = this.s.ps[i]; this.pin('p' + i, on && p.alive, p.rx ?? p.x, 3.7, p.ry ?? p.y, t, c); }
  spot(k, x, h, y, on, t, c = 'a') { this.pin(k, on, x, h, y, t, c); }
  pin(k, on, x, h, y, t, c) { let e = this.tags.get(k); if (!on) { if (e) e.style.display = 'none'; return; } if (!e) { e = el('tl'); this.e.append(e); this.tags.set(k, e); } e.className = 'tl ' + c; if (e.textContent !== t) e.textContent = t; e.style.display = ''; e._ = [x, h, y]; }
  /** Картка Академії: лише показ, у журнал нічого не пишеться. */
  quiz(t, t0, q, opts, t1, n) {
    const E = this.qe, on = t > t0; const st = !on ? null : opts ? t > t1 ? 'ok' : 'ask' : 'n' + n; if (st === this.qk) return; this.qk = st; E.hidden = !on; if (!on) return; if (st !== 'ask' && st !== 'n0') this.G.audio.play('ok');
    E.innerHTML = `<h2>Академія</h2><p>${q}</p>` + (opts ? opts.map((o, i) => `<div class="${st === 'ok' ? i ? 'z' : 'y' : ''}"><kbd>${st === 'ok' && !i ? '✓' : i + 1}</kbd>${o}</div>`).join('') + `<b>${st === 'ok' ? 'Так! +5 мани' : '&nbsp;'}</b>` : `<div class="tn">${[1, 2].map(i => `<span class="${n >= i ? 'y' : ''}">${n >= i ? '✓' : i}</span>`).join('')}</div>`);
    if (st === 'ok') this.s.answer(this.s.ps[0], true, false);
  }

  /* ---------- Хід показу ---------- */
  /** Щокроку симуляції. Час веде голос, якщо він звучить: на слабкому пристрої картинка його наздожене. */
  drive(s) { if (this.over) { for (const p of s.ps) { p.in.mx = p.in.my = 0; p.in.fire = false; } this.G.input.showAim = false; this.G.input.am.tg = null; return; } S[this.k].run(this, this.t); this.ev = []; }
  /** Події кроку: сценарію цікаві влучання й відбивання. */
  hear(ev) { for (const e of ev) if (e.t === 'hit' || e.t === 'bounce') this.ev.push(e); }
  frame(dt) {
    const G = this.G; if (this.gone) return; if (!G.paused && !this.over) { const v = G.audio.said?.(); this.t = v != null ? Math.max(this.t, v - SAY[this.k][0]) : this.t + dt; if (this.t >= this.len) return this.go2(this.k + 1); this.draw(); }
    for (const e of this.tags.values()) if (e.style.display !== 'none') { const p = G.stage.project(...e._); e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`; }
  }
  draw() {
    const G = this.G, c = S[this.k], t = this.t, T = SAY[this.k][0] + t; let txt = ''; for (const [a, x] of SAY[this.k][3]) if (T >= a - .02) txt = x; if (this.cap.textContent !== txt) this.cap.textContent = txt; this.seg[this.k].style.width = Math.min(100, t / this.len * 100) + '%';
    const m = G.input.touch ? 'touch' : G.save.set.ctl === 'mouse' ? 'mouse' : 'kb', k = (c.keys || []).find(([, a, b]) => t >= a && t < (b ?? 99)), h = k ? K[k[0]][m] : ''; if (this.kt !== h) { this.kt = h; this.key.innerHTML = h ? `<kbd>${h}</kbd>` : ''; }
    const L = (c.hl || []).find(([, a, b]) => t >= a && t < b)?.[0] || ''; if (this.hk !== L) { this.hk = L; const A = G.hud.ab?.children, B = G.input; for (const [n, a, b] of [['fire', A?.[0], B.$('#stR')], ['dash', A?.[1], B.$('#tDash')], ['sup', A?.[2], B.$('#tSup')]]) for (const x of [a, b]) x?.classList.toggle('hlt', n === L); }
  }
  /** Показ закінчився: що далі. */
  end() {
    const G = this.G; G.audio.hush?.(); this.t = this.len; this.qe.hidden = true; for (const x of this.tags.values()) x.style.display = 'none'; const room = !!G.net; const o = this.over = el('pop tend', `<div><h2>Тепер ти</h2><p style="margin:0">${room ? 'Повертайся в кімнату: бій почнеться, коли ведучий натисне «Почати».' : 'Спробуй у розминці: хвилина, і ніхто не стріляє у відповідь.'}</p>${room ? '<button class="g" data-c>До кімнати</button>' : '<button class="g" data-w>Розминка</button><button class="g s" data-f>Одразу в бій</button>'}<button class="g s" data-a>Подивитися ще раз</button>${room ? '' : '<button class="g s" data-c>До меню</button>'}</div>`); this.e.append(o); const on = (s, f) => { const b = o.querySelector(s); if (b) b.onclick = () => { G.audio.play('ui'); f(); }; };
    this.seen(); on('[data-a]', () => this.go2(0)); on('[data-c]', () => this.leave()); on('[data-w]', () => { this.close(); G.warmup(); }); on('[data-f]', () => { this.close(); G.lobby(); G.ui.fight({ mode: 'duel', map: 'works', level: 0 }); }); if (!G.input.touch) o.querySelector('.g')?.focus({ preventScroll: true });
  }
  seen() { this.G.save.tour = 1; store.save(); }
  leave() { this.seen(); const f = this.done, G = this.G; this.close(); G.lobby(); f ? f() : G.ui.go('menu'); }
  /** Прибрати за собою. Викликає й сама гра, коли починається бій. */
  close() { if (this.gone) return; const G = this.G; this.gone = true; if (G.tour === this) G.tour = null; removeEventListener('keydown', this.onk, true); G.audio.hush?.(); G.audio.duck?.(1); G.paused = false; for (const x of document.querySelectorAll('.hlt')) x.classList.remove('hlt'); G.input.el.classList.remove('demo', 'show'); G.input.showAim = true; G.input.am.tg = null; document.body.classList.remove('touring'); this.e.remove(); }
}
