#!/usr/bin/env python3
"""Випікає моделі скляних звірів із SDF-примітивів.
  assets/beasts.json — легкі сітки для бою;
  assets/hero-*.json                    — докладні сітки для огляду в меню, вантажаться лише тоді, коли звіра розглядають.
Кожен звір: скляне тіло (плавно злиті форми) та спорядження (окремі частини, зокрема одяг, знятий «по мірці» з тіла).
Атрибути вершин: позиція, нормаль, кістки+ваги, відтінок, товщина скла (для закону поглинання), затінення, матеріал.
Запуск: python3 tools/bake_beasts.py [--hero|--game] [звір …].  pip install numpy scikit-image fast-simplification scipy"""
import numpy as np, json, sys, os, base64
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
import fast_simplification as fs
BONES=['root','hips','chest','head','armL','foreL','armR','foreR','legL','shinL','legR','shinR','tail','tail2','earL','earR','item']
BI={b:i for i,b in enumerate(BONES)}
V=lambda *a:np.array(a,float)
def rot(e):
    x,y,z=np.radians(e);cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
def boxd(d,b):d=d+b;return np.minimum(d.max(1),0)+np.linalg.norm(np.maximum(d,0),axis=1)-b
def sd(p,P):
    t=p['t']
    if t=='cone':
        a,b=V(*p['a']),V(*p['b']);ab=b-a;q=P-a;u=np.clip(q@ab/(ab@ab),0,1);return np.linalg.norm(q-u[:,None]*ab,axis=1)-(p['r'][0]+(p['r'][1]-p['r'][0])*u)
    q=(P-V(*p['c']))@rot(p.get('e',(0,0,0)))
    if t=='ell':
        r=V(*p['r']);k0=np.linalg.norm(q/r,axis=1);k1=np.linalg.norm(q/r**2,axis=1);return k0*(k0-1)/np.maximum(k1,1e-6)
    if t=='tor': return np.hypot(np.hypot(q[:,0],q[:,2]*p.get('sz',1))-p['r'][0],q[:,1]*p.get('sy',1))-p['r'][1]
    if t=='cyl': return boxd(np.stack([np.hypot(q[:,0],q[:,2])-p['r'][0],abs(q[:,1])-p['r'][1]],1),p.get('b',.01))
    if t=='frus': # зрізаний конус уздовж Y: r=(внизу, вгорі, півдовжина)
        r0,r1,hh=p['r'];u=np.clip(q[:,1]/hh*.5+.5,0,1);return boxd(np.stack([(np.hypot(q[:,0],q[:,2])-(r0+(r1-r0)*u))*hh*2/np.hypot(hh*2,r1-r0),abs(q[:,1])-hh],1),p.get('b',.008))
    if t=='box': return boxd(abs(q)-V(*p['r']),p.get('b',.02))
    if t=='tri': # тригранна призма: r=(радіус, півдовжина уздовж Y)
        x,z=abs(q[:,0]),q[:,2];return boxd(np.stack([np.maximum(x*.866+z*.5,-z)-p['r'][0]*.5,abs(q[:,1])-p['r'][1]],1),p.get('b',.006))
def field(ps,P,attr=False):
    d=sd(ps[0],P);n=len(P)
    if attr:
        W=np.zeros((n,len(BONES)));W[:,BI[ps[0]['bone']]]=1;T=np.full(n,float(ps[0].get('tint',0)));D=np.full(n,float(ps[0].get('dark',0)))
    for p in ps[1:]:
        e=sd(p,P);k=p.get('k',.08)
        if p.get('sub'):
            h=np.clip(.5-.5*(d+e)/k,0,1);d=d*(1-h)+(-e)*h+k*h*(1-h);continue
        h=np.clip(.5+.5*(d-e)/k,0,1);d=d*(1-h)+e*h-k*h*(1-h)
        if attr:
            o=np.zeros(len(BONES));o[BI[p['bone']]]=1;W=W*(1-h[:,None])+o*h[:,None];T=T*(1-h)+p.get('tint',0)*h;D=D*(1-h)+p.get('dark',0)*h
    return (d,W,T,D) if attr else d
def smax(a,b,k):h=np.clip(.5+.5*(a-b)/k,0,1);return b*(1-h)+a*h+k*h*(1-h)
def bounds(ps):
    lo,hi=V(9,9,9),V(-9,-9,-9)
    for p in ps:
        if p.get('sub'):continue
        if p['t']=='cone':
            r=max(p['r']);pts=[V(*p['a'])-r,V(*p['a'])+r,V(*p['b'])-r,V(*p['b'])+r]
        else:
            t=p['t'];r=sum(p['r']) if t=='tor' else max(p['r']) if t=='ell' else np.hypot(max(p['r'][:2]),p['r'][2]) if t=='frus' else np.linalg.norm(p['r']);pts=[V(*p['c'])-r,V(*p['c'])+r]
        for q in pts:lo=np.minimum(lo,q);hi=np.maximum(hi,q)
    return lo-.04,hi+.04
def mesh(F,box,h,target,tone=None):
    lo,hi=box;n=np.ceil((hi-lo)/h).astype(int)+1;ax=[lo[i]+np.arange(n[i])*h for i in range(3)];G=np.stack(np.meshgrid(*ax,indexing='ij'),-1).reshape(-1,3)
    Q=np.concatenate([F(G[i:i+200000]) for i in range(0,len(G),200000)]).reshape(n)
    v,f,_,_=marching_cubes(Q,0,spacing=(h,h,h));v=v+lo;f=f[:,::-1]
    if len(f)>target: v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-target/len(f),agg=4);v=v.astype(float)
    e=.0025;g=np.stack([F(v+np.eye(3)[i]*e)-F(v-np.eye(3)[i]*e) for i in range(3)],1);N=g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
    v=v-N*np.clip(F(v),-h,h)[:,None]*.8
    a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]
    if (np.einsum('ij,ij->i',np.cross(b-a,c-a),N[f[:,0]])>0).mean()<.5:f=f[:,::-1]
    S=lambda P:map_coordinates(Q,((P-lo)/h).T,order=1,mode='nearest')
    th=np.zeros(len(v));live=np.ones(len(v),bool)
    for i in range(1,60):
        s=S(v-N*(i*.022));live&=(s<.002)|(i<3);th[live]=i*.022
    ao=np.ones(len(v))
    for i in range(1,6): t=i*.05;ao-=np.clip(t-S(v+N*t),0,1)*(1.6/(1.6**i))/.05*.16
    _,W,T,D=F(v,True);ao=np.clip(ao,.25,1)
    if tone:T,ao=tone(v)  # в очей замість затінення записано висоту: шейдер опускає повіку
    return dict(v=v,N=N,f=f,W=W,T=T,th=th,ao=ao,D=D)
