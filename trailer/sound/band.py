"""An orchestra of recorded notes (VSCO-2-CE and VCSL, both CC0) and the game's own instruments in one hall. Everything it plays is written in this folder.
o=Orch(seconds); o.note(patch,midi,at,long,vel,...); o.hit(patch,like,at,vel); o.save(name)"""
import json,os,re,numpy as np,soundfile as sf
from functools import lru_cache
from scipy import signal,ndimage
R=48000; HERE=os.path.dirname(os.path.abspath(__file__))+'/../out/sound'
IDX=json.load(open(HERE+'/index.json'))
OCT={'fid':0,'harp':0}
CENTS=json.load(open(HERE+'/cents.json')) if os.path.exists(HERE+'/cents.json') else {}
BAD=('susLong_F#5','B4_k15','Trem_E0')
BY={}
for r in IDX:
    if any(b in r['name'] for b in BAD): continue
    if 'midi' in r and 'named' in r:
        r['midi']=r['named']+OCT.get(r['patch'],12)
        r['cents']=CENTS.get(r['file'],0 if abs(r['cents'])>40 or r['patch']=='mar' else r['cents'])
    if r['patch']=='timp':
        p={'1':41.45,'2':46.82,'3':49.5,'4':52.45,'5':54.6}[r['name'][7]]; r['midi']=round(p); r['cents']=100*(p-round(p))
        if r['v']=='v1': continue
    BY.setdefault(r['patch'],[]).append(r)
ORDER={'ppp':0,'pp':1,'p':2,'soft':2,'mp':3,'med':4,'mf':4,'f':5,'loud':6,'ff':6,'fff':7}
rank=lambda v: ORDER.get(v, int(re.sub(r'\D','',v) or 1))
db=lambda x:10**(x/20)
@lru_cache(maxsize=700)
def load(f):
    x,r=sf.read(HERE+'/'+f,always_2d=True,dtype='float32'); 
    if x.shape[1]==1: x=np.repeat(x,2,1)
    return x[:,:2],r
# Where they sit: side -1..1, how deep in the hall 0..1, how wide the section is.
SEAT={'vln':(-.45,.45,.7),'vla':(.12,.5,.6),'vc':(.42,.45,.6),'cb':(.55,.55,.4),'fid':(-.25,.2,.3),'harp':(-.5,.4,.6),'folk':(-.35,.12,.7),'strum':(.3,.1,.6),'hn':(-.3,.75,.5),'tbn':(.35,.8,.5),'buzz':(.3,.75,.4),'tpt':(.1,.8,.4),'tuba':(.45,.8,.4),'fl':(-.12,.5,.3),'flnv':(-.1,.5,.3),'ob':(.08,.5,.3),'cl':(-.15,.55,.3),'bn':(.2,.55,.3),'oca':(.1,.18,.3),'rec':(.08,.2,.3),'kal':(-.08,.05,.8),'mar':(.2,.35,.7),'harm':(.25,.2,.4),'vibow':(0,.6,.9),
 'timp':(.1,.8,.5),'bd':(0,.75,.7),'frame':(-.1,.25,.6),'tom':(-.2,.6,.8),'cym':(.2,.8,.9),'crash':(.1,.8,.9),'brake':(.3,.55,.5),'anvil':(-.3,.6,.4),'slit':(.2,.3,.6),'shake':(-.4,.25,.5),'slap':(.15,.5,.5),'ratch':(.4,.5,.5),'gong':(0,.8,.9),'giant':(0,.6,.8),'didg':(0,.4,.6),'game':(0,.3,1)}
