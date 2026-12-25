// Ефекти: стрічки променів, частинки, позначки на підлозі, скляні уламки. Усе — інстансинг із пулами.
import * as THREE from 'three';
import { mat, LIB } from './glsl.js';
export const LIGHT = { 1: [1, .07, .035], 2: [.08, .95, .13], 4: [.07, .24, 1], 3: [1, .78, .06], 5: [1, .12, .85], 6: [.08, .9, 1], 7: [1, .93, .78] };
const quad = () => { const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); return q; };
class Pool {
  constructor(max, attrs, m) { this.max = max; this.n = 0; this.g = quad(); this.a = {}; for (const [k, s] of Object.entries(attrs)) { this.a[k] = new Float32Array(max * s); this.g.setAttribute(k, new THREE.InstancedBufferAttribute(this.a[k], s).setUsage(THREE.DynamicDrawUsage)); } this.sz = attrs; this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; }
  flush() { this.g.instanceCount = this.n; for (const k in this.sz) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * this.sz[k]); a.needsUpdate = true; } this.n = 0; }
}
const ADD = { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
export class Ribbons extends Pool {
  constructor(max = 420) {
    super(max, { p0: 4, p1: 4, cl: 4 }, mat({ ...ADD, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `attribute vec4 p0,p1,cl;varying vec2 q;varying vec4 vC;varying float vL,vK;void main(){vec3 a=p0.xyz,b=p1.xyz,d=b-a;float l=length(d);d=l>1e-4?d/l:vec3(1.,0.,0.);vec3 m=mix(a,b,position.x*.5+.5);vec3 v=normalize(cameraPosition-m);vec3 s=normalize(cross(d,v));float w=p0.w;m+=d*position.x*w*.5+s*position.y*w;q=vec2(position.x,position.y);vL=l;vC=cl;vK=p1.w;gl_Position=projectionMatrix*viewMatrix*vec4(m,1.);}`,
      // vK: 0 — стаціонарний промінь, 1 — пульс зі світлим кінцем, 2 — пунктир прицілу
      fragmentShader: LIB + `varying vec2 q;varying vec4 vC;varying float vL,vK;void main(){float y=min(abs(q.y),1.),x=clamp(q.x*.5+.5,0.,1.);float core=smoothstep(.22,.05,y),halo=pow(1.-y,2.6);float a;vec3 c=vC.rgb;float wh=step(2.4,c.r+c.g+c.b);if(vK<.5){float du=vn(vec3(x*vL*1.7-uT*.7,q.y*2.2,uT*.4));a=halo*(.34+.55*du*du)+core*1.5;c=mix(c,vec3(1.),core*mix(.24,.6,wh));}else if(vK<1.5){float t=pow(x,1.6);a=(halo*.8+core*2.2)*t;c=mix(c,vec3(1.),core*t*.5);}else{float s=smoothstep(.5,.4,abs(fract(x*vL*1.35-uT*1.2)-.5));a=smoothstep(1.,.25,y)*s*.75;}float A=a*vC.a;gl_FragColor=fin(c*A*(vK<1.5?mix(1.25,1.55,wh):1.),clamp(A*.62,0.,.88));}` }));
  }
  add(x1, y1, z1, x2, y2, z2, w, col, I = 1, kind = 0) { if (this.n >= this.max) return; const i = this.n++ * 4, a = this.a; a.p0[i] = x1; a.p0[i + 1] = y1; a.p0[i + 2] = z1; a.p0[i + 3] = w; a.p1[i] = x2; a.p1[i + 1] = y2; a.p1[i + 2] = z2; a.p1[i + 3] = kind; a.cl[i] = col[0]; a.cl[i + 1] = col[1]; a.cl[i + 2] = col[2]; a.cl[i + 3] = I; }
}
export class Sprites extends Pool {
  constructor(max = 700) {
    super(max, { p: 4, c: 4 }, mat({ ...ADD, vertexShader: `attribute vec4 p,c;varying vec2 q;varying vec4 vC;void main(){q=position.xy;vC=c;vec4 m=viewMatrix*vec4(p.xyz,1.);m.xy+=position.xy*p.w;gl_Position=projectionMatrix*m;}`, fragmentShader: LIB + `varying vec2 q;varying vec4 vC;void main(){float d=length(q);if(d>1.)discard;float a=pow(1.-d,2.2)+smoothstep(.3,.0,d)*.7;gl_FragColor=fin(vC.rgb*a*vC.a,1.);}` })); this.live = [];
  }
  put(x, y, z, s, col, I) { if (this.n >= this.max) return; const i = this.n++ * 4, p = this.a.p, c = this.a.c; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; c[i + 3] = I; }
  spawn(o) { if (this.live.length < this.cap) this.live.push({ g: 0, dr: 1.5, s2: 0, I: 1, t: 0, ...o }); }
  burst(n, x, y, z, col, { sp = 4, up = 1, s = .09, l = .5, g = 6, I = 1.4, dx = 0, dz = 0, cone = 1 } = {}) { n = Math.round(n * this.k); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * (.3 + Math.random()); this.spawn({ x, y, z, vx: Math.cos(a) * v * cone + dx * v, vy: Math.random() * v * up, vz: Math.sin(a) * v * cone + dz * v, s: s * (.6 + Math.random() * .8), l: l * (.5 + Math.random()), col, g, I }); } }
  step(dt) { for (let i = this.live.length - 1; i >= 0; i--) { const p = this.live[i]; p.t += dt; if (p.t >= p.l) { this.live[i] = this.live[this.live.length - 1]; this.live.pop(); continue; } p.vy -= p.g * dt; const f = Math.exp(-p.dr * dt); p.vx *= f; p.vz *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < .05) { p.y = .05; p.vy *= -.4; } const k = 1 - p.t / p.l; this.put(p.x, p.y, p.z, p.s2 ? p.s + (p.s2 - p.s) * (1 - k) : p.s * (.4 + .6 * k), p.col, p.I * k); } }
}
export class Ground extends Pool { // пласкі позначки: 0 кільце, 1 диск, 2 дуга заряду, 3 хвиля, 4 пляма-тінь, 5 циферблат, 6 стрілка
  constructor(max = 90) {
    super(max, { p: 4, c: 4, k: 4 }, mat({ side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: `attribute vec4 p,c,k;varying vec2 q;varying vec4 vC,vK;void main(){vC=c;vK=k;q=position.xy;float s=sin(k.y),o=cos(k.y);vec2 e=position.xy*vec2(p.w*(k.x>3.5&&k.x<4.5?k.w:1.),p.w*(k.x>6.5?k.w:1.));vec2 r=vec2(e.x*o-e.y*s,e.x*s+e.y*o);gl_Position=projectionMatrix*viewMatrix*vec4(p.x+r.x,p.y,p.z+r.y,1.);}`,
      fragmentShader: LIB + `varying vec2 q;varying vec4 vC,vK;void main(){float d=length(q),a=0.;float an=atan(q.y,q.x);int k=int(vK.x+.5);float w=fwidth(d);
      if(k==0){a=smoothstep(w*1.5,0.,abs(d-.86)-.055)+.16*step(d,.86);a*=.9;}else if(k==1){a=smoothstep(1.,.9,d)*(.25+.3*d);}else if(k==2){float t=fract(an/6.2832+.5);a=smoothstep(w*1.5,0.,abs(d-.9)-.06)*step(t,vK.z);}else if(k==3){a=smoothstep(.16,0.,abs(d-.82))*(1.-vK.z);}else if(k==4){a=pow(max(1.-d,0.),1.3)*1.2;}
      else if(k==5){a=smoothstep(w*1.5,0.,abs(d-.93)-.012);float n=abs(fract(an/6.2832*24.)-.5);float m=abs(fract(an/6.2832*8.)-.5);a=max(a,step(.46,n)*step(.84,d)*step(d,.93));a=max(a,step(.475,m)*step(.74,d)*step(d,.93));a=max(a,.1*step(d,.93));}
      else if(k==6){float y=abs(q.y);a=step(y,.06)*step(-.9,q.x)*step(q.x,.5);a=max(a,step(.5,q.x)*step(y,(.95-q.x)*.55));}
      else if(k==7){a=.55*step(q.x*.5+.5,vK.z)+smoothstep(.72,.95,abs(q.y));a=min(a,1.);}
      if(a<.01)discard;vec3 c=vC.rgb;gl_FragColor=fin(c,a*vC.a);}` }));
  }
  put(x, z, s, kind, rot, val, col, a, y = .03, w = 1) { if (this.n >= this.max) return; const i = this.n++ * 4, A = this.a; A.p[i] = x; A.p[i + 1] = y; A.p[i + 2] = z; A.p[i + 3] = s; A.k[i] = kind; A.k[i + 1] = rot; A.k[i + 2] = val; A.k[i + 3] = w; A.c[i] = col[0]; A.c[i + 1] = col[1]; A.c[i + 2] = col[2]; A.c[i + 3] = a; }
}
export class Shards {
  constructor(max = 150) {
    this.max = max; const g = new THREE.TetrahedronGeometry(.17); g.scale(1, 1.7, .45); const m = mat({ transparent: true, vertexShader: `varying vec3 vP,vN,vC;void main(){vec4 w=instanceMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(instanceMatrix)*normal);vC=instanceColor;gl_Position=projectionMatrix*viewMatrix*w;}`, fragmentShader: LIB + `varying vec3 vP,vN,vC;void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float f=pow(1.-abs(dot(N,V)),2.);vec3 c=vC*(uAmb+lmAt(vP.xz)*.7+.15)+env(reflect(-V,N),.05)*(.2+f*.7);gl_FragColor=fin(c,.86);}` });
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.mesh.frustumCulled = false; this.mesh.count = 0; this.live = []; this.o = new THREE.Object3D();
  }
  burst(n, x, z, col, dx = 0, dz = 0) { for (let i = 0; i < n && this.live.length < this.max; i++) { const a = Math.random() * 6.283, v = 1.5 + Math.random() * 4.5; this.live.push({ x: x + Math.cos(a) * .3, y: .4 + Math.random() * 1.2, z: z + Math.sin(a) * .3, vx: Math.cos(a) * v + dx * 3, vy: 2 + Math.random() * 5, vz: Math.sin(a) * v + dz * 3, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - .5) * 16, wy: (Math.random() - .5) * 16, s: .5 + Math.random() * 1.1, t: 0, l: 1.6 + Math.random() * 1.2, col }); } }
  step(dt) { for (let i = this.live.length - 1; i >= 0; i--) { const p = this.live[i]; p.t += dt; if (p.t > p.l) { this.live.splice(i, 1); continue; } p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; if (p.y < .08) { p.y = .08; p.vy *= -.35; p.vx *= .6; p.vz *= .6; p.wx *= .5; p.wy *= .5; } } const m = this.mesh; m.count = this.live.length; this.live.forEach((p, i) => { const k = Math.min(1, (p.l - p.t) * 3) * p.s; this.o.position.set(p.x, p.y, p.z); this.o.rotation.set(p.rx, p.ry, 0); this.o.scale.setScalar(k); this.o.updateMatrix(); m.setMatrixAt(i, this.o.matrix); m.instanceColor.setXYZ(i, ...p.col); }); m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
}
