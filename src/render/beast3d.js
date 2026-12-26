/* Модель звіра: скелет, скло, спорядження та процедурні анімації.
   Анімації рахуються від стану симуляції, тому однакові для гравця, бота й мережевого суперника. */
import * as THREE from 'three';
import { beastGlass, beastGear, heroGlass, heroGear, heroBack, retire, HU, studio, heroProp, eclipse } from './glsl.js';
import { clamp, damp, wrapA, lerp } from '../core/math.js';
export const LOOK = {
  fox: { bg: [.16, .34, .50], hs: [.26, 2.0, 2.2], sigma: [.14, 2.1, 2.35], milk: '#ffd9b0', core: '#ff7a33', iris: '#e8921c', lid: '#c8321a' }, bear: { bg: [1, .52, .24], hs: [1.75, .58, 1.55], sigma: [1.75, .32, 1.35], milk: '#d9efb4', core: '#a8ff5a', iris: '#a8641c', lid: '#3f8a2a' },
  owl: { bg: [1, .50, .22], hs: [2.0, 1.0, .20], sigma: [2.1, 1.05, .10], milk: '#cfe0ff', core: '#7fb4ff', iris: '#ffb81c', lid: '#5f7fd8' }, stag: { bg: [.50, .30, .80], rb: 1, sigma: [1.0, .72, .5], milk: '#fff1dc', core: '#fff0d0', iris: '#8a5a34', lid: '#b9aea2' },
  boss: { sigma: [2.2, 3.1, 3.6], milk: '#3a2230', core: '#ff3a12', iris: '#ff3a10', lid: '#2a141c' },
  hog: { bg: [.14, .38, .44], hs: [.42, 1.5, 2.3], sigma: [.32, 1.35, 2.3], milk: '#ffe2c0', core: '#ff5a2a', shell: [.3, 1.5, 2.4], iris: '#7a9a3a', lid: '#d87a48' }, snail: { bg: [.55, .30, .72], hs: [.85, .24, 1.9], sigma: [.75, .10, 1.9], milk: '#f4ffd0', core: '#d8ff6a', shell: [.5, .16, 1.5], iris: '#d8902a', lid: '#9ac83c' }
};
/* Постава спокою (подіум, меню, відлік): напрями кісток у просторі тіла, нахил приладу (град.), голова (рад.). */
const POSE = {
  fox: { aR: [-.42, -.88, .1], fR: [-.42, .5, .72], aL: [.72, -.62, -.22], fL: [-.62, -.55, .42], it: [-24, -32, 0], hd: [.02, .1, -.1], hp: .07 },
  bear: { aR: [-.62, -.72, .22], fR: [-.3, .3, .9], aL: [.58, -.8, .05], fL: [.12, -.86, .42], it: [0, 18, 0], hd: [.03, -.06, .05], hp: .02 },
  owl: { aR: [-.7, -.6, .3], fR: [.05, .72, .66], aL: [.8, -.58, .0], fL: [.45, -.86, .1], it: [-48, -30, 0], hd: [-.05, -.12, .1], hp: .02 },
  stag: { aR: [-.7, -.62, .3], fR: [-.35, .32, .86], aL: [.6, -.78, -.12], fL: [-.4, -.78, .36], it: [0, 12, 3], hd: [-.03, .08, .03], hp: .04 },
  hog: { aR: [-.72, -.6, .3], fR: [-.3, .5, .8], aL: [.76, -.6, -.1], fL: [-.55, -.64, .5], it: [0, 24, 6], hd: [-.02, -.08, -.07], hp: .04 },
  snail: { aR: [-.72, -.6, .3], fR: [-.3, .62, .7], aL: [.6, -.74, .2], fL: [-.3, -.2, .9], it: [0, 10, 9], hd: [.02, .08, .07], hp: 0 }
}; POSE.boss = POSE.owl;
/* Як тримає прилад у бою: ліхтар-трубка дивиться вперед, решта стоїть сторч. */
const HOLD = { fox: 0, owl: 0, boss: 0, hog: .12, bear: 0, stag: .3, snail: .12 };
export const TEAM = [{ name: 'Бурштин', css: '#ffb02e', col: new THREE.Color('#ff9a1f'), lin: [1, .52, .12] }, { name: 'Кобальт', css: '#5b9bff', col: new THREE.Color('#2f6dff'), lin: [.2, .48, 1] }];
let DATA = null;
const EMB = () => globalThis.__GUTA_EMBED, raw = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;
const geo = (bin, q, hero) => { const g = new THREE.BufferGeometry(), at = (T, k, n, norm) => new THREE.BufferAttribute(new T(bin, q[k][0], q[k][1]), n, norm); if (hero) { const s = new Int16Array(bin, q.p[0], q.p[1]), n = s.length / 4, f = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) f[i * 3 + j] = s[i * 4 + j] / 1e4; g.setAttribute('position', new THREE.BufferAttribute(f, 3)); } else g.setAttribute('position', at(Float32Array, 'p', 3)); g.setAttribute('normal', at(Int8Array, 'n', 4, true)); g.setAttribute('skinIndex', at(Uint8Array, 'bi', 4)); g.setAttribute('skinWeight', at(Uint8Array, 'bw', 4, true)); g.setAttribute('a', at(Uint8Array, 'a', 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, q.i[0], q.i[1]), 1)); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.5; return g; };
export async function loadBeasts(base = './assets/') {
  if (DATA) return DATA; BASE = base; const e = EMB(), meta = e ? e.beasts : await fetch(base + 'beasts.json').then(r => r.json()), bin = e ? e.bin : raw(meta.b64); delete meta.b64;
  DATA = { bones: meta.bones, b: {} }; for (const k in meta.beasts) DATA.b[k] = { ...meta.beasts[k], glass: geo(bin, meta.beasts[k].glass), gear: geo(bin, meta.beasts[k].gear) }; return DATA;
}
/** Докладна сітка для огляду: ~300 КБ на звіра, вантажиться лише тоді, коли його роздивляються. */
let BASE = './assets/'; const HD = {}, HP = {};
export function loadHero(k) { return HP[k] || (HP[k] = (async () => { const e = EMB()?.hero?.[k], j = e || await fetch(BASE + `hero-${k === 'boss' ? 'owl' : k}.json`).then(r => { if (!r.ok) throw r.status; return r.json(); }), bin = raw(j.b64); return HD[k] = { ...j, b64: 0, glass: geo(bin, j.glass, 1), gear: geo(bin, j.gear, 1) }; })().catch(e => { delete HP[k]; throw e; })); }
loadHero.has = k => HD[k];
const PAR = { root: null, hips: 'root', chest: 'hips', head: 'chest', armL: 'chest', foreL: 'armL', armR: 'chest', foreR: 'armR', legL: 'hips', shinL: 'legL', legR: 'hips', shinR: 'legR', tail: 'hips', tail2: 'tail', earL: 'head', earR: 'head', item: 'foreR' };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), e1 = new THREE.Euler(), RAD = Math.PI / 180, ax = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
export class Beast3D {
  /** hero: undefined — бій, null — огляд на бойовій сітці, об'єкт — огляд на докладній. */
  constructor(kind, team = 0, cos = {}, hero) {
    const hq = this.mb0 = hero !== undefined, d = hero || DATA.b[kind === 'boss' ? 'owl' : kind]; this.kind = kind; this.d = d; this.group = new THREE.Group(); this.b = {}; this.rest = {};
    for (const n of DATA.bones) { const b = new THREE.Bone(); b.name = n; this.b[n] = b; const j = d.joints[n], p = PAR[n] ? d.joints[PAR[n]] : [0, 0, 0]; b.position.set(j[0] - p[0], j[1] - p[1], j[2] - p[2]); this.rest[n] = b.position.clone(); if (PAR[n]) this.b[PAR[n]].add(b); }
    const sk = new THREE.Skeleton(DATA.bones.map(n => this.b[n]), DATA.bones.map(n => new THREE.Matrix4().makeTranslation(-d.joints[n][0], -d.joints[n][1], -d.joints[n][2])));
    this.sk = sk; this.group.add(this.b.root); const L = LOOK[kind]; this.mg = hq ? heroGlass(L) : beastGlass(L); this.mk = hq ? heroGear(L) : beastGear(L);
    for (const [g, m] of [[d.glass, this.mg], [d.gear, this.mk]]) { const s = new THREE.SkinnedMesh(g, m); s.bind(sk, new THREE.Matrix4()); s.frustumCulled = false; this.group.add(s); if (m === this.mk) this.gear = s; else this.body = s; }
    if (hq) { const s = this.back = new THREE.SkinnedMesh(d.glass, this.mb = heroBack()); s.bind(sk, new THREE.Matrix4()); s.frustumCulled = false; s.layers.set(2); this.group.add(s); }
    const J = d.joints, sub = (a, b) => new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]); this.dir = { armL: sub(J.foreL, J.armL).normalize(), foreL: sub(d.handL, J.foreL).normalize(), armR: sub(J.foreR, J.armR).normalize(), foreR: sub(d.hand, J.foreR).normalize() };
    this.ph = Math.random() * 6; this.wk = 0; this.sp = 0; this.mx = 0; this.mz = 0; this.rec = 0; this.hit = 0; this.lean = 0; this.leanS = 0; this.tw = 0; this.ry = 0; this.vr = 0; this.melt = 0; this.heat = 0; this.al = 1; this.cheer = 0; this.grab = 0; this.aimK = 1; this.blink = 2 + Math.random() * 3; this.setTeam(team); this.setCos(cos);
  }
  setTeam(t, css) { const c = this.kind === 'boss' ? { col: new THREE.Color('#c4260c') } : TEAM[t] || TEAM[1]; this.mg.uniforms.uTeam.value.copy(c.col); this.mk.uniforms.uCloth.value.copy(c.col); }
  setCos(c = {}) { this.st = c.st | 0; this.ex = c.ex || ''; const rb = c.gl === 'r4a'; this.mg.uniforms.uFc.value = c.gl === 'r4b' ? 1 : 0; this.mg.uniforms.uRb.value = rb ? (this.mb0 ? 1.5 : 1) : LOOK[this.kind].rb && this.mb0 ? 1 : 0; this.mg.uniforms.uGr.value = c.gl === 'r42' ? SIZE[this.kind]?.[0] || 1.6 : 0; this.mk.uniforms.uPat.value = c.sf === 'r41' ? 4 : c.scarf || 0; this.mk.uniforms.uCloth2.value.set(c.scarf === 3 ? '#1c1a2c' : '#fff3da'); const s = this.mb0 ? LOOK[this.kind].hs || LOOK[this.kind].sigma : LOOK[this.kind].sigma, t = { 1: [.5, .9, 1.15], 2: [1.5, 1.25, .55], 3: [.8, .8, .8] }[c.tint]; this.mg.uniforms.uSig.value.set(...(t ? s.map((x, i) => x * (.35 + t[i]) * (c.tint === 3 ? 1.7 : 1)) : s)); if (c.tint === 3) this.mg.uniforms.uCore.value.set('#ffd34d'); else this.mg.uniforms.uCore.value.set(LOOK[this.kind].core); if (rb) { this.mg.uniforms.uSig.value.set(.42, .36, .46); this.mg.uniforms.uCore.value.set('#ffffff'); } }
  aimBone(n, target, k) { q1.setFromUnitVectors(this.dir[n], target); this.b[n].quaternion.slerp(q1, k); }
  /** s: {speed, mdir (кут руху відносно погляду), ry, fire, grab, heat, hp, stun, dash, idle, cheer, hurt} */
  update(dt, t, s) {
    const b = this.b, k = this.kind, sn = k === 'snail', owl = k === 'owl' || k === 'boss', big = k === 'bear'; dt = Math.min(dt, .05);
    const sp = this.sp = damp(this.sp, s.speed || 0, 12, dt); const mx = this.mx = damp(this.mx, Math.sin(s.mdir || 0) * sp, 12, dt), mz = this.mz = damp(this.mz, Math.cos(s.mdir || 0) * sp, 12, dt);
    const stride = big ? 1.15 : k === 'hog' ? .85 : 1.35; this.wk += dt * sp / stride * 3.4; const w = this.wk, run = clamp(sp / 5, 0, 1.25), T = t + this.ph; if (s.fire) this.rec = 1; this.rec = Math.max(0, this.rec - dt * 7); this.hit = Math.max(0, this.hit - dt * 6); this.grab = damp(this.grab, s.grab ? 1 : 0, 12, dt); this.cheer = damp(this.cheer, s.cheer ? 1 : 0, 6, dt); this.aimK = damp(this.aimK, s.relax ? 0 : 1, 6, dt);
    const dr = wrapA((s.ry || 0) - this.ry); this.ry = s.ry || 0; this.vr = damp(this.vr, clamp(dr / Math.max(dt, .001), -9, 9), 9, dt);
    const bob = sn ? Math.sin(w * 1.1) * .015 : Math.abs(Math.sin(w)) * .075 * run * (big ? .8 : 1.1), br = Math.sin(T * 2.1) * .012, ch = this.cheer * Math.abs(Math.sin(T * 5.4));
    b.root.position.set(0, bob + ch * .28, 0); const dash = s.dash ? 1 : 0; this.lean = damp(this.lean, dash, 18, dt); b.root.scale.set(1 - this.lean * .1 + ch * -.03, 1 - this.lean * .12 + br + ch * .05, 1 + this.lean * .22);
    const st = s.stun > 0 ? Math.sin(T * 17) * .16 : 0; b.hips.rotation.set(mz * .028 + this.lean * .35, 0, -mx * .03 + st + (sn ? 0 : Math.sin(w) * .05 * run)); b.hips.position.copy(this.rest.hips); b.hips.position.x += Math.sin(w) * .02 * run;
    b.chest.rotation.set(-this.rec * .16 + br * 2 + this.grab * .12, (sn ? .5 : 1) * Math.sin(w) * .1 * run * (1 - this.aimK * .6) - this.aimK * .12, -b.hips.rotation.z * .6);
    b.head.rotation.set(-b.hips.rotation.x * .8 + Math.sin(T * 1.3) * .035 - this.rec * .05 - this.cheer * .2, Math.sin(T * .7) * .1 * (1 - run) + this.aimK * .1, Math.sin(T * .9) * .04 + st * -1.4 + (s.tilt || 0)); if (this.aimK < .99) { const P = POSE[k], u = (1 - this.aimK) * (1 - run); b.head.rotation.x += P.hd[0] * u; b.head.rotation.y += P.hd[1] * u; b.head.rotation.z += P.hd[2] * u; b.hips.position.x += P.hp * .35 * u; b.hips.rotation.z -= P.hp * u; b.chest.rotation.z += P.hp * 1.2 * u; }
    // Ноги крокують у напрямку руху, хоча тіло дивиться на ціль
    if (!sn) { const l = Math.hypot(mx, mz) || 1; ax.set(mz / l, 0, -mx / l); for (const [n, sh, ph] of [['legL', 'shinL', 0], ['legR', 'shinR', Math.PI]]) { const c = Math.sin(w + ph), a = c * .85 * run * (big ? .8 : 1); b[n].quaternion.setFromAxisAngle(ax, -a); b[sh].quaternion.setFromAxisAngle(ax, Math.max(0, Math.cos(w + ph)) * 1.15 * run); b[n].position.copy(this.rest[n]); b[n].position.y += Math.max(0, Math.cos(w + ph)) * .05 * run; } }
    else { b.hips.scale.set(1 + Math.sin(w * 1.1) * .05 * run, 1, 1 + Math.cos(w * 1.1) * .09 * run); b.chest.rotation.x += mz * .03; }
    // Руки
    const sw = Math.sin(w) * .8 * run, A = this.aimK * (1 - this.cheer), P = POSE[k], rl = 1 - this.aimK, sg = Math.sin(T * 1.6) * .03;
    v1.set(-.1, -.12 - this.rec * -.12 + this.grab * .1, 1).normalize(); this.aimBone('armR', v1.lerp(v2.set(P.aR[0], P.aR[1] + sg, P.aR[2] - sw).normalize(), 1 - A).normalize(), 1); v1.set(.12, .1 + this.rec * .35, 1).normalize(); this.aimBoneLocal('foreR', 'armR', v1.lerp(v2.set(P.fR[0], P.fR[1] + sg * 1.5, P.fR[2] - sw * .5).normalize(), 1 - A).normalize());
    if (owl) { const fl = Math.sin(w * 1.6) * .5 * run + Math.sin(T * 2) * .05; v1.set(.85 - this.grab * .5, -.55 + fl, .1 + this.grab * .9).normalize().lerp(v2.set(P.aL[0], P.aL[1] + sg, P.aL[2]).normalize(), rl).normalize(); this.aimBone('armL', v1, 1); v1.set(.8 - this.grab * .8, -.6 + fl * 1.2, -.1 + this.grab).normalize().lerp(v2.set(...P.fL).normalize(), rl).normalize(); this.aimBoneLocal('foreL', 'armL', v1); }
    else { v1.set(.45 - this.grab * .3, -.75 + this.grab * .6, .3 + sw * (1 - this.grab) + this.grab * .8).normalize().lerp(v2.set(P.aL[0], P.aL[1] + sg, P.aL[2]).normalize(), rl).normalize(); this.aimBone('armL', v1, 1); v1.set(.1 - this.grab * .2, -.35 + this.grab * .4, .8 + sw * .4).normalize().lerp(v2.set(P.fL[0], P.fL[1] - sg, P.fL[2]).normalize(), rl).normalize(); this.aimBoneLocal('foreL', 'armL', v1); }
    if (this.cheer > .02) { const c = this.cheer, up = Math.sin(T * 10.8) * .15; v1.set(-.45, .9 + up, .15).normalize(); this.aimBone('armR', v1, c); v1.set(-.2, 1, .1 - up).normalize(); this.aimBoneLocal('foreR', 'armR', v1, c); v1.set(.45, .9 - up, .15).normalize(); this.aimBone('armL', v1, c); v1.set(.2, 1, .1 + up).normalize(); this.aimBoneLocal('foreL', 'armL', v1, c); }
    // Прилад тримає власний напрям, хоч як зігнута рука
    e1.set(-this.rec * .35 + HOLD[k] + mz * .02, 0, 0); q2.setFromEuler(e1); e1.set(P.it[0] * RAD + sg, P.it[1] * RAD, P.it[2] * RAD + sg); q3.setFromEuler(e1); q2.slerp(q3, clamp(rl + this.cheer, 0, 1)); if (big) { e1.set(Math.sin(T * 1.9) * .05 - mz * .05, P.it[1] * RAD * rl, Math.sin(T * 1.4) * .05 + mx * .04); q2.setFromEuler(e1); }
    q3.copy(b.hips.quaternion).multiply(b.chest.quaternion).multiply(b.armR.quaternion).multiply(b.foreR.quaternion).invert(); b.item.quaternion.copy(q3.multiply(q2));
    // Кліпає
    this.blink -= dt; if (this.blink < -.16) this.blink = 1.8 + Math.random() * 3.6; this.mk.uniforms.uBlink.value = this.blink < 0 ? Math.sin(clamp(-this.blink / .16, 0, 1) * Math.PI) : 0;
    // Хвіст і вуха запізнюються за тілом
    this.tw = damp(this.tw, -this.vr * .13 - mx * .05, 6, dt); const wag = Math.sin(T * 2.6) * .13 + Math.sin(w) * .16 * run; b.tail.rotation.set(sn ? 0 : -mz * .06 + .06 * Math.sin(T * 1.7) - this.lean * .5, this.tw + wag * (sn ? .3 : 1), 0); b.tail2.rotation.set(sn ? 0 : -mz * .05 - .1 * Math.sin(T * 1.7 + 1), this.tw * 1.2 + wag * .8, 0);
    const tw = Math.max(0, Math.sin(T * .83 + 2) - .965) * 16; b.earL.rotation.set(-mz * .035 - this.rec * .2, 0, sn ? Math.sin(T * 1.7) * .16 : -tw * .35 + mx * .02); b.earR.rotation.set(-mz * .035 - this.rec * .2, 0, sn ? Math.sin(T * 1.4 + 1) * .16 : tw * .2 + mx * .02);
    // Матеріал
    const U1 = this.mg.uniforms, U2 = this.mk.uniforms; this.heat = damp(this.heat, s.heat || 0, 8, dt); U1.uHeat.value = this.heat; U1.uCrack.value = clamp((.75 - (s.hp ?? 1)) * 1.25, 0, 1); U1.uHit.value = U2.uHit.value = this.hit * .3; this.melt = damp(this.melt, s.melt || 0, 5, dt); U1.uMelt.value = U2.uMelt.value = this.melt > .01 ? this.melt : 0; this.al = damp(this.al, s.alpha ?? 1, 9, dt); U1.uAl.value = U2.uAl.value = this.al; const tr = this.al < .985; this.mg.depthWrite = this.mk.depthWrite = true; U1.uGl.value = U2.uGl.value = s.glow ?? .6; if (s.mk) U1.uMk.value.set(...s.mk); else U1.uMk.value.set(0, 0, 0);
    this.group.updateMatrixWorld(true); b.chest.getWorldPosition(U1.uHeart.value); U1.uHeart.value.y += .08; void tr;
  }
  /** Напрям кістки задано в просторі тіла, а батьківська кістка вже повернута. */
  aimBoneLocal(n, par, dir, k = 1) { v2.copy(dir).applyQuaternion(q1.copy(this.b[par].quaternion).invert()); q1.setFromUnitVectors(this.dir[n], v2); this.b[n].quaternion.slerp(q1, k); }
  dispose() { this.sk.dispose(); retire(this.mg); retire(this.mk); this.mb?.dispose(); }
}
/* ---------- Подіум: один звір зблизька ----------
   Окрема маленька сцена, бій вона не чіпає. Кадрування йде за прямокутником на екрані
   (місце між списком і карткою), тому працює і на комп'ютері, і на телефоні. */
