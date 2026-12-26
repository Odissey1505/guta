/* Журнал у браузері ведучого (IndexedDB). Якщо сховище недоступне, журнал живе до закриття вкладки, і екран про це каже. */
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export class WebDisk {
  constructor(name = 'guta-journal') { this.name = name; this.ch = Promise.resolve(); try { this.bc = new BroadcastChannel(name); this.bc.onmessage = () => this.onother?.(); } catch { } }
  async load() { this.db = await new Promise((ok, no) => { const r = indexedDB.open(this.name, 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('a', { autoIncrement: true }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('сховище зайняте')); }); const t = this.db.transaction(['kv', 'a']), d = req(t.objectStore('kv').get('d')), a = req(t.objectStore('a').getAll()), R = IDBKeyRange.bound('p:', 'p;'), pk = req(t.objectStore('kv').getAllKeys(R)), pv = req(t.objectStore('kv').getAll(R)); const K = await pk, V = await pv; return { d: await d, a: (await a).flat(), pics: Object.fromEntries(K.map((k, i) => [k.slice(2), V[i]])) }; }
  pic(id, D) { this.do('kv', s => D ? s.put(D, 'p:' + id) : s.delete('p:' + id)); }
  /** Записи йдуть один за одним, щоб видалення не обігнало додавання. */
  do(st, f) { if (!this.db) return; this.ch = this.ch.then(() => new Promise(ok => { const t = this.db.transaction(st, 'readwrite'); f(t.objectStore(st)); t.oncomplete = () => { this.bc?.postMessage(1); ok(); }; t.onerror = t.onabort = () => { this.bad = true; ok(); }; })).catch(() => { this.bad = true; }); }
  roster(d) { const c = structuredClone(d); this.do('kv', s => s.put(c, 'd')); }
  add(L) { this.do('a', s => s.add(L)); }
  all(L) { const c = L.slice(); this.do('a', s => { s.clear(); for (let i = 0; i < c.length; i += 500) s.add(c.slice(i, i + 500)); }); }
}
