/* Сцена: рендерер, якість, камера та зв'язок «стан симуляції → зображення». */
import * as THREE from 'three';
import { U, setDirect, clearGlass, retire } from './glsl.js';
import { LightMap, Post } from './lightmap.js';
import { Ribbons, Sprites, Ground, Shards, LIGHT } from './fx.js';
import { Arena3D, THEMES, preload, setAniso } from './arena3d.js';
import { loadBeasts, Beast3D, Hero, TEAM, LOOK } from './beast3d.js';
import * as O from '../core/optics.js';
import { clamp, damp, lerp, lerpA, wrapA } from '../core/math.js';
import { RULES } from '../sim/sim.js';

export const QUALITY = {
  low: { name: 'Низька', px: 1.25, max: 1.05e6, post: false, ppm: 5, fan: 3, sprites: .35, motes: false, msaa: 0 },
  medium: { name: 'Середня', px: 1.25, max: 1.7e6, post: true, ppm: 7, fan: 5, sprites: .7, motes: true, msaa: 2 },
  high: { name: 'Висока', px: 1.75, max: 3.2e6, post: true, ppm: 10, fan: 8, sprites: 1, motes: true, msaa: 4 },
  ultra: { name: 'Ультра', px: 2, max: 6e6, post: true, ppm: 14, fan: 14, sprites: 1.4, motes: true, msaa: 4 }
};
const Hy = .95; // висота, на якій «живуть» промені
const RAIN = [[1, .25, .15], [1, .7, .2], [.4, 1, .35], [.25, .9, 1], [.35, .45, 1], [.9, .35, 1]];
export class Stage {
  constructor(canvas, base) {
    this.canvas = canvas; this.base = base; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(34, 1, .5, 120); this.lm = new LightMap(r); this.post = new Post(r); this.rib = new Ribbons(); this.sp = new Sprites(); this.gd = new Ground(); this.sh = new Shards(); this.rib.mesh.renderOrder = 6; this.sp.mesh.renderOrder = 7; this.gd.mesh.renderOrder = 1; this.sh.mesh.renderOrder = 5; this.sp.cap = 420; this.sp.k = 1; this.scene.add(this.rib.mesh, this.sp.mesh, this.gd.mesh, this.sh.mesh);
    this.t = 0; this.camP = { x: 0, y: 0, z: 0 }; this.look = { x: 0, y: 0 }; this.shake = 0; this.zoom = 1; this.scale = 1; this.beasts = new Map(); this.arena = null; this.flash = 0; this.q = QUALITY.high; this.qn = 'high'; this.dyn = 1; this.tilt = .98; this.ft = []; this.shakeK = 1;
    addEventListener('resize', () => this.resize());
  }
  async load() { await loadBeasts(this.base); }
  setQuality(n) { this.qn = n; this.q = QUALITY[n]; setDirect(!this.q.post); this.lm.half = !this.q.post; setAniso(this.q.post ? 6 : 2); this.lm.samples = this.q.fan; this.sp.k = this.q.sprites; this.resize(); if (this.arena) { this.arena.q = this.q; this.lm.setup(this.arena.map, this.q.ppm); this.force = true; } }
  resize() { const w = innerWidth, h = innerHeight; const hr = this.heroOn; let px = Math.min(devicePixelRatio || 1, hr ? 2 : this.q.px); const a = w * h * px * px, mx = hr ? Math.max(2.4e6, this.q.max) : this.q.max; if (a > mx) px *= Math.sqrt(mx / a); px *= hr ? this.hdyn : this.dyn; this.r.setPixelRatio(px); this.r.setSize(w, h, false); this.w = w; this.h = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (this.q.post) this.post.size(Math.max(2, Math.round(w * px)), Math.max(2, Math.round(h * px)), this.q.msaa); }
  /** Автоякість. Під час бою дозволено лише зменшити роздільність, і то рідко: це один короткий крок.
      Рівень графіки змінюється тільки між боями, бо перехід перезбирає шейдери. */
  auto(dt, on, live) {
    if (!on || dt > .3) { this.ft.length = 0; return; } this.ft.push(dt); if (this.ft.length < 75) return; const s = this.ft.slice().sort((a, b) => a - b), m = s[37], bad = s[60]; this.ft.length = 0; if (!live) return;
    const r = this.rep || (this.rep = { n: 0, ok: 0, cut: 0 }); r.n++; if (m < 1 / 55 && bad < 1 / 45) r.ok++; if (r.stop) return;
    // Не допомогло двічі поспіль — справа не в роздільності (наприклад, планшет сам тримає 30 к/с): повертаємо чіткість
    if (r.was) { r.vain = m > r.was * .93 ? (r.vain || 0) + 1 : 0; r.was = 0; if (r.vain > 1) { r.stop = 1; r.cut = 0; this.dyn = r.d0; this.resize(); return; } }
    if (m > 1 / 45 && this.dyn > .58) { this.slow = (this.slow || 0) + 1; if (this.slow > 1) { this.slow = 0; r.d0 = r.d0 || this.dyn; r.was = m; r.cut++; this.dyn = Math.max(.55, this.dyn - .15); this.resize(); } } else this.slow = 0;
  }
  /** Підсумок бою для вибору рівня: 1 — є запас, −1 — не тягне, 0 — лишити. */
  verdict() { const r = this.rep; this.rep = null; if (!r || r.n < 12) return 0; if (r.stop) return -1; if (r.cut) return this.dyn < .68 ? -1 : 0; return r.ok > r.n * .9 && !r.cut ? 1 : 0; }
  /** Збирає всі шейдери й передає текстури ще на екрані завантаження, щоб у бою не було ривків. */
  async warm(sims, step) {
    const T = preload(this.base); await Promise.all(T.map(t => new Promise(f => { const go = () => t.image?.complete !== false && t.image?.width ? f() : setTimeout(go, 25); const to = setTimeout(f, 6000); void to; go(); }))); for (const t of T) this.r.initTexture(t); let i = 0;
    for (const s of sims) { this.mount(s, 0); this.r.setRenderTarget(this.q.post ? this.post.rt : null); if (this.r.compileAsync) await Promise.race([this.r.compileAsync(this.scene, this.cam).catch(() => { }), new Promise(f => setTimeout(f, 9000))]); this.r.setRenderTarget(null); this.frame(1 / 60, 1, { all: true, dist: 34, focus: { x: 0, y: 0 } }); step?.(++i / sims.length); await new Promise(f => setTimeout(f, 0)); }
  }

