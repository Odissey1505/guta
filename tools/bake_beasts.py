#!/usr/bin/env python3
"""Випікає моделі скляних звірів із SDF-примітивів у assets/beasts-mesh.json (сітки в base64) + beasts.json.
Кожен звір: скляне тіло (плавно злиті форми) та спорядження (окремі частини). Атрибути вершин:
позиція, нормаль, кістки+ваги, відтінок, товщина скла (для закону поглинання), затінення.
pip install numpy scikit-image fast-simplification scipy"""
import numpy as np, json, sys, os, base64
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
import fast_simplification as fs
BONES=['root','hips','chest','head','armL','foreL','armR','foreR','legL','shinL','legR','shinR','tail','tail2','earL','earR']
BI={b:i for i,b in enumerate(BONES)}
V=lambda *a:np.array(a,float)
def rot(e):
    x,y,z=np.radians(e);cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
def sd(p,P):
    t=p['t']
    if t=='cone':
        a,b=V(*p['a']),V(*p['b']);ab=b-a;q=P-a;u=np.clip(q@ab/(ab@ab),0,1);return np.linalg.norm(q-u[:,None]*ab,axis=1)-(p['r'][0]+(p['r'][1]-p['r'][0])*u)
    q=(P-V(*p['c']))@rot(p.get('e',(0,0,0)))
    if t=='ell':
        r=V(*p['r']);k0=np.linalg.norm(q/r,axis=1);k1=np.linalg.norm(q/r**2,axis=1);return k0*(k0-1)/np.maximum(k1,1e-6)
    if t=='tor': return np.hypot(np.hypot(q[:,0],q[:,2])/1-p['r'][0],q[:,1]*p.get('sy',1))-p['r'][1]
    if t=='cyl':
        d=np.stack([np.hypot(q[:,0],q[:,2])-p['r'][0],abs(q[:,1])-p['r'][1]],1);b=p.get('b',.01);d+=b;return np.minimum(d.max(1),0)+np.linalg.norm(np.maximum(d,0),axis=1)-b
    if t=='box':
        b=p.get('b',.02);d=abs(q)-V(*p['r'])+b;return np.minimum(d.max(1),0)+np.linalg.norm(np.maximum(d,0),axis=1)-b
def field(ps,P,attr=False):
    d=sd(ps[0],P);n=len(P)
    if attr:
        W=np.zeros((n,len(BONES)));W[:,BI[ps[0]['bone']]]=1;T=np.full(n,float(ps[0].get('tint',0)))
    for p in ps[1:]:
        e=sd(p,P);k=p.get('k',.08)
        if p.get('sub'):
            h=np.clip(.5-.5*(d+e)/k,0,1);d=d*(1-h)+(-e)*h+k*h*(1-h);continue
        h=np.clip(.5+.5*(d-e)/k,0,1);d=d*(1-h)+e*h-k*h*(1-h)
        if attr:
            o=np.zeros(len(BONES));o[BI[p['bone']]]=1;W=W*(1-h[:,None])+o*h[:,None];T=T*(1-h)+p.get('tint',0)*h
    return (d,W,T) if attr else d
def bounds(ps):
    lo,hi=V(9,9,9),V(-9,-9,-9)
    for p in ps:
        if p.get('sub'):continue
        if p['t']=='cone':
            r=max(p['r']);pts=[V(*p['a'])-r,V(*p['a'])+r,V(*p['b'])-r,V(*p['b'])+r]
        else:
            r=sum(p['r']) if p['t'] in('tor',) else np.linalg.norm(p['r']) if p['t']!='cyl' else np.hypot(*p['r']);pts=[V(*p['c'])-r,V(*p['c'])+r]
        for q in pts:lo=np.minimum(lo,q);hi=np.maximum(hi,q)
    return lo-.06,hi+.06
