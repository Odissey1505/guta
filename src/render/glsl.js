// Спільна шейдерна бібліотека: одна модель освітлення для скла, металу й каменю.
import * as THREE from 'three';
export const U = { // спільні uniform-и всіх матеріалів
  uLM: { value: null }, uLMr: { value: new THREE.Vector4() }, uT: { value: 0 }, uTop: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uAmbD: { value: new THREE.Color() },
  uE0: { value: new THREE.Color() }, uE1: { value: new THREE.Color() }, uE2: { value: new THREE.Color() }, uKey: { value: new THREE.Vector3(.35, .8, .45).normalize() }, uKeyC: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector4() }, uExp: { value: 1 }, uGrade: { value: new THREE.Vector3(1, 1, 1) },
  uZone: { value: new THREE.Vector4(0, 0, 999, 1) }
};
export const LIB = /* glsl */`
uniform sampler2D uLM; uniform vec4 uLMr, uFogR, uZone; uniform float uT, uExp; uniform vec3 uTop,uAmb,uAmbD,uE0,uE1,uE2,uKey,uKeyC,uFog,uGrade;
float hash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 lmAt(vec2 p){return texture2D(uLM,(p-uLMr.xy)*uLMr.zw).rgb;}
/* DIRECT — рівень «Низька»: одна проба замість п'яти, простіше оточення, менше шуму. */
#ifdef DIRECT
#define lmSoft(p,r) lmAt(p)
#else
vec3 lmSoft(vec2 p,float r){return (lmAt(p)*2.+lmAt(p+vec2(r,0))+lmAt(p-vec2(r,0))+lmAt(p+vec2(0,r))+lmAt(p-vec2(0,r)))/6.;}
#endif
/* Умовне оточення, яке відбивають скло й метал: купол, горизонт, підлога та світлі вікна. */
vec3 env(vec3 d,float r){
  vec3 c=mix(uE1,uE0,smoothstep(-.05,.75,d.y)); c=mix(c,uE2,smoothstep(.06+r*.4,-.12-r*.4,d.y));
  float s=1.-r; float k=dot(d,uKey); c+=uKeyC*(smoothstep(.955-r*.5,.975-r*.1,k)*3.4*s*s+pow(max(k,0.),6.)*.35);
#ifndef DIRECT
  vec2 q=d.xz/(abs(d.y)+.35); float w=smoothstep(.0+.02,.06+r*.5,abs(fract(q.x*.8+.2)-.5)-.06)*smoothstep(.5+r,.42-r*.2,abs(q.y+1.1)-.12)*step(0.,d.y); c+=uE0*w*2.2*s;
#endif
  return c;}
vec3 zoneTint(vec3 c,vec2 p){ if(uZone.z>900.) return c; float d=length(p-uZone.xy); float u=smoothstep(uZone.z-uZone.w,uZone.z,d); vec3 g=vec3(dot(c,vec3(.3,.55,.15))); c=mix(c,g*vec3(.42,.36,.62),u*.82); c+=vec3(1.,.55,.2)*exp(-pow((d-uZone.z+uZone.w*.5)/.35,2.))*.10; return c;}
vec3 fog(vec3 c,vec3 p){vec2 q=max(abs(p.xz)-uFogR.xy,0.);return mix(c,uFog,clamp(length(q)*uFogR.z,0.,1.));}
vec3 tone(vec3 x){x*=uExp;x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return clamp(x,0.,1.);}
vec4 fin(vec3 c,float a){
#ifdef DIRECT
  c=tone(c);c=pow(c,uGrade*.4545);
#endif
  return vec4(c,a);}
`;
const defs = {}; export const mats = new Set();
export function setDirect(on) { for (const m of mats) { if (on) m.defines.DIRECT = 1; else delete m.defines.DIRECT; m.needsUpdate = true; } defs.on = on; }
/** Матеріал більше не потрібен, але його програму лишаємо: компіляція посеред гри — це ривок. */
export const retire = m => mats.delete(m);
export function mat(o) { const m = new THREE.ShaderMaterial({ ...o, uniforms: { ...U, ...(o.uniforms || {}) }, defines: { ...(o.defines || {}), ...(defs.on ? { DIRECT: 1 } : {}) } }); m.uniforms = { ...U, ...(o.uniforms || {}) }; mats.add(m); m.addEventListener('dispose', () => mats.delete(m)); return m; }