# ---------- конструктор ----------
def cone(b,a,c,r1,r2,k=.08,tint=0,**o):return dict(t='cone',bone=b,a=a,b=c,r=(r1,r2),k=k,tint=tint,**o)
def ell(b,c,r,k=.08,tint=0,e=(0,0,0),**o):return dict(t='ell',bone=b,c=c,r=r,k=k,tint=tint,e=e,**o)
def both(f):return f(1,'L')+f(-1,'R')
def cut(p):p['sub']=1;return p
def hand(c,h,d,r,ax,tint=0,dark=0,fist=None):
    """Кисть із трьома пальцями. Права — кулак довкола приладу, ліва — розкрита долоня."""
    o=[];b='fore'+c;z=V(0,0,1);s=np.cross(d,z);s/=np.linalg.norm(s);fist=c=='R' if fist is None else fist;K=dict(tint=tint,dark=dark)
    if fist:
        o.append(ell(b,tuple(h),(r,r,r),r*.5,**K));sp=z;out=d if ax=='y' else V(0,-1,0)
        for i in(-1,0,1):o.append(ell(b,tuple(h+sp*(i*.62*r)+out*r*.62),(r*.62,r*.5,r*.35),r*.1,**K))
        o.append(cone(b,tuple(h+V(r*.75,0,0)+sp*r*.35),tuple(h+V(r*.7,0,0)+sp*r*.5+out*r*.85),r*.36,r*.3,r*.2,**K))
    else:
        o.append(ell(b,tuple(h+d*r*.1),(r*.82,r*1.0,r*.95),r*.5,**K))
        z=z*.45+s*.89
        for i in(-1,0,1):o.append(cone(b,tuple(h+z*(i*.6*r)+d*r*.5),tuple(h+z*(i*.86*r)+d*r*(1.6-.12*abs(i))),r*.36,r*.29,r*.09,**K))
        o.append(cone(b,tuple(h+z*r*.6),tuple(h+z*r*1.35+d*r*.62),r*.36,r*.28,r*.2,**K))
    return o
def arms(sh,L,r,k=.07,ax='z',palm=1.35,tint=0,dark=0,puff=0):
    J={};out=[]
    for s,c in((1,'L'),(-1,'R')):
        d=V(s*.62,-.78,.06);d/=np.linalg.norm(d);a=V(s*sh[0],sh[1],sh[2]);e=a+d*L[0];h=e+d*L[1];J['arm'+c]=a;J['fore'+c]=e;J['hand'+c]=h
        out+=[ell('arm'+c,tuple(a+d*.02),(r[0]*1.12,)*3,k),cone('arm'+c,a,e,r[0],r[1],k),cone('fore'+c,e,e+d*L[1]*.55,r[1]*1.04,r[1]*1.02,.05,tint,dark=dark*.4),cone('fore'+c,e+d*L[1]*.5,h,r[1],r[2],.05,tint,dark=dark)]
        out+=hand(c,h,d,r[2]*palm,ax,tint,dark)
    J['item']=J['handR'];return out,J
def legs(hip,L,r,foot,k=.09,tint=0,dark=0,toes=3):
    J={};out=[]
    for s,c in((1,'L'),(-1,'R')):
        a=V(s*hip[0],hip[1],hip[2]);kn=a+V(s*.02,-L[0],.03);f=V(kn[0],foot[1]*.9,-.01);J['leg'+c]=a;J['shin'+c]=kn;fz=foot[2]*.42
        out+=[cone('leg'+c,a,kn,r[0],r[1],k),cone('shin'+c,kn,f,r[1],r[2],.05,dark=dark),ell('shin'+c,(f[0],foot[1]*.95,fz),(foot[0],foot[1],foot[2]),.05,tint,dark=dark)]
        for i in range(toes):
            u=(i-(toes-1)/2);out.append(ell('shin'+c,(f[0]+u*foot[0]*.62,foot[1]*.72,fz+foot[2]*(.86-.1*abs(u))),(foot[0]*.36,foot[1]*.66,foot[2]*.3),.018,tint,dark=dark))
    return out,J
M=dict(brass=0,cloth=1,leather=2,eye=3,silver=4,glow=5,steel=6,crystal=7,needle=8,shell=9,black=10,linen=11,wood=12,white=13,fiber=14)
def acc(mat,bone,*ps,h=.012,n=300,tone=None):
    for p in ps:p.setdefault('bone',bone);p.setdefault('k',.012)
    ps=list(ps);return dict(mat=M[mat],F=lambda P,attr=False:field(ps,P,attr),box=bounds(ps),h=h,n=n,tone=tone)
def wear(mat,body,regs,off=.014,th=.012,subs=(),h=.013,n=700,k=.012):
    """Одяг: шар довкола тіла, обмежений формами regs. Сидить точно й рухається разом із тілом."""
    regs,subs=list(regs),list(subs)
    for p in regs+subs:p.setdefault('bone','chest');p.setdefault('k',.02)
    def F(P,attr=False):
        r=field(body,P,attr);d=r[0] if attr else r;q=smax(abs(d-off)-th,field(regs,P),k)
        for s in subs:q=smax(q,-sd(s,P),k)
        return (q,r[1],r[2]*0,r[3]*0) if attr else q
    return dict(mat=M[mat],F=F,box=bounds(regs),h=h,n=n,tone=None)