class Orch:
    def __init__(s,seconds,seed=1):
        s.n=int((seconds+4)*R); s.sec=seconds; s.g=np.random.default_rng(seed); s.b={}; s.rr={}; s.log=[]; s.stops=[]; s.free=('thumb','after','sea')
    def bus(s,fam,patch,close=False,at=0):
        side,deep,wide=SEAT[patch.split('.')[0]]; k=(fam,round(.02 if close else deep,2),0 if fam in s.free else sum(at>=x for x,_ in s.stops))
        if k not in s.b: s.b[k]=np.zeros((s.n,2),np.float32)
        return s.b[k],side,deep,wide
    def put(s,x,at,fam,patch,gain,side=None):
        b,sd,deep,wide=s.bus(fam,patch,at=at); sd=sd if side is None else side
        i=int(at*R); 
        if i<0: x=x[-i:]; i=0
        x=x[:max(0,s.n-i)]
        if not len(x): return
        m=x.mean(1); d=(x[:,0]-x[:,1])*.5*wide*.42; a=(sd+1)*np.pi/4; l,r=np.cos(a)*1.414,np.sin(a)*1.414
        # The far ear hears it a little later: that, more than loudness, is where a player sits.
        dl=int(abs(sd)*.0005*R); L=m*l+d; Q=m*r-d
        if dl: 
            if sd>0: L=np.concatenate((np.zeros(dl),L[:-dl]))
            else: Q=np.concatenate((np.zeros(dl),Q[:-dl]))
        b[i:i+len(L),0]+=L*gain; b[i:i+len(Q),1]+=Q*gain
    def _pick(s,patch,midi,vel):
        z=BY[patch]; near=min(abs(r['midi']-midi) for r in z); c=[r for r in z if abs(r['midi']-midi)<=near+.01]
        v=sorted({rank(r['v']) for r in c}); want=v[min(len(v)-1,int(vel*len(v)*.999))]; c=[r for r in c if rank(r['v'])==want]
        k=(patch,midi); s.rr[k]=s.rr.get(k,-1)+1; return c[s.rr[k]%len(c)]
    def note(s,patch,midi,at,long,vel=.6,fam=None,gain=0,env=None,att=None,rel=None,side=None,loose=.008,cents=0):
        """vel 0..1 is how hard; env: loudness along the note [(0..1, dB)...]; long in seconds."""
        r=s._pick(patch,midi,vel); x,rr=load(r['file']); s.log.append((round(at,3),patch,midi,round(long,3),round(vel,2)))
        ratio=2**((midi-r['midi']-(r['cents']-cents)/100+s.g.normal(0,.025))/12)*rr/R
        short='.sp' in patch or '.st' in patch or '.pz' in patch or patch in('kal','mar','folk','harp','strum','timp')
        rel=rel if rel is not None else (.35 if patch in('kal','folk','harp','strum') else .5 if patch=='timp' else .12 if short else .22); att=att if att is not None else (.002 if short else .04)
        need=int((long+rel+.05)*R); on=max(0,r['on']-int(.004*rr)); have=len(x)-on-4
        pos=np.arange(need)*ratio
        if pos[-1]>have:
            if short: pos=pos[pos<have]
            else:
                # Held longer than it was recorded: go back and forth over its steady middle.
                a,b=have*.35,have*.8; over=pos>b; q=(pos[over]-b)%(2*(b-a)); pos[over]=np.where(q<b-a,b-q,a+(q-(b-a)))
        near=.98<ratio<1.02; z=x[on:on+int((pos.max() if len(pos) else 0)+8)]
        y=np.stack([ndimage.map_coordinates(z[:,c],pos[None,:],order=1 if near else 3,mode='nearest') for c in(0,1)],1) if len(pos) else np.zeros((1,2))
        t=np.arange(len(y))/R; e=np.minimum(1,t/att)*np.where(t<long,1,np.exp(-(t-long)/(rel*.3)))
        if env: e=e*db(np.interp(t/max(long,.01),*zip(*env)))
        # Every recording is brought to one loudness, and how hard it is played decides the rest.
        lvl=-24+ (vel-.6)*30+gain-r['rms']; y=(y*e[:,None])*db(lvl)
        if vel<.45 and not short: sos=signal.butter(1,3500+9000*vel,'low',fs=R,output='sos'); y=signal.sosfilt(sos,y,axis=0)
        s.put(y,at+s.g.normal(0,loose),fam or FAM(patch),patch,1,side)
    def sect(s,patch,midi,at,long,vel=.6,n=2,**k):
        """More people than were recorded: again, a little apart in time, pitch and place."""
        sd=SEAT[patch.split('.')[0]][0]
        for i in range(n): s.note(patch,midi,at+(.0 if i==0 else s.g.uniform(.004,.022)),long,min(1,vel*(1 if i==0 else .93)),cents=0 if i==0 else (-1)**i*s.g.uniform(4,9),side=np.clip(sd+(0 if i==0 else (-1)**i*.22),-1,1),gain=k.get('gain',0)-(3 if n>1 else 0),**{a:b for a,b in k.items() if a!='gain'})
    def hit(s,patch,like,at,vel=.8,gain=0,long=None,rel=.3,ratio=1,back=False,fam='perc',side=None,loose=.004,lead=True):
        z=[r for r in BY[patch] if re.search(like,r['name'])]; assert z,(patch,like)
        k=(patch,like); s.rr[k]=s.rr.get(k,-1)+1; r=z[s.rr[k]%len(z)]; x,rr=load(r['file']); x=x[max(0,r['on']-int(.003*rr)):]
        if long: x=x[:int((long+rel)*rr*ratio)]
        y=signal.resample_poly(x,*frac(R/(rr*ratio)),axis=0); s.log.append((round(at,3),patch,like,long,vel))
        if long: t=np.arange(len(y))/R; y=y*np.where(t<long,1,np.exp(-(t-long)/(rel*.3)))[:,None]
        if back: y=y[::-1]*np.minimum(1,np.arange(len(y))/(.1*R))[:,None]; at-=len(y)/R
        s.put(y*db(-18+(vel-.8)*30+gain-r['rms']),at+(0 if back else s.g.normal(0,loose)),fam,patch,1,side)
    def wave(s,x,at,gain=0,fam='game',patch='game',side=0): s.put(x if x.ndim==2 else np.stack([x,x],1),at,fam,patch,db(gain),side)
    def mix(s,hall=None,trim=None,room='hall'):
        trim=trim or {}; out=np.zeros((s.n,2)); s.stem={}
        def one(item):
            (fam,deep,era),b=item
            # Only the stretch that sounds. What began before a hard stop ends with it, hall and all.
            on=np.flatnonzero(np.abs(b).max(1)>1e-7)
            if not len(on): return
            i=on[0]; ir=hallir(room,round(deep,2)); q=min(s.n,on[-1]+len(ir)); x=b[i:min(q,on[-1]+1)]*db(trim.get(fam,0)); x=np.pad(x,((0,q-i-len(x)),(0,0)))
            wet=np.stack([signal.oaconvolve(x[:,c],ir[:,c])[:q-i] for c in(0,1)],1); y=wet*2.2 if fam=='far' else x*(1-.55*deep)+wet
            if fam not in('perc','low'): y=signal.sosfilt(signal.butter(2,45,'high',fs=R,output='sos'),y,axis=0)
            if fam not in s.free and era<len(s.stops):
                c=int(s.stops[era][0]*R)-i; f=int(.018*R)
                if c+f<=0: y[:]=0
                elif c<len(y): y[max(0,c):c+f]*=np.linspace(1,0,f)[-(c+f-max(0,c)):][:len(y)-max(0,c),None]; y[c+f:]=0
            full=np.zeros((s.n,2)); full[i:q]=tone(y,fam); y=full
            return fam,y
        from concurrent.futures import ThreadPoolExecutor
        for _,d,_ in s.b: hallir(room,round(d,2))
        with ThreadPoolExecutor(4) as p:
            for r in p.map(one,list(s.b.items())):
                if r: s.stem[r[0]]=s.stem.get(r[0],0)+r[1]; out+=r[1]
        return out
