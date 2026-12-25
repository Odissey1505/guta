/* Модель звіра: скелет, скло, спорядження та процедурні анімації.
   Анімації рахуються від стану симуляції, тому однакові для гравця, бота й мережевого суперника. */
import * as THREE from 'three';
import { beastGlass, beastGear, retire } from './glsl.js';
import { clamp, damp, wrapA, lerp } from '../core/math.js';
export const LOOK = {
  fox: { sigma: [.14, 2.1, 2.35], milk: '#ffd9b0', core: '#ff7a33' }, bear: { sigma: [1.75, .32, 1.35], milk: '#d9efb4', core: '#a8ff5a' },
  owl: { sigma: [2.1, 1.05, .10], milk: '#cfe0ff', core: '#7fb4ff' }, stag: { sigma: [.8, .62, .48], milk: '#fff6e6', core: '#fff0d0' },
  boss: { sigma: [2.2, 3.1, 3.6], milk: '#3a2230', core: '#ff3a12' },
  hog: { sigma: [.32, 1.35, 2.3], milk: '#ffe2c0', core: '#ff5a2a', shell: [.3, 1.5, 2.4] }, snail: { sigma: [.75, .10, 1.9], milk: '#f4ffd0', core: '#d8ff6a', shell: [.5, .16, 1.5] }
};
export const TEAM = [{ name: 'Бурштин', css: '#ffb02e', col: new THREE.Color('#ff9a1f'), lin: [1, .52, .12] }, { name: 'Кобальт', css: '#5b9bff', col: new THREE.Color('#2f6dff'), lin: [.2, .48, 1] }];
let DATA = null;
export async function loadBeasts(base = './assets/') {
  if (DATA) return DATA; const [meta, bin] = globalThis.__GUTA_EMBED ? [globalThis.__GUTA_EMBED.beasts, globalThis.__GUTA_EMBED.bin] : await Promise.all([fetch(base + 'beasts.json').then(r => r.json()), fetch(base + 'beasts-mesh.json').then(r => r.json()).then(j => Uint8Array.from(atob(j.b64), c => c.charCodeAt(0)).buffer)]);
  const geo = q => { const g = new THREE.BufferGeometry(), at = (T, k, n, norm) => new THREE.BufferAttribute(new T(bin, q[k][0], q[k][1]), n, norm); g.setAttribute('position', at(Float32Array, 'p', 3)); g.setAttribute('normal', at(Int8Array, 'n', 4, true)); g.setAttribute('skinIndex', at(Uint8Array, 'bi', 4)); g.setAttribute('skinWeight', at(Uint8Array, 'bw', 4, true)); g.setAttribute('a', at(Uint8Array, 'a', 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, q.i[0], q.i[1]), 1)); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.5; return g; };
  DATA = { bones: meta.bones, b: {} }; for (const k in meta.beasts) DATA.b[k] = { ...meta.beasts[k], glass: geo(meta.beasts[k].glass), gear: geo(meta.beasts[k].gear) }; return DATA;
}
const PAR = { root: null, hips: 'root', chest: 'hips', head: 'chest', armL: 'chest', foreL: 'armL', armR: 'chest', foreR: 'armR', legL: 'hips', shinL: 'legL', legR: 'hips', shinR: 'legR', tail: 'hips', tail2: 'tail', earL: 'head', earR: 'head' };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), ax = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
export class Beast3D {
  constructor(kind, team = 0, cos = {}) {
    const d = DATA.b[kind === 'boss' ? 'owl' : kind]; this.kind = kind; this.d = d; this.group = new THREE.Group(); this.b = {}; this.rest = {};
    for (const n of DATA.bones) { const b = new THREE.Bone(); b.name = n; this.b[n] = b; const j = d.joints[n], p = PAR[n] ? d.joints[PAR[n]] : [0, 0, 0]; b.position.set(j[0] - p[0], j[1] - p[1], j[2] - p[2]); this.rest[n] = b.position.clone(); if (PAR[n]) this.b[PAR[n]].add(b); }
    const sk = new THREE.Skeleton(DATA.bones.map(n => this.b[n]), DATA.bones.map(n => new THREE.Matrix4().makeTranslation(-d.joints[n][0], -d.joints[n][1], -d.joints[n][2])));
    this.sk = sk; this.group.add(this.b.root); const L = LOOK[kind]; this.mg = beastGlass(L); this.mk = beastGear(L);
    for (const [g, m] of [[d.glass, this.mg], [d.gear, this.mk]]) { const s = new THREE.SkinnedMesh(g, m); s.bind(sk, new THREE.Matrix4()); s.frustumCulled = false; this.group.add(s); if (m === this.mk) this.gear = s; else this.body = s; }
    const J = d.joints, sub = (a, b) => new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]); this.dir = { armL: sub(J.foreL, J.armL).normalize(), foreL: sub(d.handL, J.foreL).normalize(), armR: sub(J.foreR, J.armR).normalize(), foreR: sub(d.hand, J.foreR).normalize() };
    this.ph = Math.random() * 6; this.wk = 0; this.sp = 0; this.mx = 0; this.mz = 0; this.rec = 0; this.hit = 0; this.lean = 0; this.leanS = 0; this.tw = 0; this.ry = 0; this.vr = 0; this.melt = 0; this.heat = 0; this.al = 1; this.cheer = 0; this.grab = 0; this.aimK = 1; this.setTeam(team); this.setCos(cos);
  }
  setTeam(t, css) { const c = this.kind === 'boss' ? { col: new THREE.Color('#c4260c') } : TEAM[t] || TEAM[1]; this.mg.uniforms.uTeam.value.copy(c.col); this.mk.uniforms.uCloth.value.copy(c.col); }
  setCos(c = {}) { this.st = c.st | 0; this.mk.uniforms.uPat.value = c.scarf || 0; this.mk.uniforms.uCloth2.value.set(c.scarf === 3 ? '#1c1a2c' : '#fff3da'); const s = LOOK[this.kind].sigma, t = { 1: [.5, .9, 1.15], 2: [1.5, 1.25, .55], 3: [.8, .8, .8] }[c.tint]; this.mg.uniforms.uSig.value.set(...(t ? s.map((x, i) => x * (.35 + t[i]) * (c.tint === 3 ? 1.7 : 1)) : s)); if (c.tint === 3) this.mg.uniforms.uCore.value.set('#ffd34d'); else this.mg.uniforms.uCore.value.set(LOOK[this.kind].core); }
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
    b.head.rotation.set(-b.hips.rotation.x * .8 + Math.sin(T * 1.3) * .035 - this.rec * .05 - this.cheer * .2, Math.sin(T * .7) * .1 * (1 - run) + this.aimK * .1, Math.sin(T * .9) * .04 + st * -1.4 + (s.tilt || 0));
    // Ноги крокують у напрямку руху, хоча тіло дивиться на ціль
    if (!sn) { const l = Math.hypot(mx, mz) || 1; ax.set(mz / l, 0, -mx / l); for (const [n, sh, ph] of [['legL', 'shinL', 0], ['legR', 'shinR', Math.PI]]) { const c = Math.sin(w + ph), a = c * .85 * run * (big ? .8 : 1); b[n].quaternion.setFromAxisAngle(ax, -a); b[sh].quaternion.setFromAxisAngle(ax, Math.max(0, Math.cos(w + ph)) * 1.15 * run); b[n].position.copy(this.rest[n]); b[n].position.y += Math.max(0, Math.cos(w + ph)) * .05 * run; } }
    else { b.hips.scale.set(1 + Math.sin(w * 1.1) * .05 * run, 1, 1 + Math.cos(w * 1.1) * .09 * run); b.chest.rotation.x += mz * .03; }
    // Руки
    const sw = Math.sin(w) * .8 * run, A = this.aimK * (1 - this.cheer);
    v1.set(-.1, -.12 - this.rec * -.12 + this.grab * .1, 1).normalize(); this.aimBone('armR', v1.lerp(v2.set(-.32, -.9, .25 - sw).normalize(), 1 - A).normalize(), 1); v1.set(.12, .1 + this.rec * .35, 1).normalize(); this.aimBoneLocal('foreR', 'armR', v1.lerp(v2.set(-.15, -.7, .6 - sw * .5).normalize(), 1 - A).normalize());
    const two = big || owl || k === 'stag' ? .0 : .0; if (owl) { const fl = Math.sin(w * 1.6) * .5 * run + Math.sin(T * 2) * .05; v1.set(.85 - this.grab * .5, -.55 + fl, .1 + this.grab * .9).normalize(); this.aimBone('armL', v1, 1); v1.set(.8 - this.grab * .8, -.6 + fl * 1.2, -.1 + this.grab).normalize(); this.aimBoneLocal('foreL', 'armL', v1); }
    else { v1.set(.45 - this.grab * .3, -.75 + this.grab * .6, .3 + sw * (1 - this.grab) + this.grab * .8).normalize(); this.aimBone('armL', v1, 1); v1.set(.1 - this.grab * .2, -.35 + this.grab * .4 + two, .8 + sw * .4).normalize(); this.aimBoneLocal('foreL', 'armL', v1); }
    if (this.cheer > .02) { const c = this.cheer, up = Math.sin(T * 10.8) * .15; v1.set(-.45, .9 + up, .15).normalize(); this.aimBone('armR', v1, c); v1.set(-.2, 1, .1 - up).normalize(); this.aimBoneLocal('foreR', 'armR', v1, c); v1.set(.45, .9 - up, .15).normalize(); this.aimBone('armL', v1, c); v1.set(.2, 1, .1 + up).normalize(); this.aimBoneLocal('foreL', 'armL', v1, c); }
    // Хвіст і вуха запізнюються за тілом
    this.tw = damp(this.tw, -this.vr * .13 - mx * .05, 6, dt); const wag = Math.sin(T * 2.6) * .13 + Math.sin(w) * .16 * run; b.tail.rotation.set(sn ? 0 : -mz * .06 + .06 * Math.sin(T * 1.7) - this.lean * .5, this.tw + wag * (sn ? .3 : 1), 0); b.tail2.rotation.set(sn ? 0 : -mz * .05 - .1 * Math.sin(T * 1.7 + 1), this.tw * 1.2 + wag * .8, 0);
    const tw = Math.max(0, Math.sin(T * .83 + 2) - .965) * 16; b.earL.rotation.set(-mz * .035 - this.rec * .2, 0, sn ? Math.sin(T * 1.7) * .16 : -tw * .35 + mx * .02); b.earR.rotation.set(-mz * .035 - this.rec * .2, 0, sn ? Math.sin(T * 1.4 + 1) * .16 : tw * .2 + mx * .02);
    // Матеріал
    const U1 = this.mg.uniforms, U2 = this.mk.uniforms; this.heat = damp(this.heat, s.heat || 0, 8, dt); U1.uHeat.value = this.heat; U1.uCrack.value = clamp((.75 - (s.hp ?? 1)) * 1.25, 0, 1); U1.uHit.value = U2.uHit.value = this.hit * .3; this.melt = damp(this.melt, s.melt || 0, 5, dt); U1.uMelt.value = U2.uMelt.value = this.melt > .01 ? this.melt : 0; this.al = damp(this.al, s.alpha ?? 1, 9, dt); U1.uAl.value = U2.uAl.value = this.al; const tr = this.al < .985; this.mg.depthWrite = this.mk.depthWrite = true; U1.uGl.value = U2.uGl.value = s.glow ?? .6; if (s.mk) U1.uMk.value.set(...s.mk); else U1.uMk.value.set(0, 0, 0);
    this.group.updateMatrixWorld(true); b.chest.getWorldPosition(U1.uHeart.value); U1.uHeart.value.y += .08; void tr;
  }
  /** Напрям кістки задано в просторі тіла, а батьківська кістка вже повернута. */
  aimBoneLocal(n, par, dir, k = 1) { v2.copy(dir).applyQuaternion(q1.copy(this.b[par].quaternion).invert()); q1.setFromUnitVectors(this.dir[n], v2); this.b[n].quaternion.slerp(q1, k); }
  dispose() { this.sk.dispose(); retire(this.mg); retire(this.mk); }
}
export { lerp };