C=lambda a,b,r1,r2=None,k=.012,**o:dict(t='cone',a=tuple(a),b=tuple(b),r=(r1,r1 if r2 is None else r2),k=k,**o)
E=lambda c,r,e=(0,0,0),k=.012,**o:dict(t='ell',c=tuple(c),r=r,e=e,k=k,**o)
T=lambda c,r,e=(0,0,0),k=.012,**o:dict(t='tor',c=tuple(c),r=r,e=e,k=k,**o)
Y=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='cyl',c=tuple(c),r=r,e=e,k=k,**o)
Fr=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='frus',c=tuple(c),r=r,e=e,k=k,**o)
B_=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='box',c=tuple(c),r=r,e=e,k=k,**o)
Tr=lambda c,r,e=(0,0,0),k=.008,**o:dict(t='tri',c=tuple(c),r=r,e=e,k=k,**o)
FWD=(90,0,0)  # вісь Y примітива дивиться вперед (+Z)
def eyeball(bone,c,r,ax,n=360):
    """Око: у відтінок записано кут від центра зіниці, шейдер малює зіницю й райдужку."""
    ax=V(*ax);ax/=np.linalg.norm(ax);R=V(r*.98,r*1.1,r*.72);yaw=np.degrees(np.arctan2(ax[0],ax[2]));pit=np.degrees(np.arcsin(-ax[1]));e=(pit,yaw,0);A=rot(e);c=V(*c)
    def tone(v):q=((v-c)@A)/R;q/=np.maximum(np.linalg.norm(q,axis=1,keepdims=True),1e-6);return np.clip(np.arccos(np.clip(q[:,2],-1,1))/(np.pi/2),0,1),np.clip(q[:,1]*.5+.5,0,1)
    f=c+A@V(0,0,R[2]);u,rt=A@V(0,1,0),A@V(1,0,0)
    return [acc('eye',bone,E(c,tuple(R),e),h=r*.16,n=n,tone=tone),acc('white',bone,E(f+u*r*.42+V(r*.30,0,0)-ax*r*.10,(r*.21,)*3),E(f-u*r*.36-V(r*.28,0,0)-ax*r*.08,(r*.1,)*3),h=r*.06,n=110)]
def eyes(c,r,gap,yaw=22,pitch=0):
    o=[]
    for s in(1,-1):a=np.radians(yaw*s);o+=eyeball('head',(s*gap,c[1],c[2]),r,(np.sin(a),np.sin(np.radians(pitch)),np.cos(a)))
    return o
def smile(g,y,w,dy,nose=None,r=.0075,x0=0):
    """Рот: тонка лінія усмішки, покладена на поверхню тіла g. w — півширина, dy — підйом кутиків."""
    def pt(u):
        x,yy=x0+u*w,y+dy*abs(u)**1.7;P=np.array([[x,yy,.62]])
        for _ in range(80):P[0,2]-=max(0,field(g,P)[0]*.7)
        return V(x,yy,P[0,2]-r*.25)
    U=np.linspace(-1,1,13);L=[pt(u) for u in U];ps=[C(a,b,r*(.55+.45*(1-abs(u))),r*(.55+.45*(1-abs(u))),.004) for a,b,u in zip(L[:-1],L[1:],U[:-1])]
    if nose is not None:
        ny=nose
        for t0,t1 in((0,.33),(.33,.66),(.66,1)):
            def q(t):
                P=np.array([[x0,y+(ny-y)*t,.62]])
                for _ in range(80):P[0,2]-=max(0,field(g,P)[0]*.7)
                return V(x0,P[0,1],P[0,2]-r*.25)
            ps.append(C(q(t0),q(t1),r*.8,r*.8,.004))
    return acc('black','head',*ps,h=.0055,n=340)
def scarf(y,r,z=0,th=.06,tail=1,bone='chest',side=1,sz=1,push=0):
    ps=[T((0,y-.012,z),(r*1.04,th*.8),(9,0,-3),.014,sz=sz),T((0,y+th*.62,z+.006),(r*.97,th*.72),(3,0,5),.014,sz=sz),T((0,y+th*1.2,z+.004),(r*.86,th*.6),(-7,0,-3),.014,sz=sz)]
    o=[acc('cloth',bone,*ps,h=.013,n=900)]
    if tail:
        kx=side*r*.52;kz=z+r*.92/sz+push;kn=[E((kx,y-.02,kz+.02),(th*.95,th*.85,th*.7),(0,side*25,14),.02),B_((kx-side*.03,y-.17,kz+.05),(.05,.13,.014),(-9,side*20,side*-5),.025),B_((kx+side*.05,y-.14,kz+.03),(.045,.105,.014),(-6,side*36,side*12),.025)]
        for i in(-1,0,1):kn+=[C((kx-side*.03+i*.034-side*.012,y-.29,kz+.07),(kx-side*.03+i*.036-side*.014,y-.335,kz+.072),.011,.007,.012)]
        o.append(acc('cloth',bone,*kn,h=.012,n=700))
    return o
def buckle(c,r,e=(0,0,0),bone='hips'):return acc('brass',bone,T(c,(r,r*.2),(90+e[0],e[1],e[2]),sy=.8),C(V(*c)+V(-r*.1,0,r*.16),V(*c)+V(r,0,r*.1),r*.12),h=.008,n=240)
def item(J,*parts):
    """Прилад у правій руці. Координати відносно кулака: +Z уперед, +Y угору."""
    H=J['handR'];o=[]
    for mat,h,n,ps in parts:
        for p in ps:
            if p['t']=='cone':p['a']=tuple(V(*p['a'])+H);p['b']=tuple(V(*p['b'])+H)
            else:p['c']=tuple(V(*p['c'])+H)
        o.append(acc(mat,'item',*ps,h=h,n=n))
    return o
