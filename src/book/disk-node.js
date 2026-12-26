/* Журнал на класному сервері: дві прості теки з текстом, які можна скопіювати на флешку.
   spysok.json — групи й профілі, vidpovidi.jsonl — по рядку на відповідь, kopiyi/ — копія за кожен день роботи. */
import fs from 'node:fs'; import path from 'node:path';
export class NodeDisk {
  constructor(dir) { this.dir = dir; this.f = path.join(dir, 'spysok.json'); this.a = path.join(dir, 'vidpovidi.jsonl'); this.q = []; }
  load() {
    fs.mkdirSync(path.join(this.dir, 'kopiyi'), { recursive: true, mode: 0o700 }); let d = null, a = []; if (fs.existsSync(this.f)) d = JSON.parse(fs.readFileSync(this.f, 'utf8')); if (fs.existsSync(this.a)) for (const s of fs.readFileSync(this.a, 'utf8').split('\n')) if (s) try { a.push(JSON.parse(s)); } catch { /* недописаний рядок після вимкнення світла */ }
    if (d?.groups?.length) { const t = new Date(), c = path.join(this.dir, 'kopiyi', `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}.json`); if (!fs.existsSync(c)) fs.writeFileSync(c, JSON.stringify({ guta: 1, at: Math.floor(Date.now() / 1000), d, a })); const L = fs.readdirSync(path.join(this.dir, 'kopiyi')).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort(); for (const f of L.slice(0, -14)) fs.unlinkSync(path.join(this.dir, 'kopiyi', f)); }
    if (a.length && !fs.readFileSync(this.a, 'utf8').endsWith('\n')) fs.appendFileSync(this.a, '\n'); const pics = {}, m = path.join(this.dir, 'malyunky'); if (fs.existsSync(m)) for (const f of fs.readdirSync(m)) if (/^[a-f0-9]{12}\.txt$/.test(f)) pics[f.slice(0, 12)] = fs.readFileSync(path.join(m, f), 'utf8'); return { d, a, pics };
  }
  /** Малюнки до запитань учителя: по файлу на малюнок. */
  pic(id, D) { const m = path.join(this.dir, 'malyunky'), f = path.join(m, id + '.txt'); try { if (D) { fs.mkdirSync(m, { recursive: true, mode: 0o700 }); this.safe(f, D); } else fs.rmSync(f, { force: true }); } catch (e) { console.error('  Малюнок не записався:', e.message); } }
  /** Ключ для журналу з іншого пристрою: показуємо лише у вікні сервера. */
  key(make) { const f = path.join(this.dir, 'kluch.txt'); try { const k = fs.readFileSync(f, 'utf8').trim(); if (/^\d{6}$/.test(k)) return k; } catch { } const k = make(); try { fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(f, k + '\n', { mode: 0o600 }); } catch { } return k; }
  safe(f, s) { const t = f + '.tmp'; fs.writeFileSync(t, s, { mode: 0o600 }); fs.renameSync(t, f); }
  /** Список пишемо не частіше ніж раз на пів секунди, відповіді — пачками: бій не чекає на диск. */
  roster(d) { this.d = d; if (this.rt) return; this.rt = setTimeout(() => this.flush(), 500); }
  add(L) { this.q.push(...L); if (this.at) return; this.at = setTimeout(() => this.flush(), 1000); }
  all(L) { this.q = []; this.safe(this.a, L.map(r => JSON.stringify(r) + '\n').join('')); }
  flush() { clearTimeout(this.rt); clearTimeout(this.at); this.rt = this.at = null; try { if (this.d) { this.safe(this.f, JSON.stringify(this.d)); this.d = null; } if (this.q.length) { const s = this.q.map(r => JSON.stringify(r) + '\n').join(''); fs.appendFileSync(this.a, s, { mode: 0o600 }); this.q = []; } this.bad = 0; } catch (e) { if (!this.bad) console.error('  Журнал не записався на диск:', e.message); this.bad = 1; this.at = setTimeout(() => this.flush(), 5000); } }
}
