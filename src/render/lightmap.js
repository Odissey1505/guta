/* Карта світла: вид арени згори, де для кожної точки записано освітленість.
   Лампа — протяжне джерело: малюємо кілька многокутників видимості з різних точок її диска,
   їхня сума дає справжні тінь і півтінь. Туди ж додаємо сяйво променів і пульсів. */
import * as THREE from 'three';
import { visFan } from '../core/optics.js';
import { U } from './glsl.js';
const MAXV = 30000, MAXG = 260;
export class LightMap {
  constructor(r) {
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1); this.samples = 6; this.fans = new Map();
    const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(MAXV * 3); this.cen = new Float32Array(MAXV * 3); this.col = new Float32Array(MAXV * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('cen', new THREE.BufferAttribute(this.cen, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('col', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide };
    const vs = 'uniform vec4 uLMr;'; this.m = new THREE.ShaderMaterial({ ...add, uniforms: { uLMr: U.uLMr }, vertexShader: vs + `attribute vec3 cen,col;varying vec3 vC;varying vec3 vK;varying vec2 vQ;void main(){vC=col;vK=cen;vQ=position.xy;gl_Position=vec4((position.xy-uLMr.xy)*uLMr.zw*2.-1.,0.,1.);}`, fragmentShader: `varying vec3 vC,vK;varying vec2 vQ;void main(){float k=clamp(1.-distance(vQ,vK.xy)/vK.z,0.,1.);gl_FragColor=vec4(vC*(k*k*(3.-2.*k))*1.25,1.);}` });
    const mesh = new THREE.Mesh(g, this.m); mesh.frustumCulled = false; this.scene.add(mesh);
    // Сяйво відрізків (промені, пульси, спалахи)
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); this.gs = new Float32Array(MAXG * 4); this.gc = new Float32Array(MAXG * 4); q.setAttribute('sg', new THREE.InstancedBufferAttribute(this.gs, 4).setUsage(THREE.DynamicDrawUsage)); q.setAttribute('cl', new THREE.InstancedBufferAttribute(this.gc, 4).setUsage(THREE.DynamicDrawUsage)); this.q = q; q.instanceCount = 0;
    const m2 = new THREE.ShaderMaterial({ ...add, uniforms: { uLMr: U.uLMr }, vertexShader: vs + `attribute vec4 sg,cl;varying vec4 vS,vC;varying vec2 vQ;void main(){vec2 a=sg.xy,b=sg.zw,d=b-a;float l=length(d);d=l>1e-4?d/l:vec2(1,0);vec2 n=vec2(-d.y,d.x);vec2 p=(a+b)*.5+d*position.x*(l*.5+cl.w)+n*position.y*cl.w;vS=sg;vC=cl;vQ=p;gl_Position=vec4((p-uLMr.xy)*uLMr.zw*2.-1.,0.,1.);}`, fragmentShader: `varying vec4 vS,vC;varying vec2 vQ;void main(){vec2 d=vS.zw-vS.xy,q=vQ-vS.xy;float h=clamp(dot(q,d)/max(dot(d,d),1e-5),0.,1.);float k=clamp(1.-length(q-d*h)/vC.w,0.,1.);gl_FragColor=vec4(vC.rgb*k*k*k,1.);}` });
    const gm = new THREE.Mesh(q, m2); gm.frustumCulled = false; this.scene.add(gm); this.n = 0;
  }
  setup(map, ppm) {
    const M = 5, w = map.w + M * 2, h = map.h + M * 2; U.uLMr.value.set(-w / 2, -h / 2, 1 / w, 1 / h); if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(Math.round(w * ppm), Math.round(h * ppm), { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); U.uLM.value = this.rt.texture; this.fans.clear(); this.rr = 0;
  }
  glow(x1, y1, x2, y2, r, col, k) { if (this.n >= MAXG) return; const i = this.n++ * 4, s = this.gs, c = this.gc; s[i] = x1; s[i + 1] = y1; s[i + 2] = x2; s[i + 3] = y2; c[i] = col[0] * k; c[i + 1] = col[1] * k; c[i + 2] = col[2] * k; c[i + 3] = r; }
  fan(obs, L) { const N = this.samples, out = []; for (let i = 0; i < N; i++) { const a = i / N * 6.28318 + .3, r = N === 1 ? 0 : L.r * .82; out.push([L.x + Math.cos(a) * r, L.y + Math.sin(a) * r, visFan(obs, L.x + Math.cos(a) * r, L.y + Math.sin(a) * r, L.range)]); } return { x: L.x, y: L.y, out }; }
  /** За кадр перераховуємо не більше однієї лампи, що рухається. */
  update(obs, lamps, force) {
    if (this.half && !force && (this.odd = !this.odd)) { this.n = 0; return; } // на «Низькій» світло оновлюється через кадр
    const mv = this.mv || (this.mv = []); mv.length = 0; for (const L of lamps) { const f = this.fans.get(L); if (!f || force) this.fans.set(L, this.fan(obs, L)); else if (Math.abs(f.x - L.x) + Math.abs(f.y - L.y) > .012) mv.push(L); } if (mv.length) { const L = mv[this.rr++ % mv.length]; this.fans.set(L, this.fan(obs, L)); }
    for (const k of this.fans.keys()) if (!lamps.includes(k)) this.fans.delete(k);
    // Кожна лампа має свій відрізок буфера. Переписуємо й передаємо лише те, що змінилося.
    const P = this.pos, Q = this.cen, K = this.col; let v = 0, lo = 1e9, hi = 0; for (const L of lamps) {
      const f = this.fans.get(L); if (!f) continue; const I = L.I ?? 1; if (f.at === v && f.I === I) { v += f.len; continue; } const s0 = v, c = L.color, w = I / f.out.length; for (const [cx, cy, pts] of f.out) { const n = pts.length / 2; if (v + n * 3 > MAXV) break; for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let k = 0; k < 3; k++) { const o = v++ * 3; P[o] = k === 0 ? cx : pts[(k === 1 ? i : j) * 2]; P[o + 1] = k === 0 ? cy : pts[(k === 1 ? i : j) * 2 + 1]; P[o + 2] = 0; Q[o] = cx; Q[o + 1] = cy; Q[o + 2] = L.range; K[o] = c[0] * w; K[o + 1] = c[1] * w; K[o + 2] = c[2] * w; } } }
      f.at = s0; f.len = v - s0; f.I = I; if (s0 < lo) lo = s0; if (v > hi) hi = v; }
    this.g.setDrawRange(0, v); if (hi > lo) for (const k of ['position', 'cen', 'col']) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(lo * 3, (hi - lo) * 3); a.needsUpdate = true; }
    this.q.instanceCount = this.n; this.q.attributes.sg.needsUpdate = this.q.attributes.cl.needsUpdate = true; this.n = 0;
    const r = this.r, p = r.getRenderTarget(); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(p);
  }
}
