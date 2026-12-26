/* Запитання: для відродження в бою, для підсумку уроку та для вправи без бою.
   Відповідати можна клавішами 1–4, стрілками з Enter, мишею або дотиком. */
import { nextAsk, askHTML, askFill, askTake, waits } from './ask.js';
import { les } from '../book/les.js';
import { store } from '../save.js';
import { esc } from './hud.js';
export class Quiz {
  constructor(root, G) { this.r = root; this.G = G; this.on = false; this.recent = []; addEventListener('keydown', e => { if (!this.on) return; const i = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code]; if (i != null && !this.wait) { e.preventDefault(); this.e.querySelectorAll('.qo button')[i]?.click(); } }); }
  /** need — скільки правильних треба, max — після скількох запитань відпускаємо в будь-якому разі.
      list — пройти саме ці запитання по одному разу. dry — перегляд учителем: у журнал нічого не йде. exit — куди веде хрестик. */
  open({ need = 2, max = 4, topic, net, title, src, done, list, dry, exit }) { this.close(); if (list) need = max = list.length; Object.assign(this, { on: true, need, max, net, done, title, list, dry, exit, src: src || (net ? 1 : title ? 4 : 2), topic: topic || this.G.save.set.topic, right: 0, asked: 0, wrong: [] }); this.e = document.createElement('section'); this.e.className = 'quiz' + (net ? ' net' : ''); this.r.append(this.e); this.ask(); }
  close() { this.on = false; this.e?.remove(); this.e = null; }
  async ask() {
    const box = this.e; if (waits(this.topic) && !this.list) { box.innerHTML = '<div class="qb"><p class="note">Завантажую завдання уроку…</p></div>'; await les.open(this.topic, 5000); if (!this.on || this.e !== box) return; }
    this.t0 = performance.now(); this.wait = false; const G = this.G, a = this.a = nextAsk(G, this.topic, this.recent, this.list?.[this.asked]); this.recent = [...this.recent, a.key].slice(-10);
    const drops = this.max > 5 ? `<i class="cnt">${this.asked + 1} з ${this.max}</i>` : Array.from({ length: this.need }, (_, i) => `<i class="${i < this.right ? 'on' : ''}"></i>`).join(''), head = this.title || (this.net ? 'Відповідай і повертайся раніше' : 'Переплавка: дай відповідь і повертайся в бій');
    this.e.innerHTML = `<div class="qb"><div class="qh"><b>${esc(head)}</b>${a.hard ? '<em>★<span> складне</span></em>' : ''}<span class="dr" aria-label="Правильних ${this.right} з ${this.need}">${drops}</span>${this.title ? '<button class="bk" data-x aria-label="Закрити">✕</button>' : ''}</div>${askHTML(a, G.input.touch)}</div>`; askFill(this.e, a);
    const X = this.e.querySelector('[data-x]'); if (X) X.onclick = () => this.exit ? this.exit() : G.ui.go('learn');
    this.e.querySelectorAll('.qo button').forEach(b => b.onclick = () => { if (this.wait || performance.now() - this.t0 < 260) return; const i = +b.dataset.i; this.wait = true; this.asked++; const ok = askTake(G, this.e, a, i, performance.now() - this.t0, this.src, this.dry); if (ok) this.right++; else this.wrong.push(a.miss); if (!this.dry) store.save();
      const D = this.max > 5 ? null : this.e.querySelectorAll('.dr i')[this.right - 1]; if (ok && D) D.className = 'on'; const end = this.right >= this.need && !this.list || this.asked >= this.max; const tA = performance.now(); const w = this.e.querySelector('.qw'); w.className = 'qw ' + (ok ? 'y' : 'n'); w.innerHTML = `<p><b>${ok ? 'Так!' : 'Ні.'}</b> ${esc(a.why)}</p><button class="g sm">${end ? (this.title ? 'Готово' : 'Повернутися в бій') : 'Далі'}</button>`; const n = w.querySelector('button'); n.onclick = () => { if (performance.now() - tA < 200) return; if (end) { const r = { right: this.right, asked: this.asked, wrong: this.wrong }, f = this.done; this.close(); f(r); } else this.ask(); }; if (!G.input.touch) n.focus({ preventScroll: true }); const q = this.e.querySelector('.qb'); if (q.scrollHeight > q.clientHeight) q.scrollTop = q.scrollHeight; if (this.net) { const r = { right: this.right, asked: 1, wrong: this.wrong }; this.done(r); n.remove(); } });
  }
}