/* ---------- Світ: підлога, стіни, реквізит ---------- */
export function worldMat({ map, nmap, decal, scale = 1, metal = 0, bump = 1, floor = false }) {
  return mat({
    uniforms: { tC: { value: map }, tN: { value: nmap }, tD: { value: decal || null }, uS: { value: scale } }, vertexColors: true, defines: { ...(floor ? { FLOOR: 1 } : {}), METAL: metal.toFixed(2), BUMP: bump.toFixed(2) },
    vertexShader: `varying vec3 vP,vN,vC;varying vec2 vU;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vU=uv;vC=color;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: LIB + `varying vec3 vP,vN,vC;varying vec2 vU;uniform sampler2D tC,tN,tD;uniform float uS;
    void main(){vec2 u=vU*uS;vec4 t=texture2D(tC,u);vec3 n3=texture2D(tN,u).xyz;vec3 al=t.rgb*vC;float ro=n3.z;vec3 N=normalize(vN);vec3 T=abs(N.y)>.7?vec3(1,0,0):normalize(cross(vec3(0,1,0),N));vec3 B=cross(N,T);vec2 b=(n3.xy*2.-1.)*BUMP;vec3 Nn=normalize(N+T*b.x+B*b.y);
    vec3 V=normalize(cameraPosition-vP);float ao=1.;
    #ifdef FLOOR
      vec4 d=texture2D(tD,(vP.xz-uLMr.xy)*uLMr.zw);ao=d.a;vec3 dc=d.rgb;float m=max(dc.r,max(dc.g,dc.b));al=mix(al,dc*dc,step(.02,m)*.8);ro=mix(ro,.28,step(.02,m)*.8);
      vec3 lm=lmSoft(vP.xz,.16);
    #else
      vec3 lm=lmSoft(vP.xz+N.xz*.55,.3);float top=step(.6,N.y)*step(.5,vP.y);lm=mix(lm*(.8+.2*smoothstep(3.4,.2,vP.y)),uTop+lmSoft(vP.xz,2.1)*.5,top);ao=mix(.45+.55*smoothstep(0.,1.1,vP.y),1.,top);
    #endif
    float kd=max(dot(Nn,uKey),0.);vec3 L=(mix(uAmbD,uAmb,Nn.y*.5+.5)+uKeyC*kd*.16)*ao+lm*(.62+.5*dot(Nn,normalize(vec3(uKey.x,.9,uKey.z))));
    vec3 c=al*L*(1.-METAL*.6);vec3 R=reflect(-V,Nn);float gl=1.-ro;float F=.04+.96*pow(1.-max(dot(Nn,V),0.),5.);
    vec3 sp=env(R,ro)*(.25+lm)*mix(vec3(F),al*1.6,METAL)*(METAL>.1?1.:gl);
    #if defined(FLOOR) && !defined(DIRECT)
      vec2 o=R.xz/max(R.y,.25)*1.;vec3 g=lmAt(vP.xz+o);sp+=max(g-.55,0.)*gl*gl*(.12+F*2.);
    #endif
    c+=sp*ao;c=zoneTint(c,vP.xz);gl_FragColor=fin(fog(c,vP),1.);}`
  });
}
/* ---------- Кольорові деталі без текстур (бронза, шкіра, емаль). vC.rgb — колір, mt.x — метал, mt.y — шорсткість, mt.z — сяйво ---------- */
export function paintMat(o = {}) {
  return mat({
    vertexColors: true, side: o.side || THREE.FrontSide, uniforms: { uGlow: { value: 1 } }, vertexShader: `attribute vec3 mt;varying vec3 vP,vN,vC,vM,vO;void main(){vec4 q=vec4(position,1.);vec3 n=normal;
    #ifdef USE_INSTANCING
      q=instanceMatrix*q;n=mat3(instanceMatrix)*n;
    #endif
    vec4 w=modelMatrix*q;vO=position;vP=w.xyz;vN=normalize(mat3(modelMatrix)*n);vC=color;vM=mt;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: LIB + `varying vec3 vP,vN,vC,vM,vO;uniform float uGlow;void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);if(!gl_FrontFacing)N=-N;
#ifdef DIRECT
float g=vn(vO*9.)*.8+.1;
#else
float g=vn(vO*9.)*.5+vn(vO*31.)*.3+.1;
#endif
vec3 al=vC*(.72+.56*g);float ro=clamp(vM.y+(g-.45)*.35,.05,1.);vec3 lm=lmSoft(vP.xz+N.xz*.4,.3);if(vP.y>1.6)lm=max(lm,uTop*.8);float ao=.55+.45*smoothstep(0.,.7,vP.y);
    vec3 L=(mix(uAmbD,uAmb,N.y*.5+.5)+uKeyC*max(dot(N,uKey),0.)*.3)*ao+lm*(.55+.45*N.y);vec3 R=reflect(-V,N);float F=.04+.96*pow(1.-max(dot(N,V),0.),5.);vec3 ev=env(R,ro);if(R.y<-.05){vec2 h=vP.xz-R.xz*(vP.y/R.y);ev=mix(ev,uE1*.35+uE0*lmSoft(h,.2+ro)*.55,smoothstep(0.,-.25,R.y));}vec3 c=al*L*(1.-vM.x*.75)+ev*(.4+lm*.8)*mix(vec3(F),al*1.35,vM.x)*ao+vC*vM.z*uGlow*3.;c=zoneTint(c,vP.xz);gl_FragColor=fin(fog(c,vP),1.);}`
  });
}
/* ---------- Прозоре скло блоків, призм, акваріумів ---------- */
export function clearGlass(color, o = {}) {
  return mat({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: o.a ?? .3 }, uPr: { value: o.prism ? 1 : 0 } },
    vertexShader: `varying vec3 vP,vN,vO;void main(){vO=position;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: LIB + `varying vec3 vP,vN,vO;uniform vec3 uC;uniform float uA,uPr;void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);if(dot(N,V)<0.)N=-N;float f=pow(1.-max(dot(N,V),0.),3.);vec3 lm=lmSoft(vP.xz+N.xz*.5,.5);vec3 R=reflect(-V,N);vec3 c=uC*(uAmb+lm*.8)*.7+env(R,.05)*(.10+f*.8);if(uPr>.5){vec3 r=.5+.5*cos(6.283*(dot(vO,vec3(.5,.3,.4))+f*.6+vec3(0.,.33,.67)));c+=r*(.12+.3*f)*(.6+lm);}float e=smoothstep(.0,.06,vP.y);gl_FragColor=fin(zoneTint(c,vP.xz),clamp(uA+f*.6,0.,.95)*e);}`
  });
}
/* ---------- Скло звіра ---------- */
const SK_V = `attribute vec4 a;varying vec3 vP,vN,vO;varying vec4 vA;
#include <common>
#include <skinning_pars_vertex>
void main(){vA=a;vO=position;
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vec4 w=modelMatrix*vec4(transformed,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*objectNormal);gl_Position=projectionMatrix*viewMatrix*w;}`;
export function beastGlass(p) {
  return mat({
    transparent: true, uniforms: { uSig: { value: new THREE.Vector3(...p.sigma) }, uMilk: { value: new THREE.Color(p.milk) }, uCore: { value: new THREE.Color(p.core) }, uTeam: { value: new THREE.Color(1, .6, .2) }, uHeart: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uHit: { value: 0 }, uCrack: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 }, uMk: { value: new THREE.Vector3() } }, vertexShader: SK_V,
    fragmentShader: LIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uSig,uMilk,uCore,uTeam,uHeart,uMk;uniform float uHeat,uHit,uCrack,uAl,uGl,uMelt;
    float vor(vec3 p){vec3 i=floor(p),f=fract(p);float a=9.,b=9.;for(int x=0;x<2;x++)for(int y=0;y<2;y++)for(int z=0;z<2;z++){vec3 o=vec3(x,y,z)+floor(f-.5);vec3 g=i+o;vec3 r=o+vec3(hash(g),hash(g+7.),hash(g+13.))-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(b)-sqrt(a);}
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float nv=max(dot(N,V),0.);
    #ifdef DIRECT
    float sw=.5;
    #else
    float sw=vn(vO*vec3(5.,3.,5.)+vec3(0.,vn(vO*4.)*2.4,0.));
    #endif
    float th=vA.y*(1.25+.5*(sw-.5));
    vec3 lm=lmSoft(vP.xz,.35);float lk=dot(lm,vec3(.333));
    vec3 T=refract(-V,N,.68);vec3 bk=env(T,mix(.08,.4,min(1.,dot(uSig,vec3(.4)))))*.62+uKeyC*pow(max(dot(-N,-uKey)*.5+.5,0.),2.)*.55;
    vec3 ab=exp(-uSig*(th*3.2+.18));vec3 body=ab*(bk+uAmb*.5+lm*(.46+.28*N.y))*.8;
    vec3 mk=uMilk*(uAmb*1.1+uKeyC*.35*max(dot(N,uKey),0.)+lm*.5);body=mix(body,mk*.62,vA.x*.6);
    vec3 hp=uHeart-vP;float al=dot(hp,-V);float dl=length(hp+V*al);float hg=exp(-dl*dl*9.)*(.6+.4*sin(uT*2.4+vO.y*3.));vec3 hc=mix(uCore,vec3(1.,.33,.05),uHeat*.8);body+=hc*hg*(.2+uHeat*.95+uGl*.3)*mix(vec3(1.),ab,.4);
    #ifndef DIRECT
    float bub=smoothstep(.80,.88,vn(vO*26.))*(1.-vA.x);body+=bub*(.18+lm*.3)*ab;
    #endif
    float F=.045+.955*pow(1.-nv,4.);vec3 R=reflect(-V,N);vec3 rf=env(R,.06)*(.55+.6*lk);vec3 c=body*(1.-F*.7)*mix(.62,1.,vA.z)+rf*(F*.9+.05);
    c+=uTeam*pow(1.-nv,2.6)*.42*mix(.5,1.,vA.z);
    if(uCrack>.02){
    #ifdef DIRECT
    float cr=abs(vn(vO*6.)-.5)*.9;
    #else
    float cr=vor(vO*5.5);
    #endif
    float m=smoothstep(1.02-uCrack,.98-uCrack*.8,vn(vO*2.1)*1.05);float ln=smoothstep(.055,.0,cr)*m;c=mix(c,vec3(1.)*(.55+lk*.8),ln*.85);}
    c+=uMk*(.35+pow(1.-nv,2.)*1.4);
    vec3 hot=mix(vec3(1.,.28,.03),vec3(1.,.75,.3),nv)*2.6;c=mix(c,hot,uMelt);c=mix(c,vec3(2.4),uHit);
    float a=uAl;c=zoneTint(c,vP.xz);gl_FragColor=fin(c,a);}`
  });
}
/* ---------- Спорядження звіра. Матеріал закодовано у vA.w ---------- */
export function beastGear(p) {
  return mat({
    transparent: true, uniforms: { uCloth: { value: new THREE.Color(1, .5, .1) }, uCloth2: { value: new THREE.Color(1, 1, 1) }, uPat: { value: 0 }, uCore: { value: new THREE.Color(p.core) }, uSig: { value: new THREE.Vector3(...(p.shell || p.sigma)) }, uHit: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 } }, vertexShader: SK_V,
    fragmentShader: LIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uCloth,uCloth2,uCore,uSig;uniform float uHit,uAl,uGl,uMelt,uPat;
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float nv=max(dot(N,V),0.);float id=floor(vA.w*255.+.5);vec3 lm=lmSoft(vP.xz,.35);vec3 al=vec3(.5);float me=0.,ro=.6;vec3 em=vec3(0.);float g=vn(vO*22.);
    if(id<.5){al=vec3(.86,.55,.22)*(.75+.4*g);me=1.;ro=.24+.25*g;}
    else if(id<1.5){float w=.88+.12*sin(vO.x*190.)*sin(vO.y*190.);al=uCloth*w;float s=0.;if(uPat>2.5)s=step(.62,vn(vO*17.));else if(uPat>1.5)s=step(.72,sin(vO.y*70.)*sin((vO.x+vO.z)*48.));else if(uPat>.5)s=step(.55,sin((vO.y*1.1+vO.x*.3)*62.));al=mix(al,uCloth2,s*.8);ro=.95;}
    else if(id<2.5){al=vec3(.23,.12,.075)*(.7+.6*g);ro=.55;}
    else if(id<3.5){al=vec3(.012,.012,.02);ro=.03;}
    else if(id<4.5){al=vec3(.9,.93,.96);me=1.;ro=.02;}
    else if(id<5.5){al=vec3(.9);em=mix(uCore,vec3(1.),.45)*(.7+uGl*1.5);}
    else if(id<6.5){al=vec3(.42,.44,.5);me=1.;ro=.3;}
    vec3 R=reflect(-V,N);vec3 c;
    if(id>6.5){vec3 sg=id<7.5?vec3(.10,.05,.02):id<8.5?vec3(.35,1.7,2.4):uSig;float th=vA.y*1.4+.1;vec3 ab=exp(-sg*(th*3.));float F=.06+.94*pow(1.-nv,3.);vec3 T=refract(-V,N,.7);c=ab*(env(T,.15)*.55+uAmb*.4+lm*.4);if(id<7.5){c+=(.5+.5*cos(6.283*(nv*1.3+vO.y*1.5+vec3(0.,.33,.67))))*(.12+.4*pow(1.-nv,1.5))*(.5+lm);}c+=env(R,.05)*F*(.5+lm*.5);if(id>8.5)c=mix(c,vec3(.86,.9,.72)*(uAmb+lm*.8),vA.x*.6);}
    else{float F=.04+.96*pow(1.-nv,5.);vec3 L=mix(uAmbD,uAmb,N.y*.5+.5)*1.1+uKeyC*max(dot(N,uKey),0.)*.55+lm*(.62+.3*N.y);c=al*L*(1.-me*.8)+env(R,ro)*(.45+lm*.6)*mix(vec3(F),al,me)*(id<3.5&&id>2.5?2.4:1.);if(id<1.5&&id>.5)c+=uCloth*pow(1.-nv,2.)*.22;}
    c*=mix(.5,1.,vA.z);c+=em;c=mix(c,vec3(1.,.4,.06)*2.,uMelt);c=mix(c,vec3(2.2),uHit*.8);c=zoneTint(c,vP.xz);gl_FragColor=fin(c,uAl);}`
  });
}