def mesh(ps,h,target):
    lo,hi=bounds(ps);n=np.ceil((hi-lo)/h).astype(int)+1;ax=[lo[i]+np.arange(n[i])*h for i in range(3)];G=np.stack(np.meshgrid(*ax,indexing='ij'),-1).reshape(-1,3)
    F=np.concatenate([field(ps,G[i:i+200000]) for i in range(0,len(G),200000)]).reshape(n)
    v,f,_,_=marching_cubes(F,0,spacing=(h,h,h));v=v+lo;f=f[:,::-1]
    if len(f)>target: v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-target/len(f),agg=5);v=v.astype(float)
    e=.004;g=np.stack([field(ps,v+np.eye(3)[i]*e)-field(ps,v-np.eye(3)[i]*e) for i in range(3)],1);N=g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
    v=v-N*field(ps,v)[:,None]*.8
    a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]
    if (np.einsum('ij,ij->i',np.cross(b-a,c-a),N[f[:,0]])>0).mean()<.5:f=f[:,::-1]
    # товщина: крокуємо всередину, доки не вийдемо назовні
    S=lambda P:map_coordinates(F,((P-lo)/h).T,order=1,mode='nearest')
    th=np.zeros(len(v));live=np.ones(len(v),bool)
    for i in range(1,60):
        s=S(v-N*(i*.022));live&=(s<.002)|(i<3);th[live]=i*.022
    ao=np.ones(len(v))
    for i in range(1,6): t=i*.05;ao-=np.clip(t-S(v+N*t),0,1)*(1.6/(1.6**i))/.05*.16
    _,W,T=field(ps,v,True);return v,N,f,W,T,th,np.clip(ao,.25,1)
# ---------- конструктор ----------
def cone(b,a,c,r1,r2,k=.08,tint=0,**o):return dict(t='cone',bone=b,a=a,b=c,r=(r1,r2),k=k,tint=tint,**o)
def ell(b,c,r,k=.08,tint=0,e=(0,0,0),**o):return dict(t='ell',bone=b,c=c,r=r,k=k,tint=tint,e=e,**o)
def both(f):return f(1,'L')+f(-1,'R')
def arms(S,sh,L,r,k=.07,hand=1.25,tint=0):
    """Руки вздовж напряму A-пози. Повертає примітиви й суглоби."""
    J={};out=[]
    for s,c in((1,'L'),(-1,'R')):
        d=V(s*.62,-.78,.06);d/=np.linalg.norm(d);a=V(s*sh[0],sh[1],sh[2]);e=a+d*L[0];h=e+d*L[1];J['arm'+c]=a;J['fore'+c]=e;J['hand'+c]=h
        out+=[cone('arm'+c,a,e,r[0],r[1],k),cone('fore'+c,e,h,r[1],r[2],.05,tint),ell('fore'+c,h,(r[2]*hand,)*3,.04,tint)]
    return out,J
def legs(hip,L,r,foot,k=.09,tint=0):
    J={};out=[]
    for s,c in((1,'L'),(-1,'R')):
        a=V(s*hip[0],hip[1],hip[2]);kn=a+V(s*.02,-L[0],.03);f=V(kn[0],foot[1]*.9,-.01);J['leg'+c]=a;J['shin'+c]=kn
        out+=[cone('leg'+c,a,kn,r[0],r[1],k),cone('shin'+c,kn,f,r[1],r[2],.05),ell('shin'+c,(f[0],foot[1],foot[2]*.42),(foot[0],foot[1],foot[2]),.05,tint)]
    return out,J
M=dict(brass=0,cloth=1,leather=2,eye=3,silver=4,glow=5,steel=6)
def acc(mat,bone,*ps,h=.012,n=300):
    for p in ps:p['bone']=bone;p.setdefault('k',.012)
    return dict(mat=M[mat],ps=list(ps),h=h,n=n)
C=lambda a,b,r1,r2=None,k=.012,**o:dict(t='cone',a=a,b=b,r=(r1,r1 if r2 is None else r2),k=k,**o)
E=lambda c,r,e=(0,0,0),k=.012,**o:dict(t='ell',c=c,r=r,e=e,k=k,**o)
T=lambda c,r,e=(0,0,0),k=.012,**o:dict(t='tor',c=c,r=r,e=e,k=k,**o)
Y=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='cyl',c=c,r=r,e=e,k=k,**o)
B_=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='box',c=c,r=r,e=e,k=k,**o)
def along(J,side,t,off=(0,0,0)):
    a,h=J['fore'+side],J['hand'+side];d=(h-a)/np.linalg.norm(h-a);return h+d*t+V(*off),d
def tool(J,parts):
    """Знаряддя вздовж правої руки: parts = [(mat, t0, t1, r0, r1)]."""
    out=[]
    for mat,t0,t1,r0,r1 in parts:
        a,_=along(J,'R',t0);b,_=along(J,'R',t1);out.append(acc(mat,'foreR',C(a,b,r0,r1),n=260))
    return out