def fox():
    a,J=arms((.185,1.03,0),(.23,.22),(.068,.056,.047),dark=1);l,K=legs((.115,.56,0),(.27,),(.125,.07,.05),(.074,.052,.12),dark=1);J|=K
    J|=dict(hips=V(0,.6,0),chest=V(0,.82,0),head=V(0,1.16,.02),tail=V(0,.6,-.14),tail2=V(0,.52,-.52),earL=V(.15,1.53,0),earR=V(-.15,1.53,0))
    body=[ell('hips',(0,.62,0),(.175,.16,.15),.1),ell('chest',(0,.8,0),(.14,.16,.12),.1),ell('chest',(0,.95,.01),(.185,.2,.15),.12),ell('chest',(0,.95,.105),(.105,.17,.07),.05,1)]
    g=body[:]
    g+=[cone('chest',(x,1.02,.15),(x*1.3,.925-.03*(1-abs(i)),.192),.045,.005,.03,1) for i,x in((-1,-.055),(0,0),(1,.055))]
    g+=[cone('head',(0,1.1,0),(0,1.2,0),.085,.1,.08),ell('head',(0,1.38,.0),(.255,.205,.215),.06),ell('head',(0,1.31,.1),(.2,.12,.14),.07,.35),cone('head',(0,1.315,.15),(0,1.262,.405),.098,.034,.07,.9),ell('head',(0,1.245,.24),(.06,.035,.11),.03,1)]
    g+=both(lambda s,c:[cone('head',(s*.16,1.33,.05),(s*.345,1.2,.0),.085,.006,.05,.9),cone('head',(s*.17,1.29,.06),(s*.262,1.165,.05),.065,.006,.04,1),ell('head',(s*.112,1.462,.17),(.085,.026,.05),.03,0,(18,s*18,s*24)),
        cone('ear'+c,(s*.145,1.5,-.01),(s*.225,1.72,-.03),.098,.045,.05),cone('ear'+c,(s*.21,1.69,-.03),(s*.262,1.87,-.05),.05,.006,.05,0,dark=1),cut(cone('ear'+c,(s*.158,1.52,.085),(s*.228,1.75,.03),.05,.01,.02)),cone('ear'+c,(s*.15,1.5,.05),(s*.185,1.62,.035),.03,.004,.02,1)])
    g+=a+l+[cone('tail',(0,.6,-.12),(0,.48,-.42),.06,.15,.08),cone('tail2',(0,.48,-.42),(0,.66,-.8),.17,.165,.12),cone('tail2',(0,.7,-.84),(.02,1.02,-.98),.145,.008,.08,1),cone('tail2',(0,.62,-.8),(.07,.86,-1.04),.09,.006,.05,1),cone('tail2',(0,.62,-.8),(-.09,.84,-.98),.09,.006,.05,1)]
    A=[acc('black','head',E((0,1.278,.432),(.036,.027,.028)),n=160,h=.008),smile(g,1.226,.062,.03,1.258)]+eyes((0,1.395,.182),.058,.108,24)+scarf(1.09,.128,.01,.052,push=.045)
    # шкіряна безрукавка, пояс із пряжкою, сумка, окуляри склодува
    A+=[wear('leather',body,[B_((0,.84,0),(.3,.19,.3))],.016,.012,[Fr((0,.95,.2),(.02,.12,.17),b=.02),E((.2,1.03,0),(.095,.12,.12)),E((-.2,1.03,0),(.095,.12,.12))],n=1100),wear('leather',body,[Y((0,.635,0),(.3,.027),b=.012)],.026,.014,n=420),buckle((0,.635,.196),.036)]
    A+=[acc('brass','chest',*[E((s*.066,y,.17+(.95-y)*-.05),(.013,.013,.01)) for s in(1,-1) for y in(.78,.86)],h=.006,n=120),acc('leather','hips',B_((.185,.565,.03),(.04,.07,.065),(0,8,-10),b=.025),h=.011,n=260),acc('brass','hips',E((.228,.572,.03),(.008,.014,.014)),h=.006,n=60)]
    A+=[acc('brass','head',*[T((s*.086,1.545,.135),(.062,.016),(62,0,s*-10)) for s in(1,-1)],C((-.026,1.555,.146),(.026,1.555,.146),.011),n=760,h=.008),acc('crystal','head',*[E((s*.086,1.541,.131),(.056,.012,.056),(62,0,s*-10)) for s in(1,-1)],n=260,h=.009),acc('leather','head',T((0,1.5,-.015),(.212,.017),(17,0,0),sz=1.12),n=420)]
    A+=item(J,('leather',.008,300,[Y((0,0,-.0),(.031,.085),FWD)]),('brass',.008,900,[Y((0,0,-.1),(.036,.018),FWD),Y((0,0,.095),(.04,.012),FWD),Fr((0,0,.15),(.036,.078,.05),FWD),T((0,0,.202),(.075,.013),FWD),C((0,.03,.03),(0,.043,.03),.012),T((0,0,-.128),(.02,.005),(0,0,90))]),('glow',.008,200,[E((0,0,.197),(.066,.066,.02))]))
    return g,A,J
def bear():
    a,J=arms((.35,1.06,.02),(.26,.24),(.145,.12,.108),.12,'y',1.12);l,K=legs((.2,.46,0),(.2,),(.19,.15,.13),(.145,.075,.19));J|=K
    J|=dict(hips=V(0,.55,0),chest=V(0,.85,0),head=V(0,1.3,.06),tail=V(0,.55,-.33),tail2=V(0,.55,-.42),earL=V(.2,1.72,0),earR=V(-.2,1.72,0))
    body=[ell('hips',(0,.62,.02),(.37,.32,.33),.12),ell('chest',(0,1.0,0),(.4,.34,.32),.16),ell('hips',(0,.7,.17),(.25,.27,.2),.08,1)]
    g=body+[cone('chest',(0,1.12,-.08),(0,1.3,.02),.24,.2,.1),ell('head',(0,1.52,.06),(.275,.235,.24),.1),ell('head',(0,1.415,.27),(.15,.105,.14),.06,1),ell('head',(0,1.36,.26),(.095,.05,.1),.03,1),ell('tail',(0,.6,-.33),(.1,.1,.09),.05)]
    g+=both(lambda s,c:[ell('head',(s*.17,1.42,.12),(.12,.11,.11),.08),ell('head',(s*.115,1.645,.232),(.088,.03,.05),.035,0,(14,s*20,s*-9)),ell('ear'+c,(s*.21,1.735,.03),(.105,.105,.062),.045),cut(ell('ear'+c,(s*.213,1.735,.1),(.062,.062,.05),.02)),ell('ear'+c,(s*.212,1.73,.052),(.05,.05,.022),.02,1)])
    g+=a+l
    A=[acc('black','head',E((0,1.478,.405),(.058,.04,.036)),n=200,h=.009),smile(g,1.392,.075,.026,1.45,.009)]+eyes((0,1.56,.268),.047,.112,18)+scarf(1.245,.235,.0,.066,1,sz=1.05)
    # фартух склодува, ремінь і дзеркало з маяка за спиною
    A+=[wear('leather',body,[B_((0,.70,.3),(.25,.3,.34),b=.07),B_((0,1.05,.3),(.15,.16,.34),b=.04,k=.07)],.016,.013,[B_((0,.9,-.25),(.6,.9,.27))],n=1300,h=.015),wear('leather',body,[Y((0,.7,0),(.6,.022))],.03,.012,n=520,h=.014),buckle((0,.7,.418),.05),wear('linen',body,[B_((0,.56,.4),(.13,.075,.2),b=.03)],.034,.01,n=420,h=.013),acc('brass','hips',*[E((s*.12,.625,.385),(.014,.014,.012)) for s in(1,-1)],h=.007,n=100)]
    A+=[wear('leather',body,[B_((0,1.02,0),(.7,.026,.6),(0,0,36))],.03,.012,n=620,h=.014),acc('brass','chest',T((0,1.04,-.42),(.345,.035),(90,0,0)),T((0,1.04,-.45),(.2,.01),(90,0,0)),*[E((.345*np.cos(i*np.pi/4),1.04+.345*np.sin(i*np.pi/4),-.458),(.02,.02,.014)) for i in range(8)],n=1100,h=.013),acc('leather','chest',Y((0,1.04,-.39),(.34,.02),FWD),n=300,h=.016),acc('silver','chest',E((0,1.04,-.42),(.335,.335,.04)),n=500,h=.014)]
    # гасовий ліхтар на кільці
    R=.105;bars=[C((R*np.cos(q),-.215,R*np.sin(q)),(R*np.cos(q),-.43,R*np.sin(q)),.0095) for q in np.arange(4)*np.pi/2+np.pi/4]
    A+=item(J,('brass',.009,1700,[T((0,-.075,0),(.088,.0105),(90,0,0)),T((0,-.335,0),(R,.0075)),Fr((0,-.185,0),(.128,.03,.035)),Y((0,-.142,0),(.034,.014)),E((0,-.12,0),(.02,.02,.02)),Y((0,-.222,0),(.128,.01)),Y((0,-.44,0),(.128,.018)),Fr((0,-.47,0),(.1,.12,.014))]+bars),('glow',.011,300,[E((0,-.34,0),(.05,.075,.05)),C((0,-.3,0),(0,-.25,0),.026,.006,.03)]),('steel',.01,120,[Y((0,-.41,0),(.045,.02))]))
    return g,A,J
