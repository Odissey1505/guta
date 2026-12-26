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
/* Кришталева огранка: тіло поділено на клітинки, і в кожної свій нахил. Клітинки прив'язані до тіла, тож не «пливуть». */
const FACET = `vec4 facet(vec3 p){vec3 i=floor(p),f=fract(p),b=vec3(0.);float d1=9.,d2=9.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 o=vec3(x,y,z),g=i+o,r=o+vec3(hash(g),hash(g+7.),hash(g+13.))-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;b=g;}else if(d<d2)d2=d;}return vec4(vec3(hash(b+3.),hash(b+5.),hash(b+11.))-.5,sqrt(d2)-sqrt(d1));}`;
export function beastGlass(p) {
  return mat({
    transparent: true, uniforms: { uRb: { value: 0 }, uFc: { value: 0 }, uGr: { value: 0 }, uSig: { value: new THREE.Vector3(...p.sigma) }, uMilk: { value: new THREE.Color(p.milk) }, uCore: { value: new THREE.Color(p.core) }, uTeam: { value: new THREE.Color(1, .6, .2) }, uHeart: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uHit: { value: 0 }, uCrack: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 }, uMk: { value: new THREE.Vector3() } }, vertexShader: SK_V,
    fragmentShader: LIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uSig,uMilk,uCore,uTeam,uHeart,uMk;uniform float uHeat,uHit,uCrack,uAl,uGl,uMelt,uRb,uFc,uGr;` + FACET + `vec3 dusk(float y){y/=uGr;return mix(mix(vec3(.06,.75,2.8),vec3(.10,1.75,1.05),smoothstep(.2,.52,y)),vec3(2.3,1.15,.12),smoothstep(.52,.82,y));}
    float vor(vec3 p){vec3 i=floor(p),f=fract(p);float a=9.,b=9.;for(int x=0;x<2;x++)for(int y=0;y<2;y++)for(int z=0;z<2;z++){vec3 o=vec3(x,y,z)+floor(f-.5);vec3 g=i+o;vec3 r=o+vec3(hash(g),hash(g+7.),hash(g+13.))-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(b)-sqrt(a);}
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float fe=0.;if(uFc>0.){vec4 q=facet(vO*5.);N=normalize(N+q.xyz*1.25);fe=smoothstep(.07,.0,q.w);}float nv=max(dot(N,V),0.);
    #ifdef DIRECT
    float sw=.5;
    #else
    float sw=vn(vO*vec3(5.,3.,5.)+vec3(0.,vn(vO*4.)*2.4,0.));
    #endif
    float th=vA.y*(1.25+.5*(sw-.5));
    vec3 lm=lmSoft(vP.xz,.35);float lk=dot(lm,vec3(.333));
    vec3 sg0=uGr>0.?dusk(vO.y)*.55:uSig;vec3 T=refract(-V,N,.68);vec3 bk=env(T,mix(.08,.4,min(1.,dot(sg0,vec3(.4)))))*.62+uKeyC*pow(max(dot(-N,-uKey)*.5+.5,0.),2.)*.55;
    vec3 ab=exp(-sg0*(th*3.2+.18)*(1.+(1.-vA.w)*2.2)-(1.-vA.w)*.35);vec3 body=ab*(bk+uAmb*.5+lm*(.46+.28*N.y))*.8;
    vec3 mk=uMilk*(uAmb*1.1+uKeyC*.35*max(dot(N,uKey),0.)+lm*.5);body=mix(body,mk*.62,vA.x*.6);
    vec3 hp=uHeart-vP;float al=dot(hp,-V);float dl=length(hp+V*al);float hg=exp(-dl*dl*9.)*(.6+.4*sin(uT*2.4+vO.y*3.));vec3 hc=mix(uCore,vec3(1.,.33,.05),uHeat*.8);body+=hc*hg*(.2+uHeat*.95+uGl*.3)*mix(vec3(1.),ab,.4);
    #ifndef DIRECT
    float bub=smoothstep(.80,.88,vn(vO*26.))*(1.-vA.x);body+=bub*(.18+lm*.3)*ab;
    #endif
    float F=.045+.955*pow(1.-nv,4.);vec3 R=reflect(-V,N);vec3 rf=env(R,.06)*(.55+.6*lk);vec3 c=body*(1.-F*.7)*mix(.62,1.,vA.z)+rf*(F*.9+.05);
    c+=uTeam*pow(1.-nv,2.6)*.42*mix(.5,1.,vA.z);if(uFc>0.)c+=vec3(1.,.97,.9)*(fe*.35+pow(max(dot(reflect(-V,N),normalize(vec3(.3,.9,.4))),0.),24.)*1.6)*(.4+lk);if(uRb>0.)c=c*.62+(.5+.5*cos(6.283*(nv*1.1+vO.y*.9+vO.x*.5+uT*.06+vec3(0.,.33,.67))))*(.42+.5*pow(1.-nv,1.3))*(.6+lk*.6);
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
/* Око: x — кут від центра зіниці, y — висота (для повіки). */
const EYE = `vec3 eye(float x,float y){if(y>1.-uBlink*1.02)return uLid*.55;vec3 c=mix(uIris*.35,uIris*1.25,smoothstep(.40,.60,x));c=mix(vec3(.006,.005,.01),c,smoothstep(.36,.42,x));return mix(c,vec3(.02,.014,.02),smoothstep(.60,.70,x));}`;
/* ---------- Спорядження звіра. Матеріал закодовано у vA.w ---------- */
export function beastGear(p) {
  return mat({
    transparent: true, uniforms: { uIris: { value: new THREE.Color(p.iris || '#c98a2a') }, uLid: { value: new THREE.Color(p.lid || '#884422') }, uBlink: { value: 0 }, uCloth: { value: new THREE.Color(1, .5, .1) }, uCloth2: { value: new THREE.Color(1, 1, 1) }, uPat: { value: 0 }, uCore: { value: new THREE.Color(p.core) }, uSig: { value: new THREE.Vector3(...(p.shell || p.sigma)) }, uHit: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 } }, vertexShader: SK_V,
    fragmentShader: LIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uCloth,uCloth2,uCore,uSig,uIris,uLid;uniform float uHit,uAl,uGl,uMelt,uPat,uBlink;` + EYE + `
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float nv=max(dot(N,V),0.);float id=floor(vA.w*255.+.5);vec3 lm=lmSoft(vP.xz,.35);vec3 al=vec3(.5);float me=0.,ro=.6;vec3 em=vec3(0.);float g=vn(vO*22.);
    if(id<.5){al=vec3(.86,.55,.22)*(.75+.4*g);me=1.;ro=.24+.25*g;}
    else if(id<1.5){float w=.88+.12*sin(vO.x*190.)*sin(vO.y*190.);al=uCloth*w;float s=0.;vec3 c2=uCloth2;if(uPat>3.5){float q=fract((vO.y*1.1+vO.x*.3)*8.5);s=step(q,.68);c2=.12+.95*clamp(abs(mod(q/.68*4.7+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}else if(uPat>2.5)s=step(.62,vn(vO*17.));else if(uPat>1.5)s=step(.72,sin(vO.y*70.)*sin((vO.x+vO.z)*48.));else if(uPat>.5)s=step(.55,sin((vO.y*1.1+vO.x*.3)*62.));al=mix(al,c2,s*.85);ro=.95;}
    else if(id<2.5){al=vec3(.23,.12,.075)*(.7+.6*g);ro=.55;}
    else if(id<3.5){al=eye(vA.x,vA.z);ro=.03;}
    else if(id<4.5){al=vec3(.9,.93,.96);me=1.;ro=.02;}
    else if(id<5.5){al=vec3(.9);em=mix(uCore,vec3(1.),.45)*(.7+uGl*1.5);}
    else if(id<6.5){al=vec3(.42,.44,.5);me=1.;ro=.3;}
    else if(id<9.5){}
    else if(id<10.5){al=vec3(.014,.012,.016);ro=.25;}
    else if(id<11.5){al=vec3(.62,.53,.4)*(.8+.4*g);ro=.9;}
    else if(id<12.5){al=vec3(.30,.15,.07)*(.6+.8*vn(vO*vec3(60.,5.,60.)));ro=.5;}
    else if(id<13.5){if(uBlink>.5)discard;al=vec3(1.);em=vec3(1.);}
    else{al=vec3(.12,.42,.7);em=vec3(.08,.42,.8)*(.2+.6*nv);}
    vec3 R=reflect(-V,N);vec3 c;
    if(id>6.5&&id<9.5){vec3 sg=id<7.5?vec3(.10,.05,.02):id<8.5?vec3(.35,1.7,2.4):uSig;float th=vA.y*1.4+.1;vec3 ab=exp(-sg*(th*3.));float F=.06+.94*pow(1.-nv,3.);vec3 T=refract(-V,N,.7);c=ab*(env(T,.15)*.55+uAmb*.4+lm*.4);if(id<7.5){c+=(.5+.5*cos(6.283*(nv*1.3+vO.y*1.5+vec3(0.,.33,.67))))*(.12+.4*pow(1.-nv,1.5))*(.5+lm);}c+=env(R,.05)*F*(.5+lm*.5);if(id>8.5)c=mix(c,vec3(.86,.9,.72)*(uAmb+lm*.8),vA.x*.6);}
    else{float F=.04+.96*pow(1.-nv,5.);vec3 L=mix(uAmbD,uAmb,N.y*.5+.5)*1.1+uKeyC*max(dot(N,uKey),0.)*.55+lm*(.62+.3*N.y);c=al*L*(1.-me*.8)+env(R,ro)*(.45+lm*.6)*mix(vec3(F),al,me)*(id<3.5&&id>2.5?2.4:1.);if(id<1.5&&id>.5)c+=uCloth*pow(1.-nv,2.)*.22;}
    if(id<2.5||id>3.5)c*=mix(.5,1.,vA.z);c+=em;c=mix(c,vec3(1.,.4,.06)*2.,uMelt);c=mix(c,vec3(2.2),uHit*.8);c=zoneTint(c,vP.xz);gl_FragColor=fin(c,uAl);}`
  });
}

/* ======================================================================
   ОГЛЯД ЗБЛИЗЬКА. Один звір на подіумі, тож тут можна дозволити дороге світло:
   студійне оточення з вікном, пічкою та контровим світлом, двоповерхневе заломлення
   (зворотний бік скла малюється окремо), тканина, шкіра й метал із мікрорельєфом.
   ====================================================================== */
let ENV = null;
/** Студійне оточення, рахується один раз. Значення: √(c/8), щоб уміститися у 8 біт. */
export function studio() {
  if (ENV) return ENV; const W = 512, H = 256, d = new Uint8Array(W * H * 4), sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const box = (n, w, h, s, col, I, pane) => { const l = Math.hypot(...n), c = n.map(v => v / l), r = [c[2], 0, -c[0]], rl = Math.hypot(...r) || 1; r[0] /= rl; r[2] /= rl; const u = [c[1] * r[2] - c[2] * r[1], c[2] * r[0] - c[0] * r[2], c[0] * r[1] - c[1] * r[0]]; return { c, r, u, w, h, s, col, I, pane }; };
  const L = [box([-.62, .62, .62], .42, .5, .05, [1, .95, .86], 7, 1), box([.95, .28, -.22], .13, .85, .07, [.55, .78, 1], 7), box([-.95, .06, -.42], .22, .6, .12, [1, .48, .16], 6), box([.55, .5, .8], .2, .3, .16, [.8, .88, 1], 1.5), box([.1, 1, -.25], .5, .22, .16, [1, .9, .75], 2.2)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ph = (x + .5) / W * 2 * Math.PI - Math.PI, t = (y + .5) / H * Math.PI, D = [Math.sin(t) * Math.cos(ph), Math.cos(t), Math.sin(t) * Math.sin(ph)]; const up = sm(-.1, .9, D[1]), dn = sm(.05, -.5, D[1]); const c = [.20 - .1 * up, .13 - .05 * up, .15 - .02 * up]; c[0] += .1 * dn; c[1] += .035 * dn; c[2] -= .05 * dn;
    const b = Math.exp(-((D[0] * D[0]) * 2.6 + (D[1] - .12) ** 2 * 3.4)) * sm(.1, -.7, D[2]); c[0] += b * 2.5; c[1] += b * 2.0; c[2] += b * 1.55;
    for (const l of L) { const k = D[0] * l.c[0] + D[1] * l.c[1] + D[2] * l.c[2]; if (k < .15) continue; const u = (D[0] * l.r[0] + D[2] * l.r[2]) / k, v = (D[0] * l.u[0] + D[1] * l.u[1] + D[2] * l.u[2]) / k; let m = sm(l.w + l.s, l.w, Math.abs(u)) * sm(l.h + l.s, l.h, Math.abs(v)); if (l.pane) m *= sm(.012, .03, Math.abs(u)) * sm(.012, .03, Math.abs(Math.abs(v) - .17)); for (let i = 0; i < 3; i++) c[i] += l.col[i] * l.I * m; }
    const o = (y * W + x) * 4; for (let i = 0; i < 3; i++) d[o + i] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, c[i]) / 8))); d[o + 3] = 255;
  }
  const t = ENV = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const HU = { uEnv: { value: null }, tBk: { value: null }, uVP: { value: new THREE.Matrix4() }, uGlowC: { value: new THREE.Color() }, uBg: { value: new THREE.Color(1, .5, .22) } };
const HLIB = LIB + /* glsl */`
#define HX .56
uniform sampler2D uEnv,tBk;uniform mat4 uVP;uniform vec3 uGlowC,uBg;
vec3 en(vec3 d,float l){vec4 t=textureLod(uEnv,vec2(atan(d.z,d.x)*.15915494+.5,acos(clamp(d.y,-1.,1.))*.31830989),l);return t.rgb*t.rgb*8.;}
vec3 irr(vec3 n){return en(n,6.)*.62+en(normalize(n+vec3(0.,.35,0.)),5.)*.38;}
vec3 bump(vec3 N,vec3 P,float h,float k){vec3 a=dFdx(P),b=dFdy(P);vec3 r1=cross(b,N),r2=cross(N,a);float D=dot(a,r1);vec3 g=sign(D)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(D)*N-g*k);}
vec3 pbr(vec3 al,float me,float ro,vec3 N,vec3 V,float ao){float nv=max(dot(N,V),0.);vec3 f0=mix(vec3(.045),al,me);vec3 F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.);vec3 R=reflect(-V,N);return al*(1.-me)*irr(N)*ao+en(R,ro*6.5)*F*mix(.35+.65*ao,1.,me*.4);}
`;
const HV = `attribute vec4 a;varying vec3 vP,vN,vO;varying vec4 vA;
#include <common>
#include <skinning_pars_vertex>
void main(){vA=a;vO=position;
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vec4 w=modelMatrix*vec4(transformed,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*objectNormal);gl_Position=projectionMatrix*viewMatrix*w;}`;
/** Зворотний бік скла: нормаль і відстань. З них передній бік рахує, крізь що вийде світло. */
export const heroBack = () => new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: HV, fragmentShader: 'varying vec3 vP,vN,vO;varying vec4 vA;void main(){gl_FragColor=vec4(normalize(vN),distance(cameraPosition,vP));}' });
export function heroGlass(p) {
  const m = mat({
    uniforms: { ...HU, uRb: { value: p.rb || 0 }, uFc: { value: 0 }, uGr: { value: 0 }, uSig: { value: new THREE.Vector3(...(p.hs || p.sigma)) }, uMilk: { value: new THREE.Color(p.milk) }, uCore: { value: new THREE.Color(p.core) }, uTeam: { value: new THREE.Color(1, .6, .2) }, uHeart: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uHit: { value: 0 }, uCrack: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 }, uMk: { value: new THREE.Vector3() } }, vertexShader: HV,
    fragmentShader: HLIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uSig,uMilk,uCore,uHeart;uniform float uGl,uMelt,uRb,uFc,uGr;` + FACET + `vec3 dusk(float y){y/=uGr;return mix(mix(vec3(.06,.75,2.8),vec3(.10,1.75,1.05),smoothstep(.2,.52,y)),vec3(2.3,1.15,.12),smoothstep(.52,.82,y));}
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float fe=0.;if(uFc>0.){vec4 q=facet(vO*5.);N=normalize(N+q.xyz*1.15);fe=smoothstep(.045,.0,q.w);}float nv=max(dot(N,V),0.),d0=distance(cameraPosition,vP);float dk=1.-vA.w;
    /* вхід світла крізь передню поверхню, вихід крізь задню */
    vec3 T1=refract(-V,N,.74);vec4 q=uVP*vec4(vP,1.);vec4 b=texture2D(tBk,q.xy/q.w*.5+.5);float t0=b.w>d0?clamp(b.w-d0,.02,1.1):vA.y;vec3 p2=vP+T1*t0*.8;q=uVP*vec4(p2,1.);b=texture2D(tBk,q.xy/q.w*.5+.5);
    bool ok=b.w>d0-.05;float th=ok?clamp(b.w-d0,.02,1.1):vA.y;th=mix(th,vA.y,.35);vec3 n2=ok?normalize(b.xyz):-N;vec3 T2=refract(T1,-n2,1.35);if(dot(T2,T2)<.01)T2=reflect(T1,-n2);T2=normalize(mix(T1,T2,.75));
    float sw=vn(vO*vec3(5.,3.,5.)+vec3(0.,vn(vO*4.)*2.4,0.));
    vec3 sg=(uGr>0.?dusk(vO.y):uSig)*(1.+dk*2.4);vec3 ab=exp(-sg*(th*2.6*(.85+.3*sw)+.30)-dk*.25);vec3 hue=exp(-sg*1.1);
    vec3 thru=en(T2,2.2)*.62+en(T1,4.5)*.5;vec3 body=ab*thru*1.05;
    /* розсіяне всередині світло: скло трохи молочне, тож форму видно */
    vec3 I=irr(N),Ib=irr(-N);body+=hue*hue*hue*(I*.72+Ib*.24)*mix(.45,1.,vA.z)*(1.-.62*uRb);
    vec3 mk=uMilk*(I*.92+Ib*.16+.02)*mix(.6,1.,vA.z);body=mix(body,mk,vA.x*.6);
    vec3 hp=uHeart-vP;float dl=length(hp+V*dot(hp,-V));body+=uCore*exp(-dl*dl*18.)*(.16+.05*sin(uT*2.2))*(1.-vA.x*.6);
    float bb=smoothstep(.84,.90,vn(vO*23.+T1*.6))*(1.-vA.x)*(1.-dk);body+=bb*(.10+.35*hue)*.55;
    float F=.045+.955*pow(1.-nv,4.5);vec3 R=reflect(-V,N);vec3 c=body*(1.-F)+en(R,mix(.6,2.6,vA.x*.7))*(F*.92+.018)*mix(.45,1.,vA.z);
    c+=hue*pow(1.-nv,3.)*.22*(.4+I);if(uRb>0.)c=c*mix(1.,.72,uRb)+uRb*(.5+.5*cos(6.283*(nv*1.3+th*.8+vO.y*.7+vec3(0.,.33,.67))))*(.05+.5*pow(1.-nv,1.5));if(uRb>1.2){vec3 r=.5+.5*cos(6.283*(vO.y*1.05+vO.x*.55+nv*.8+uT*.05+vec3(0.,.33,.67)));c=c*mix(vec3(1.),.25+r*1.75,.72)+r*r*.07;}if(uFc>0.)c+=vec3(1.,.97,.92)*(fe*.22+pow(max(dot(R,normalize(vec3(.35,.8,.5))),0.),40.)*.9);
    c=mix(c,mix(vec3(1.,.28,.03),vec3(1.,.75,.3),nv)*2.2,uMelt);gl_FragColor=fin(c*HX,1.);}`
  }); return m;
}
export function heroGear(p) {
  return mat({
    transparent: true, uniforms: { ...HU, uIris: { value: new THREE.Color(p.iris) }, uLid: { value: new THREE.Color(p.lid) }, uBlink: { value: 0 }, uCloth: { value: new THREE.Color(1, .5, .1) }, uCloth2: { value: new THREE.Color(1, 1, 1) }, uPat: { value: 0 }, uCore: { value: new THREE.Color(p.core) }, uSig: { value: new THREE.Vector3(...(p.shell || p.sigma)) }, uHit: { value: 0 }, uAl: { value: 1 }, uGl: { value: 1 }, uMelt: { value: 0 } }, vertexShader: HV,
    fragmentShader: HLIB + `varying vec3 vP,vN,vO;varying vec4 vA;uniform vec3 uCloth,uCloth2,uCore,uSig,uIris,uLid;uniform float uGl,uMelt,uPat,uBlink;` + EYE + `
    void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float nv=max(dot(N,V),0.),id=floor(vA.w*255.+.5),ao=vA.z,al=1.;vec3 c;float g=vn(vO*24.),f=vn(vO*90.);
    if(id<.5){float s=vn(vO*vec3(14.,60.,14.));N=bump(N,vP,f*.4+g*.6,.0016);c=pbr(vec3(.95,.62,.26)*(.82+.25*g)*mix(.55,1.,smoothstep(.45,.95,ao)),1.,.16+.22*g+.06*s,N,V,ao);}
    else if(id<1.5){float w=sin((vO.x+vO.z*.7)*230.)*sin(vO.y*230.);float fo=vn(vO*vec3(9.,26.,9.));N=bump(N,vP,w*.5+f*.6+fo*3.2,.0018);float s=0.;vec3 c2=uCloth2;if(uPat>3.5){float q=fract((vO.y*1.1+vO.x*.3)*8.5);s=step(q,.68);c2=.12+.95*clamp(abs(mod(q/.68*4.7+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}else if(uPat>2.5)s=step(.62,vn(vO*17.));else if(uPat>1.5)s=step(.72,sin(vO.y*70.)*sin((vO.x+vO.z)*48.));else if(uPat>.5)s=step(.55,sin((vO.y*1.1+vO.x*.3)*62.));vec3 cl=mix(uCloth,c2,s*.9)*(.78+.12*w+.2*fo);c=cl*irr(N)*1.05*mix(.35,1.,ao)+cl*pow(1.-nv,2.5)*(.35+irr(N)*.6);}
    else if(id<2.5){float v=vn(vO*46.);N=bump(N,vP,v+f*.4,.0022);c=pbr(vec3(.30,.145,.075)*(.62+.55*g+.2*v),0.,.42+.2*v,N,V,ao);c+=vec3(.30,.145,.075)*pow(1.-nv,3.)*.16;}
    else if(id<3.5){vec3 e=eye(vA.x,vA.z);float L=pow(max(dot(N,normalize(vec3(.5,-.55,.65))),0.),3.);c=e*(irr(N)*1.1+L*1.1)+en(reflect(-V,N),.4)*(.035+.6*pow(1.-nv,5.))*(vA.z>1.-uBlink*1.02?.3:1.);}
    else if(id<4.5)c=pbr(vec3(.93,.95,.97),1.,.03,N,V,ao);
    else if(id<5.5){c=mix(uCore,vec3(1.),.5)*(1.5+uGl*.7);}
    else if(id<6.5)c=pbr(vec3(.56,.58,.62),1.,.26,N,V,ao);
    else if(id<9.5){vec3 sg=id<7.5?vec3(.16,.07,.03):id<8.5?vec3(.35,1.7,2.4):uSig;float th=vA.y*1.5+(id<7.5?.05:id<8.5?.34:.10);vec3 ab=exp(-sg*th*2.6);float F=.05+.95*pow(1.-nv,4.);vec3 T=refract(-V,N,.72),R=reflect(-V,N);c=ab*(en(T,1.8)*.75+irr(-N)*.35+irr(N)*.3);if(id<7.5){vec3 rb=.5+.5*cos(6.283*(nv*1.5+vO.y*1.6+vec3(0.,.33,.67)));c=c*.55+rb*(.06+.75*pow(1.-nv,1.4));al=clamp(.20+vA.x*.42+F*1.4+.55*pow(1.-nv,2.),0.,1.);}if(id>8.5)c=mix(c,vec3(.9,.94,.74)*irr(N),vA.x*.55);c=c*mix(.55,1.,ao)*(1.-F)+en(R,.5)*F;}
    else if(id<10.5)c=pbr(vec3(.02,.016,.02),0.,.22,N,V,ao);
    else if(id<11.5){float w=sin((vO.x+vO.z)*300.)*sin(vO.y*300.);N=bump(N,vP,w*.6+g*2.,.0016);c=vec3(.74,.65,.5)*(.8+.1*w+.25*g)*irr(N)*mix(.4,1.,ao)+vec3(.1)*pow(1.-nv,3.);}
    else if(id<12.5){float w=vn(vO*vec3(70.,4.,70.)),r=sin((vO.x*3.+vO.z*3.+vn(vO*vec3(6.,1.5,6.))*1.4)*22.)*.5+.5;c=pbr(mix(vec3(.20,.09,.04),vec3(.52,.28,.12),r*.5+w*.5),0.,.34+.2*w,N,V,ao);}
    else if(id<13.5){if(uBlink>.5)discard;c=vec3(2.6);}
    else c=vec3(.20,.62,.95)*(.35+1.1*nv*nv)*mix(.45,1.,ao)*1.5+en(reflect(-V,N),1.)*.05;
    c=mix(c,vec3(1.,.4,.06)*2.,uMelt);gl_FragColor=fin(c*HX,al);}`
  });
}
/** Подіум і тло огляду. k: 0 — тло, 1 — дерево, 2 — латунь, 3 — верх. */
export function heroProp(k) {
  return mat({
    side: k ? THREE.FrontSide : THREE.BackSide, depthWrite: !!k, uniforms: { ...HU }, vertexShader: 'varying vec3 vP,vN,vO;void main(){vO=position;vec4 q=vec4(position,1.);vec3 n=normal;\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;n=mat3(instanceMatrix)*n;\n#endif\nvec4 w=modelMatrix*q;vP=w.xyz;vN=normalize(mat3(modelMatrix)*n);gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: HLIB + `varying vec3 vP,vN,vO;void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vP),c;
    ` + [`vec3 d=normalize(vP-vec3(0.,1.,0.));float r=length(vec2(d.x,d.y*.9-.02));vec3 w=vec3(.034,.014,.038);float br=vn(d*7.)*.5+vn(d*17.)*.5;c=w*(.75+.4*br)+uBg*exp(-r*r*14.)*.27;
      for(int i=0;i<7;i++){float f=float(i);vec2 p=vec2(sin(f*2.4+uT*.03)*.75,.18+.36*fract(f*.618));float s=.05+.045*fract(f*.37);float k=smoothstep(s,s*.82,length(d.xy-p));c+=k*mix(vec3(1.,.5,.16),vec3(.45,.6,1.),step(.6,fract(f*.73)))*(.05+.02*sin(uT*.5+f));}
      c*=smoothstep(-.9,.1,d.y)*.75+.25;`,
    `float a=atan(vO.z,vO.x);float w=vn(vec3(cos(a)*24.,vO.y*3.,sin(a)*24.)),s=smoothstep(.0,.03,abs(fract(a*2.5465)-.5)-.0);c=pbr(mix(vec3(.13,.058,.03),vec3(.30,.15,.07),w)*mix(.35,1.,s),0.,.42,N,V,1.);`,
    `c=pbr(vec3(.95,.62,.26)*(.8+.3*vn(vO*30.)),1.,.22+.1*vn(vO*60.),N,V,1.);`,
    `float r=length(vO.xz),a=atan(vO.z,vO.x);vec3 al=mix(vec3(.05,.027,.030),vec3(.085,.048,.046),vn(vO*vec3(9.))*.6+vn(vO*31.)*.4);float ln=smoothstep(.016,.008,abs(r-.80))+smoothstep(.014,.007,abs(r-.66))+smoothstep(.02,.0,abs(fract(a*1.9098593)-.5)*r*.52)*step(.66,r)*step(r,.8);al=mix(al,vec3(.85,.52,.2),min(ln,1.)*.75);
      float sh=exp(-dot(vP.xz,vP.xz)*4.2);vec2 q=vP.xz-vec2(.34,-.02);float cu=exp(-dot(q*vec2(1.5,2.2),q*vec2(1.5,2.2))*3.2)*(.7+.6*vn(vec3(vP.xz*9.,uT*.25)));c=pbr(al,min(ln,1.)*.8,.3,N,V,1.)*(1.-sh*.72)+uGlowC*cu*.42;`,
    `float nv=max(dot(N,V),0.);c=uGlowC*(en(refract(-V,N,.7),2.)*.9+irr(N)*.6+.25)+en(reflect(-V,N),.6)*(.06+.9*pow(1.-nv,4.));`,
    `float nv=max(dot(N,V),0.);c=mix(vec3(2.6,1.5,.35),vec3(3.,2.6,1.5),nv)*(.8+.25*sin(uT*7.+vP.x*9.));`,
    `float a=atan(vO.z,vO.x),r=length(vO.xz);float m=step(.35,fract(a*2.8648))*step(.0,sin(a*3.-uT*.6)+.55);c=vec3(.25,.75,1.)*(m*1.7+.25)*(1.+.2*sin(uT*2.));`][k] + `gl_FragColor=fin(c*HX,1.);}`
  });
}

/** Супутник «Мале затемнення»: темний диск і корона. Площина завжди повернута до камери. */
export const eclipse = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.uT }, vertexShader: 'varying vec2 q;void main(){q=position.xy;vec4 c=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*c;}', fragmentShader: 'varying vec2 q;uniform float uT;void main(){float r=length(q)*2.,a=atan(q.y,q.x),o=max(r-.36,0.);float ray=.75+.25*sin(a*3.+uT*.3)*sin(a*5.-uT*.2);float k=exp(-o*9./ray)*(1.-smoothstep(.7,1.,r)),d=1.-smoothstep(.345,.37,r);vec3 c=mix(vec3(1.,.93,.8),vec3(.62,.8,1.),smoothstep(0.,.35,o));gl_FragColor=vec4(c*(1.-d)+vec3(.015,.012,.03)*d,max(d,k));}' });
