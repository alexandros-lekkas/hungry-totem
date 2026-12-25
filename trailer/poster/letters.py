"""letters.py [name,...]: the words of the film alone, transparent, from what carve.py drew in out/words/<name>/ -> poster/words/<name>.png"""
import os, sys; from side import *
HERE=os.path.dirname(os.path.abspath(__file__)); IN=HERE+'/../out/words/'
Y={'night':1,'boat':0,'killer':0,'sale':1,'friends':160,'browser':160,'free':160,'url':1}      # 1: low in the picture, 0: high, otherwise the middle of the row in pixels
GAP=58      # between two words in one row, as inside a row
FLOOR={'sale':(205,28),'url':(150,0)}
def light(L): return np.maximum(L['fire']*.20*np.array([.95,1.45,.75],'f4')+(L['sold']*.20 if 'sold' in L else 0)-.004,0)
def rows(f):
    """The rows of letters, cut out of the picture with a little of the stone's light round them."""
    m=(f.max(-1)>.25); ys=np.where(m.any(1))[0]; cut=[ys[0]]+[v for i,v in enumerate(ys[1:]) if v-ys[i]>18]; ends=[v for i,v in enumerate(ys[:-1]) if ys[i+1]-v>18]+[ys[-1]]
    o=[]
    for a,b in zip(cut,ends):
        if b-a<30: continue
        xs=np.where(m[a:b+1].any(0))[0]; o.append(f[max(0,a-12):b+13,max(0,xs[0]-12):xs[-1]+13])
    return o
def feather(p,k=12):
    e=lambda n: np.clip(np.minimum(np.arange(n),np.arange(n)[::-1])/k,0,1); return p*(e(p.shape[0])[:,None]*e(p.shape[1])[None])[...,None]
def points(p,H):
    """The address: its dots and hyphen larger and hotter, because people type it from the screen."""
    from scipy.ndimage import label,find_objects
    m=p.max(-1)>.2; t,_=label(m); o=p.copy(); new=[]
    for i,b in enumerate(find_objects(t)):
        h,w=b[0].stop-b[0].start,b[1].stop-b[1].start
        if h>H*.45 or w*h<12: continue
        a,c=max(0,b[0].start-5),max(0,b[1].start-5); q=p[a:b[0].stop+5,c:b[1].stop+5]; dot=w<H*.2; k=1.7 if dot else 1.3
        new.append((a+q.shape[0]/2-(4 if dot else 0),c+q.shape[1]/2,small(feather(q,4),k)*(2.4 if dot else 1.9))); o[a:a+q.shape[0],c:c+q.shape[1]]*=.05
    for y,x,q in new:
        a,c=max(0,int(y-q.shape[0]/2)),max(0,int(x-q.shape[1]/2)); q=q[:o.shape[0]-a,:o.shape[1]-c]; o[a:a+q.shape[0],c:c+q.shape[1]]=np.maximum(o[a:a+q.shape[0],c:c+q.shape[1]],q)
    print('address: points',len(new)); return o
def small(p,k): return np.stack([np.asarray(Image.fromarray(p[...,i]).resize((round(p.shape[1]*k),round(p.shape[0]*k)),Image.LANCZOS)) for i in range(3)],-1)
def over(n,L,low,big=False):
    """big: rows as on the card. Otherwise one row, letters 88 pixels high (the address 80)."""
    f=light(L); h,w=f.shape[:2]; s=w/1280; R=[feather(points(p,73) if n=='url' else p) for p in rows(f)]; g=np.zeros_like(f)
    H=(73 if n=='url' else 146)
    if not big:
        k=(80 if n=='url' else 88)/H; R=[small(p,k) for p in R]; gap=GAP-int(24*k); W=sum(p.shape[1] for p in R)+gap*(len(R)-1); x=(w-W)//2; y=low if low>1 else 952 if low else 128
        for p in R: a=y-p.shape[0]//2; g[a:a+p.shape[0],x:x+p.shape[1]]=np.maximum(g[a:a+p.shape[0],x:x+p.shape[1]],p); x+=p.shape[1]+gap
    else:
        T=int(H*1.42); y=(1012-H//2-T*(len(R)-1)) if low==1 else 68+H//2
        for i,p in enumerate(R): a=y+i*T-p.shape[0]//2; b=max(0,-a); q=p[b:h-a]; x=(w-p.shape[1])//2; g[a+b:a+b+q.shape[0],x:x+p.shape[1]]=np.maximum(g[a+b:a+b+q.shape[0],x:x+p.shape[1]],q)
    core=np.minimum(g,1.6); c=g*(1.35 if big else 2.6)+G(core,5*s)*.22+G(core,14*s)*.16+G(core,46*s)*.16
    rgb=np.clip(look.film(np.maximum(c,0))-look.film(np.zeros((1,1,3)))*1.0,0,1); al=np.clip(rgb.max(-1),0,1)**.75; ink=np.clip(core.max(-1)*3,0,1)
    sh=np.clip(G(np.repeat(ink[...,None],3,-1).astype('f4'),(16 if big else 11)*s)[...,0]*(1.1 if big else 2.2),0,1)*(.72 if big else .8)      # a little dark behind the letters
    a=al+sh*(1-al); p=np.where(a[...,None]>1/510,rgb/np.maximum(a,1e-4)[...,None],0)
    return Image.fromarray((np.dstack([np.clip(p,0,1),a])*255+.5).astype('u1'),'RGBA')
if __name__=='__main__':
    for n,y in Y.items():
        d=IN+n; need=['moon','fire']+(['sold'] if n=='sale' else [])
        if (len(sys.argv)>1 and n not in sys.argv[1].split(',')) or not all(os.path.exists(f'{d}/{k}.npy') for k in need): continue
        o=over(n,load(d),y)
        # Over a bright pier these two get a dark floor.
        if n in FLOOR:
            k,low=FLOOR[n]; f=np.zeros((1080,1920,4),'u1'); g=np.clip((np.arange(1080)[:,None]-770)/170,0,1); f[...,3]=g*g*(3-2*g)*k; f[...,:3]=(5,6,12)
            up=Image.new('RGBA',o.size); up.paste(o,(0,low)); o=Image.fromarray(f); o.alpha_composite(up)
        o.save(HERE+f'/words/{n}.png'); print(n,flush=True)