EQ={'far':((900,-9,'hi'),),'hum':((420,6,1.6),(950,3,2),(1500,-14,'hi')),'strings':((260,-2.5,.8),(3200,6.5,'hi')),'brass':((330,-3,.8),(2300,8,'hi')),'winds':((3500,4,'hi'),),'perc':((250,-3,.8),(3500,9,'hi')),'close':((300,-1.5,.8),(4500,4,'hi'))}
def tone(y,fam):
    """What a mixer does to notes recorded one by one: less of the boxy middle that adds up, more air."""
    for f,g,q in EQ.get(fam,()):
        A=10**(g/40); w=2*np.pi*f/R; c=np.cos(w)
        if q=='hi':
            al=np.sin(w)/2*2**.5; k=2*A**.5*al; b=[A*((A+1)+(A-1)*c+k),-2*A*((A-1)+(A+1)*c),A*((A+1)+(A-1)*c-k)]; a=[(A+1)-(A-1)*c+k,2*((A-1)-(A+1)*c),(A+1)-(A-1)*c-k]
        else: al=np.sin(w)/(2*q); b=[1+al*A,-2*c,1-al*A]; a=[1+al/A,-2*c,1-al/A]
        y=signal.lfilter(np.array(b)/a[0],np.array(a)/a[0],y,axis=0)
    return y
