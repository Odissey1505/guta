/* Уроки вчителя на цьому пристрої: завантажити, запам'ятати, віддати запитання й малюнки.
   Малюнок не змінюється ніколи, тож завантажується один раз на пристрій. Учні з мобільним інтернетом скажуть дякую. */
import { OWN } from '../data/questions.js';
import { ASK } from './stats.js';
import { lesson } from './book.js';
import { me } from './me.js';
/* Сховище: IndexedDB, а якщо його немає, просто пам'ять до закриття вкладки. */
let db; const base = () => db || (db = new Promise(ok => { try { const r = indexedDB.open('guta-uroky', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } }));
const get = async k => { const d = await base(); return d && new Promise(ok => { try { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(); } catch { ok(); } }); }, put = async (k, v) => { const d = await base(); try { d?.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch { } };
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', img = v => typeof v === 'string' && /^(fig:[a-z0-9]{1,16}|[a-f0-9]{12})$/i.test(v) ? v : '';
/** Запитання вчителя у вигляді, який розуміє гра. */
const view = (q, L) => ({ id: q.id, k: '', topic: L.topic || '', les: L.id, ln: L.name, q: str(q.q, 400), ok: str(q.ok, 200), no: (Array.isArray(q.no) ? q.no : []).slice(0, 3).map(t => str(t, 200)), w: str(q.w, 500), d: q.d === 2 ? 2 : 1, img: img(q.img), ...(Array.isArray(q.oi) && q.oi.some(img) ? { oi: q.oi.slice(0, 4).map(img) } : {}) });
/** Хто ще просить той самий малюнок, чекає на той самий запит. */
const P = new Map(), Q = new Set(); let qt = 0;
export function pic(id) { let p = P.get(id); if (!p) { let done; p = new Promise(ok => done = ok); p.done = done; P.set(id, p); get('p:' + id).then(v => v ? done(v) : ask(id)); } return p; }
function ask(id) { Q.add(id); clearTimeout(qt); qt = setTimeout(async () => { while (Q.size) { const L = [...Q].slice(0, 4); L.forEach(i => Q.delete(i)); let r = await lesson('pic', { ids: L }); if (!r.ok) r = await new Promise(f => setTimeout(() => f(lesson('pic', { ids: L })), 1500)); for (const i of L) { const v = r.ok && r.p[i]; P.get(i)?.done(v || null); if (v) put('p:' + i, v); else P.delete(i); } } }, 30); }
export const les = {
  all: null, v: '', at: {},
  /** Урок → запитання в пам'яті гри. Повертає список. */
  reg(L) { const own = (L.qs || []).map(q => view(q, L)); (L.qs || []).forEach((q, i) => ASK.set(q.id, own[i])); const live = own.filter((q, i) => !L.qs[i].x && q.q && q.no.length); const l = [...(L.bank || []).map(id => ASK.get(id)).filter(Boolean), ...live]; OWN.set('l:' + L.id, { id: L.id, name: L.name, upd: L.upd, topic: L.topic, L: l }); return l; },
  /** Малюнки наперед, поки учні ще у вітальні. */
  warm(t) { for (const q of OWN.get(t)?.L || []) for (const v of [q.img, ...(q.oi || [])]) if (v && !v.startsWith('fig:')) pic(v); },
  /** Відкрити урок за темою «l:…». Немає зв'язку — беремо збережений. wait — скільки щонайбільше чекати, мс. */
  open(t, wait = 12000) {
    const id = t.slice(2); if (OWN.get(t)?.L.length && Date.now() - (this.at[id] || 0) < 45000) return Promise.resolve(OWN.get(t)); const J = this.J || (this.J = {});
    const job = J[id] || (J[id] = (async () => { const c = OWN.get(t) ? null : await get('l:' + id); if (c) { this.reg(c); this.warm(t); } const r = await lesson('get', { id }); if (r.ok) { this.at[id] = Date.now(); this.reg(r.l); put('l:' + id, r.l); this.warm(t); } return OWN.get(t) || null; })().finally(() => delete J[id]));
    return Promise.race([job, new Promise(ok => setTimeout(() => { if (!OWN.get(t)) OWN.set(t, { id, name: '', L: [] }); ok(OWN.get(t)); }, wait))]);
  },
  /** Учень: уроки, які вчитель відкрив його групі. */
  async mine() { const a = me.act; if (!a) return []; const r = await lesson('mine', { id: a.id, tok: a.tok }); if (!r.ok) { const c = await get('m:' + a.id); (c || []).forEach(L => this.reg(L)); return c || []; } for (const L of r.L) { this.at[L.id] = Date.now(); this.reg(L); put('l:' + L.id, L); } put('m:' + a.id, r.L); return r.L; },
  /** Що вже бачив цей пристрій: щоб старі відповіді мали назви й без мережі. */
  async wake() { const a = me.act, c = a && await get('m:' + a.id); (c || []).forEach(L => this.reg(L)); },
  /* ---------- Учитель ---------- */
  /** Усі уроки. Якщо нічого не змінилося, база відповідає одним рядком. */
  async load() { const r = await lesson('all', { v: this.all ? this.v : '' }, 1); if (!r.ok) return r; if (!r.same) { this.v = r.v; this.all = r.L; r.L.forEach(L => this.reg(L)); } return r; },
  live() { return (this.all || []).filter(l => !l.del); },
  one(id) { return this.all?.find(l => l.id === id); },
  keep(l) { const i = (this.all ||= []).findIndex(q => q.id === l.id); if (i < 0) this.all.unshift(l); else this.all[i] = l; this.v = ''; this.at[l.id] = Date.now(); this.reg(l); put('l:' + l.id, l); return l; },
  /** Зберегти урок. Нові малюнки (data:) спершу йдуть у базу й отримують ідентифікатор. */
  async save(l) { const pin = async v => { if (!v?.startsWith('data:')) return v || ''; const r = await lesson('put', { data: v }, 1); if (!r.ok) throw r; P.set(r.id, Promise.resolve(v)); put('p:' + r.id, v); return r.id; }; try { const qs = []; for (const q of l.qs) { const o = { ...q }; if (o.img) o.img = await pin(o.img); if (o.oi) { o.oi = []; for (const v of q.oi) o.oi.push(await pin(v)); if (!o.oi.some(Boolean)) delete o.oi; } if (!o.img) delete o.img; qs.push(o); } const { id, name, topic, bank, groups, home, upd } = l, r = await lesson('save', { ...(id ? { id, upd } : {}), name, topic: topic || null, bank, qs, groups: groups || null, home: home !== false }, 1); if (r.ok) this.keep(r.l); return r; } catch (e) { return e?.err ? e : { err: 'Не вийшло зберегти' }; } },
  async act(op, id) { const r = await lesson(op, { id }, 1); if (r.ok) { if (op === 'perm') { this.all = this.all.filter(l => l.id !== id); this.v = ''; } else this.keep(r.l); } return r; },
  /** Для копії журналу: усі малюнки уроків. */
  async pics() { const o = {}, ids = new Set((this.all || []).flatMap(l => l.qs.flatMap(q => [q.img, ...(q.oi || [])])).filter(v => v && /^[a-f0-9]{12}$/.test(v))); for (const i of ids) { const v = await pic(i); if (v) o[i] = v; } return o; },
  id: () => 'u.' + Array.from(crypto.getRandomValues(new Uint8Array(9)), x => (x % 36).toString(36)).join('')
};
/** Розбирає вставлений текст. Порожній рядок розділяє запитання, «+» — правильна відповідь, «-» — хибна, «!» — пояснення, «*» на початку запитання — складне. */
export function parse(text) {
  const out = [], bad = []; for (const b of String(text).replace(/\r/g, '').split(/\n\s*\n+/)) {
    const L = b.split('\n').map(s => s.trim()).filter(Boolean); if (!L.length) continue; const q = { q: '', ok: '', no: [], w: '', d: 1 }, oks = []; for (const s of L) { const m = /^([+\-–—−•!✓√])\s*(.+)$/.exec(s); if (!m || !q.q) { if (!q.no.length && !oks.length && !q.w) q.q += (q.q ? ' ' : '') + s; else if (q.w) q.w += ' ' + s; else bad.push(s); continue; } if ('+✓√'.includes(m[1])) oks.push(m[2]); else if (m[1] === '!') q.w = m[2]; else q.no.push(m[2]); }
    q.q = q.q.replace(/^\d+[.)]\s*/, ''); if (/^\*\s*/.test(q.q)) { q.d = 2; q.q = q.q.replace(/^\*\s*/, ''); } q.ok = oks[0] || ''; const why = !q.q ? 'немає запитання' : !oks.length ? 'немає правильної відповіді зі знаком +' : oks.length > 1 ? 'дві правильні відповіді, а має бути одна' : !q.no.length ? 'немає хибних відповідей зі знаком -' : q.no.length > 3 ? 'більше трьох хибних відповідей' : ''; if (why) bad.push(`«${(q.q || L[0]).slice(0, 50)}»: ${why}`); else out.push({ ...q, q: q.q.slice(0, 300), ok: q.ok.slice(0, 120), no: q.no.map(t => t.slice(0, 120)), w: q.w.slice(0, 300) });
  } return { out, bad };
}
/** Стискає фото чи знімок екрана просто в браузері: до 960 точок і близько 100 КБ. Дані про місце зйомки при цьому зникають. */
export async function shrink(file, side = 960) {
  if (!/^image\//.test(file?.type || '')) throw new Error('Це не картинка'); if (file.size > 40e6) throw new Error('Файл завеликий'); const u = URL.createObjectURL(file); try {
    const m = new Image(); m.src = u; try { await m.decode(); } catch { throw new Error('Цей браузер не читає такий файл. Збережи картинку як JPG або PNG'); } const w0 = m.naturalWidth || 800, h0 = m.naturalHeight || 600, c = document.createElement('canvas'), x = c.getContext('2d');
    for (let k = Math.min(1, side / Math.max(w0, h0)), q = .84, i = 0; i < 9; i++) { c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k)); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, c.width, c.height); let d = c.toDataURL('image/webp', q); if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/jpeg', q); if (d.length < 150000 || i === 8 && d.length < 255000) return d; if (q > .62) q -= .1; else k *= .8; } throw new Error('Не вдалося стиснути картинку');
  } finally { URL.revokeObjectURL(u); }
}
