// Постобробка: сяйво яскравих ділянок (bloom), тональна крива, віньєтка.
import * as THREE from 'three';
import { U } from './glsl.js';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    const M = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false });
    this.down = M({ t: { value: null }, p: { value: new THREE.Vector2() }, th: { value: 0 } }, 'varying vec2 v;uniform sampler2D t;uniform vec2 p;uniform float th;void main(){vec3 c=texture2D(t,v+p*vec2(-1,-1)).rgb+texture2D(t,v+p*vec2(1,-1)).rgb+texture2D(t,v+p*vec2(-1,1)).rgb+texture2D(t,v+p).rgb;c=min(c*.25,vec3(12.));if(th>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(th,th*2.2,l);}gl_FragColor=vec4(c,1.);}');
    this.up = M({ t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 1 } }, 'varying vec2 v;uniform sampler2D t;uniform vec2 p;uniform float k;void main(){vec3 c=texture2D(t,v).rgb*4.;c+=(texture2D(t,v+vec2(p.x,0)).rgb+texture2D(t,v-vec2(p.x,0)).rgb+texture2D(t,v+vec2(0,p.y)).rgb+texture2D(t,v-vec2(0,p.y)).rgb)*2.;c+=texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb;gl_FragColor=vec4(c/16.*k,1.);}'); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.out = M({ t: { value: null }, b: { value: null }, uExp: U.uExp, uG: U.uGrade, uB: { value: .6 }, uV: { value: 1 }, uF: { value: 0 }, uFc: { value: new THREE.Color(1, 1, 1) }, uAs: { value: 1 }, uT: U.uT }, `varying vec2 v;uniform sampler2D t,b;uniform float uExp,uB,uV,uF,uAs,uT;uniform vec3 uG,uFc;void main(){vec2 q=v-.5;vec3 c=texture2D(t,v).rgb;c+=texture2D(b,v).rgb*uB;c*=uExp;float g=1.-dot(q*vec2(1.,.85),q)*.85*uV;c*=g;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=clamp(c,0.,1.);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.12);c=pow(max(c,0.),uG*.4545);c+=(fract(sin(dot(v*937.+uT,vec2(12.9898,78.233)))*43758.5)-.5)*.012;c=mix(c,uFc,uF);gl_FragColor=vec4(c,1.);}`);
  }
  size(w, h, samples) { this.rt?.dispose(); (this.ch || []).forEach(x => x.dispose()); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples }); this.ch = []; for (let i = 0, a = w >> 1, b = h >> 1; i < 5 && b > 8; i++, a >>= 1, b >>= 1) this.ch.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
  pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  render(scene, cam) {
    const r = this.r; r.autoClear = true; r.setRenderTarget(this.rt); r.setClearColor(U.uFog.value, 1); r.render(scene, cam); r.autoClear = false; let s = this.rt;
    for (let i = 0; i < this.ch.length; i++) { this.down.uniforms.t.value = s.texture; this.down.uniforms.p.value.set(.5 / s.width, .5 / s.height); this.down.uniforms.th.value = i ? 0 : 1.25; this.pass(this.down, this.ch[i]); s = this.ch[i]; }
    for (let i = this.ch.length - 1; i > 0; i--) { const a = this.ch[i]; this.up.uniforms.t.value = a.texture; this.up.uniforms.p.value.set(1 / a.width, 1 / a.height); this.pass(this.up, this.ch[i - 1]); }
    this.out.uniforms.t.value = this.rt.texture; this.out.uniforms.b.value = this.ch[0].texture; this.pass(this.out, null); r.autoClear = true;
  }
}
