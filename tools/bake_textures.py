#!/usr/bin/env python3
"""Процедурні безшовні текстури: колір (webp, альфа = гладкість) + нормалі. Усе згенеровано кодом, сторонніх ресурсів немає."""
import numpy as np, os
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt as edt
from scipy.spatial import cKDTree
OUT=os.path.join(os.path.dirname(__file__),'..','assets','tex');os.makedirs(OUT,exist_ok=True)
rng=np.random.default_rng(11)
def noise(n,beta=2.,lo=1,hi=9e9):
    f=np.fft.fftfreq(n)*n;r=np.hypot(*np.meshgrid(f,f));r[0,0]=1;a=r**(-beta/2)*((r>=lo)&(r<=hi));z=np.fft.ifft2(a*np.exp(2j*np.pi*rng.random((n,n)))).real;z-=z.min();return z/z.max()
W=dict(mode='wrap')
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;l=np.sqrt(dx*dx+dy*dy+1);return np.stack([-dx/l*.5+.5,dy/l*.5+.5,1/l*.5+.5],-1)
def save(name,col,rough,h,s,size=None):
    c=np.clip(np.dstack([col,1-rough]),0,1);im=Image.fromarray((c*255).astype(np.uint8),'RGBA');nm=Image.fromarray((normal(h,s)*255).astype(np.uint8))
    im.convert('RGB').save(f'{OUT}/{name}.webp',quality=84);Image.fromarray((np.dstack([np.asarray(nm)[...,0],np.asarray(nm)[...,1],np.clip(rough,0,1)*255]).astype(np.uint8))).save(f'{OUT}/{name}_n.webp',quality=86);print(name,os.path.getsize(f'{OUT}/{name}.webp')//1024,os.path.getsize(f'{OUT}/{name}_n.webp')//1024)
mix=lambda a,b,t:a+(b-a)*t[...,None]
C=lambda s:np.array([int(s[i:i+2],16) for i in(0,2,4)])/255
def bricks(n,rows,cols,gap,shift=.5,jit=0.):
    y,x=np.mgrid[0:n,0:n]/n;r=np.floor(y*rows).astype(int);xx=(x*cols+(r%2)*shift)%cols;c=np.floor(xx).astype(int);fy=(y*rows)%1;fx=xx%1;hx,hy=n/cols,n/rows
    wob=(noise(n,2.2,4,60)-.5)*gap*1.6;d=np.minimum(np.minimum(fx,1-fx)*hx,np.minimum(fy,1-fy)*hy)+wob;idv=rng.random((rows,cols))[r,c];id2=rng.random((rows,cols))[r,c];return np.clip((d-gap)/(gap*1.6),0,1),idv,id2,fx,fy
def voronoi(n,k,relax=6):
    p=rng.random((k,2))
    for _ in range(relax):
        q=np.concatenate([p+[i,j] for i in(-1,0,1) for j in(-1,0,1)]);g=rng.random((40000,2));_,i=cKDTree(q).query(g);i%=k;s=np.zeros((k,2));cnt=np.bincount(i,minlength=k)
        near=q[cKDTree(q).query(g)[1]];off=g-near;np.add.at(s,i,off);p=(p+s/np.maximum(cnt,1)[:,None])%1
    q=np.concatenate([p+[i,j] for i in(-1,0,1) for j in(-1,0,1)]);y,x=np.mgrid[0:n,0:n]/n;w=np.stack([(noise(n,2.4,3,40)-.5),(noise(n,2.4,3,40)-.5)],-1)*.03;d,i=cKDTree(q).query(np.stack([x,y],-1)+w,k=2);return (d[...,1]-d[...,0])*n,i[...,0]%k
def works(n=1024):
    # великі керамічні плити цеху, потерті, з жолобками від візків
    m,a,b,fx,fy=bricks(n,8,8,2.6,.0);chk=((np.floor(np.mgrid[0:n,0:n][0]/n*8)+np.floor(np.mgrid[0:n,0:n][1]/n*8))%2)
    g=noise(n,1.6);f=noise(n,.9,20);st=noise(n,2.6,2,30);c=mix(C('7a5c54'),C('634a48'),a);c=mix(c,C('9c8272')*np.ones(3),chk*.38);c=c*(.8+.4*g[...,None])*(.92+.16*f[...,None]);wear=np.clip((st-.55)*4,0,1);c=mix(c,C('a98d78'),wear*.3);soot=np.clip((noise(n,2.4,2,20)-.58)*4,0,1);c=mix(c,C('38231f'),soot*.5)
    c=mix(C('55392f')*np.ones((n,n,3)),c,m);chips=np.clip((noise(n,1.4,18)-.7)*9,0,1);h=m*3+g*1.4+f*.6-chips*1.5+a*1.2;c*=1-.3*chips[...,None]
    save('floor_works',c,.62-.3*wear*m+.2*(1-m),h,1.1)
def garden(n=1024):
    d,i=voronoi(n,46);m=np.clip((d-7)/12,0,1);t=rng.random(46)[i];g=noise(n,1.7);f=noise(n,.9,20);c=mix(C('8f978a'),C('b9b39c'),t)*(.76+.45*g[...,None])*(.93+.14*f[...,None]);moss=noise(n,2.1,3);mm=np.clip((1-m)*1.2+np.clip((moss-.56)*5,0,1)*.75,0,1);mc=mix(C('3f5a2c'),C('7d9443'),noise(n,1.2,8));c=mix(c,mc,mm);h=m*3.4+g*1.6+f*.7+mm*noise(n,.8,30)*3+t;save('floor_garden',c,.5+.4*mm-.15*g,h,1.)
def roof(n=1024):
    m,a,b,fx,fy=bricks(n,10,6,3.5,.5);g=noise(n,1.7);f=noise(n,.8,24);c=mix(C('4c5268'),C('6a6f86'),a)*(.75+.45*g[...,None])*(.9+.2*f[...,None]);c=mix(C('23263a')*np.ones((n,n,3)),c,m);s=noise(n,2.3,2);sn=np.clip((s-.6+.1*(1-m))*5,0,1)*.8;sg=noise(n,1.5,12);c=mix(c,C('b9c4e2')*(.9+.12*sg[...,None]),sn);h=(m*2.4+(1-fy)*1.6+f*.8+g)*(1-sn)+sn*(4.2+sg*1.4);save('floor_roof',c,.55-.2*(1-sn)*g+.25*sn,h,1.)
def brick(n=512):
    m,a,b,fx,fy=bricks(n,10,5,4);g=noise(n,1.5);f=noise(n,.8,16);c=mix(C('a4583c'),C('7c3a2c'),a);c=mix(c,C('c98f62')*np.ones(3),(b>.82)*.6)*(.75+.5*g[...,None])*(.9+.2*f[...,None]);c=mix(C('c5ae92')*(.6+.4*g[...,None]),c,m);save('brick',c,.8-.1*m,m*3+f*1.2+g+a,1.)
def stone(n=512):
    m,a,b,fx,fy=bricks(n,4,2,4,.5);g=noise(n,1.7);f=noise(n,.8,14);c=mix(C('8c93a8'),C('aab0bf'),a)*(.72+.5*g[...,None])*(.92+.16*f[...,None]);c=mix(C('4a4f62')*np.ones((n,n,3)),c,m);save('stone',c,.75*np.ones((n,n)),m*4+g*2.4+f*1.2,1.)
def leaves(n=512):
    k=520;p=rng.random((k,2));H=np.zeros((n,n));Cc=np.zeros((n,n,3))+C('16301c');yy,xx=np.mgrid[0:n,0:n]/n
    for j in range(k):
        s=.03+.035*rng.random();an=rng.random()*6.28;dx=(xx-p[j,0]+.5)%1-.5;dy=(yy-p[j,1]+.5)%1-.5;b=(abs(dx)<s)&(abs(dy)<s)
        u=dx[b]*np.cos(an)+dy[b]*np.sin(an);v=-dx[b]*np.sin(an)+dy[b]*np.cos(an);w=s*.42*np.cos(np.clip(u/s,-1,1)*1.57);q=np.abs(v)<w;z=j/k+.25*(1-np.abs(v)/np.maximum(w,1e-6))+.15*u/s;hb=H[b];cb=Cc[b];hb[q]=z[q]
        t=rng.random();base=C('2f6a34')*(1-t)+C('86a83e')*t;shade=(.5+.6*j/k)*(1-.25*(np.abs(v[q])<s*.03));cb[q]=base*shade[:,None];H[b]=hb;Cc[b]=cb
    save('leaves',Cc,.45*np.ones((n,n)),H*9,1.2)
def wood(n=512):
    y,x=np.mgrid[0:n,0:n]/n;r=np.floor(y*5).astype(int);fy=(y*5)%1;w=noise(n,2,1,20);ph=rng.random(5)[r];gr=.5+.5*np.sin((fy*7+ph*9+w*5+.6*np.sin(x*6.283+ph*6))*6.283*.8);st=np.stack([noise(n,1.2,4)]*1)[0];st=gf(st,(0,9),**W);st=(st-st.min())/(st.max()-st.min());m=np.clip((np.minimum(fy,1-fy)*n/5-2.5)/4,0,1);c=mix(C('8a5a34'),C('bd8a55'),gr*.5+st*.5)*(.8+.25*rng.random(5)[r][...,None]);c=mix(C('2b1a12')*np.ones((n,n,3)),c,m);save('wood',c,.6*np.ones((n,n)),m*3+gr*.5+st*1.6,1.)
def metal(n=512):
    g=noise(n,1.8);f=noise(n,.9,20);v=np.clip((noise(n,2.2,2)-.5)*4,0,1);c=mix(C('8a5b34')*np.ones((n,n,3)),C('4f9184'),v)*(.78+.4*g[...,None])*(.92+.16*f[...,None]);save('metal',c,.38+.4*v,f*1.2+g*1.5+v*1.2,1.)
for f in(works,garden,roof,brick,stone,leaves,wood,metal):f()