def eyes(c,r,gap,z=None):
    o=[]
    for s in(1,-1):
        o.append(acc('eye','head',E((s*gap,c[1],c[2]),(r*.86,r*1.12,r*.6),(0,s*22,0)),h=r*.18,n=220));o.append(acc('glow','head',E((s*gap+.012,c[1]+r*.42,c[2]+r*.5),(r*.24,)*3),h=r*.09,n=60))
    return o
def scarf(y,r,z=0,th=.06,tail=1,bone='chest'):
    ps=[T((0,y,z),(r,th),(8,0,0)),T((0,y+.05,z+.01),(r*.86,th*.86),(-6,0,4))]
    o=[acc('cloth',bone,*ps,h=.016,n=620)]
    if tail:o.append(acc('cloth','tail' if tail==2 else bone,B_((-.12,y-.17,z-r-.05),(.075,.2,.02),(24,0,-10),k=.03),B_((.07,y-.13,z-r-.04),(.06,.15,.02),(18,0,14),k=.03),h=.016,n=240))
    return o
def fox():
    a,J=arms(0,(.2,1.0,0),(.24,.24),(.075,.062,.05));l,K=legs((.13,.56,0),(.27,),(.12,.075,.052),(.075,.05,.13));J|=K
    J|=dict(hips=V(0,.6,0),chest=V(0,.82,0),head=V(0,1.16,.02),tail=V(0,.6,-.14),tail2=V(0,.52,-.52),earL=V(.15,1.52,0),earR=V(-.15,1.52,0))
    g=[ell('hips',(0,.62,0),(.18,.17,.16),.1),ell('chest',(0,.92,.01),(.21,.25,.17),.12),ell('chest',(0,.9,.1),(.13,.2,.1),.06,1),cone('head',(0,1.1,0),(0,1.2,0),.09,.1,.08),
       ell('head',(0,1.36,.02),(.27,.215,.23),.06),ell('head',(.15,1.29,.1),(.12,.09,.11),.06,.8),ell('head',(-.15,1.29,.1),(.12,.09,.11),.06,.8),cone('head',(0,1.31,.14),(0,1.27,.4),.105,.035,.08,.7)]
    g+=both(lambda s,c:[cone('ear'+c,(s*.15,1.47,-.01),(s*.24,1.8,-.04),.1,.012,.05),cone('ear'+c,(s*.155,1.5,.035),(s*.225,1.7,.01),.05,.006,.02,1)])
    g+=a+l+[cone('tail',(0,.6,-.12),(0,.5,-.45),.07,.17,.08),cone('tail2',(0,.5,-.45),(0,.72,-.86),.19,.13,.12),cone('tail2',(0,.74,-.88),(0,.98,-1.0),.125,.015,.1,1)]
    A=[acc('eye','head',E((0,1.29,.43),(.036,.028,.028)),n=120)]+eyes((0,1.39,.235),.05,.115)+scarf(1.09,.15,.01,.058)
    A+=[acc('leather','hips',T((0,.66,0),(.185,.028)),n=300),acc('brass','hips',E((0,.66,.19),(.045,.04,.02)),n=80),acc('brass','head',T((.09,1.56,.13),(.07,.017),(62,0,0)),T((-.09,1.56,.13),(.07,.017),(62,0,0)),n=420,h=.009),acc('leather','head',T((0,1.5,.0),(.215,.02),(24,0,0)),n=260)]
    A+=tool(J,[('brass',-.03,.13,.062,.062),('leather',.0,.05,.07,.07),('brass',.13,.2,.062,.092),('glow',.2,.215,.07,.07)])+[acc('leather','shin'+c,Y((s*.15,.12,-.01),(.075,.09)),n=130) for s,c in((1,'L'),(-1,'R'))]
    return g,A,J
