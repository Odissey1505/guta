/* Побудова арени в 3D з опису карти. Геометрія зливається за матеріалами, щоб викликів малювання було небагато. */
import * as THREE from 'three';
import { retire, worldMat, paintMat, clearGlass, U } from './glsl.js';
import { rng, clamp } from '../core/math.js';
import { LIGHT } from './fx.js';
import { TEAM } from './beast3d.js';
const HEX = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const THEMES = {
  works: { floor: 'floor_works', fs: .1, wall: 'brick', cap: '#a07258', trim: '#b9793a', amb: '#4c4a78', ambD: '#3a2834', top: '#8d6c60', e: ['#ffd9b0', '#a8644a', '#3a2222'], key: ['#ffd8a8', 1.15], keyD: [.35, .8, .45], fog: '#1e1418', exp: 1.02, grade: [1.0, 1.02, 1.03], ink: '#d9a45a', out: '#4d332c' },
  garden: { floor: 'floor_garden', fs: .105, wall: 'leaves', cap: '#e9ecdf', trim: '#dfe6d8', amb: '#5f7786', ambD: '#3f4c34', top: '#93a884', e: ['#f4fbff', '#a9cbb0', '#3f5433'], key: ['#fff2cf', 1.45], keyD: [-.4, .78, .4], fog: '#9fb8a6', exp: .92, grade: [1.03, 1, 1.05], ink: '#e8e4c6', out: '#566a48' },
  roof: { floor: 'floor_roof', fs: .11, wall: 'stone', cap: '#dfe7f7', trim: '#8a7ab0', amb: '#56649f', ambD: '#33335c', top: '#93a2d8', e: ['#cfe0ff', '#7d74b4', '#2b2a4c'], key: ['#c9d8ff', 1.05], keyD: [.4, .75, .5], fog: '#1a1a38', exp: 1.06, grade: [1.04, 1.02, .96], ink: '#e6c98c', out: '#3d4060' }
};
/* ---------- Збирач геометрії ---------- */
class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.i = []; }
  add(g, col, mt = [0, .7, 0], M, uvw) {
    g = g.index ? g : g; if (M) g.applyMatrix4(M); const o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, Q = g.attributes.uv; const cf = typeof col === 'function' ? col : null, c0 = cf ? null : HEX(col);
    for (let k = 0; k < P.count; k++) { const x = P.getX(k), y = P.getY(k), z = P.getZ(k), nx = N.getX(k), ny = N.getY(k), nz = N.getZ(k); this.p.push(x, y, z); this.n.push(nx, ny, nz); if (uvw) { if (Math.abs(ny) > .6) this.u.push(x * uvw, z * uvw); else { const l = Math.hypot(nx, nz) || 1; this.u.push((x * -nz / l + z * nx / l) * uvw, y * uvw); } } else this.u.push(Q ? Q.getX(k) : 0, Q ? Q.getY(k) : 0); const c = cf ? cf(x, y, z) : c0; this.c.push(c[0], c[1], c[2]); this.m.push(mt[0], mt[1], mt[2]); }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(o + k); g.dispose(); return this;
  }
  build() { const g = new THREE.BufferGeometry(), F = (a, s) => new THREE.BufferAttribute(new Float32Array(a), s); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.u, 2)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('mt', F(this.m, 3)); g.setIndex(this.i); return g; }
  get empty() { return !this.i.length; }
}
const mx = (x, y, z, ry = 0, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
/** Блок зі скошеними верхніми ребрами. */
function bevel(w, h, d, b = .06) {
  const s = new THREE.Shape(); const x = w / 2 - b, y = d / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, h - b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1 }); g.rotateX(-Math.PI / 2); return g;
}
const lathe = (pts, n = 20) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n);
const cyl = (r0, r1, h, n = 14) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0);
const BR = '#d2904a', brass = [1, .28, 0], iron = [.8, .5, 0], dull = [0, .8, 0];
function tube(gb, pts, r, col, mt, n = 24) { gb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .1), n, r, 8), col, mt); }