def owl():
    J={};l,K=legs((.12,.42,0),(.17,),(.13,.06,.045),(.08,.036,.12),.08,.7,.0);J|=K
    J|=dict(hips=V(0,.5,0),chest=V(0,.72,0),head=V(0,1.14,0),tail=V(0,.45,-.2),tail2=V(0,.36,-.42),earL=V(.2,1.6,0),earR=V(-.2,1.6,0))
    body=[ell('hips',(0,.58,0),(.24,.25,.21),.1),ell('chest',(0,.86,0),(.265,.3,.225),.14)]
    g=body+[ell('chest',(0,.76,.12),(.175,.25,.13),.05,1),ell('head',(0,1.35,0),(.31,.25,.25),.07)]
    # пір'я на грудях рядами
    for j,(y,n) in enumerate(((.93,4),(.83,5),(.73,6),(.63,5),(.54,4))):
        for i in range(n):x=(i-(n-1)/2)*.066;z=.12+.13*np.sqrt(max(.02,1-((y-.76)/.27)**2-(x/.2)**2));g.append(ell('chest' if y>.65 else 'hips',(x,y,z-.004),(.036,.05,.02),.012,1,(-14,x*160,0)))
    g+=both(lambda s,c:[ell('head',(s*.125,1.36,.16),(.15,.155,.085),.03,.9,(0,s*10,0)),cone('head',(s*.05,1.44,.23),(s*.31,1.585,.1),.034,.018,.03),cone('ear'+c,(s*.19,1.5,.02),(s*.3,1.68,-.03),.08,.045,.05),cone('ear'+c,(s*.29,1.67,-.03),(s*.39,1.82,-.07),.047,.006,.05,0,dark=.8),cone('ear'+c,(s*.24,1.56,-.02),(s*.37,1.66,-.05),.05,.006,.04)])
    for s in(1,-1):
        for i in range(9):
            q=np.radians(-70+i*31);u=V(np.cos(q)*s,np.sin(q),0)
            if u[1]>.75 or u[0]*s<-.55:continue
            p0=V(s*.13,1.36,.19)+u*.09;p1=V(s*.13,1.36,.13)+u*.172;g.append(cone('head',tuple(p0),tuple(p1),.02,.008,.014,1))
    g+=[cone('head',(0,1.335,.245),(0,1.255,.335),.044,.007,.02,0,dark=1),cone('tail',(0,.48,-.18),(0,.32,-.44),.12,.07,.08)]+[ell('tail2',(x,.31-abs(x)*.2,-.48),(.05,.022,.15),.02,0,(-22,x*120,0),dark=.4) for x in(-.09,0,.09)]+l
    for s,c in((1,'L'),(-1,'R')):
        d=V(s*.62,-.78,.06);d/=np.linalg.norm(d);a=V(s*.25,1.0,-.02);e=a+d*.24;h=e+d*.24;J['arm'+c]=a;J['fore'+c]=e;J['hand'+c]=h;z=np.degrees(np.arctan2(d[0],-d[1]))
        g+=[ell('arm'+c,tuple((a+e)/2),(.085,.2,.135),.07,0,(0,0,z)),ell('fore'+c,tuple((e+h)/2-V(0,0,.02)),(.058,.17,.12),.06,0,(0,0,z))]
        for i in range(5):g.append(cone('fore'+c,tuple(e+d*(-.06+.045*i)+V(0,0,-.08)),tuple(e+d*(.0+.055*i)+V(0,0,-.24+.018*i)),.044,.012,.022,0,dark=.55))
        for i in range(4):q=a+d*(.05+.09*i);g.append(ell('arm'+c if i<2 else 'fore'+c,tuple(q+V(s*.062,.03,.03)),(.03,.06,.062),.015,.35,(0,0,z)))
        g+=hand(c,h+d*.03,d,.062,'z',.3)
    J['item']=J['handR']
    A=eyes((0,1.365,.218),.082,.125,9)+scarf(1.105,.185,.0,.05)
    A+=[acc('brass','head',*[T((s*.125,1.365,.272),(.112,.0125),(84,0,s*-9)) for s in(1,-1)],C((-.022,1.385,.29),(.022,1.385,.29),.0115),*[C((s*.235,1.385,.255),(s*.315,1.4,.03),.0085) for s in(1,-1)],n=1100,h=.008)]
    A+=[wear('leather',body,[Y((0,.56,0),(.4,.024))],.026,.013,n=460),buckle((0,.56,.262),.036),acc('leather','hips',B_((.235,.5,.06),(.045,.07,.06),(0,20,0),b=.022),B_((.258,.545,.068),(.032,.03,.064),(0,20,0),b=.014),h=.011,n=320),acc('linen','hips',Y((-.235,.5,.07),(.026,.1),(0,0,-20)),h=.009,n=160),acc('brass','hips',Y((-.2,.594,.07),(.031,.012),(0,0,-20)),Y((-.27,.405,.07),(.031,.012),(0,0,-20)),h=.009,n=200)]
    # підзорна труба: три коліна
    A+=item(J,('brass',.008,1500,[Y((0,0,-.13),(.034,.085),FWD),Y((0,0,-.215),(.043,.014),FWD),Y((0,0,-.045),(.05,.013),FWD),Y((0,0,.125),(.052,.012),FWD),Y((0,0,.24),(.057,.11),FWD),Y((0,0,.345),(.07,.018),FWD)]),('leather',.009,340,[Y((0,0,.04),(.045,.09),FWD)]),('crystal',.009,160,[E((0,0,.36),(.058,.058,.018))]))
    return g,A,J