def bear():
    a,J=arms(0,(.36,1.08,.02),(.27,.25),(.15,.125,.115),.12);l,K=legs((.2,.46,0),(.2,),(.19,.15,.13),(.14,.075,.19));J|=K
    J|=dict(hips=V(0,.55,0),chest=V(0,.85,0),head=V(0,1.3,.06),tail=V(0,.55,-.33),tail2=V(0,.55,-.42),earL=V(.2,1.72,0),earR=V(-.2,1.72,0))
    g=[ell('hips',(0,.62,.02),(.38,.32,.33),.12),ell('chest',(0,1.0,0),(.42,.34,.33),.16),ell('hips',(0,.68,.17),(.25,.27,.2),.08,1),cone('chest',(0,1.12,-.08),(0,1.3,.02),.24,.2,.1),
       ell('head',(0,1.5,.08),(.28,.245,.25),.1),ell('head',(0,1.42,.29),(.14,.105,.13),.07,1),ell('head',(.16,1.42,.15),(.11,.1,.1),.08),ell('head',(-.16,1.42,.15),(.11,.1,.1),.08),ell('tail',(0,.6,-.33),(.1,.1,.09),.05)]
    g+=both(lambda s,c:[ell('ear'+c,(s*.21,1.72,.03),(.1,.1,.06),.045),ell('ear'+c,(s*.212,1.72,.075),(.055,.055,.03),.02,1)])
    g+=a+l
    A=[acc('eye','head',E((0,1.47,.42),(.058,.042,.036)),n=140)]+eyes((0,1.555,.295),.042,.115)+scarf(1.25,.25,.0,.075,0)
    A+=[acc('leather','chest',T((0,.98,.0),(.4,.03),(0,0,38)),n=360),acc('brass','chest',E((.19,1.17,.29),(.06,.06,.025)),n=90)]
    # дзеркало на спині
    A+=[acc('brass','chest',Y((0,1.03,-.42),(.37,.045),(90,0,0)),n=420,h=.018),acc('silver','chest',Y((0,1.03,-.462),(.32,.012),(90,0,0)),n=220,h=.012),acc('brass','chest',E((0,1.03,-.48),(.06,.06,.03)),n=80)]
    A+=tool(J,[('brass',.02,.26,.13,.13),('leather',.07,.12,.14,.14),('brass',.26,.36,.135,.19),('glow',.35,.38,.155,.155)])+[acc('brass','fore'+c,T(along(J,c,-.16)[0],(.125,.022),(0,0,s*-38)),n=200) for s,c in((1,'L'),)]
    return g,A,J
def owl():
    J={};l,K=legs((.12,.42,0),(.17,),(.13,.06,.045),(.085,.04,.14),.08,1);J|=K
    J|=dict(hips=V(0,.5,0),chest=V(0,.72,0),head=V(0,1.14,0),tail=V(0,.45,-.2),tail2=V(0,.36,-.42),earL=V(.2,1.6,0),earR=V(-.2,1.6,0))
    g=[ell('hips',(0,.58,0),(.25,.25,.22),.1),ell('chest',(0,.85,0),(.28,.31,.24),.14),ell('chest',(0,.78,.12),(.19,.26,.15),.06,1),
       ell('head',(0,1.34,0),(.32,.26,.26),.07),ell('head',(.125,1.35,.165),(.14,.15,.09),.035,1),ell('head',(-.125,1.35,.165),(.14,.15,.09),.035,1),cone('head',(0,1.32,.25),(0,1.23,.33),.036,.008,.03,.4),cone('tail',(0,.48,-.18),(0,.32,-.46),.12,.07,.08),ell('tail2',(0,.33,-.46),(.15,.03,.14),.06,0,(-20,0,0))]+l
    g+=both(lambda s,c:[cone('ear'+c,(s*.2,1.5,.02),(s*.36,1.74,-.06),.075,.01,.05)])
    for s,c in((1,'L'),(-1,'R')):
        d=V(s*.62,-.78,.06);d/=np.linalg.norm(d);a=V(s*.26,1.0,-.02);e=a+d*.26;h=e+d*.26;J['arm'+c]=a;J['fore'+c]=e;J['hand'+c]=h;z=np.degrees(np.arctan2(d[0],-d[1]))
        g+=[ell('arm'+c,tuple((a+e)/2),(.1,.21,.15),.07,0,(0,0,z)),ell('fore'+c,tuple((e+h)/2-V(0,0,.03)),(.07,.22,.17),.06,0,(0,0,z))]
        for i in range(4):g.append(cone('fore'+c,tuple(e+d*(.05+.05*i)+V(0,0,-.1)),tuple(e+d*(.2+.075*i)+V(0,0,-.3+.035*i)),.05,.02,.03,.5))
        g.append(ell('fore'+c,tuple(h),(.05,.05,.05),.03,.5))
    A=eyes((0,1.36,.265),.068,.125)+scarf(1.1,.21,.0,.055)
    for s in(1,-1):A.append(acc('brass','head',T((s*.125,1.355,.262),(.115,.017),(84,0,s*-12)),n=360,h=.009))
    A+=[acc('leather','head',T((0,1.42,-.01),(.3,.018),(-14,0,0)),n=260),acc('leather','hips',T((0,.6,0),(.25,.026)),n=260),acc('leather','hips',B_((.24,.54,.06),(.05,.075,.06)),n=60)]
    A+=tool(J,[('brass',-.12,.2,.05,.05),('leather',.16,.42,.062,.062),('brass',.42,.62,.056,.056),('brass',.62,.7,.056,.085),('glow',.7,.712,.066,.066)])
    return g,A,J