def ride(y,want):
    """A hand on the fader: [(from second, LUFS wanted)...]. Within a part its own dynamics stay."""
    n=len(y); c=np.r_[[a for a,_ in want],n/R]; g=[w-measure(y[int(a*R):int(max(b,a+.55)*R)])[0] for (_,w),a,b in zip(want,c[:-1],c[1:])]; t=[];v=[]
    assert all(x<30 for x in g),('fader too far up',list(zip(want,g)))
    for (a,_),x,b in zip(want,g,c[1:]): t+=[a-.02 if a else 0,max(a,b-.10)]; v+=[x,x]
    return y*db(np.interp(np.arange(n)/R,t,v))[:,None],[round(float(x),1) for x in g]
def FAM(p): p=p.split('.')[0]; return 'strings' if p in('vln','vla','vc','cb','fid') else 'brass' if p in('hn','tbn','buzz','tpt','tuba') else 'winds' if p in('fl','flnv','ob','cl','bn','oca','rec','harm') else 'perc' if p in('timp',) else 'close'
def frac(q):
    from fractions import Fraction
    f=Fraction(q).limit_denominator(400); return f.numerator,f.denominator
@lru_cache(maxsize=64)
def hallir(kind,deep):
    """A shoebox hall by image sources for the first 90 ms, then a tail in five bands that dies as wood and air let it. `room`: a hut."""
    g=np.random.default_rng(11 if kind=='hall' else 12); big=kind=='hall'
    dims=np.array([24.,38,14]) if big else np.array([6.,7,3]); T=dict(zip((125,400,1200,3500,9000),(2.5,2.2,1.9,1.35,.75) if big else (.55,.5,.45,.35,.25)))
    n=int((3.0 if big else .8)*R); ir=np.zeros((n,2)); you=np.array([12,26.,4]) if big else np.array([3,5.,1.5]); src=np.array([12,20-14*deep,2.2]) if big else np.array([3,3.5-2*deep,1.2])
    d0=np.linalg.norm(you-src)
    for ix in range(-2,3):
        for iy in range(-2,3):
            for iz in range(-1,2):
                if ix==iy==iz==0: continue
                p=np.array([(-1)**ix*src[0]+(ix+(ix%2!=0)*0)*dims[0]+(dims[0] if ix%2 else 0)*(1 if ix>0 else 0)*0,(-1)**iy*src[1]+iy*dims[1],(-1)**iz*src[2]+iz*dims[2]])+g.normal(0,.35,3)
                v=p-you; d=np.linalg.norm(v); t=(d-d0)/343
                if t<=0 or t>.1: continue
                a=.72**(abs(ix)+abs(iy)+abs(iz))*d0/d; pan=np.clip(v[0]/d,-1,1); k=int(t*R)
                sg0=g.choice([-1,1],p=(.25,.75))
                for c,sg in((0,-1),(1,1)): 
                    j=k+int(max(0,-sg*pan)*.0006*R); w=min(24,n-j)
                    if j+24<n: ir[j:j+24,c]+=a*np.sqrt(.5+.5*sg*pan)*np.hanning(24)/6*sg0
    early=ir.copy(); t=np.arange(n)/R; tail=np.zeros((n,2)); e=[40]+[int((a*b)**.5) for a,b in zip(list(T)[:-1],list(T)[1:])]+[16000]
    for (f,t60),lo,hi in zip(T.items(),e[:-1],e[1:]):
        x=signal.sosfilt(signal.butter(2,(lo,hi),'band',fs=R,output='sos'),(lambda q:np.stack([q[:,0]+q[:,2],q[:,1]+q[:,2]],1) if f>300 else np.stack([q[:,2],q[:,2]+.3*q[:,1]],1))(g.normal(0,1,(n,3))),axis=0); tail+=x/np.sqrt(np.mean(x**2))*np.exp(-6.9*t/t60)[:,None]*(1 if f<3000 else .6)
    s0=.028 if big else .006; tail*=np.clip((t-s0*(1-.5*deep))/.05,0,1)[:,None]
    tail/=np.sqrt((tail**2).sum(0)); early/=np.sqrt((early**2).sum(0))+1e-9
    # Close by: mostly itself. Far back: mostly the hall.
    return early*(.14+.26*deep)+tail*((.10+.34*deep) if big else (.12+.25*deep))