def stag():
    a,J=arms((.2,1.2,0),(.27,.26),(.075,.056,.046),ax='y');l,K=legs((.12,.72,0),(.36,),(.13,.065,.042),(.05,.05,.075),.09,0,.0,0);J|=K
    J|=dict(hips=V(0,.76,0),chest=V(0,1.0,0),head=V(0,1.42,.04),tail=V(0,.78,-.15),tail2=V(0,.84,-.24),earL=V(.15,1.7,0),earR=V(-.15,1.7,0))
    body=[ell('hips',(0,.78,0),(.18,.165,.17),.1),ell('chest',(0,.95,0),(.15,.17,.135),.1),ell('chest',(0,1.13,.01),(.215,.22,.18),.13)]
    g=body+[ell('chest',(0,1.12,.115),(.13,.19,.09),.06,1),cone('chest',(0,1.26,.0),(0,1.48,.03),.12,.1,.09),ell('head',(0,1.62,.04),(.17,.165,.18),.06),cone('head',(0,1.58,.12),(0,1.505,.36),.112,.06,.07,.35),ell('head',(0,1.5,.36),(.07,.055,.065),.03,1),ell('tail',(0,.85,-.2),(.055,.1,.05),.05,1,(-30,0,0))]
    g+=both(lambda s,c:[ell('head',(s*.108,1.69,.13),(.07,.024,.045),.03,0,(10,s*25,s*-14)),ell('ear'+c,(s*.255,1.69,-.02),(.135,.062,.035),.04,0,(0,s*-15,s*14)),cut(ell('ear'+c,(s*.275,1.695,.018),(.095,.036,.022),.015,0,(0,s*-15,s*14))),ell('ear'+c,(s*.26,1.69,-.002),(.08,.028,.012),.012,1,(0,s*-15,s*14)),
        ell('shin'+c,(s*.14,.2,-.005),(.058,.07,.058),.03,1),Fr((s*.14+.024*s,.055,.03),(.052,.036,.055),bone='shin'+c,k=.02,dark=1),Fr((s*.14-.024*s,.055,.03),(.052,.036,.055),bone='shin'+c,k=.008,dark=1)])
    g+=[ell('head',(x,1.77+.02*i,.1-.03*i),(.032,.05,.03),.03,.8) for i,x in enumerate((0,.03,-.03))]+a+l
    A=[acc('black','head',E((0,1.532,.418),(.046,.032,.026)),n=200,h=.008),smile(g,1.478,.044,.016,1.51,.0065)]+eyes((0,1.64,.15),.054,.118,34)+scarf(1.35,.135,.01,.05,0)
    # накидка мандрівника, застібка, пояс
    A+=[wear('cloth',body+[p for p in a if p['bone'] in('armL','armR')],[Fr((0,1.17,0),(.46,.2,.16),b=.02)],.04,.013,[B_((0,.98,.3),(.045,.26,.26),(0,0,0),b=.03)],n=1700,h=.014),acc('brass','chest',E((0,1.255,.21),(.04,.04,.018)),T((0,1.255,.21),(.043,.009),(80,0,0)),h=.008,n=300),wear('leather',body,[Y((0,.83,0),(.4,.026))],.02,.013,n=440),buckle((0,.83,.185),.036),acc('leather','hips',B_((-.2,.74,.02),(.034,.07,.06),(0,0,8),b=.02),h=.011,n=220),acc('brass','hips',E((-.236,.75,.02),(.008,.013,.013)),h=.006,n=60)]
    H=[]
    for s in(1,-1):
        pts=[V(s*.065,1.76,.0),V(s*.15,1.94,-.07),V(s*.3,2.1,-.08),V(s*.385,2.29,-.02),V(s*.37,2.46,.05)]
        for i in range(4):H.append(C(pts[i],pts[i+1],.04-.007*i,.035-.0085*i,.018))
        H+=[C(pts[1],(s*.11,2.05,.1),.026,.005,.02),C(pts[2],(s*.47,2.18,-.13),.026,.005,.02),C(pts[2],(s*.24,2.32,-.05),.024,.005,.02),C(pts[3],(s*.5,2.4,-.05),.02,.005,.018)]
    A+=[acc('crystal','head',*[dict(q,tint=1) for q in H],h=.012,n=1700),acc('brass','head',*[T((s*.075,1.79,-.005),(.042,.01),(-25,0,s*-22)) for s in(1,-1)],h=.008,n=300)]
    # посох із тригранною призмою
    A+=item(J,('wood',.009,500,[C((0,-.82,0),(0,.26,0),.019,.022)]),('leather',.008,220,[Y((0,0,0),(.027,.085))]),('brass',.0085,1100,[Y((0,-.8,0),(.026,.035)),Y((0,.27,0),(.031,.03)),C((0,.3,0),(-.095,.36,0),.013),C((0,.3,0),(.095,.36,0),.013),C((-.095,.36,0),(-.108,.53,0),.013,.01),C((.095,.36,0),(.108,.53,0),.013,.01),E((-.108,.545,0),(.018,)*3),E((.108,.545,0),(.018,)*3),T((0,.1,0),(.023,.006)),T((0,-.1,0),(.023,.006))]),('crystal',.009,420,[Tr((0,.45,0),(.105,.085),(90,0,0))]))
    return g,A,J
