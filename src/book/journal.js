/* Журнал: групи, постійні профілі й кожна відповідь. Той самий код працює на класному сервері та в браузері ведучого.
   Диск — об'єкт { load() → {d, a}, roster(d), add(rows), all(rows) }: де саме лежать дані, журнал не знає.
   Чотири цифри — захист від плутанини й жартів, а не пароль: для оцінок і таємниць журнал не призначений. */
import { ASK } from './stats.js';
import { cleanP, mergeP } from '../data/grow.js';
const S = v => String(v ?? ''), line = (v, n) => S(v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n), now = () => Math.floor(Date.now() / 1000);
const rid = (n = 10) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return [...a].map(x => (x % 36).toString(36)).join(''); };
/** Проста сіль і багато кроків: у звичайній http-сторінці немає вбудованого шифрування. */
const hash = (pin, salt) => { let a = 0x9e3779b9, b = 0x41c6ce57; const s = salt + pin; for (let k = 0; k < 2000; k++) for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i) ^ k, 2654435761); b = Math.imul(b ^ s.charCodeAt(i) + k, 1597334677); a ^= b >>> 15; b ^= a >>> 13; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** SHA-256 без сторонніх бібліотек: працює і в Node, і на звичайній http-сторінці, де вбудованого шифрування немає. */
const K2 = [], H0 = []; for (let n = 2, i = 0; i < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { if (i < 8) H0[i] = (Math.sqrt(n) % 1) * 2 ** 32 | 0; K2[i++] = (Math.cbrt(n) % 1) * 2 ** 32 | 0; } }
export function sha(bytes) { const n = bytes.length, N = (n + 72) >> 6 << 6, b = new Uint8Array(N), v = new DataView(b.buffer), w = new Int32Array(64), h = H0.slice(); b.set(bytes); b[n] = 128; v.setUint32(N - 4, n * 8); for (let o = 0; o < N; o += 64) { for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4); for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10); } let [a, c, d, e, f, g, i2, j] = h; for (let i = 0; i < 64; i++) { const t = j + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & i2) + K2[i] + w[i] | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d) | 0; j = i2; i2 = g; g = f; f = e + t | 0; e = d; d = c; c = a; a = t + u | 0; } [a, c, d, e, f, g, i2, j].forEach((x, i) => h[i] = h[i] + x | 0); } const r = new Uint8Array(32), q = new DataView(r.buffer); h.forEach((x, i) => q.setInt32(i * 4, x)); return r; }
export const strong = (s, salt) => { const E = new TextEncoder(), a = E.encode(salt + '\n' + s); let h = sha(a); for (let i = 0; i < 3000; i++) { const b = new Uint8Array(32 + a.length); b.set(h); b.set(a, 32); h = sha(b); } return [...h].map(x => x.toString(16).padStart(2, '0')).join(''); };
const cmp = new Intl.Collator('uk', { numeric: true }).compare, same = new Intl.Collator('uk', { sensitivity: 'accent' }).compare;
export const LIM = { groups: 40, pupils: 60, name: 28, rows: 400000, sv: 90000 };
export class Journal {
  constructor(disk) { this.disk = disk; this.d = { v: 1, id: rid(8), groups: [], pupils: [] }; this.a = []; this.seen = new Set(); this.bad = new Map(); this.pics = {}; this.rev = 1; }
  async open() { try { const r = await this.disk?.load(); if (r?.pics) this.pics = r.pics; if (r?.d?.id) { this.d = r.d; } else this.put(); for (const x of r?.a || []) this.row(x, true); } catch (e) { this.err = e.message || 'помилка'; console.error(e); } return this; }
  /** Інша вкладка щось змінила: перечитати з диска. */
  async again() { try { const r = await this.disk.load(); if (!r.d) return; this.d = r.d; this.a = []; this.seen.clear(); for (const x of r.a) this.row(x, true); this.rev++; } catch { } }
  put() { this.rev = (this.rev || 0) + 1; this.disk?.roster(this.d); }
  get id() { return this.d.id; }
  get live() { return this.d.groups.length > 0; }
  pupil(id) { return this.d.pupils.find(p => p.id === id); }
  group(id) { return this.d.groups.find(g => g.id === id); }
  /** Перевіряє й додає відповідь. Повторно надіслана не рахується двічі. */
  row(r, old) { if (!Array.isArray(r) || r.length < 6 || !(ASK.has(r[2]) || /^u\.[a-z0-9]{6,12}$/.test(r[2])) || ![0, 1, 2, 3].includes(r[3])) return null; let t = Math.floor(+r[1]); if (!(t > 1.6e9)) return null; if (!old) t = Math.min(t, now() + 60); const k = r[0] + '|' + t + '|' + r[2]; if (this.seen.has(k) || this.a.length >= LIM.rows) return null; this.seen.add(k); const x = [S(r[0]), t, r[2], r[3], Math.max(0, Math.min(6e5, Math.round(+r[4]) || 0)), [1, 2, 3, 4, 5].includes(r[5]) ? r[5] : 2]; this.a.push(x); return x; }
  add(pid, rows) { if (!this.pupil(pid)) return 0; const L = rows.map(r => this.row([pid, ...r])).filter(Boolean); if (L.length) { this.disk?.add(L); this.rev++; } return L.length; }