const texCache = {}; let aniso = 6;
export function setAniso(n) { if (aniso === n) return; aniso = n; for (const t of Object.values(texCache)) { t.anisotropy = n; if (t.image?.width) t.needsUpdate = true; } }
export function loadTex(base, name, srgb) { const k = name; if (texCache[k]) return texCache[k]; const E = globalThis.__GUTA_EMBED; const t = new THREE.TextureLoader().load(E ? E.tex[name] : `${base}tex/${name}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return texCache[k] = t; }
/** Текстури всіх арен — у фоні, щоб перший матч не починався на чорній підлозі. */
export function preload(b) { return ['floor_works', 'brick', 'wood', 'metal', 'stone', 'floor_garden', 'leaves', 'floor_roof'].flatMap(n => Object.values(pair(b, n))); }
const pair = (b, n) => ({ map: loadTex(b, n, true), nmap: loadTex(b, n + '_n') });

export class Arena3D {
  constructor(map, base, q) {
    this.map = map; this.g = new THREE.Group(); this.T = THEMES[map.theme]; this.mats = []; this.geos = []; this.dev = new Map(); this.anim = []; this.q = q; const T = this.T, R = this.R = rng(map.w * 7 + map.obs.length);
    this.paint = this.keep(paintMat()); this.paint2 = this.keep(paintMat({ side: THREE.DoubleSide }));
    this.floor(base); this.walls(base); this.devices(); this.outside(base); this.lampModels();
  }
  keep(m) { this.mats.push(m); return m; }
  mesh(g, m, par = this.g) { const k = new THREE.Mesh(g, m); this.geos.push(g); par.add(k); return k; }
  static theme(T) { const c = (u, h, k = 1) => U[u].value.set(h).multiplyScalar(k); c('uTop', T.top); c('uAmb', T.amb); c('uAmbD', T.ambD); c('uE0', T.e[0]); c('uE1', T.e[1]); c('uE2', T.e[2]); c('uKeyC', T.key[0], T.key[1]); U.uKey.value.set(...T.keyD).normalize(); c('uFog', T.fog); U.uExp.value = T.exp; U.uGrade.value.set(...T.grade); }
  apply() { Arena3D.theme(this.T); U.uFogR.value.set(this.map.w / 2 + 2.5, this.map.h / 2 + 2.5, .1, 0); }

  /* ---------- Підлога з інкрустацією та затіненням біля стін ---------- */
  floor(base) {
    const m = this.map, M = 5, W = m.w + 2 * M, H = m.h + 2 * M, tw = 1024, th = Math.round(tw * H / W), c = document.createElement('canvas'); c.width = tw; c.height = th; const x = c.getContext('2d'), k = tw / W, T = this.T;
    x.fillStyle = '#000'; x.fillRect(0, 0, tw, th); x.setTransform(k, 0, 0, k, tw / 2, th / 2); this.inlay(x, T); x.setTransform(1, 0, 0, 1, 0, 0); const id = x.getImageData(0, 0, tw, th).data, out = new Uint8Array(tw * th * 4), S = 8, aw = Math.ceil(tw / S) + 1, ah = Math.ceil(th / S) + 1, ao = new Float32Array(aw * ah);
    const solid = m.obs.filter(o => o.kind === 'wall' || o.kind === 'glass'); for (let j = 0; j < ah; j++) for (let i = 0; i < aw; i++) { const px = i * S / k - W / 2, py = j * S / k - H / 2; let d = 9; for (const o of solid) { const dx = Math.max(o.box[0] - px, 0, px - o.box[2]), dy = Math.max(o.box[1] - py, 0, py - o.box[3]); d = Math.min(d, Math.hypot(dx, dy)); } ao[j * aw + i] = .5 + .5 * clamp(d / 1.15, 0, 1) ** .7; }
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) { const a = i / S, b = j / S, u = a | 0, v = b | 0, fx = a - u, fy = b - v, z = v * aw + u; const A = (ao[z] * (1 - fx) + ao[z + 1] * fx) * (1 - fy) + (ao[z + aw] * (1 - fx) + ao[z + aw + 1] * fx) * fy, o = (j * tw + i) * 4; out[o] = id[o]; out[o + 1] = id[o + 1]; out[o + 2] = id[o + 2]; out[o + 3] = A * 255; }
    const t = new THREE.DataTexture(out, tw, th); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.decal = t;
    const g = new THREE.PlaneGeometry(W + 26, H + 26).rotateX(-Math.PI / 2), n = g.attributes.position.count, cl = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); for (let i = 0; i < n; i++) g.attributes.uv.setXY(i, g.attributes.position.getX(i), g.attributes.position.getZ(i));
    this.mesh(g, this.keep(worldMat({ ...pair(base, T.floor), decal: t, scale: T.fs, floor: true, bump: .9 })));
  }
  inlay(x, T) {
    const m = this.map, ink = T.ink, W = m.w / 2, H = m.h / 2; x.lineCap = 'butt'; const ring = (a, b, r, w, c = ink) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); };
    x.strokeStyle = ink; x.lineWidth = .1; x.strokeRect(-W + .7, -H + .7, m.w - 1.4, m.h - 1.4); x.lineWidth = .04; x.strokeRect(-W + .95, -H + .95, m.w - 1.9, m.h - 1.9);
    // Центральна зоря-компас
    const cx = 0, cy = m.id === 'garden' ? 8.2 : m.emitters?.[0]?.turret ? m.emitters[0].y : 2.6, R0 = m.id === 'garden' ? 2.4 : 3.6; if (m.star !== false) { ring(cx, cy, R0, .1); ring(cx, cy, R0 * .9, .04); for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832, r = i % 6 ? .95 : .82; x.lineWidth = .04; x.beginPath(); x.moveTo(cx + Math.cos(a) * R0 * r, cy + Math.sin(a) * R0 * r); x.lineTo(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0); x.stroke(); } for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, l = R0 * (i % 4 === 0 ? .8 : i % 2 === 0 ? .56 : .34), b = .13; for (const s of [-1, 1]) { x.fillStyle = s > 0 ? ink : '#7a4a28'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a + s * b) * l * .42, cy + Math.sin(a + s * b) * l * .42); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.fill(); } } }
    for (const c of m.liveCrucs || m.crucs || []) { if (c.team == null) { ring(c.x, c.y, c.r + 1, .1); continue; } const cc = c.team ? '#5f93ff' : '#ffab3a'; ring(c.x, c.y, c.r + 1.5, .16, cc); ring(c.x, c.y, c.r + 1.1, .05, cc); x.save(); x.translate(c.x, c.y); for (let i = 0; i < 24; i++) { x.rotate(6.2832 / 24); x.fillStyle = cc; x.beginPath(); if (c.team) { x.moveTo(c.r + 1.75, 0); x.lineTo(c.r + 1.92, .1); x.lineTo(c.r + 2.09, 0); x.lineTo(c.r + 1.92, -.1); } else x.arc(c.r + 1.92, 0, .09, 0, 7); x.fill(); } x.restore(); }
    for (const l of m.lamps || []) if (l.move) { x.strokeStyle = '#8d8378'; x.lineWidth = .07; x.setLineDash([.3, .22]); x.beginPath(); x.moveTo(l.x - l.move.ax, l.y - l.move.ay); x.lineTo(l.x + l.move.ax, l.y + l.move.ay); x.stroke(); x.setLineDash([]); }
  }
  /* ---------- Стіни ---------- */
  walls(base) {
    const T = this.T, by = {}, G = k => by[k] = by[k] || new GB(), P = this.P = new GB(), R = this.R, m = this.map; this.glassObjs = [];
    const tint = (a = .12) => { const t = 1 - a + R() * a * 2; return () => [t, t, t]; };
    for (const o of m.obs) {
      const r = -(o.rot || 0);
      if (o.kind === 'wall') {
        const v = o.v; if (v === 'edge') continue;
        if (v === 'brick' || v === 'stone' || v === 'iron') { const h = o.tall || 1.55, tx = v === 'iron' ? 'metal' : v; G(tx).add(bevel(o.w, h, o.h, .05), tint(), 0, mx(o.x, 0, o.y, r), v === 'stone' ? .42 : .55); P.add(bevel(o.w + .22, .2, o.h + .22, .07), v === 'iron' ? '#8f6a44' : T.cap, dull, mx(o.x, h, o.y, r)); if (v !== 'iron') { P.add(bevel(o.w + .18, .26, o.h + .18, .06), v === 'stone' ? '#7a819a' : '#54352b', dull, mx(o.x, 0, o.y, r)); if (m.theme === 'roof') { P.add(bevel(o.w + .12, .14, o.h + .12, .07), '#eef3ff', [0, .9, 0], mx(o.x, h + .19, o.y, r)); } else for (const s of [-1, 1]) { const L = Math.max(o.w, o.h) / 2 - .25, hz = o.w > o.h; P.add(cyl(.09, .09, h + .1, 10), BR, brass, mx(o.x + (hz ? s * L : o.w / 2 + .1), 0, o.y + (hz ? o.h / 2 + .1 : s * L))); P.add(new THREE.SphereGeometry(.13, 10, 8), BR, brass, mx(o.x + (hz ? s * L : o.w / 2 + .1), h + .3, o.y + (hz ? o.h / 2 + .1 : s * L))); } } }
        else if (v === 'crate') { const h = o.w * .78; G('wood').add(bevel(o.w, h, o.h, .04), tint(), 0, mx(o.x, 0, o.y, r), .5); for (const s of [-1, 1]) { P.add(bevel(.16, h + .06, o.h + .08, .03), '#7a4d2b', dull, mx(o.x + Math.cos(-r) * s * (o.w / 2 - .12), 0, o.y + Math.sin(-r) * s * (o.w / 2 - .12), r)); } this.bottles(P, o.x, h, o.y, o.w * .34, 5); }
        else if (v === 'hedge') { const h = 1.35, g = bevel(o.w * .96, h, o.h * .94, .24), pa = g.attributes.position; void pa; G('leaves').add(g, (x, y) => { const k = .55 + .6 * clamp(y / 1.3, 0, 1); return [k, k, k]; }, 0, mx(o.x, .22, o.y, r), .62); P.add(bevel(o.w + .16, .42, o.h + .16, .07), '#d9dccb', dull, mx(o.x, 0, o.y, r)); for (let i = 0; i < o.w * o.h * 1.5; i++) { const fx = o.x + (R() - .5) * o.w * .9, fy = o.y + (R() - .5) * o.h * .9; this.flower(P, fx, 1.5 + R() * .12, fy, R() < .5 ? '#ffd9e4' : '#fff2b8'); } }
        else if (v === 'pillar') { const h = 2.7, c = m.theme === 'roof' ? '#a9b0c8' : '#a5674a'; P.add(lathe([[o.r * 1.12, 0], [o.r * 1.12, .22], [o.r * .94, .34], [o.r * .8, .5], [o.r * .76, h - .5], [o.r * .9, h - .3], [o.r * 1.08, h - .22], [o.r * 1.08, h], [0, h]], 22), c, dull, mx(o.x, 0, o.y)); for (const y of [.62, h - .62]) P.add(new THREE.TorusGeometry(o.r * .8, .07, 8, 24).rotateX(Math.PI / 2), BR, brass, mx(o.x, y, o.y)); P.add(lathe([[0, 0], [.34, .02], [.4, .16], [.26, .4], [0, .52]], 14), m.theme === 'roof' ? '#eef3ff' : BR, m.theme === 'roof' ? dull : brass, mx(o.x, h, o.y)); }
        else if (v === 'planter') { P.add(lathe([[0, .04], [o.r * .72, 0], [o.r * .8, .1], [o.r, .74], [o.r * 1.1, .8], [o.r * 1.1, .95], [o.r * .92, .95], [o.r * .86, .8], [0, .8]], 22), '#c56f45', dull, mx(o.x, 0, o.y)); this.palm(P, o.x, .8, o.y, o.r * 1.5); }
        else P.add(bevel(o.w || 1, 1.5, o.h || 1), T.cap, dull, mx(o.x, 0, o.y, r));
      } else if (o.kind === 'glass' && !o.dyn) this.glassBlock(P, o); else if (o.kind === 'filter') this.stained(P, o);
    }
    for (const k in by) this.mesh(by[k].build(), this.keep(worldMat({ ...pair(base, k), scale: 1, bump: 1.1, metal: k === 'metal' ? .7 : 0 })));
  }
  flower(P, x, y, z, c) { P.add(new THREE.IcosahedronGeometry(.075, 0), c, [0, .8, .02], mx(x, y, z)); }
  palm(P, x, y, z, s) { const R = this.R; for (let i = 0; i < 13; i++) { const a = i * 2.4 + R(), L = s * (.75 + R() * .5), g = new THREE.PlaneGeometry(.34 * s, L, 2, 6), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const u = p.getX(k), v = (p.getY(k) / L + .5), w = Math.max(0, Math.sin(Math.min(1, v * 1.05) * Math.PI)) ** .7; const e = i < 5 ? .5 : 1; p.setXYZ(k, u * w, Math.sin(v * 2.1) * L * (1.25 - e * .55) + Math.abs(u) * -.5, v * L * e); } g.computeVertexNormals(); const t = R(); P.add(g, (X, Y) => { const q = .5 + .5 * clamp((Y - y) / s, 0, 1); return [(.10 + .16 * t) * q, (.32 + .2 * t) * q, (.10 + .02 * t) * q]; }, [0, .5, 0], mx(x, y, z, a)); } }
  bottles(P, x, y, z, s, n) { const cs = ['#3fa06a', '#c98a2e', '#3f74c9', '#b8413a', '#bfe0d6']; for (let i = 0; i < n; i++) { const a = i / n * 6.28 + this.R(), r = i ? s : 0, h = .35 + this.R() * .3, w = .1 + this.R() * .06; P.add(lathe([[0, 0], [w, 0], [w, h * .6], [w * .4, h * .8], [w * .38, h], [0, h]], 9), cs[this.R() * 5 | 0], [.25, .08, .05], mx(x + Math.cos(a) * r, y + .02, z + Math.sin(a) * r)); } }
  glassBlock(P, o) {
    const sh = new THREE.Shape(o.pts.map(p => new THREE.Vector2(p[0], -p[1]))), h = o.prism ? 1.9 : 1.5, water = o.v === 'water'; const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, .16, 0);
    const mt = this.keep(clearGlass(water ? '#3fb6c4' : o.prism ? '#ffffff' : '#bfe9dd', { a: water ? .5 : o.prism ? .12 : .26, prism: o.prism })); const k = this.mesh(g, mt); k.renderOrder = 3; const base = new THREE.ExtrudeGeometry(sh, { depth: .16, bevelEnabled: true, bevelSize: .1, bevelThickness: .04, bevelSegments: 1 }).rotateX(-Math.PI / 2); P.add(base, water ? BR : '#5d5148', water ? brass : dull);
    const top = new THREE.BufferGeometry(); void top; const n = o.pts.length; if (n < 12) for (let i = 0; i < n; i++) { const a = o.pts[i], b = o.pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), an = Math.atan2(b[1] - a[1], b[0] - a[0]); if (water) P.add(cyl(.055, .055, h + .2, 8), BR, brass, mx(a[0], 0, a[1])); P.add(bevel(L, .07, .07, .02), water ? BR : '#dff5ee', water ? brass : [.1, .05, .12], mx((a[0] + b[0]) / 2, h + .14, (a[1] + b[1]) / 2, -an)); }
    if (water) for (let i = 0; i < 3; i++) { const f = new THREE.Group(), c = ['#ff8a3a', '#ffd34d', '#ff5a5a'][i], gb = new GB(); gb.add(new THREE.SphereGeometry(.2, 10, 8).scale(1.5, .8, .5), c, [0, .3, .15]); gb.add(new THREE.ConeGeometry(.16, .26, 6).rotateZ(-Math.PI / 2).scale(1, 1, .3), c, [0, .4, .1], mx(-.36, 0, 0)); this.mesh(gb.build(), this.paint2, f); this.g.add(f); const cx = (o.box[0] + o.box[2]) / 2, cz = (o.box[1] + o.box[3]) / 2, rr = (o.box[2] - o.box[0]) * .28; this.anim.push(t => { const a = t * (.5 + i * .13) + i * 2.1; f.position.set(cx + Math.cos(a) * rr, .7 + Math.sin(a * 1.7) * .3 + i * .12, cz + Math.sin(a) * rr); f.rotation.y = -a - Math.PI / 2 + Math.sin(t * 7 + i) * .15; }); }
  }
  stained(P, o) {
    const [a, b] = o.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), an = -Math.atan2(b[1] - a[1], b[0] - a[0]), h = 1.75, c = { 1: '#ff2a18', 2: '#22c23a', 4: '#2458ff' }[o.color], k = this.mesh(new THREE.BoxGeometry(L, h, .07).translate(0, h / 2 + .12, 0), this.keep(clearGlass(c, { a: .5 }))); k.position.set(o.x, 0, o.y); k.rotation.y = an; k.renderOrder = 3; const M = (x, y, w, H, d = .1) => P.add(bevel(w, H, d, .02), '#4a4038', iron, new THREE.Matrix4().makeRotationY(an).setPosition(o.x, 0, o.y).multiply(new THREE.Matrix4().makeTranslation(x, y, 0)));
    M(0, 0, L, .14, .2); M(0, h + .1, L, .1, .16); const n = Math.max(2, Math.round(L / .8)); for (let i = 0; i <= n; i++) M(-L / 2 + L * i / n, 0, i % n ? .05 : .13, h + .16, i % n ? .09 : .17); M(0, h * .5, L, .05, .09);
    // Форма дублює колір: ▲ червоний, ■ зелений, ● синій
    const s = o.color === 1 ? new THREE.CircleGeometry(.24, 3).rotateZ(Math.PI / 2) : o.color === 2 ? new THREE.CircleGeometry(.25, 4).rotateZ(Math.PI / 4) : new THREE.CircleGeometry(.22, 20); s.rotateX(-Math.PI / 2); for (const t of [0]) { void t; const sg = this.mesh(new GB().add(s, c, [0, .5, .5]).build(), this.paint2); sg.position.set(o.x, h + .24, o.y); }
  }
  /* ---------- Пристрої ---------- */
  devices() {
    const m = this.map, P = this.P;
    for (const d of Object.values(m.mirrors || {})) {
      P.add(lathe([[0, 0], [.62, 0], [.62, .1], [.46, .18], [.2, .26], [.13, .34], [.13, .5], [0, .5]], 22), BR, brass, mx(d.x, 0, d.y)); const G = new THREE.Group(), gb = new GB(), L = d.len, h = 1.55, y0 = .42; gb.add(bevel(.05, h, L * .97, .012), '#e6edf6', [1, .02, 0], mx(0, y0, 0)); for (const s of [-1, 1]) { gb.add(bevel(.17, h + .24, .11, .035), BR, brass, mx(0, y0 - .1, s * L / 2)); gb.add(new THREE.SphereGeometry(.12, 10, 8), BR, brass, mx(0, y0 + h + .2, s * L / 2)); } gb.add(bevel(.15, .1, L, .03), BR, brass, mx(0, y0 + h, 0)); gb.add(bevel(.15, .1, L, .03), BR, brass, mx(0, y0 - .08, 0)); gb.add(new THREE.TorusGeometry(.2, .045, 6, 18), BR, brass, mx(0, y0 + h + .34, 0, Math.PI / 2)); this.mesh(gb.build(), this.paint, G); G.position.set(d.x, 0, d.y); this.g.add(G); this.dev.set(d, G);
    }
    for (const e of m.emitters || []) {
      const G = new THREE.Group(), gb = new GB(); if (e.turret) { P.add(lathe([[0, 0], [1.15, 0], [1.15, .16], [.9, .3], [.62, .44], [.5, .56], [0, .56]], 28), '#8a7ab0', [.5, .4, 0], mx(e.x, 0, e.y)); P.add(new THREE.TorusGeometry(1.05, .07, 8, 32).rotateX(Math.PI / 2), BR, brass, mx(e.x, .2, e.y)); gb.add(cyl(.34, .42, 1.7, 20).rotateZ(-Math.PI / 2), '#c9803c', brass, mx(-.7, 1.1, 0)); gb.add(cyl(.5, .5, .2, 20).rotateZ(-Math.PI / 2), BR, brass, mx(.9, 1.1, 0)); gb.add(cyl(.4, .4, .08, 20).rotateZ(-Math.PI / 2), BR, brass, mx(.1, 1.1, 0)); gb.add(cyl(.38, .38, .03, 20).rotateZ(-Math.PI / 2), '#fff4da', [0, .3, 1.4], mx(1.1, 1.1, 0)); for (const s of [-1, 1]) gb.add(bevel(.3, .8, .12, .04), BR, brass, mx(0, .5, s * .48)); gb.add(cyl(.12, .16, .5, 12).rotateZ(-Math.PI / 2), '#3a2c44', [.4, .4, 0], mx(-1.2, 1.1, 0)); }
      else { const col = e.mask === 7 ? '#fff4da' : e.mask === 1 ? '#ff4a30' : e.mask === 2 ? '#4aff62' : e.mask === 4 ? '#4a7aff' : '#fff4da'; gb.add(bevel(1.5, 1.5, 1.7, .12), '#8f5e34', [.9, .4, 0], mx(-1.05, .1, 0)); gb.add(cyl(.44, .52, .6, 20).rotateZ(-Math.PI / 2), BR, brass, mx(-.42, 1, 0)); gb.add(cyl(.4, .4, .04, 20).rotateZ(-Math.PI / 2), col, [0, .3, 1.5], mx(.17, 1, 0)); gb.add(new THREE.TorusGeometry(.5, .07, 8, 24).rotateY(Math.PI / 2), BR, brass, mx(.14, 1, 0)); gb.add(cyl(.5, .3, 2.6, 18), '#b07038', brass, mx(-1.05, 1.5, 0)); gb.add(new THREE.TorusGeometry(.36, .06, 8, 22).rotateX(Math.PI / 2), BR, brass, mx(-1.05, 3.1, 0)); }
      this.mesh(gb.build(), this.paint, G); G.position.set(e.x, 0, e.y); G.rotation.y = -e.ang; this.g.add(G); this.dev.set(e, G);
    }
    this.cr = []; for (const c of m.liveCrucs || m.crucs || []) {
      const cc = c.team == null ? '#e8e0d0' : TEAM[c.team].css; P.add(lathe([[0, 0], [c.r * 1.02, 0], [c.r * 1.05, .14], [c.r * .8, .3], [c.r * .74, .46], [c.r * .96, .8], [c.r * 1.0, 1.3], [c.r * 1.08, 1.36], [c.r * 1.08, 1.5], [c.r * .9, 1.5], [c.r * .86, 1.3], [c.r * .8, .7], [0, .6]], 30), '#a8622f', [1, .34, 0], mx(c.x, 0, c.y)); P.add(new THREE.TorusGeometry(c.r * 1.0, .09, 10, 34).rotateX(Math.PI / 2), cc, [.2, .3, .12], mx(c.x, 1.02, c.y)); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .5; P.add(new THREE.SphereGeometry(.13, 10, 8), c.team ? cc : cc, [.2, .25, .25], mx(c.x + Math.cos(a) * c.r * 1.02, .62, c.y + Math.sin(a) * c.r * 1.02, a, 0, 0, c.team ? [1, 1, 1] : 1)); }
      const g = new THREE.CircleGeometry(c.r * .86, 30).rotateX(-Math.PI / 2), gb = new GB().add(g, c.team == null ? '#e8c890' : c.team ? '#4f8dff' : '#ff9a2a', [0, .2, c.team == null ? .5 : 1]).build(), mm = this.keep(paintMat()); const k = this.mesh(gb, mm); k.position.set(c.x, .72, c.y); this.cr.push({ k, m: mm, c }); if (c.need) { const nm = { 1: '#ff3a20', 2: '#2ad04a', 4: '#3a6cff', 7: '#fff4da' }[c.need] || '#fff'; const s = c.need === 1 ? 3 : c.need === 2 ? 4 : 22; P.add(new THREE.TorusGeometry(c.r * 1.3, .07, 6, s).rotateX(Math.PI / 2), nm, [0, .4, .8], mx(c.x, .06, c.y, c.need === 2 ? Math.PI / 4 : Math.PI / 6)); }
    }
    for (const l of m.links || []) this.fiber(P, l, 0);
    this.mesh(P.build(), this.paint2);
  }
  fiber(P, l) { const { a, b } = l, mx1 = (a.x + b.x) / 2, S = Math.sign(a.y || -1), pts = l.pts || [[a.x, .25, a.y], [a.x, .3, a.y + S * .9], [mx1, .34, a.y + S * 1.35], [b.x, .3, a.y + S * .9], [b.x, .28, (a.y + b.y) / 2], [b.x, .4, b.y]]; const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .3), 70, .13, 10); this.mesh(new GB().add(g, '#bfeaff', [0, .05, .22]).build(), this.paint2); for (const [p, t] of [[a, 0], [b, 1]]) { P.add(new THREE.TorusGeometry(.62, .1, 10, 26).rotateX(Math.PI / 2), t ? '#8ad0ff' : BR, t ? [.2, .2, .5] : brass, mx(p.x, .1, p.y)); P.add(new THREE.TorusGeometry(.5, .07, 8, 24), BR, brass, mx(p.x, 1, p.y, t ? 0 : .6)); P.add(cyl(.07, .1, .55, 8), BR, brass, mx(p.x, 0, p.y)); } }
  /* ---------- Ліхтарі на скляних кульках ---------- */
  lampModels() { this.lm = new Map(); this.lampM = this.keep(clearGlass('#ffe2b4', { a: .34 })); }
  lampGroup(L) {
    const G = new THREE.Group(), gb = new GB(), r = L.r; gb.add(new THREE.SphereGeometry(r * .5, 18, 14), '#' + new THREE.Color(...L.color).getHexString(), [0, .4, 1.5], mx(0, 0, 0)); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; gb.add(new THREE.TorusGeometry(r * .66, .028, 6, 14, Math.PI), BR, brass, mx(0, 0, 0, a, 0, -Math.PI / 2)); } gb.add(cyl(r * .3, r * .22, .12, 14), BR, brass, mx(0, r * .62, 0)); gb.add(cyl(r * .18, r * .26, .12, 14), BR, brass, mx(0, -r * .74, 0));
    if (!L.flare) { gb.add(cyl(.02, .02, .5, 6), '#d8b27a', brass, mx(0, r * .7, 0)); const b = new THREE.Mesh(new THREE.SphereGeometry(r * .95, 22, 16).scale(1, 1.12, 1), this.lampM); this.geos.push(b.geometry); b.position.y = r * .7 + .5 + r; b.renderOrder = 4; G.add(b); } this.mesh(gb.build(), this.paint, G); this.g.add(G); return G;
  }
  /* ---------- Світ за межами арени ---------- */
  outside(base) {
    const m = this.map, W = m.w / 2, H = m.h / 2, T = this.T, P = new GB(), R = this.R, B = new GB(), th = m.theme, tex = th === 'garden' ? 'stone' : T.wall;
    const wall = (x, z, w, d, h) => { B.add(bevel(w, h, d, .05), () => { return th === 'garden' ? [1.25, 1.2, 1.05] : [1, 1, 1]; }, 0, mx(x, 0, z), tex === 'stone' ? .4 : .5); P.add(bevel(w + .2, .18, d + .2, .06), T.cap, dull, mx(x, h, z)); if (th === 'roof') P.add(bevel(w + .1, .16, d + .1, .07), '#eef3ff', [0, .9, 0], mx(x, h + .17, z)); };
    wall(0, -H - .55, m.w + 2.2, 1.1, 1.7); wall(0, H + .5, m.w + 2.2, 1, .55); wall(-W - .55, 0, 1.1, m.h, 1.25); wall(W + .55, 0, 1.1, m.h, 1.25);
    if (th === 'works') {
      // Північна стіна з печами й полиці з пляшками
      B.add(bevel(m.w + 14, 6.5, 1.2, .05), () => [.62, .55, .55], 0, mx(0, 0, -H - 4.6), .4); for (let i = -3; i <= 3; i++) { const x = i * 6.2; if (i === 0) continue; const s = new THREE.Shape(); s.moveTo(-1.3, 0); s.lineTo(-1.3, 1.7); s.absarc(0, 1.7, 1.3, Math.PI, 0, true); s.lineTo(1.3, 0); P.add(new THREE.ShapeGeometry(s, 12), i % 2 ? '#ff7a2a' : '#ffb84a', [0, .9, .9], mx(x, .7, -H - 3.96)); P.add(new THREE.TorusGeometry(1.42, .17, 8, 20, Math.PI), '#6b4033', dull, mx(x, 2.4, -H - 3.95)); for (const k of [-1, 1]) P.add(bevel(.34, 2.4, .3, .04), '#6b4033', dull, mx(x + k * 1.42, 0, -H - 3.95)); for (let b = -2; b <= 2; b++) P.add(cyl(.05, .05, 2.8, 6), '#2a1a18', iron, mx(x + b * .5, .7, -H - 3.88)); }
      for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 12.4 + (i < 2 ? 0 : 0); P.add(bevel(4.4, .1, .8, .03), '#7a4d2b', dull, mx(x, 1.95, -H - 1.6)); P.add(bevel(4.4, .1, .8, .03), '#7a4d2b', dull, mx(x, 3, -H - 1.75)); for (let k = 0; k < 9; k++) for (const y of [2.05, 3.1]) this.bottles(P, x - 2 + k * .5, y, -H - 1.65, 0, 1); }
      tube(P, [[-W - 6, 5.4, -H - 3.4], [-6, 5.4, -H - 3.4], [-5, 5.6, -H - 3.2], [5, 5.6, -H - 3.2], [6, 5.2, -H - 3.4], [W + 6, 5.2, -H - 3.4]], .24, '#b56c36', brass, 40); tube(P, [[-W - 2.6, .4, -H], [-W - 2.6, .5, -4], [-W - 2.2, .5, 2], [-W - 2.7, .5, 8], [-W - 2.6, .4, H + 2]], .3, '#4f9184', [.6, .5, 0], 40); tube(P, [[W + 2.6, .4, -H], [W + 2.6, .5, -4], [W + 2.2, .5, 2], [W + 2.7, .5, 8], [W + 2.6, .4, H + 2]], .3, '#4f9184', [.6, .5, 0], 40);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -H + 3 + i * 6.4 + R(); P.add(lathe([[0, 0], [1.1, 0], [1.25, .3], [1.25, 2], [1, 2.5], [.4, 2.7], [.36, 3.1], [0, 3.1]], 20), i % 2 ? '#8c5a34' : '#5b8f80', [.8, .45, 0], mx(s * (W + 5), 0, z)); P.add(new THREE.TorusGeometry(1.27, .07, 6, 24).rotateX(Math.PI / 2), BR, brass, mx(s * (W + 5), 1.2, z)); }
      for (let i = 0; i < 6; i++) { const x = -W + 4 + i * 6.6; this.bottles(P, x, .7, H + .5, .3, 3); }
    } else if (th === 'garden') {
      const wf = '#eef2e8', I = [.1, .4, 0]; for (let i = -4; i <= 4; i++) { const x = i * 5.4; tube(P, [[x, 0, -H - 3.2], [x, 3.6, -H - 3], [x, 6, -H - 1.4], [x, 7.2, -H + 1.2]], .11, wf, I, 16); } for (const [y, z] of [[1.9, -H - 3.15], [3.6, -H - 3], [5.4, -H - 2]]) P.add(bevel(m.w + 8, .1, .1, .02), wf, I, mx(0, y, z)); P.add(new THREE.PlaneGeometry(m.w + 10, 8), '#cfe9e4', [.0, .1, .35], mx(0, 3.6, -H - 3.6));
      for (let i = 0; i < 26; i++) { const x = -W - 1 + i * (m.w + 2) / 25; this.palm(P, x + R(), .2, -H - 1.9 - R() * .8, 1.3 + R() * 1.1); } for (const s of [-1, 1]) for (let i = 0; i < 9; i++) this.palm(P, s * (W + 2.2 + R() * 1.4), .1, -H + 1 + i * 3.1, 1.2 + R()); for (let i = 0; i < 14; i++) this.palm(P, -W + 1 + i * 3.1 + R(), .0, H + 1.9, .8 + R() * .5);
      for (let i = 0; i < 8; i++) P.add(lathe([[0, .04], [.4, 0], [.56, .5], [.62, .56], [.62, .68], [0, .6]], 16), '#c56f45', dull, mx(-W + 2 + i * 5.4, .55, H + .5));
    } else {
      const dome = new THREE.SphereGeometry(5.2, 34, 16, 0, Math.PI * 2, 0, Math.PI / 2); P.add(dome, '#7f8fc0', [.55, .42, 0], mx(0, 2.6, -H - 7)); P.add(cyl(5.3, 5.3, 2.6, 34), '#59608a', dull, mx(0, 0, -H - 7)); P.add(new THREE.TorusGeometry(5.26, .16, 8, 44).rotateX(Math.PI / 2), BR, brass, mx(0, 2.62, -H - 7)); P.add(new THREE.SphereGeometry(5.27, 6, 16, Math.PI * .44, Math.PI * .12, 0, Math.PI / 2), '#ffdf9a', [0, .6, .55], mx(0, 2.6, -H - 7));
      for (let i = 0; i < 44; i++) { const a = R(), side = i % 4, w = 2 + R() * 2.4, h = 1 + R() * 3.4 - 3; let x, z; if (side < 2) { x = (R() - .5) * (m.w + 24); z = -H - 5 - R() * 9; if (Math.abs(x) < 7.5) x += Math.sign(x || 1) * 8; } else if (side === 2) { x = -W - 4.5 - R() * 7; z = (R() - .5) * m.h; } else { x = W + 4.5 + R() * 7; z = (R() - .5) * m.h; } const hh = Math.max(.4, h + 3); P.add(bevel(w, hh, w, .05), a < .5 ? '#4b4a72' : '#5a4a68', dull, mx(x, 0, z)); P.add(new THREE.ConeGeometry(w * .82, 1.3, 4).rotateY(Math.PI / 4).translate(0, .65, 0), '#dfe7fa', [0, .9, 0], mx(x, hh, z)); for (let k = 0; k < 2; k++) if (R() < .7) P.add(new THREE.PlaneGeometry(.34, .5), '#ffc56a', [0, .8, .9], mx(x + (k - .5) * w * .45, hh * .55, z + w / 2 + .03)); }
      for (const s of [-1, 1]) for (const z of [-H + 2, 0, H - 2]) { P.add(lathe([[0, 0], [.5, 0], [.5, .2], [.2, .4], [.2, 1.6], [.5, 1.8], [0, 2.4]], 12), '#8f97b8', dull, mx(s * (W + .55), 1.3, z)); }
    }
    this.mesh(B.build(), this.keep(worldMat({ ...pair(base, tex), bump: 1 }))); this.mesh(P.build(), this.paint2);
    // Пилок / іскри / сніг
    this.motes = Array.from({ length: 46 }, () => ({ x: (R() - .5) * m.w, y: R() * 5, z: (R() - .5) * m.h, a: R() * 6.28, s: R() }));
  }
  /** Стан пристроїв з симуляції. */
  sync(sim, t, dt, sp, lvl) {
    for (const [d, G] of this.dev) G.rotation.y = -d.ang; for (const f of this.anim) f(t);
    for (const L of sim.lamps) { if (L.hide) continue; let G = this.lm.get(L); if (!G) this.lm.set(L, G = this.lampGroup(L)); G.position.set(L.x, (L.flare ? 1.3 : 2.5) + Math.sin(t * 1.1 + L.x) * .1, L.y); G.rotation.y = t * .3; if (sp) sp.put(L.x, G.position.y, L.y, L.r * (L.flare ? 3 : 3.2), L.color, .34 * L.I); } for (const [L, G] of this.lm) if (!sim.lamps.includes(L)) { this.g.remove(G); this.lm.delete(L); }
    for (const c of this.cr) { const l = lvl ? lvl(c.c) : 0; c.k.position.y += (.62 + l * .78 - c.k.position.y) * Math.min(1, dt * 4); c.m.uniforms.uGlow.value = .16 + l * .35 + (c.c.got > 0 ? .4 + .12 * Math.sin(t * 6) : 0); if (sp && c.c.got > 0 && Math.random() < dt * 14) sp.spawn({ x: c.c.x + (Math.random() - .5) * 1.4, y: 1.4, z: c.c.y + (Math.random() - .5) * 1.4, vx: 0, vy: 1.4 + Math.random(), vz: 0, g: -.4, s: .07, l: 1.1, col: c.c.team == null ? LIGHT[7] : TEAM[c.c.team].lin, I: 1.8 }); }
    if (sp && this.q.motes) { const th = this.map.theme, col = th === 'works' ? [1, .5, .15] : th === 'garden' ? [1, .95, .6] : [.8, .88, 1]; for (const p of this.motes) { p.a += dt * .5; p.x += Math.cos(p.a) * dt * .3; p.y += dt * (th === 'roof' ? -.55 - p.s * .4 : th === 'works' ? .5 : Math.sin(p.a * 2) * .1); if (p.y > 5) p.y = 0; if (p.y < 0) p.y = 5; sp.put(p.x, p.y, p.z, .035 + p.s * .045, col, .5 + .3 * Math.sin(t * 2 + p.a * 3)); } }
  }
  /** Ворота Академії: кільце на підставці та райдужна плівка, крізь яку видно інший світ. */
  gates(L) {
    this.gt = L.map(g => { const G = new THREE.Group(), m = this.keep(paintMat()), f = this.keep(clearGlass('#b9a4ff', { a: .5, prism: true })), B = new GB(); B.add(cyl(1.5, 1.38, .14, 28), '#43345c', dull, new THREE.Matrix4()); B.add(new THREE.TorusGeometry(1.42, .06, 8, 30).rotateX(Math.PI / 2), BR, brass, new THREE.Matrix4().setPosition(0, .14, 0)); B.add(new THREE.TorusGeometry(1.18, .13, 10, 34).rotateX(-.62), '#8f6cff', [.2, .2, .55], new THREE.Matrix4().setPosition(0, 1.42, 0)); for (const s of [-1, 1]) B.add(cyl(.2, .13, .62, 10), BR, brass, new THREE.Matrix4().setPosition(s * .78, .1, 0)); const k = this.mesh(B.build(), m, G), film = this.mesh(new THREE.CircleGeometry(1.08, 30), f, G); film.position.y = 1.42; film.rotation.order = 'XZY'; film.rotation.x = -.62; film.renderOrder = 3; void k; G.position.set(g.x, 0, g.y); this.g.add(G); return { g, m, film, G }; });
  }
  dispose() { this.geos.forEach(g => g.dispose()); this.mats.forEach(retire); this.decal.dispose(); this.g.removeFromParent(); }
}
export { GB, mx, bevel, lathe, cyl, BR, brass, tube };