def hog():
    a,J=arms((.245,.84,.04),(.19,.18),(.08,.07,.06),.08,'y');l,K=legs((.15,.36,0),(.16,),(.13,.095,.08),(.1,.052,.14));J|=K
    J|=dict(hips=V(0,.45,0),chest=V(0,.66,0),head=V(0,.98,.08),tail=V(0,.5,-.28),tail2=V(0,.5,-.4),earL=V(.18,1.3,.05),earR=V(-.18,1.3,.05))
    body=[ell('hips',(0,.52,.0),(.26,.26,.25),.12),ell('chest',(0,.76,-.03),(.28,.27,.26),.14),ell('chest',(0,.64,.16),(.18,.23,.13),.06,1)]
    g=body+[ell('head',(0,1.13,.04),(.26,.22,.23),.1),ell('head',(0,1.09,.14),(.19,.15,.14),.05,.9),cone('head',(0,1.085,.22),(0,1.115,.445),.095,.032,.06,.9),ell('head',(0,1.035,.27),(.05,.03,.1),.025,1)]
    g+=both(lambda s,c:[ell('head',(s*.15,1.06,.15),(.08,.07,.07),.05,.8),ell('head',(s*.105,1.255,.215),(.075,.024,.045),.03,.3,(16,s*20,s*10)),ell('ear'+c,(s*.215,1.3,.06),(.075,.078,.042),.035,.4),cut(ell('ear'+c,(s*.22,1.3,.105),(.044,.046,.03),.015))])+a+l
    A=[acc('black','head',E((0,1.125,.468),(.04,.034,.032)),n=180,h=.008),smile(g,1.045,.06,.03,1.095)]+eyes((0,1.185,.232),.056,.103,20)+scarf(.945,.215,.055,.05,0,side=-1)
    # голки-волокна рядами: темні біля шкіри, світні на кінчиках
    Q=[];tips=[];rng=np.random.default_rng(4);N=96
    for i in range(N):
        y=1-(i+.5)/N*1.6;r=np.sqrt(max(0,1-y*y));ph=i*2.399963;d=V(r*np.cos(ph),y,r*np.sin(ph))
        if d[2]>.05 and d[1]<.78 or d[2]>.42:continue
        ce=V(0,.84,-.04) if d[1]<.3 else V(0,1.07,-.03);a0=ce+d*V(.23,.22,.21);L=.27+.05*rng.random();d2=d+V(0,.2,-.34);d2/=np.linalg.norm(d2);b0=a0+d2*L;bone='head' if d[1]>=.3 else 'chest'
        Q.append((bone,C(a0,b0,.036,.0095,.006)));tips.append((bone,E(b0+d2*.008,(.0175,)*3)))
    for bone in('head','chest'):
        A+=[acc('needle',bone,*[q for b,q in Q if b==bone],h=.013,n=2300),acc('glow',bone,*[q for b,q in tips if b==bone],h=.0085,n=1100)]
    A+=[wear('leather',body,[Y((0,.52,0),(.5,.03))],.026,.013,n=480),buckle((0,.52,.315),.042),wear('linen',body,[B_((s*.13,.75,.1),(.026,.24,.3),(0,0,s*-6)) for s in(1,-1)],.022,.01,[B_((0,.75,-.32),(.5,.5,.2))],n=700),acc('brass','chest',*[E((s*.118,.615,.268),(.02,.02,.012)) for s in(1,-1)],h=.007,n=140)]
    for s in(1,-1):A.append(acc('leather','hips',B_((s*.225,.46,.16),(.05,.062,.04),(0,s*46,0),b=.018),B_((s*.236,.498,.168),(.055,.024,.045),(0,s*46,0),b=.012),h=.011,n=300))
    A+=[acc('steel','hips',C((.2,.5,.2),(.235,.62,.21),.011),E((.24,.635,.21),(.024,.018,.014)),h=.008,n=160)]
    A+=[acc('brass','head',*[T((s*.107,1.185,.268),(.077,.0105),(80,0,s*-14)) for s in(1,-1)],C((-.032,1.195,.292),(.032,1.195,.292),.0095),*[C((s*.18,1.195,.245),(s*.245,1.22,.07),.0075) for s in(1,-1)],n=900,h=.0075)]
    # котушка оптичного волокна: латунні щоки, світне волокно, кінець стирчить уперед
    cx=lambda x:Y((x,.25,0),(.135,.0095),(0,0,90));coil=[T((x,.25,0),(rr,.0118),(0,0,90),k=.001) for x in np.linspace(-.048,.048,5) for rr in(.1,)];pts=[V(.0,.355,.03),V(.0,.385,.09),V(.0,.375,.16),V(.0,.34,.21),V(.0,.33,.27)]
    A+=item(J,('wood',.008,280,[C((0,-.12,0),(0,.07,0),.026,.021)]),('brass',.008,1500,[E((0,-.13,0),(.03,.022,.03)),Y((0,.085,0),(.026,.018)),B_((0,.105,0),(.088,.009,.02),b=.006),B_((.085,.175,0),(.007,.08,.017),b=.005),B_((-.085,.175,0),(.007,.08,.017),b=.005),cx(.068),cx(-.068),Y((0,.25,0),(.02,.1),(0,0,90)),E((.105,.25,0),(.02,.026,.026)),E((-.105,.25,0),(.02,.026,.026))]),('fiber',.0065,2300,coil+[C(p,q,.0115) for p,q in zip(pts[:-1],pts[1:])]),('white',.009,120,[E(pts[-1],(.026,.026,.032))]))
    return g,A,J