def stag():
    a,J=arms(0,(.21,1.18,0),(.28,.28),(.08,.06,.048));l,K=legs((.13,.72,0),(.36,),(.13,.07,.045),(.06,.06,.1),.09,1);J|=K
    J|=dict(hips=V(0,.76,0),chest=V(0,1.0,0),head=V(0,1.42,.04),tail=V(0,.78,-.15),tail2=V(0,.84,-.24),earL=V(.17,1.68,0),earR=V(-.17,1.68,0))
    g=[ell('hips',(0,.78,0),(.19,.17,.18),.1),ell('chest',(0,1.1,.01),(.235,.27,.19),.13),ell('chest',(0,1.12,.1),(.15,.2,.12),.08,1),cone('chest',(0,1.26,.0),(0,1.46,.03),.13,.105,.09),
       ell('head',(0,1.6,.05),(.18,.17,.2),.06),cone('head',(0,1.57,.14),(0,1.5,.38),.115,.072,.07,.5),ell('tail',(0,.84,-.2),(.06,.1,.05),.05,1,(-30,0,0))]
    g+=both(lambda s,c:[ell('ear'+c,(s*.24,1.67,.0),(.12,.05,.035),.04,0,(0,0,s*18))])
    g+=a+l
    A=[acc('eye','head',E((0,1.525,.445),(.04,.03,.02)),n=90)]+eyes((0,1.63,.17),.044,.125)+scarf(1.33,.15,.01,.058)
    A+=[acc('leather','hips',T((0,.84,0),(.19,.028)),n=260),acc('brass','hips',E((0,.84,.2),(.05,.04,.02)),n=80),acc('brass','chest',E((0,1.2,.21),(.05,.06,.025)),n=90)]
    # роги — гранований кришталь
    H=[]
    for s in(1,-1):
        pts=[(s*.07,1.73,.02),(s*.2,1.95,-.05),(s*.36,2.13,-.03),(s*.42,2.36,.06)]
        for i in range(3):H.append(C(pts[i],pts[i+1],.045-.009*i,.038-.009*i,.02))
        H+=[C(pts[1],(s*.14,2.1,.14),.028,.008,.02),C(pts[2],(s*.55,2.24,-.1),.028,.008,.02),C(pts[2],(s*.27,2.36,-.02),.026,.008,.02)]
    A+=[acc('glow','head',*H,h=.014,n=900)]
    A[-1]['mat']=7
    A+=tool(J,[('brass',-.36,.4,.024,.024),('brass',.38,.46,.03,.06),('leather',-.05,.08,.034,.034)]);p,d=along(J,'R',.56);A.append(dict(mat=7,ps=[dict(t='ell',bone='foreR',c=tuple(p),r=(.09,.13,.09),e=(0,0,-38),k=.01)],h=.03,n=70))
    A+=[acc('brass','shin'+c,T((s*.15,.2,0),(.06,.018)),n=130) for s,c in((1,'L'),(-1,'R'))]
    return g,A,J