  /* ---------- Матч ---------- */
  mount(sim, me, cos) {
    this.clear(); this.sim = sim; this.me = me; this.arena = new Arena3D(sim.map, this.base, this.q); this.arena.apply(); if (sim.gates.length) this.arena.gates(sim.gates); this.scene.add(this.arena.g); this.lm.setup(sim.map, this.q.ppm); this.force = true; for (const p of sim.ps) this.addBeast(p, cos?.[p.id]);
    const p = sim.ps[me]; this.look.x = p ? p.x : 0; this.look.y = p ? p.y : 0; this.trails = new Map();
  }
  addBeast(p, cos) { const col = this.rel(p), b = new Beast3D(p.beast, col, cos); b.ry = this.yaw(p.aim); b.group.scale.setScalar(1.22 * (p.spec.scale || 1)); this.scene.add(b.group); this.beasts.set(p.id, b); b.cx = p.x; b.cy = p.y; return b; }
  /** Огляд одного звіра на подіумі. Арену в цей час не малюємо, тож уся потужність іде на звіра. */
  showHero(kind, cos) { this.hero = this.hero || new Hero(this.r); this.hero.gone = 0; if (!this.heroOn) { this.heroOn = true; this.hdyn = this.hdyn || 1; this.hft = []; this.resize(); } this.hero.show(kind, cos); }
  heroFrame(dt, rect) {
    const H = this.hero; U.uT.value = this.t += dt; if (rect) H.rect = rect; H.frame(dt, this.w, this.h); this.draw(H.scene, H.cam);
    // Слабкий пристрій: зменшуємо лише чіткість подіуму
    if (dt < .3) this.hft.push(dt); if (this.hft.length >= 40) { const m = this.hft.sort((a, b) => a - b)[20]; this.hft = []; if (m > 1 / 32 && this.hdyn > .5) { this.hdyn = Math.max(.5, this.hdyn - .17); this.resize(); } }
  }
  clear() { if (this.heroOn) { this.heroOn = false; this.hero.hide(); this.resize(); } for (const b of this.beasts.values()) { this.scene.remove(b.group); b.dispose(); } this.beasts.clear(); this.arena?.dispose(); this.arena = null; this.sim = null; this.sh.live.length = 0; this.sp.live.length = 0; U.uZone.value.set(0, 0, 999, 1); }
  yaw(a) { return Math.PI / 2 - a; }
  project(x, y, z) { const v = this._v || (this._v = new THREE.Vector3()); v.set(x, y, z).project(this.cam); return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h, z: v.z }; }
  unproject(sx, sy, h = Hy) { const v = this._u || (this._u = new THREE.Vector3()); v.set(sx / this.w * 2 - 1, -(sy / this.h * 2 - 1), .5).unproject(this.cam).sub(this.cam.position); const k = (h - this.cam.position.y) / v.y; return { x: this.cam.position.x + v.x * k, y: this.cam.position.z + v.z * k }; }
  /** Свої завжди бурштинові, суперники сині: і в командах, і коли кожен за себе. */
  rel(p) { const s = this.sim, m = s.ps[this.me]; if (!m) return p.team % 2; return p.team === m.team ? 0 : 1; }

  events(list) {
    const S = this.sp; for (const e of list) {
      const c = LIGHT[e.m] || LIGHT[7];
      if (e.t === 'fire') { const b = this.beasts.get(e.p); if (b) b.rec = 1; const q = this.sim.ps[e.p], col = LIGHT[q.spec.mask]; S.spawn({ x: e.x, y: Hy, z: e.y, vx: 0, vy: 0, vz: 0, g: 0, s: .55, l: .09, col, I: 2 }); S.burst(4, e.x, Hy, e.y, col, { sp: 3, dx: Math.cos(e.a), dz: Math.sin(e.a), cone: .4, s: .06, l: .25, up: .4 }); if (e.p === this.me) this.kick = { x: -Math.cos(e.a) * .1, y: -Math.sin(e.a) * .1 }; }
      if (e.t === 'tele') (this.teles = this.teles || []).push({ ...e, t: 0 });
      if (e.t === 'bounce') { S.spawn({ x: e.x, y: Hy, z: e.y, vx: 0, vy: 0, vz: 0, g: 0, s: .75, l: .16, col: c, I: 2 }); S.burst(7, e.x, Hy, e.y, c, { sp: 5, s: .06, l: .35 }); this.waves = this.waves || []; this.waves.push({ x: e.x, y: e.y, t: 0, c, r: 1.1 }); }
      if (e.t === 'wall' || e.t === 'glass') S.burst(e.t === 'wall' ? 6 : 2, e.x, Hy, e.y, c, { sp: 3, s: .055, l: .3 });
      if (e.t === 'fiber') { for (const [x, y] of [[e.x, e.y], [e.x2, e.y2]]) S.spawn({ x, y: Hy, z: y, vx: 0, vy: 0, vz: 0, g: 0, s: .8, l: .2, col: c, I: 1.8 }); }
      if (e.t === 'hit') { const b = this.beasts.get(e.p); if (b) b.hit = 1; S.burst(e.mix === 7 ? 34 : 9, e.x, 1, e.y, e.mix ? LIGHT[e.mix] : c, { sp: e.mix === 7 ? 9 : 5, dx: e.dx * .5, dz: e.dy * .5, s: .075, l: .45 }); if (e.mix) { (this.waves = this.waves || []).push({ x: e.x, y: e.y, t: 0, c: LIGHT[e.mix], r: e.mix === 7 ? 3.6 : 1.7 }); S.spawn({ x: e.x, y: 1.1, z: e.y, vx: 0, vy: 0, vz: 0, g: 0, s: e.mix === 7 ? 3.2 : 1.3, l: .28, col: LIGHT[e.mix], I: 1.7 }); } if (e.p === this.me) this.shake = Math.max(this.shake, clamp(e.n / 2200, .08, .4)); if (e.mix === 7) this.shake = Math.max(this.shake, .22); }
      if (e.t === 'heal') S.burst(4, this.sim.ps[e.p].x, 1, this.sim.ps[e.p].y, [.75, 1, .4], { sp: 1, up: 2, g: -2, s: .08, l: .7 });
      if (e.t === 'ko') { const p = this.sim.ps[e.p], s = LOOK[p.beast].sigma, col = s.map(x => Math.exp(-x * .8)); this.sh.burst((this.q.post ? 26 : 14) * (p.spec.scale ? 4 : 1), e.x, e.y, col); if (p.spec.scale) { this.flash = .8; this.shake = 1; } S.burst(26, e.x, 1, e.y, [1, .6, .25], { sp: 6, s: .1, l: .8 }); (this.waves = this.waves || []).push({ x: e.x, y: e.y, t: 0, c: [1, .9, .75], r: 3 }); this.shake = Math.max(this.shake, e.p === this.me ? .55 : .16); }
      if (e.t === 'spawn') { const b = this.beasts.get(e.p); if (b) { b.melt = 1; const p = this.sim.ps[e.p]; b.cx = p.x; b.cy = p.y; } S.burst(16, this.sim.ps[e.p].x, .6, this.sim.ps[e.p].y, [1, .5, .15], { sp: 3, up: 2, s: .09, l: .7 }); }
      if (e.t === 'dash') { const p = this.sim.ps[e.p]; S.burst(8, p.x, .2, p.y, [.9, .85, .8], { sp: 2.4, s: .1, l: .4, g: 1, I: .5 }); }
      if (e.t === 'super') { const p = this.sim.ps[e.p]; S.burst(22, p.x, 1, p.y, LIGHT[p.spec.mask], { sp: 6, s: .1, l: .6 }); (this.waves = this.waves || []).push({ x: p.x, y: p.y, t: 0, c: LIGHT[p.spec.mask], r: 2.6 }); if (e.p === this.me) this.shake = Math.max(this.shake, .15); }
      if (e.t === 'ride') this.rides = (this.rides || []).concat({ segs: e.segs, t: .5 });
      if (e.t === 'unthing' && e.k === 'lens') this.sh.burst(10, e.x, e.y, [.8, 1, .85]);
    }
  }
  /** Кадр бою. a — частка між кроками симуляції, inp — локальне керування. */
  frame(dt, a, o = {}) {
    const s = this.sim; if (!s) return; const t = this.t += dt, me = s.ps[this.me], R = this.rib, G = this.gd, S = this.sp; U.uT.value = t; const myT = me ? me.team : 0;
    if (s.zone && s.mode === 'eclipse') U.uZone.value.set(s.zone.x, s.zone.y, s.zone.r, s.zone.band); else U.uZone.value.set(0, 0, 999, 1);
    // Звірі
    for (const p of s.ps) {
      const b = this.beasts.get(p.id); if (!b) continue; const x = lerp(p.ox ?? p.x, p.x, a), y = lerp(p.oy ?? p.y, p.y, a); p.rx = x; p.ry = y; b.group.visible = p.alive; if (!p.alive) continue; b.group.position.set(x, 0, y); const vis = p.team === myT || o.all || s.over || s.calcSeen(p, myT); p.vis = vis; const own = p.team === myT;
      const dark = clamp((RULES.hide - p.lit) * 14, 0, 1), al = vis ? (own && !o.all ? 1 - .42 * dark * (p.reveal > 0 ? 0 : 1) : 1) : 0; const spd = Math.hypot(p.vx, p.vy), yaw = this.yaw(p.aim); b.ry0 = b.ry0 == null ? yaw : lerpA(b.ry0, yaw, 1 - Math.exp(-dt * 26)); b.group.rotation.y = b.ry0;
      const ms = Object.keys(p.marks || {}); let mk = null; if (ms.length) { mk = [0, 0, 0]; for (const k of ms) { const c = LIGHT[k], w = Math.min(1, p.marks[k]) * .3; mk[0] += c[0] * w; mk[1] += c[1] * w; mk[2] += c[2] * w; } }
      b.update(dt, t, { speed: spd, mdir: wrapA(p.aim - Math.atan2(p.vy, p.vx)), ry: b.ry0, grab: p.grab >= 0, hp: p.hp / p.max, stun: p.stun, dash: p.dashT > 0 || p.path, alpha: al, mk, glow: .3 + p.charge / 100 * .9 + (p.inBeam ? .8 : 0), cheer: s.over && s.over.win === p.team, relax: s.count > 0 }); b.group.visible = b.al > .03; if (!vis && b.al < .05) continue;
      // Тінь від ближчої лампи та кільце команди
      let lx = 0, ly = 0, lw = 0; for (const L of s.lamps) { const dx = x - L.x, dy = y - L.y, d = Math.hypot(dx, dy) || 1, w = O.falloff(L, d); if (w > lw) { lw = w; lx = dx / d; ly = dy / d; } } G.put(x + lx * .42, y + ly * .42, p.r * 1.25, 4, Math.atan2(ly, lx), 0, [0, 0, .02], (.5 + .2 * lw) * b.al, .02, 1.75);
      const rc = this.rel(p), rcol = p.spec.scale ? [1, .08, .04] : TEAM[rc].lin; G.put(x, y, p.r * 1.35, 0, 0, 0, p.id === this.me ? [1, .95, .8] : rcol, (p.id === this.me ? .95 : .8) * b.al, .035); if (p.id === this.me && p.dash > 0) G.put(x, y, p.r * 1.62, 2, -Math.PI / 2, 1 - p.dash / 4.5, [1, 1, 1], .7, .04); if (p.id === this.me && p.charge >= 100) G.put(x, y, p.r * (1.7 + .08 * Math.sin(t * 6)), 0, 0, 0, LIGHT[p.spec.mask], .9, .045);
      if (b.st && b.al > .5) { // розвиток: скельця довкола, далі друге коло, далі вінець
        const N = b.st * 2, C = LIGHT[p.spec.mask]; for (let i = 0; i < N; i++) { const w = t * 1.5 + i / N * 6.283 + p.id, rr = p.r + .34 + .05 * Math.sin(t * 2 + i), c = b.st > 2 ? RAIN[i % 6] : C; S.put(x + Math.cos(w) * rr, .75 + .3 * Math.sin(w * 1.3 + i), y + Math.sin(w) * rr, .17, c, 1.3 * b.al); } if (b.st > 1) G.put(x, y, p.r * 1.52, 0, 0, 0, b.st > 2 ? [1, .86, .45] : C, .5 * b.al, .032);
        if (b.st > 2) for (let i = 0; i < 14; i++) { const w = i / 14 * 6.283 + t * .5; S.put(x + Math.cos(w) * .36, 2.5 + .05 * Math.sin(t * 2), y + Math.sin(w) * .36, .085, [1, .82, .4], 1 * b.al); } }
      if (b.ex && b.al > .5) { // нагороди сезону: супутник, іскри або печатка. Схованого в тіні вони не видають
        if (b.ex === 'r4c') for (let i = 0; i < 6; i++) { const w = t * 1.5 + p.id - i * .09, r = p.r + .5; S.put(x + Math.cos(w) * r, 1.7 + .22 * Math.sin(w * 1.7), y + Math.sin(w) * r, (i ? .13 : .26) * (1 - i * .12), [1, .8, .3], (i ? .8 : 1.7) * b.al); }
        if (b.ex === 'r4g') for (let i = 0; i < 9; i++) { const u = (t * (.35 + .16 * (i * .618 % 1)) + i * .382) % 1, w = i * 2.4 + u * 1.4, r = p.r + .16 + .2 * (i * .377 % 1); S.put(x + Math.cos(w) * r, u * 2.3, y + Math.sin(w) * r, .13 * Math.sin(u * Math.PI), [1, .55, .2], 1.5 * b.al); }
        if (b.ex === 'r43') { const w = t * .9 + p.id, ex = x + Math.cos(w) * (p.r + .55), ey = y + Math.sin(w) * (p.r + .55); for (let i = 0; i < 12; i++) { const v = i / 12 * 6.283; S.put(ex + Math.cos(v) * .25, 1.8 + Math.sin(v) * .25, ey, .1, i % 2 ? [1, .85, .6] : [.55, .75, 1], .5 * b.al); } }
        if (b.ex === 'r4t') { G.put(x, y, p.r * 1.85, 1, t * .5, 0, [.3, .75, 1], .6 * b.al, .05); for (let i = 0; i < 3; i++) { const w = -t * .7 + i * 2.094; G.put(x + Math.cos(w) * p.r * 1.85, y + Math.sin(w) * p.r * 1.85, .13, 0, 0, 0, [.6, .9, 1], .9 * b.al, .06); } } }
      if (p.safe > 0 && p.alive) S.put(x, 1, y, 1.5, [1, .8, .45], .22);
      if (p.shield > 0) { const n = 9, rr = p.r + .55 + (p.spec.scale ? .5 : 0), aa = Math.PI / 2 - b.ry0; for (let i = 0; i < n; i++) { const a0 = aa + (i / n - .5) * 2.3, a1 = aa + ((i + 1) / n - .5) * 2.3; for (const h of [.45, .95, 1.45]) R.add(x + Math.cos(a0) * rr, h, y + Math.sin(a0) * rr, x + Math.cos(a1) * rr, h, y + Math.sin(a1) * rr, .2, [.8, .95, 1], h === .95 ? .8 : .4); } this.lm.glow(x, y, x, y, 2.4, [.7, .9, 1], .35); }
      this.lm.glow(x, y, x, y, 1.7, LIGHT[p.spec.mask], (.10 + p.charge / 900) * b.al);
    }
    // Зоряні промені
    let bi = 0; for (const b of s.beams) { const c = LIGHT[b.mask], wt = b.mask === 7, I = wt ? .7 + b.I * .35 : .9 + b.I * .8, w = wt ? .24 + b.I * .14 : .28 + b.I * .24; R.add(b.x1, Hy, b.y1, b.x2, Hy, b.y2, w * (b.inside ? .8 : 1), c, I); this.lm.glow(b.x1, b.y1, b.x2, b.y2, 1.9, c, wt ? .3 + b.I * .25 : .5 + b.I * .5); if (b.ev && b.ev !== 'far') S.put(b.x2, Hy, b.y2, .55 + .1 * Math.sin(t * 20 + bi), c, .7 * I); if (Math.random() < dt * 5) { const k = Math.random(); S.spawn({ x: b.x1 + (b.x2 - b.x1) * k, y: Hy, z: b.y1 + (b.y2 - b.y1) * k, vx: (Math.random() - .5) * .6, vy: Math.random() * .5, vz: (Math.random() - .5) * .6, g: 0, s: .05, l: 1.2, col: c, I: 1.2 }); } bi++; }
    // Пульси зі слідом, що ламається разом із траєкторією
    const T = this.trails, seen = new Set(); for (const q of s.shots) { let r = T.get(q.id); if (!r) T.set(q.id, r = [[q.px, q.py]]); seen.add(q.id); if (q.jump) { r.length = 0; r.push([q.x, q.y]); q.jump = false; } const l = r[r.length - 1]; r.push([q.x, q.y]); void l; let L = 0; const c = LIGHT[q.mask], w = q.size * (1.15 + (q.boost - 1) * .3), ln = 1.1 + q.speed * .045; for (let i = r.length - 1; i > 0; i--) { const a0 = r[i], b0 = r[i - 1], d = Math.hypot(a0[0] - b0[0], a0[1] - b0[1]); L += d; if (L > ln) { r.splice(0, i - 1); break; } } const n = r.length; let acc = 0; const seg = []; for (let i = n - 1; i > 0; i--) { const A = r[i], B = r[i - 1]; const m = seg[seg.length - 1]; const dx = A[0] - B[0], dy = A[1] - B[1], d = Math.hypot(dx, dy); if (d < 1e-4) continue; if (m && Math.abs(m.dx * dy / d - m.dy * dx / d) < .02) { m.x1 = B[0]; m.y1 = B[1]; } else seg.push({ x1: B[0], y1: B[1], x2: A[0], y2: A[1], dx: dx / d, dy: dy / d }); acc += d; } seg.forEach((g, i) => R.add(g.x1, Hy, g.y1, g.x2, Hy, g.y2, w * (i ? .75 : 1), c, i ? .6 : 1.15, i ? 0 : 1)); S.put(q.x, Hy, q.y, w * 1.9, c, .8); this.lm.glow(q.x, q.y, q.x, q.y, 1.7, c, .75); } for (const k of T.keys()) if (!seen.has(k)) T.delete(k);
    for (const th of s.things) { if (th.k === 'fiber') { const c = TEAM[this.rel(th)].lin, n = 14, dx = th.x2 - th.x, dy = th.y2 - th.y, l = Math.hypot(dx, dy) || 1, k = clamp(th.t, 0, 1); let px = th.x, py = th.y, ph = .1; for (let i = 1; i <= n; i++) { const u = i / n, w = Math.sin(u * Math.PI * 3) * .35 * Math.sin(u * Math.PI), x = th.x + dx * u - dy / l * w, y = th.y + dy * u + dx / l * w, h = .12 + Math.sin(u * Math.PI) * .25; R.add(px, ph, py, x, h, y, .16, [.6, .9, 1], .5 * k); px = x; py = y; ph = h; } for (const [x, y] of [[th.x, th.y], [th.x2, th.y2]]) { G.put(x, y, .85, 0, 0, 0, c, .95 * k, .05); G.put(x, y, .7, 1, 0, 0, [.6, .9, 1], .7 * k, .045); S.put(x, .5, y, .7, [.6, .9, 1], .4 * k); } } if (th.k === 'lens') { G.put(th.x, th.y, 3.6, 0, 0, 0, [.7, 1, .5], .55, .04); G.put(th.x, th.y, 3.6, 1, 0, 0, [.7, 1, .5], .2, .035); this.lm.glow(th.x, th.y, th.x, th.y, 3.6, [.7, 1, .4], .25); this.lensMesh(th); } if (th.k === 'flare') { G.put(th.x, th.y, 1 + .1 * Math.sin(t * 8), 0, 0, 0, [.7, .85, 1], .7, .05); } } if (this.lenses) for (const [k, m] of this.lenses) if (!s.things.includes(k)) { this.scene.remove(m); m.geometry.dispose(); retire(m.material); this.lenses.delete(k); }
    if (this.rides) { for (const r of this.rides) { r.t -= dt; for (const g of r.segs) R.add(g[0], .8, g[1], g[2], .8, g[3], .55 * r.t * 2, [1, .3, .1], r.t * 2.4); } this.rides = this.rides.filter(r => r.t > 0); }
    if (this.waves) { for (const w of this.waves) { w.t += dt * 3; G.put(w.x, w.y, w.r * (.3 + w.t * .8), 3, 0, Math.min(1, w.t), w.c, .9, .06); } this.waves = this.waves.filter(w => w.t < 1); }
    // Ворота: світяться, коли пустять саме тебе; кільце під ногами показує, скільки ще постояти
    if (this.arena.gt) { const can = me && s.canEnter(me); for (const q of this.arena.gt) { q.film.visible = !!can; q.m.uniforms.uGlow.value = can ? .8 + .35 * Math.sin(t * 3) : 0; q.film.rotation.z = t * .5; const near = me && me.alive && Math.hypot(q.g.x - me.x, q.g.y - me.y) < 1.35; G.put(q.g.x, q.g.y, 1.75, 0, 0, 0, can ? [.62, .42, 1] : [.4, .38, .45], can ? .95 : .4, .16); if (near && me.gate > 0) G.put(q.g.x, q.g.y, 2.15, 2, -Math.PI / 2, me.gate / .7, [1, .95, 1], 1, .17); } }
    // Попередження боса: червона пляма на підлозі заповнюється, поки він замахується
    if (this.teles) { for (const w of this.teles) { w.t += dt; const p = s.ps[w.p], u = Math.min(1, w.t / w.time), x = p.rx, y = p.ry, al = .6 + .25 * Math.abs(Math.sin(w.t * 12)), C = [1, .03, .02]; if (w.k === 'ring') { G.put(x, y, 7, 0, 0, 0, C, .95, .06); G.put(x, y, 1 + u * 6, 1, 0, 0, C, 1, .055); G.put(x, y, 1 + u * 6, 1, 0, 0, C, .8, .057); } else if (w.k === 'dash') G.put(x + Math.cos(w.a) * 5, y + Math.sin(w.a) * 5, 5, 7, w.a, u, C, al, .06, .3); else for (const o of [-.48, -.32, -.16, 0, .16, .32, .48]) G.put(x + Math.cos(w.a + o) * 6.6, y + Math.sin(w.a + o) * 6.6, 5.6, 7, w.a + o, u, C, al, .06, .055); } this.teles = this.teles.filter(w => w.t < w.time && s.ps[w.p].alive); }
    // Допомога прицілу
    if (me && me.alive && !s.over && o.aim) this.aimLine(me, o); this.marks(me, o, dt);
    this.arena.sync(s, t, dt, S, c => s.mode === 'zoria' ? s.score[c.team] / 100 : (c.fill || 0));
    S.step(dt); this.sh.step(dt); R.flush(); G.flush(); S.flush(); this.lm.update(s.obs, s.lamps, this.force); this.force = false; this.camera(dt, me, o); this.draw();
  }
  lensMesh(th) { this.lenses = this.lenses || new Map(); if (this.lenses.has(th) || !th.ob) return; const sh = new THREE.Shape(th.ob.pts.map(p => new THREE.Vector2(p[0], -p[1]))), g = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, clearGlass('#dcffd0', { a: .35 })); m.renderOrder = 3; this.scene.add(m); this.lenses.set(th, m); }
  aimLine(p, o) {
    const q = o.target != null && this.sim.ps[o.target]; if (q && q.alive && q.vis) { const w = 1 + .07 * Math.sin(this.t * 9), r = q.r * 1.75 * w; this.gd.put(q.rx, q.ry, r, 0, 0, 0, [1, .03, .03], 1, .07); for (let i = 0; i < 4; i++) { const a = this.t * 1.3 + i * Math.PI / 2; this.gd.put(q.rx + Math.cos(a) * r * 1.15, q.ry + Math.sin(a) * r * 1.15, .32, 6, a + Math.PI, 0, [1, .03, .03], 1, .075); } }
    const s = this.sim, at = p.spec.atk; if (p.grab >= 0) return; if (!o.showAim) return; const m = s.muzzle(p), a = o.aimA ?? p.aim, col = LIGHT[p.spec.mask], n = at.n; const rays = at.fan ? [[-1, 1], [0, 2], [1, 4]].map(([k, c]) => [a + k * at.spread / 2, c]) : n > 1 ? [[a - at.spread / 2, p.spec.mask], [a + at.spread / 2, p.spec.mask]] : [[a, p.spec.mask]];
    for (const [ang, c] of rays) { const tr = O.trace(s.obs, m.x, m.y, ang, { mask: c, len: o.reach ?? at.range, bounces: 5, links: s.links.filter(l => l.team == null || l.team === p.team) }); let k = 1; for (const g of tr) { R0(this.rib, g, at.fan ? LIGHT[c] : col, .5 * k); k *= .82; if (g.ev === 'mirror') { this.gd.put(g.x2, g.y2, .5, 0, 0, 0, [1, 1, 1], .6, .05); } } }
    if (o.supAim) { const d = clamp(p.in.d, 2.5, 13); if (['owl', 'hog', 'snail'].includes(p.beast)) this.gd.put(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, p.beast === 'owl' ? 3.4 : 1, 3, 0, .3, LIGHT[p.spec.mask], .8, .06); }
  }
  marks(me, o, dt) {
    const s = this.sim; if (o.ring) this.gd.put(o.ring[0], o.ring[1], 1.7 + .16 * Math.sin(this.t * 4), 0, 0, 0, [1, .78, .35], .95, .055); if (!me) return; for (const d of s.devs) { const near = me.alive && me.near === d.did, g = me.grab === d.did; if (near || o.marks) this.gd.put(d.x, d.y, 1.75, 5, d.ang, 0, g ? [1, .9, .5] : [1, 1, 1], g ? .95 : .55, .05); if (g || o.marks) { const a = d.ang; if (d.kind === 'mirror') { const h = s.hitDir[d.did]; const sg = h && (Math.cos(a) * h[0] + Math.sin(a) * h[1]) > 0 ? Math.PI : 0; this.gd.put(d.x + Math.cos(a + sg) * 1.1, d.y + Math.sin(a + sg) * 1.1, .8, 6, a + sg, 0, [1, .9, .55], .9, .06); } } }
  }
  camera(dt, me, o) {
    const s = this.sim, L = this.look; let tx = 0, ty = 0; const foc = o.focus; if (foc) { tx = foc.x; ty = foc.y; } else if (me) { tx = me.rx ?? me.x; ty = me.ry ?? me.y; const la = o.lead || { x: 0, y: 0 }; tx += la.x; ty += la.y; }
    const asp = this.w / this.h, D = (o.dist || (asp < 1 ? 27 : asp > 1.9 ? 18.5 : 20) * (o.wide || 1)) * this.zoom; const vx = Math.max(0, s.map.w / 2 - D * .2 * asp * .82), vy = Math.max(0, s.map.h / 2 - D * .2); if (!o.free) { tx = clamp(tx, -vx, vx); ty = clamp(ty, -vy, vy - .5); } L.x = damp(L.x, tx, 7, dt); L.y = damp(L.y, ty, 7, dt); this.shake = Math.max(0, this.shake - dt * 1.4); const k = this.shake * this.shake * 2.2 * this.shakeK, tt = this.t * 38, kx = this.kick ? this.kick.x : 0, ky = this.kick ? this.kick.y : 0; if (this.kick) { this.kick.x *= .8; this.kick.y *= .8; }
    const ti = o.tilt ?? this.tilt; this.cam.position.set(L.x + Math.sin(tt) * k + kx, Math.sin(ti) * D, L.y + Math.cos(ti) * D + Math.cos(tt * 1.3) * k + ky); this.cam.lookAt(L.x + Math.sin(tt) * k * .5, o.lookY ?? .4, L.y - .5 + ky); this.cam.updateMatrixWorld();
  }
  draw(sc = this.scene, cam = this.cam) { this.r.info.reset(); this.flash = Math.max(0, this.flash - .04); this.post.out.uniforms.uF.value = this.flash; if (this.q.post) this.post.render(sc, cam); else { this.r.setRenderTarget(null); this.r.setClearColor(U.uFog.value, 1); this.r.autoClear = true; this.r.render(sc, cam); } }
}
const R0 = (rib, g, c, I) => rib.add(g.x1, .5, g.y1, g.x2, .5, g.y2, .07, c, I, 2);
export { THEMES, TEAM, LIGHT, Hy };