const M4 = new THREE.Matrix4();
/* Зріст і ширина разом із приладом: щоб звір завжди вміщався в кадр. */
const SIZE = { fox: [1.92, .82], bear: [1.9, 1.2], owl: [1.88, 1.05], stag: [2.52, 1.1], hog: [1.62, 1.05], snail: [1.75, 1.05] };
export class Hero {
  constructor(r) {
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(22, 1, .5, 60); this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); HU.tBk.value = this.rt.texture; HU.uEnv.value = studio();
    const lathe = p => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 72), add = (g, k) => { const m = new THREE.Mesh(g, heroProp(k)); m.frustumCulled = false; this.scene.add(m); return m; };
    add(new THREE.SphereGeometry(20, 32, 20), 0).renderOrder = -1; add(new THREE.CircleGeometry(.9, 72).rotateX(-Math.PI / 2), 3); add(lathe([[.98, -.36], [.94, -.3], [.88, -.26], [.88, -.07], [.93, -.05]]), 1); add(lathe([[.93, -.055], [.955, -.045], [.965, -.02], [.95, 0], [.9, .004], [.888, 0]]), 2); add(lathe([[1.06, -.5], [1.06, -.4], [1.03, -.36], [.97, -.35]]), 2);
    this.orb = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.042), heroProp(4), 6); this.orb.frustumCulled = false; this.crown = new THREE.Mesh(new THREE.TorusGeometry(.2, .014, 10, 48).rotateX(Math.PI / 2), heroProp(2)); this.scene.add(this.orb, this.crown); this.fly = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), heroProp(5), 22); this.fly.frustumCulled = false; this.seal = new THREE.Mesh(new THREE.RingGeometry(.675, .785, 96, 1).rotateX(-Math.PI / 2), heroProp(6)); this.seal.position.y = .012; this.ecl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), eclipse()); this.ecl.scale.setScalar(.62); this.ecl.renderOrder = 9; this.scene.add(this.fly, this.seal, this.ecl); this.yaw = 0; this.vy = 0; this.auto = 1; this.rect = null; this.t = 0; this.hop = 0; this.fy = 1; this.fd = 6;
  }
  async show(kind, cos) {
    this.kind = kind; this.cos = cos; const swap = d => { if (this.b) { this.scene.remove(this.b.group); this.b.dispose(); } this.b = new Beast3D(kind, 0, cos, d); this.scene.add(this.b.group); this.b.pose = 1; HU.uBg.value.setRGB(...LOOK[kind].bg); HU.uGlowC.value.setRGB(...LOOK[kind].sigma.map(x => Math.exp(-x * .8))); };
    const have = loadHero.has(kind); if (have) swap(have); else swap(null); this.yaw = .5; this.vy = 0; this.auto = 1; this.b.melt = .55; if (have) return;
    const d = await loadHero(kind).catch(() => null); if (d && this.kind === kind && this.b && !this.gone) { const o = this.b; swap(d); this.b.ph = o.ph; this.b.melt = Math.max(.25, o.melt); }
  }
  hide() { this.gone = 1; if (this.b) { this.scene.remove(this.b.group); this.b.dispose(); this.b = null; } }
  turn(dx) { this.vy = dx; this.yaw += dx; this.auto = 0; this.still = 0; }
  /** w, h — розмір екрана в точках CSS; rect — куди вписати звіра. */
  frame(dt, w, h) {
    const b = this.b; if (!b) return; this.t += dt; const R = this.rect && this.rect.width > 40 && this.rect.height > 40 ? this.rect : { left: 0, top: 0, width: w, height: h }, [hh, ww] = SIZE[this.kind], vh = Math.max(hh, 1.75) * 1.19, th = Math.tan(this.cam.fov * Math.PI / 360), D = Math.max(vh * h / R.height, Math.max(ww, 1.0) * 1.62 * h / R.width) / 2 / th; this.fd = damp(this.fd, D, 9, dt); this.fy = damp(this.fy, vh / 2 - .24, 9, dt); if (this.t < .1) { this.fd = D; this.fy = vh / 2 - .24; }
    if (!this.held) { this.yaw += this.vy; this.vy *= Math.exp(-dt * 4); this.still = (this.still || 0) + dt; if (this.still > 3.5) this.auto = damp(this.auto, 1, 1.2, dt); if (this.auto > .01) { const m = Math.round((this.yaw - .1) / 6.2832) * 6.2832, to = m - .12 + Math.sin(this.t * .45) * .34; this.yaw = damp(this.yaw, to, 1.8 * this.auto, dt); } }
    this.hop = Math.max(0, this.hop - dt); b.group.rotation.y = this.yaw; b.update(dt, this.t, { speed: 0, mdir: 0, ry: this.yaw, hp: 1, relax: true, glow: .7, cheer: this.hop > 0 });
    const n = this.orb.count = (this.cos?.st | 0) * 2; this.orb.visible = n > 0; this.crown.visible = n > 5; for (let i = 0; i < n; i++) { const w = this.t * .8 + i / n * 6.283, r = ww * .5 + .14; M4.makeRotationY(w * 2).setPosition(Math.cos(w) * r, hh * .42 + .22 * Math.sin(w * 1.3 + i), Math.sin(w) * r); this.orb.setMatrixAt(i, M4); } this.orb.instanceMatrix.needsUpdate = n > 0; this.crown.position.set(0, hh + .1 + .02 * Math.sin(this.t * 2), 0); this.crown.rotation.set(.12, this.t * .5, 0);
    { const ex = this.cos?.ex, F = this.fly, t = this.t, P = (i, x, y, z, s) => F.setMatrixAt(i, M4.makeScale(s, s, s).setPosition(x, y, z)); let k = 0; if (ex === 'r4c') { for (let i = 0; i < 12; i++) { const u = t * 1.15 - i * .055, r = ww * .5 + .24; P(k++, Math.cos(u) * r, hh * .62 + .2 * Math.sin(u * 1.7), Math.sin(u) * r * .8, i ? .02 * (1 - i / 12) : .05 + .008 * Math.sin(t * 9)); } } if (ex === 'r4g') for (let i = 0; i < 22; i++) { const u = (t * (.14 + .1 * (i * .618 % 1)) + i * .7548 % 1) % 1, a = i * .5698 * 6.283 + u * 1.2, r = ww * (.46 + .2 * (i * .377 % 1)); P(k++, Math.cos(a) * r, u * (hh + .2), Math.sin(a) * r, .008 + .022 * Math.sin(u * Math.PI)); } F.count = k; F.visible = k > 0; F.instanceMatrix.needsUpdate = k > 0; this.ecl.visible = ex === 'r43'; this.ecl.position.set(-ww * .5 - .1, hh * .9 + .035 * Math.sin(t * 1.3), .12); this.seal.visible = ex === 'r4t'; this.seal.rotation.y = t * .25; }
    const c = this.cam; c.aspect = w / h; c.position.set(0, this.fy + this.fd * .085, this.fd); c.lookAt(0, this.fy, 0); c.setViewOffset(w, h, w / 2 - (R.left + R.width / 2), h / 2 - (R.top + R.height / 2), w, h); c.updateMatrixWorld(); HU.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const s = this.r.getDrawingBufferSize(this._s || (this._s = new THREE.Vector2())), W = clamp(s.x >> 1, 64, 1024), H = Math.max(64, Math.round(W * s.y / s.x)); if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    c.layers.set(2); const a = this.r.autoClear; this.r.autoClear = true; this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 0); this.r.render(this.scene, c); this.r.setRenderTarget(null); this.r.autoClear = a; c.layers.set(0);
  }
}
