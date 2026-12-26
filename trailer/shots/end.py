import sys, glob, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
O='words/'
def light(f): a=np.asarray(Image.open(f).convert('RGBA'),'f4')/255; return a[...,:3]*a[...,3:]
def cut(im,x0,x1,y0,y1,m=16):
    y0,y1,x0,x1=max(0,y0-m),y1+m,max(0,x0-m),x1+m; p=im[y0:y1,x0:x1].copy(); e=lambda n:np.clip(np.minimum(np.arange(n),np.arange(n)[::-1])/m,0,1)
    return p*(e(p.shape[0])[:,None]*e(p.shape[1])[None])[...,None]
X,Y,S=[float(v) for v in os.environ.get('AT','96,42,.637').split(',')]
def G(a,s): return np.stack([gaussian_filter(a[...,i],s) for i in range(a.shape[-1])],-1)
def small(p,k): return np.stack([np.asarray(Image.fromarray(p[...,i]).resize((round(p.shape[1]*k),round(p.shape[0]*k)),Image.LANCZOS)) for i in range(3)],-1).clip(0)
def add(g,p,x,y):
    x,y=round(x),round(y); q=p[max(0,-y):,max(0,-x):]; x,y=max(0,x),max(0,y); q=q[:g.shape[0]-y,:g.shape[1]-x]; g[y:y+q.shape[0],x:x+q.shape[1]]=np.maximum(g[y:y+q.shape[0],x:x+q.shape[1]],q)
def lines():
    P,I,B=(light(O+n+'.png') for n in ('parts-large','island-large','browser')); big=np.zeros((420,1500,3),'f4'); x=20
    for im,(a,b,c,d) in ((P,(1104,1209,70,226)),(I,(1127,1220,70,227)),(I,(1241,1360,72,218)),(B,(835,933,68,215))): add(big,cut(im,a,b,c,d,9),x-9,c-50-9); x+=b-a+17
    x+=62; add(big,cut(B,597,1321,61,221),x-16,61-50-16); add(big,cut(B,482,1436,262,434),20-16,262-50-16); w=small(big,S)
    u=light(O+'url.png'); m=u.max(-1)>.45; ys,xs=np.where(m); a=small(cut(u,xs.min(),xs.max(),ys.min(),ys.max(),14),570/(xs.max()-xs.min()))
    g=np.zeros((1080,1920,3),'f4'); h=g.copy(); add(g,w,X-20*S,Y); add(h,a,X-4,Y+400*S+12); return g,h
W,U=lines(); N=gaussian_filter(np.random.default_rng(3).normal(size=(1080,1920)).astype('f4'),9); N/=N.std(); XX=np.arange(1920)[None,:].astype('f4')
def soft(g): return G(g,10)*.55+G(g,34)*.5
WS,US=soft(W),soft(U); INK=np.clip(gaussian_filter(np.maximum(W,U).max(-1),22)*2.4,0,1)
def part(g,s,t0,long,x0,wide):
    if t0+long+.6<=t: return (g+s),1.
    d=(XX-x0)/wide+N*.02; k=(t-t0)/long; m=np.clip((k*1.08-d)/.05,0,1); hot=1+2.6*np.exp(-np.clip(k*1.08-d,0,9)*7)*(k<2.2); return (g+s)*(m*hot)[...,None],m
def put(b,tt):
    global t; t=tt
    if t<.8: return b
    a,ma=part(W,WS,.8,.75,X,820); c,mc=part(U,US,1.55,.5,X,590); r=(a+c)*(1+.03*np.sin(t*13)); y=int(Y+400*S-2); md=np.ones((1080,1920),'f4'); md[:y]*=np.broadcast_to(ma,(1080,1920))[:y]; md[y:]*=np.broadcast_to(mc,(1080,1920))[y:]
    sh=(INK*gaussian_filter(md,14)*.62)[...,None]; return 1-(1-b*(1-sh))*(1-np.clip(r,0,1))
def read(f): im=Image.open(f).convert('RGB'); return np.asarray(im if im.size==(1920,1080) else im.resize((1920,1080),Image.LANCZOS)).astype('f4')/255
done=lambda r:(np.clip(r,0,1)*255+.5).astype('u1')
def one(a): return done(put(read(a[1]),a[0]/60)).tobytes()
def png(a): Image.fromarray(done(put(read(a[1]),a[0]/60))).save(f'{sys.argv[3]}/{a[0]:04d}.png',compress_level=3)
if __name__=='__main__':
    if sys.argv[1]=='still': Image.fromarray(done(put(read(sys.argv[2]),float(sys.argv[4])))).save(sys.argv[3],quality=94)
    elif sys.argv[1]=='png':
        from concurrent.futures import ProcessPoolExecutor; os.makedirs(sys.argv[3],exist_ok=True)
        with ProcessPoolExecutor(3) as e: list(e.map(png,list(enumerate(sorted(glob.glob(sys.argv[2]+'/*.jpg'))))))