def hog():
    a,J=arms(0,(.25,.84,.04),(.2,.19),(.085,.075,.065),.08);l,K=legs((.15,.36,0),(.16,),(.13,.095,.08),(.1,.055,.15));J|=K
    J|=dict(hips=V(0,.45,0),chest=V(0,.66,0),head=V(0,.98,.08),tail=V(0,.5,-.28),tail2=V(0,.5,-.4),earL=V(.18,1.3,.05),earR=V(-.18,1.3,.05))
    g=[ell('hips',(0,.52,.0),(.27,.26,.26),.12),ell('chest',(0,.76,-.03),(.29,.28,.27),.14),ell('chest',(0,.66,.16),(.19,.24,.14),.06,1),ell('head',(0,1.12,.05),(.27,.23,.24),.1),cone('head',(0,1.08,.2),(0,1.1,.46),.12,.032,.08,.8)]
    g+=both(lambda s,c:[ell('ear'+c,(s*.2,1.3,.06),(.075,.075,.04),.04,.6)])+a+l
    A=[acc('eye','head',E((0,1.115,.49),(.042,.036,.034)),n=120)]+eyes((0,1.18,.255),.045,.11)+scarf(.94,.23,.06,.055,0)
    # голки-волокна: мідь + світні кінчики
    Q=[];tips=[];rng=np.random.default_rng(4)
    for i in range(46):
        y=1-(i+.5)/46*1.55;r=np.sqrt(max(0,1-y*y));ph=i*2.399963;d=V(r*np.cos(ph),y,r*np.sin(ph))
        if d[2]>.12 and d[1]<.72 or d[2]>.5:continue
        ce=V(0,.86,-.04) if d[1]<.35 else V(0,1.05,-.02);a0=ce+d*V(.24,.24,.22);L=.3+.07*rng.random();d2=d+V(0,.14,-.28);d2/=np.linalg.norm(d2);b0=a0+d2*L;bone='head' if d[1]>=.35 else 'chest'
        Q.append((bone,C(a0,b0,.034,.012)));tips.append((bone,E(b0+d2*.012,(.026,)*3)))
    for bone in('head','chest'):
        A.append(acc('glow',bone,*[q for b,q in Q if b==bone],h=.016,n=1500));A[-1]['mat']=8
        A.append(acc('glow',bone,*[q for b,q in tips if b==bone],h=.012,n=900))
    A+=[acc('leather','hips',T((0,.5,0),(.27,.032)),n=260),acc('brass','hips',B_((.2,.46,.19),(.06,.06,.04),(0,40,0)),n=60),acc('brass','hips',B_((-.2,.46,.19),(.06,.06,.04),(0,-40,0)),n=60)]
    A+=tool(J,[('brass',-.02,.18,.07,.07),('leather',.02,.07,.08,.08),('brass',.18,.24,.05,.05),('glow',.24,.3,.055,.03)]);p,d=along(J,'R',.08);A.append(acc('steel','foreR',T(tuple(p+V(0,.0,-.1)),(.08,.03),(90,0,0)),n=260))
    A+=[acc('brass','head',T((s*.11,1.185,.265),(.075,.014),(80,0,s*-14)),n=260,h=.008) for s in(1,-1)]
    return g,A,J