  /* ---------- Для учнів: лише своє ---------- */
  list() { return this.d.groups.map(g => ({ id: g.id, name: g.name, open: !!g.open, pupils: this.d.pupils.filter(p => p.g === g.id).map(p => ({ id: p.id, name: p.name, set: !!p.pin })).sort((a, b) => cmp(a.name, b.name)) })); }
  auth(x) { const p = this.pupil(S(x?.id)); return p && p.toks?.includes(S(x.tok)) && x.tok ? p : null; }
  card(p, tok) { return { ok: 1, j: this.id, id: p.id, name: p.name, nick: p.nick || '', g: this.group(p.g)?.name || '', tok, now: now(), sv: p.sv || null }; }
  tok(p) { const t = rid(16); p.toks = [...(p.toks || []), t].slice(-6); this.put(); return t; }
  pub(op, x = {}) {
    if (op === 'list') return { ok: 1, j: this.id, L: this.list() }; if (op.startsWith('les.')) return this.les(op.slice(4), x); if (op.startsWith('sea.')) return this.sea(op.slice(4), x);
    if (op === 'login') {
      const p = this.pupil(S(x.id)); if (!p) return { err: 'Такого профілю вже немає', gone: 1 }; if (x.tok) return this.auth(x) ? this.card(p, x.tok) : { err: 'Введи свої 4 цифри', gone: 1 }; const pin = S(x.pin); if (!/^\d{4}$/.test(pin)) return { err: 'Потрібні 4 цифри' };
      const b = this.bad.get(p.id); if (b?.till > Date.now()) return { err: `Забагато спроб. Зачекай ${Math.ceil((b.till - Date.now()) / 1000)} с` }; if (!p.pin) { p.salt = rid(6); p.pin = hash(pin, p.salt); return this.card(p, this.tok(p)); }
      if (hash(pin, p.salt) !== p.pin) { const n = (b?.n || 0) + 1; this.bad.set(p.id, { n: n >= 5 ? 0 : n, till: n >= 5 ? Date.now() + 30000 : 0 }); return { err: 'Цифри не ті. Забув? Учитель може їх скинути' }; } this.bad.delete(p.id); return this.card(p, this.tok(p));
    }
    if (op === 'reg') { const g = this.group(S(x.g)), name = line(x.name, LIM.name); if (!g?.open) return { err: 'У цю групу учнів додає вчитель' }; if (name.length < 2) return { err: 'Напиши ім’я' }; if (!/^\d{4}$/.test(S(x.pin))) return { err: 'Потрібні 4 цифри' }; const L = this.d.pupils.filter(p => p.g === g.id); if (L.length >= LIM.pupils) return { err: 'Група вже повна' }; if (L.some(p => !same(p.name, name))) return { err: 'Таке ім’я вже є у списку. Вибери себе там' }; const p = this.mk(g.id, name); p.self = 1; p.salt = rid(6); p.pin = hash(S(x.pin), p.salt); return this.card(p, this.tok(p)); }
    const p = this.auth(x); if (!p) return { err: 'Увійди в профіль ще раз', gone: 1 };
    if (op === 'home') { const L = Array.isArray(x.rows) ? x.rows.slice(0, 150) : []; return { ok: 1, n: this.add(p.id, L.filter(Array.isArray)) }; }
    if (op === 'mine') { const L = this.a.filter(r => r[0] === p.id).slice(-6000), i = Math.max(0, x.i | 0); return { ok: 1, rows: L.slice(i, i + 200).map(r => r.slice(1)), more: L.length > i + 200 }; }
    if (op === 'sv') { const s = JSON.stringify(x.d ?? null); if (s.length > LIM.sv || s[0] !== '{') return { err: 'Забагато даних' }; p.sv = mergeP(JSON.parse(s), p.sv || {}); this.put(); return { ok: 1, sv: p.sv }; }
    if (op === 'nick') { p.nick = line(x.nick, 14); if (!p.nick) delete p.nick; this.put(); return { ok: 1, nick: p.nick || '' }; }
    if (op === 'bye') { p.toks = p.toks.filter(t => t !== x.tok); this.put(); return { ok: 1 }; } return { err: 'Невідома дія' };
  }
  mk(g, name) { const p = { id: rid(), g, name, at: now() }; this.d.pupils.push(p); return p; }

