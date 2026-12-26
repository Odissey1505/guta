/* Гравець на цьому пристрої: хто увійшов, його відповіді та поступ. Працює й без мережі.
   Рядок: [профіль, час, запитання, вибір, мс, звідки, надіслано]. Надіслане вдруге журнал не подвоїть. */
import { store, DEF, merge } from '../save.js';
import { mergeP, cleanP, short } from '../data/grow.js';
import { pub, lan, local, cloud, season } from './book.js';
import { thing, NOW, LATE, CHS, steps, score } from '../data/seasons.js';
import { read } from './stats.js';
const KEY = 'guta.me.v1', MAX = 8000, PK = ['xp', 'beast', 'matches', 'wins', 'stars', 'missions', 'atlas', 'seen', 'topics', 'beasts', 'ach', 'cos', 'tot', 'intro', 'warm', 'q', 'lessons', 'bx', 'tal', 'name'];
const take = d => Object.fromEntries(PK.filter(k => d[k] !== undefined).map(k => [k, d[k]])), copy = o => JSON.parse(JSON.stringify(o));
export const me = {
  d: { act: null, all: {}, stash: {}, rows: [], codes: [] }, skew: 0,
  load() { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r) Object.assign(this.d, r); } catch { } return this; },
  put() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch { /* місця немає: лишається до закриття вкладки */ } },
  get act() { return this.d.act; },
  /** Сезон цього учня, як його востаннє бачив журнал: S — розділи групи, A — нагороди. */
  get sea() { return this.d.sea?.[this.key] || null; },
  awards() { return (this.sea?.A || []).map(a => ({ ...a, ...thing(a.ch + a.k) })).filter(a => a.name); },
  /** Відкриті сходинки. Лежать у відзнаках профілю: 1 — щойно відкрито, 2 — учень уже бачив. Назад не забираються. */
  steps() { return this.act ? CHS.flatMap(steps).filter(x => store.d.ach[x.id]) : []; },
  things() { return [...this.steps(), ...this.awards()]; },
  own(id) { return !!id && this.things().some(a => a.id === id); },
  /** Чи дотягнувся учень до нової сходинки. Рахуємо з його відповідей, вручення не потрібне. */
  climb(ch = NOW) { if (!this.act) return []; const L = steps(ch).filter(x => !store.d.ach[x.id]); if (!L.length) return L; const s = this.chapter(ch), p = score(read(this.mine()), ch, s?.start || 0, s?.stop ? (s.done || s.stop) + LATE : 1e11).pts, N = L.filter(x => p >= x.at); for (const x of N) store.d.ach[x.id] = 1; if (N.length) store.save(); return N; },
  chapter(ch = NOW) { return this.sea?.S.find(s => s.ch === ch) || null; },
  /** Нагороди, яких учень ще не бачив на цьому пристрої. */
  fresh2() { const s = this.sea; return [...this.steps().filter(x => store.d.ach[x.id] === 1), ...(s ? this.awards().filter(a => !s.seen?.includes(a.id)) : [])]; },
  seen(ids) { for (const i of ids) if (store.d.ach[i]) store.d.ach[i] = 2; store.save(); const s = this.sea; ids = ids.filter(i => !store.d.ach[i]); if (s) { s.seen = [...new Set([...(s.seen || []), ...ids])]; this.put(); } },
  async season() { const a = this.act; if (!a || !await this.near()) return false; const r = await season('mine', { id: a.id, tok: a.tok }); if (!r.ok || this.act?.id !== a.id) return false; (this.d.sea ||= {})[a.id] = { S: r.S, A: r.A, seen: this.d.sea[a.id]?.seen || [] }; this.put(); return true; },
  get key() { return this.d.act ? this.d.act.id : ''; },
  mine() { const k = this.key; return this.d.rows.filter(r => r[0] === k).map(r => r.slice(0, 6)); },
  /** Чи було це запитання вже правильним сьогодні: тоді досвіду майже не даємо. */
  fresh(q) { const d = new Date().setHours(0, 0, 0, 0) / 1000, k = this.key; return !this.d.rows.some(r => r[0] === k && r[2] === q && r[3] === 0 && r[1] >= d); },
  /** Записати відповідь. net — кімната, якщо граємо разом: туди відповідь іде одразу. */
  know(q, pick, ms, src, net) { const t = Math.floor(Date.now() / 1000 + this.skew), r = [this.key, t, q, pick, Math.round(ms), src, 0]; this.d.rows.push(r); if (this.d.rows.length > MAX) this.d.rows.splice(0, this.d.rows.length - MAX); this.put(); if (net && !cloud()) net.send({ t: 'log', r: r.slice(1, 6) }); else if (this.act) { clearTimeout(this.ft); this.ft = setTimeout(async () => await this.near() && this.flush(pub), 1500); } },
  /** Чи досяжний журнал цього профілю просто зараз без кімнати: класний сервер або цей самий браузер. */
  async near() { return !!this.act && (cloud() ? !!this.act.c : !!lan() || (await local()).id === this.act.j); },
  /** Скільки відповідей ще не дійшло до журналу. */
  get wait() { const k = this.key; return k ? this.d.rows.filter(r => r[0] === k && !r[6]).length : 0; },
  /** Сторінку закривають: останні відповіді надсилаємо навздогін. Якщо не дійдуть, надішлемо наступного разу. */
  hurry() { const a = this.act; if (!a?.c || !cloud()) return; const L = this.d.rows.filter(r => r[0] === a.id && !r[6]).slice(0, 100); if (L.length) pub('home', { id: a.id, tok: a.tok, rows: L.map(x => x.slice(1, 6)) }, true); },
  /** Коди груп, з яких хтось заходив на цьому пристрої. */
  code(c) { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 8) return null; this.d.codes = [c, ...(this.d.codes || []).filter(x => x !== c)].slice(0, 6); this.put(); return c; },
  /** Поступ у грі (досвід, уроки, оздоблення) теж належить профілю. */
  swap(id, sv) { const old = this.key, was = copy(take(store.d)); if (old !== id) this.d.stash[old] = was; const n = old === id ? was : this.d.stash[id]; this.apply(sv && typeof sv === 'object' ? n && (+n.xp || 0) >= (+sv.xp || 0) ? mergeP(n, sv) : mergeP(sv, n || {}) : cleanP(n || {})); },
  /** Записати поступ у гру. Ім'я не чіпаємо. */
  apply(n) { const s = store.d, b = merge(copy(take(DEF)), n); for (const k of PK) if (k !== 'name') { if (b[k] !== undefined) s[k] = b[k]; else delete s[k]; } s.intro = true; },
  /** Увійшли: r — відповідь журналу. */
  enter(r, my = true) { this.last = null; this.skew = r.now ? r.now - Date.now() / 1000 : 0; if (Math.abs(this.skew) < 5) this.skew = 0; const a = { j: r.j, id: r.id, tok: r.tok, name: r.name, g: r.g, nick: r.nick || '', ...(cloud() ? { c: 1 } : {}), ...(my ? {} : { tmp: 1 }) }; if (!my) try { sessionStorage['guta.tmp'] = r.id; } catch { } this.d.all[r.j] = a; this.swap(r.id, r.sv); this.d.act = a; store.d.name = r.nick || short(r.name); if (r.code) this.code(r.code); store.save(); this.put(); },
  /** Чужий або шкільний пристрій: профіль забуваємо, щойно гру закрито. */
  tidy() { const a = this.act; if (a && !!a.c !== !!cloud()) return this.exit(false); if (!a?.tmp) return; let s; try { s = sessionStorage['guta.tmp']; } catch { } if (s !== a.id) this.exit(true); },
  exit(forget) { const a = this.act; if (!a) return; if (forget) delete this.d.all[a.j]; this.swap(''); if (forget && this.last) delete this.d.stash[a.id]; this.d.act = null; store.d.name = DEF.name; store.save(); this.put(); },
  /** Відповіді без профілю, зроблені раніше на цьому пристрої. */
  loose() { return this.d.rows.filter(r => !r[0]).length; },
  adopt() { const id = this.key, s = store.d, o = this.d.stash[''] || {}; if (!id) return; for (const r of this.d.rows) if (!r[0]) r[0] = id; this.apply((o.xp || 0) > s.xp ? mergeP(o, take(s)) : mergeP(take(s), o)); delete this.d.stash['']; store.save(); this.put(); },
  /** Надіслати, чого журнал ще не бачив, і забрати, чого немає тут. ask — pub() або кімната. */
  flush(ask, pull) { return this.cur || (this.cur = this.push(ask, pull).finally(() => this.cur = null)); },
  async push(ask, pull) {
    const a = this.act; if (!a) return false;
      for (; ;) { const L = this.d.rows.filter(r => r[0] === a.id && !r[6]).slice(0, 100); if (!L.length) break; const r = await ask('home', { id: a.id, tok: a.tok, rows: L.map(x => x.slice(1, 6)) }); if (!r?.ok) { if (r?.gone) this.lost(a); return false; } for (const x of L) x[6] = 1; this.put(); }
      if (pull) { const h = new Set(this.d.rows.filter(r => r[0] === a.id).map(r => r[1] + r[2])); let i = 0, add = 0; for (; ;) { const r = await ask('mine', { id: a.id, tok: a.tok, i }); if (!r?.ok) break; for (const x of r.rows) if (!h.has(x[0] + x[1])) { this.d.rows.push([a.id, ...x.slice(0, 5), 1]); add++; } if (!r.more) break; i += r.rows.length; } if (add) { this.d.rows.sort((x, y) => x[1] - y[1]); this.put(); } }
      const d = copy(take(store.d)), s = JSON.stringify(d); if (s !== this.last) { const r = await ask('sv', { id: a.id, tok: a.tok, d }); if (r?.ok) { this.last = s; if (r.sv && this.act?.id === a.id) { this.apply(mergeP(take(store.d), r.sv)); store.save(); } } } return true;
  },
  /** Учитель прибрав профіль або скинув цифри: лишаємо відповіді на пристрої, але просимо увійти знову. */
  lost(a) { delete this.d.all[a.j]; if (this.act?.id === a.id) this.exit(true); this.put(); },
  wipe() { const k = this.key; this.d.rows = this.d.rows.filter(r => r[0] !== k); this.put(); }
};