def snail():
    a,J=arms(0,(.2,.88,.12),(.2,.2),(.07,.058,.05),.08);J|=dict(legL=V(.1,.3,.1),shinL=V(.1,.15,.1),legR=V(-.1,.3,.1),shinR=V(-.1,.15,.1))
    J|=dict(hips=V(0,.3,0),chest=V(0,.6,.08),head=V(0,1.06,.14),tail=V(0,.12,-.3),tail2=V(0,.1,-.6),earL=V(.1,1.36,.16),earR=V(-.1,1.36,.16))
    g=[ell('hips',(0,.13,.02),(.27,.13,.46),.1,.5),cone('tail',(0,.11,-.3),(0,.08,-.62),.17,.11,.1,.5),cone('tail2',(0,.08,-.62),(0,.07,-.95),.1,.02,.1,.8),cone('hips',(0,.2,.08),(0,.55,.12),.2,.19,.12),cone('chest',(0,.55,.12),(0,.95,.14),.19,.15,.1),ell('chest',(0,.66,.24),(.12,.26,.08),.05,1),
       ell('head',(0,1.14,.17),(.24,.2,.22),.08),ell('head',(0,1.08,.31),(.14,.09,.09),.07,.7)]
    g+=both(lambda s,c:[cone('ear'+c,(s*.1,1.27,.17),(s*.17,1.56,.22),.042,.034,.05),ell('ear'+c,(s*.172,1.6,.225),(.085,.085,.085),.03,.6)])+a
    A=[]
    for s,c in((1,'L'),(-1,'R')):A+=[acc('eye','ear'+c,E((s*.172,1.6,.288),(.05,.058,.034)),h=.01,n=180),acc('glow','ear'+c,E((s*.172+.014,1.625,.318),(.014,)*3),h=.005,n=60)]
    A+=scarf(.96,.16,.13,.055,0)
    # мушля-лінза: логарифмічна спіраль
    sh=[];n=30
    for i in range(n):
        th=i/n*2.35*2*np.pi;R=.36*np.exp(-.155*th);x=0;r=.235*np.exp(-.15*th);w=(1-np.exp(-.12*th))*.16
        sh.append(dict(t='ell',bone='chest',c=(0+w*0,.74+R*np.cos(th+2.6)*1.0,-.24+R*np.sin(th+2.6)*1.0),r=(r*1.05+.05+w*.4,r,r),k=.03,tint=(i%3==0)*.5))
    A.append(dict(mat=9,ps=sh,h=.022,n=2600))
    A+=[acc('brass','chest',T((0,.74,-.24),(.56,.026),(0,0,90)),n=520,h=.014),acc('leather','chest',T((0,.72,.08),(.2,.024),(24,0,0)),n=220)]
    A+=tool(J,[('brass',-.24,.24,.026,.026),('leather',-.06,.07,.038,.038)]);p,d=along(J,'R',.42);A+=[acc('brass','foreR',T(tuple(p),(.16,.022),(90,0,0)),n=420,h=.011),dict(mat=7,ps=[dict(t='ell',bone='foreR',c=tuple(p),r=(.15,.15,.04),k=.01)],h=.016,n=260)]
    A+=[acc('leather','chest',B_((.21,.5,.12),(.045,.07,.07)),n=60),acc('silver','chest',B_((.262,.5,.12),(.004,.035,.012),b=.002),B_((.262,.5,.12),(.004,.012,.035),b=.002),h=.005,n=60)]
    return g,A,J
def main():
    out=os.path.join(os.path.dirname(__file__),'..','assets');blob=bytearray();meta={'bones':BONES,'beasts':{}}
    only=sys.argv[1:]
    for name,fn in dict(fox=fox,bear=bear,owl=owl,stag=stag,hog=hog,snail=snail).items():
        if only and name not in only:continue
        g,A,J=fn();J['root']=V(0,0,0);parts=[]
        v,N,f,W,TT,th,ao=mesh(g,.02,5200);parts.append((v,N,f,W,TT,th,ao,np.full(len(v),255)))
        for a in A:
            v,N,f,W,TT,th,ao=mesh(a['ps'],a['h'],a['n']);parts.append((v,N,f,W,TT,th,ao,np.full(len(v),a['mat'])))
        def pack(ps):
            vs=[np.concatenate([p[i] for p in ps]) for i in(0,1,3,4,5,6,7)];off=0;F=[]
            for p in ps:F.append(p[2]+off);off+=len(p[0])
            F=np.concatenate(F).astype(np.uint16);assert off<65536
            W=vs[2];ix=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,ix,1);w/=w.sum(1,keepdims=True)
            st={}
            def put(k,arr):
                while len(blob)%4:blob.append(0)
                st[k]=[len(blob),arr.size];blob.extend(arr.tobytes())
            put('p',vs[0].astype(np.float32));put('n',np.round(np.c_[vs[1],np.zeros(len(vs[1]))]*127).astype(np.int8));put('i',F);put('bi',ix.astype(np.uint8));put('bw',np.round(w*255).astype(np.uint8))
            put('a',np.round(np.c_[np.clip(vs[3],0,1),np.clip(vs[4]/1.0,0,1),vs[5],vs[6]/255]*255).astype(np.uint8));return st
        meta['beasts'][name]={'joints':{b:[round(float(x),4) for x in J.get(b,V(0,0,0))] for b in BONES},'hand':[round(float(x),4) for x in J['handR']],'handL':[round(float(x),4) for x in J['handL']],'glass':pack(parts[:1]),'gear':pack(parts[1:])}
        print(name,'скло',len(parts[0][2]),'спорядження',sum(len(p[2]) for p in parts[1:]))
    json.dump({'b64':base64.b64encode(bytes(blob)).decode()},open(os.path.join(out,'beasts-mesh.json'),'w'));json.dump(meta,open(os.path.join(out,'beasts.json'),'w'));print(len(blob)//1024,'КБ')
main()