def snail():
    a,J=arms((.19,.88,.12),(.19,.19),(.066,.054,.046),.08,'y',1.35);J|=dict(legL=V(.1,.3,.1),shinL=V(.1,.15,.1),legR=V(-.1,.3,.1),shinR=V(-.1,.15,.1))
    J|=dict(hips=V(0,.3,0),chest=V(0,.6,.08),head=V(0,1.06,.14),tail=V(0,.12,-.3),tail2=V(0,.1,-.6),earL=V(.1,1.34,.16),earR=V(-.1,1.34,.16))
    body=[cone('hips',(0,.2,.08),(0,.55,.12),.2,.175,.12),cone('chest',(0,.55,.12),(0,.95,.14),.175,.14,.1),ell('chest',(0,.62,.245),(.1,.26,.07),.05,1)]
    g=[ell('hips',(0,.1,.02),(.25,.1,.46),.1,.4)]+body+[cone('tail',(0,.09,-.3),(0,.07,-.62),.15,.1,.1,.4),cone('tail2',(0,.07,-.62),(0,.05,-1.0),.09,.012,.1,.6),ell('head',(0,1.15,.16),(.235,.195,.21),.08),ell('head',(0,1.09,.3),(.15,.09,.09),.06,.7)]
    # хвиляста підошва
    for i in range(15):
        q=np.pi*(i/14)-np.pi/2;x,z=.27*np.cos(q),.02+.44*np.sin(q)
        for s in(1,-1):g.append(ell('hips',(s*x,.035,z),(.05,.034,.05),.03,.8))
    g+=both(lambda s,c:[ell('head',(s*.14,1.09,.25),(.075,.065,.07),.04,.5),cone('ear'+c,(s*.095,1.28,.16),(s*.165,1.55,.21),.04,.03,.05),ell('ear'+c,(s*.168,1.6,.215),(.088,.088,.08),.03,.5)])+a
    A=[]
    for s,c in((1,'L'),(-1,'R')):
        A+=eyeball('ear'+c,(s*.172,1.602,.262),.066,(s*.16,0,1),420);A.append(acc('black','ear'+c,*[C((s*.172+.066*np.cos(q0),1.602+.074*np.sin(q0),.292-.02*abs(np.cos(q0))),(s*.172+.066*np.cos(q1),1.602+.074*np.sin(q1),.292-.02*abs(np.cos(q1))),.0065,.0065,.003) for q0,q1 in zip(np.linspace(.5,2.6,7)[:-1],np.linspace(.5,2.6,7)[1:])],h=.0065,n=160))
    A+=[smile(g,1.07,.095,.04,None,.0085)]+scarf(.965,.142,.135,.05,0)
    # мушля-лінза: логарифмічна спіраль із ребрами, під нею латунний обід
    sh=[];n=44
    for i in range(n):
        th=i/n*2.5*2*np.pi;R=.35*np.exp(-.15*th);r=.225*np.exp(-.145*th);w=(1-np.exp(-.12*th))*.17;rib=1+.055*(i%2)
        sh.append(dict(t='ell',bone='chest',c=(0,.74+R*np.cos(th+2.6),-.25+R*np.sin(th+2.6)),r=((r*1.05+.05+w*.45)*rib,r*rib,r*rib),k=.02,tint=(i%4==0)*.9))
    A+=[dict(acc('shell','chest',*sh,h=.018,n=3600)),acc('brass','chest',T((0,.72,-.34),(.44,.02),(0,0,90)),n=760,h=.013)]
    A+=[wear('linen',body,[B_((0,.5,.3),(.15,.3,.18),b=.05)],.018,.011,n=900,h=.013),wear('leather',body,[Y((0,.6,.1),(.4,.02))],.03,.011,n=420),wear('leather',body,[B_((0,.78,.1),(.4,.018,.5),(0,0,-40))],.03,.01,n=420)]
    A+=[acc('leather','hips',B_((.235,.46,.14),(.042,.075,.08),(0,12,0),b=.022),B_((.262,.505,.146),(.026,.035,.084),(0,12,0),b=.014),h=.011,n=320),acc('silver','hips',B_((.288,.44,.152),(.005,.036,.012),(0,12,0),b=.002),B_((.288,.44,.152),(.005,.012,.036),(0,12,0),b=.002),h=.006,n=100)]
    # велика лупа
    A+=item(J,('wood',.008,320,[C((0,-.13,0),(0,.1,0),.024,.019)]),('brass',.0085,1300,[E((0,-.145,0),(.029,.024,.029)),Y((0,.115,0),(.027,.022)),T((0,.29,0),(.15,.0165),(90,0,0)),T((0,.29,.0),(.15,.009),(90,0,0),sy=.5)]),('crystal',.012,420,[E((0,.29,0),(.147,.147,.034))]))
    return g,A,J
def main():
    out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets');arg=sys.argv[1:];kinds=[k for k in('game','hero') if '--'+k in arg] or ['game','hero'];only=[a for a in arg if a[0]!='-'];blob=bytearray();meta={'bones':BONES,'beasts':{}}
    names=dict(fox=fox,bear=bear,owl=owl,stag=stag,hog=hog,snail=snail)
    for kind in kinds:
        for name,fn in names.items():
            if kind=='hero' and only and name not in only:continue
            hero=kind=='hero';g,A,J=fn();J['root']=V(0,0,0);bl=bytearray() if hero else blob
            A.sort(key=lambda a:a['mat']==M['crystal'])
            pg=[dict(mesh(lambda P,attr=False:field(g,P,attr),bounds(g),.0115 if hero else .019,15000 if hero else 5600),mat=None)]
            pa=[dict(mesh(a['F'],a['box'],a['h']*(1 if hero else 1.25),int(a['n']*(1.9 if hero else .62)),a['tone']),mat=a['mat']) for a in A]
            def pack(ps):
                cat=lambda k:np.concatenate([p[k] for p in ps]);off=0;F=[]
                for p in ps:F.append(p['f']+off);off+=len(p['v'])
                assert off<65536,off;W=cat('W');ix=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,ix,1);w/=w.sum(1,keepdims=True);st={}
                def put(k,arr):
                    while len(bl)%4:bl.append(0)
                    st[k]=[len(bl),arr.size];bl.extend(arr.tobytes())
                X=cat('v');put('p',np.round(np.c_[X,np.zeros(len(X))]*10000).astype(np.int16) if hero else X.astype(np.float32));put('n',np.round(np.c_[cat('N'),np.zeros(len(X))]*127).astype(np.int8));put('i',np.concatenate(F).astype(np.uint16));put('bi',ix.astype(np.uint8));put('bw',np.round(w*255).astype(np.uint8))
                m=np.concatenate([255*(1-np.clip(p['D'],0,1)) if p['mat'] is None else np.full(len(p['v']),p['mat']) for p in ps])
                put('a',np.round(np.c_[np.clip(cat('T'),0,1)*255,np.clip(cat('th'),0,1)*255,cat('ao')*255,m]).astype(np.uint8));return st
            d={'joints':{b:[round(float(x),4) for x in J.get(b,V(0,0,0))] for b in BONES},'hand':[round(float(x),4) for x in J['handR']],'handL':[round(float(x),4) for x in J['handL']],'glass':pack(pg),'gear':pack(pa)}
            print(kind,name,'скло',len(pg[0]['f']),'спорядження',sum(len(p['f']) for p in pa),len(bl)//1024,'КБ',flush=True)
            if hero:json.dump({**d,'b64':base64.b64encode(bytes(bl)).decode()},open(os.path.join(out,f'hero-{name}.json'),'w'))
            else:meta['beasts'][name]=d
        if kind=='game':json.dump({**meta,'b64':base64.b64encode(bytes(blob)).decode()},open(os.path.join(out,'beasts.json'),'w'))
main()