  /* ---------- Профіль учителя: замок на журналі ---------- */
  get locked() { return !!this.d.t; }
  boss(tk) { const t = this.d.t; return !!t && !!tk && t.toks.some(x => x[0] === S(tk) && now() - x[1] < 60 * 86400); }
  key(t) { const k = rid(20); t.toks = [...t.toks, [k, now()]].slice(-6); this.put(); return k; }
  /** near — людина за комп'ютером, де лежить журнал, або з ключем сервера. src — звідки питають, щоб перебір з одного пристрою не замкнув решту. */
  teach(op, x = {}, { near = true, tk = '', src = 'тут', can = false } = {}) {
    const t = this.d.t, pass = S(x.pass), who = 't:' + src, b = this.bad.get(who); if (op === 'who') return { ok: 1, has: !!t, name: this.boss(tk) ? t.name : '', in: this.boss(tk), near }; if (['in', 'reset', 'pass'].includes(op) && b?.till > Date.now()) return { err: `Забагато спроб. Зачекай ${Math.ceil((b.till - Date.now()) / 1000)} с` };
    const miss = m => { const n = (b?.n || 0) + 1; this.bad.set(who, { n: n >= 5 ? 0 : n, till: n >= 5 ? Date.now() + 60000 : 0 }); return { err: m }; }, weak = pass.length < 6 || pass.length > 60 ? { err: 'Пароль має бути від 6 знаків' } : null, code = () => { const c = rid(12).toUpperCase().replace(/[O0]/g, 'X').replace(/[I1L]/g, 'Y'); return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`; }, norm = s => S(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (op === 'new') { if (t) return { err: 'Профіль учителя вже створено' }; if (!near) return { err: 'Створи профіль на комп’ютері, де запущено сервер' }; const name = line(x.name, LIM.name); if (name.length < 2) return { err: 'Напиши ім’я' }; if (weak) return weak; const c = code(), salt = rid(16), n = this.d.t = { name, salt, ph: strong(pass, salt), rec: strong(norm(c), salt), toks: [], at: now() }; return { ok: 1, tk: this.key(n), name, rec: c }; }
    if (!t) return { err: 'Профілю вчителя ще немає' };
    if (op === 'in') { if (strong(pass, t.salt) !== t.ph) return miss('Пароль не підійшов'); this.bad.delete(who); return { ok: 1, tk: this.key(t), name: t.name }; }
    if (op === 'reset') { if (weak) return weak; if (!can && strong(norm(x.code), t.salt) !== t.rec) return miss('Код відновлення не підійшов'); this.bad.delete(who); const c = code(); t.salt = rid(16); t.ph = strong(pass, t.salt); t.rec = strong(norm(c), t.salt); t.toks = []; return { ok: 1, tk: this.key(t), name: t.name, rec: c }; }
    if (!this.boss(tk)) return { err: 'Увійди як учитель', login: 1 }; if (op === 'out') { t.toks = t.toks.filter(k => k[0] !== tk); this.put(); return { ok: 1 }; } if (op === 'name') { const name = line(x.name, LIM.name); if (name.length < 2) return { err: 'Напиши ім’я' }; t.name = name; this.put(); return { ok: 1, name }; }
    if (op === 'pass') { if (strong(S(x.old), t.salt) !== t.ph) return miss('Старий пароль не підійшов'); if (weak) return weak; const c = code(); t.salt = rid(16); t.ph = strong(pass, t.salt); t.rec = strong(norm(c), t.salt); t.toks = []; return { ok: 1, tk: this.key(t), name: t.name, rec: c }; } return { err: 'Невідома дія' };
  }

  /* ---------- Для вчителя ---------- */
  /** Поступ учня для перегляду: лише перевірені числа. */
  grown(p) { const s = cleanP(p.sv), n = o => Object.keys(o || {}).length; if (!p.sv) return null; return { xp: s.xp || 0, bx: s.bx || {}, tal: s.tal, beast: s.beast, m: s.matches || 0, w: s.wins || 0, ls: Object.keys(s.lessons || {}), ms: n(s.missions), ach: Object.keys(s.ach || {}), atlas: n(s.atlas) }; }
  adm(op, x = {}, tk) {
    if (!this.boss(tk)) return { err: 'Увійди як учитель', login: 1, has: !!this.d.t };
    if (op.startsWith('les.')) return this.les(op.slice(4), x, true); if (op.startsWith('sea.')) return this.sea(op.slice(4), x, true);
    const g = this.group(S(x.g)), p = this.pupil(S(x.p)), done = r => { this.put(); return { ok: 1, ...r }; };
    switch (op) {
      case 'rev': return { ok: 1, rev: this.rev };
      case 'state': return { ok: 1, rev: this.rev, id: this.id, err: this.err, groups: this.d.groups, pupils: this.d.pupils.map(({ pin, salt, toks, sv, ...p }) => ({ ...p, set: !!pin, dev: toks?.length || 0, gr: this.grown({ sv }) })), a: this.a };
      case 'group': { const name = line(x.name, LIM.name); if (!name) return { err: 'Дай групі назву' }; if (this.d.groups.length >= LIM.groups) return { err: 'Забагато груп' }; if (this.d.groups.some(q => !same(q.name, name))) return { err: 'Група з такою назвою вже є' }; const n = { id: rid(), name, open: x.open !== false, at: now() }; this.d.groups.push(n); this.names(n.id, x.names); return done({ g: n.id }); }
      case 'gname': { const name = line(x.name, LIM.name); if (!g || !name) return { err: 'Дай групі назву' }; if (this.d.groups.some(q => q !== g && !same(q.name, name))) return { err: 'Група з такою назвою вже є' }; g.name = name; return done(); }
      case 'gopen': if (!g) return { err: 'Групи немає' }; g.open = !!x.on; return done();
      case 'gdel': { if (!g) return { err: 'Групи немає' }; const ids = new Set(this.d.pupils.filter(q => q.g === g.id).map(q => q.id)); this.d.groups = this.d.groups.filter(q => q !== g); return this.cut(ids, done); }
      case 'names': return g ? done({ n: this.names(g.id, x.names) }) : { err: 'Групи немає' };
      case 'pname': { const name = line(x.name, LIM.name); if (!p || name.length < 1) return { err: 'Напиши ім’я' }; p.name = name; return done(); }
      case 'pnote': if (!p) return { err: 'Учня немає' }; p.note = S(x.note).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 1000).trim(); if (!p.note) delete p.note; return done();
      case 'pmove': if (!p || !g) return { err: 'Групи немає' }; p.g = g.id; return done();
      case 'ppin': if (!p) return { err: 'Учня немає' }; delete p.pin; delete p.salt; p.toks = []; this.bad.delete(p.id); return done();
      case 'pdel': return p ? this.cut(new Set([p.id]), done) : { err: 'Учня немає' };
      case 'copy': return { ok: 1, copy: { guta: 1, at: now(), d: { ...this.d, t: undefined }, a: this.a, pics: this.pics } };
      case 'load': return this.load(x.copy, done);
    } return { err: 'Невідома дія' };
  }
  /** Сезони й нагороди: ті самі дії, що й у базі (guta_sea). */
  sea(op, x, boss) {
    const D = this.d.sea || (this.d.sea = { S: [], A: [] }), has = id => !!this.pupil(id);
    if (op === 'mine') { const p = this.auth(x); if (!p) return { err: 'Увійди в профіль ще раз', gone: 1 }; return { ok: 1, S: D.S.filter(s => s.g === p.g).map(({ g, snap, ...s }) => ({ ...s, n: snap?.n, top: snap?.top, at: snap?.at, me: snap?.r?.[p.id] || null })), A: D.A.filter(a => a.p === p.id).map(({ p: _, ...a }) => a) }; }
    if (!boss) return { err: 'Увійди як учитель', login: 1 }; if (op === 'all') return { ok: 1, S: D.S.filter(s => this.group(s.g)), A: D.A.filter(a => has(a.p)) };
    if (op === 'load') { for (const s of Array.isArray(x.S) ? x.S : []) if (this.group(s?.g) && /^r[a-z0-9]{1,5}$/.test(s.ch) && !D.S.some(q => q.g === s.g && q.ch === s.ch)) D.S.push({ g: s.g, ch: s.ch, start: +s.start || null, stop: +s.stop || null, done: +s.done || null, snap: s.snap || null, tps: s.tps || {} }); for (const a of Array.isArray(x.A) ? x.A : []) if (has(a?.p) && /^r[a-z0-9]{1,5}$/.test(a.ch) && /^[a-z]$/.test(a.k) && !D.A.some(q => q.p === a.p && q.ch === a.ch && q.k === a.k)) D.A.push({ p: a.p, ch: a.ch, k: a.k, place: a.place | 0, pts: a.pts | 0, at: +a.at || now() }); this.put(); return { ok: 1 }; }
    const c = S(x.ch); if (!/^r[a-z0-9]{1,5}$/.test(c) || !this.group(S(x.g))) return { err: 'Групи немає' }; let s = D.S.find(q => q.g === x.g && q.ch === c); if (!s) D.S.push(s = { g: x.g, ch: c, start: null, stop: null, done: null, snap: null, tps: {} }); const out = () => { this.put(); return { ok: 1, s }; };
    switch (op) {
      case 'topic': if (!/^(all|[a-z]{3,10}|l:[a-z0-9]{6,20})$/.test(S(x.tp))) return { err: 'Не зрозуміло' }; s.tps[x.tp] = now(); return out();
      case 'snap': if (!x.snap || typeof x.snap !== 'object' || JSON.stringify(x.snap).length > 20000) return { err: 'Не зрозуміло' }; s.snap = { ...x.snap, at: now() }; this.disk?.roster(this.d); return { ok: 1, s };
      case 'stop': s.stop ||= now(); return out();
      case 'back': if (s.done) return { err: 'Нагороди вже вручено. Спершу скасуй вручення' }; s.stop = null; return out();
      case 'give': if (!Array.isArray(x.L)) return { err: 'Не зрозуміло' }; for (const [p, k, place, pts] of x.L) if (this.pupil(p)?.g === s.g && /^[a-z]$/.test(k) && !D.A.some(q => q.p === p && q.ch === c && q.k === k)) D.A.push({ p, ch: c, k, place: place | 0, pts: pts | 0, at: now() }); s.stop ||= now(); s.done ||= now(); return out();
      case 'take': D.A = D.A.filter(a => a.ch !== c || this.pupil(a.p)?.g !== s.g); s.done = null; return out();
    } return { err: 'Невідома дія' };
  }
  /** Уроки вчителя: ті самі дії, що й у базі (guta_les). Малюнки лежать окремо від списку. */
  les(op, x, boss) {
    const A = this.d.les || (this.d.les = []), l = A.find(q => q.id === S(x.id)), out = (q, b) => ({ id: q.id, name: q.name, topic: q.topic || null, bank: q.bank, upd: q.upd, qs: b ? q.qs : q.qs.filter(e => !e.x), ...(b ? { groups: q.groups || null, home: q.home !== false, at: q.at, del: q.del || null } : {}) }), ok = q => { this.put(); return { ok: 1, l: out(q, true) }; };
    if (op === 'get') return l && !l.del ? { ok: 1, l: out(l) } : { err: 'Такого уроку вже немає', gone: 1 }; if (op === 'pic') return { ok: 1, p: Object.fromEntries((Array.isArray(x.ids) ? x.ids : []).slice(0, 6).filter(i => Object.hasOwn(this.pics, S(i))).map(i => [i, this.pics[i]])) };
    if (op === 'mine') { const p = this.auth(x); return p ? { ok: 1, L: A.filter(q => !q.del && q.home !== false && (!q.groups || q.groups.includes(p.g))).map(q => out(q)) } : { err: 'Увійди в профіль ще раз', gone: 1 }; } if (!boss) return { err: 'Увійди як учитель', login: 1 };
    if (op === 'all') { this.d.les = A.filter(q => !q.del || now() - q.del < 30 * 86400); const v = S(this.d.les.map(q => q.id + q.upd + (q.del || '')).join()); return v === x.v ? { ok: 1, v, same: 1 } : { ok: 1, v, L: this.d.les.map(q => out(q, true)).sort((a, b) => b.at - a.at) }; }
    if (op === 'put' || op === 'add') { const D = S(x.data); if (!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(D) || D.length > 260000) return { err: 'Малюнок не підійшов: завеликий або незнайомий формат' }; const id = op === 'add' && /^[a-f0-9]{12}$/.test(x.id) ? x.id : sha(new TextEncoder().encode(D + rid())).reduce((a, b) => a + b.toString(16).padStart(2, '0'), '').slice(0, 12); this.pics[id] = this.pics[id] || D; this.disk?.pic?.(id, D); return { ok: 1, id }; }
    if (op !== 'save' && op !== 'load' && !l) return { err: 'Такого уроку вже немає' }; if (op === 'del') { l.del = now(); return ok(l); } if (op === 'back') { delete l.del; return ok(l); } if (op === 'perm') { if (l.del) { this.d.les = A.filter(q => q !== l); const T = JSON.stringify(this.d.les); for (const id in this.pics) if (JSON.stringify(l.qs).includes(id) && !T.includes(id)) { delete this.pics[id]; this.disk?.pic?.(id, null); } } return ok(l); }
    if (op !== 'save' && op !== 'load') return { err: 'Невідома дія' }; const name = line(x.name, 60); if (name.length < 2) return { err: 'Дай уроку назву' }; if (!Array.isArray(x.bank) || !Array.isArray(x.qs) || x.bank.length > 300 || x.bank.some(e => !/^[a-z0-9.]{1,16}$/.test(e)) || x.qs.some(e => !/^u\.[a-z0-9]{6,12}$/.test(e?.id)) || !(x.groups == null || Array.isArray(x.groups))) return { err: 'Не зрозуміло' }; if (x.qs.filter(e => !e.x).length > 80 || JSON.stringify(x.qs).length > 2e5) return { err: 'В уроці вже забагато завдань. Створи ще один' };
    if (op === 'save' && x.id && !l) return { err: 'Такого уроку вже немає' }; if (op === 'load' && l) return ok(l); if (l && x.upd != null && x.upd !== l.upd) return { err: 'Урок щойно змінили в іншому вікні. Відкрий його ще раз', old: 1 }; const q = l || { id: op === 'load' && /^[a-z0-9]{6,20}$/.test(x.id) ? x.id : rid(12), at: now() }; if (!l) A.push(q); Object.assign(q, { name, topic: x.topic || null, bank: x.bank, qs: x.qs, groups: x.groups || null, home: x.home !== false, upd: Math.max(Date.now(), (q.upd || 0) + 2) }); return ok(q);
  }
  names(g, list) { const have = this.d.pupils.filter(p => p.g === g); let n = 0; for (const s of (Array.isArray(list) ? list : S(list).split(/[\n;]+/)).slice(0, 200)) { const name = line(S(s).replace(/^\s*\d+[.)]\s*/, ''), LIM.name); if (!name || have.length >= LIM.pupils || have.some(p => !same(p.name, name))) continue; have.push(this.mk(g, name)); n++; } return n; }
  cut(ids, done) { this.d.pupils = this.d.pupils.filter(p => !ids.has(p.id)); this.a = this.a.filter(r => !ids.has(r[0])); this.seen = new Set(this.a.map(r => r[0] + '|' + r[1] + '|' + r[2])); this.disk?.all(this.a); return done(); }
  /** Копія додається до того, що є: нічого не стирає, однакове не подвоює. */
  load(c, done) {
    if (c?.guta !== 1 || !Array.isArray(c.d?.groups) || !Array.isArray(c.d?.pupils) || !Array.isArray(c.a)) return { err: 'Це не копія журналу «Гути»' }; const empty = !this.live && !this.a.length, ok = s => /^[a-z0-9]{1,20}$/.test(S(s)); if (empty && ok(c.d.id)) this.d.id = c.d.id; let n = 0;
    for (const g of c.d.groups.slice(0, LIM.groups)) if (ok(g?.id) && !this.group(g.id)) this.d.groups.push({ id: g.id, name: line(g.name, LIM.name) || 'Група', open: !!g.open, at: +g.at || now() });
    for (const p of c.d.pupils) if (ok(p?.id) && !this.pupil(p.id) && this.group(p.g)) { this.d.pupils.push({ id: p.id, g: p.g, name: line(p.name, LIM.name) || 'Учень', at: +p.at || now(), ...(p.nick ? { nick: line(p.nick, 14) } : {}), ...(p.note ? { note: S(p.note).slice(0, 1000) } : {}), ...(p.pin ? { pin: S(p.pin), salt: S(p.salt) } : {}), toks: (Array.isArray(p.toks) ? p.toks : []).map(S).slice(-6), ...(p.sv && JSON.stringify(p.sv).length < LIM.sv ? { sv: cleanP(p.sv) } : {}) }); n++; }
    for (const [id, D] of Object.entries(c.pics || {})) this.les('add', { id, data: D }, true); for (const q of (Array.isArray(c.d.les) ? c.d.les : []).slice(0, 300)) this.les('load', q || {}, true); if (c.d.sea) this.sea('load', c.d.sea, true); const L = c.a.filter(r => Array.isArray(r) && this.pupil(r[0])).map(r => this.row(r, true)).filter(Boolean); if (L.length) this.disk?.add(L); return done({ pupils: n, rows: L.length });
  }
}