def soft(y,top=1.15):
    """Rounds off the very tops, as tape does: a big hit gets denser instead of only being held down."""
    z=signal.resample_poly(y,4,1,axis=0); a=np.abs(z); k=top*.5; z=np.where(a>k,np.sign(z)*(k+(top-k)*np.tanh((a-k)/(top-k))),z); return signal.resample_poly(z,1,4,axis=0)[:len(y)]
def master(y,name,lufs=None,ceil=.80,fades=(.005,.05)):
    y=y-y.mean(0); n=len(y)
    if lufs is not None:
        for _ in range(3): y=y*db(lufs-measure(y)[0]); y=limit(y,ceil)
    else: y=limit(soft(y),ceil)
    a,b=int(fades[0]*R),int(fades[1]*R); y[:a]*=np.linspace(0,1,a)[:,None]; y[-b:]*=np.linspace(1,0,b)[:,None]
    sf.write(name,y,R,subtype='PCM_24'); return y
def limit(y,ceil):
    pk=np.abs(signal.resample_poly(y,4,1,axis=0)).max(1); pk=pk[:len(y)*4].reshape(-1,4).max(1); g=np.minimum(1,ceil/np.maximum(pk,1e-9))
    L=int(.0025*R); m=ndimage.minimum_filter1d(g,2*L+1); m=ndimage.uniform_filter1d(m,L)
    # Lets go slowly, in step with the music.
    z=1.0; k=1-np.exp(-1/(.09*R/32)); q=m[:len(m)//32*32].reshape(-1,32).min(1); o=np.empty(len(q))
    for i,v in enumerate(q): z=v if v<z else z+(v-z)*k; o[i]=z
    e=np.minimum(np.interp(np.arange(len(y)),np.arange(len(q))*32+16,o),m); return y*e[:,None]
def kw(y):
    a=signal.sosfilt([[1.53512485958697,-2.69169618940638,1.19839281085285,1,-1.69065929318241,.73248077421585]],y,axis=0); return signal.sosfilt([[1,-2,1,1,-1.99004745483398,.99007225036621]],a,axis=0)
def measure(y):
    p=(kw(y)**2).sum(1); c=np.concatenate(([0],np.cumsum(p))); w=int(.4*R); h=int(.1*R); i=np.arange(0,len(p)-w,h); M=-.691+10*np.log10((c[i+w]-c[i])/w+1e-12)
    a=M[M>-70]; 
    if not len(a): return -70,M
    th=-.691+10*np.log10(np.mean(10**((a+.691)/10)))-10; b=a[a>th]; return -.691+10*np.log10(np.mean(10**((b+.691)/10))),M
