"""Hungry, hungry, To-tem. One hook of six notes that asks, six that answer; friends sing it in major, and one note lower it is the hunter's.
Every scene has one idea: islands ring the hook a note at a time / friends clap it / somebody else answers / it climbs with the drums / it is huge and slow / title asks, everybody answers."""
import sys,json,os,hashlib,inspect; from desk import *; from arrange import *
from concurrent.futures import ProcessPoolExecutor
K.update(Dm=(38,{2,5,9}),Gm=(43,{7,10,2}),Em=(40,{4,7,11}),F=(41,{5,9,0}))
U=1/6; B=.5; OWN=os.path.dirname(os.path.abspath(__file__))      # HERE is the folder of the recordings
# (note, eighths); a chord a beat
Q=[(74,2),(69,1),(74,2),(69,1),(78,3),(76,3)]; AN=[(74,2),(69,1),(74,2),(69,1),(73,3),(74,3)]; CQ=('D','D','D','A'); CA=('Bm','G','A','D')
BR=[(71,2),(74,1),(79,3),(78,2),(76,1),(74,3),(71,2),(74,1),(78,2),(76,1),(76,3),(73,3)]; CB=('G','G','D','Bm','G','D','Em','A')
mQ=[(m-(m==78),l) for m,l in Q]; mCQ=('Dm','Dm','Bb','A'); mCA=('Dm','Bb','A','Dm')
mB=[(70,2),(74,1),(79,3),(77,2),(76,1),(74,3),(70,2),(74,1),(77,2),(76,1),(76,3),(73,3)]; mCB=('Gm','Gm','Dm','Dm','Bb','Dm','A','A')
UP=[(74,2),(69,1),(74,2),(69,1),(76,2),(73,1),(76,2),(73,1),(77,2),(74,1),(77,2),(74,1),(79,2),(76,1),(81,3)]; CUP=('Dm','Dm','A','A','Bb','Bb','A','A')      # the first two notes of the hook, a step higher every bar
FORM=dict(swoop=15,play=30,dark=32,chase=30,full=16,stop=1.0,title=4,end=10)
def form(b):
    """b: seconds of play, dark, chase, full (one arch), or scenes=[[kind, second it begins, level or None]...]; title, end. Every scene begins on the beat nearest to its cut, the stop takes the rest."""
    if 'scenes' in b:
        S=[[k,int(round(t/B)),lv] for k,t,lv in b['scenes']]; last=int(round((b['title']-1.0)/B)); e=[x[1] for x in S[1:]]+[last]; return dict(scenes=[[k,y-x,lv] for (k,x,lv),y in zip(S,e)],stop=round(b['title']-last*B,4),title=4,**(dict(laugh=h,end=h+4) if (h:=int(round((b['hood']-b['title'])/B))-4 if 'hood' in b else 0) else dict(end=max(4,2*int(round(b['end']-b['title']-2-1.2))+2))))
    n=lambda s:int(round(s/B)); sw=n(b['play']); r={'swoop':sw}; at=sw*B
    for k,e in(('play','dark'),('dark','chase'),('chase','full')): q=2*int(round((b[e]-at)/1)); r[k]=q; at+=q*B
    r['full']=n(b['title']-1.0-at); at+=r['full']*B; r['stop']=b['title']-at; r['title']=4; r['end']=max(4,2*int(round(b['end']-b['title']-2-1.2))+2); return r
FIX={('cb.pz',45):28,('cb.pz',47):24,('oca',79):16,('tbn.st',38):19,('tbn.st',45):23,('tuba',34):19,('vc',52):23,('vc.pz',55):18,('vla.tr',57):18,('vla.tr',58):18,('vln',81):19}      # recordings a little sharp, in cents (tune2.py)
class Band(Orch):
    """Players, not a machine: each one drifts a little ahead and behind, leans on the beat, bends into a long note."""
    def __init__(s,sec,seed): super().__init__(sec,seed); s.dr={}; s.fxl=[]
    def put(s,x,at,fam,patch,gain,side=None):
        only=os.environ.get('ONLY')      # ONLY=tune or ONLY=band: to weigh one against the other
        if only and (only=='tune')!=getattr(s,'tune_on',False): return
        super().put(x,at,fam,patch,gain,side)
    def note(s,p,m,*a,**k): k['cents']=k.get('cents',0)-FIX.get((p,m),0); return super().note(p,m,*a,**k)
    def lag(s,who,sd=.006): v=.72*s.dr.get(who,0)+s.g.normal(0,sd); s.dr[who]=v; return float(np.clip(v,-.016,.016))
    def sing(s,p,mel,t,v=.7,up=0,n=1,u=U,gain=0,leg=.97,scoop=0,late=.0):
        top=max(m for m,_ in mel); b=0; s.tune_on=True; gain+=getattr(s,'tg',0)
        for i,(m,l) in enumerate(mel):
            q=m+up; end=i==len(mel)-1; w=v+.05*(l>=3)-.05*(l==1)-.012*(top-m)/2-(.05 if end else 0)+s.g.normal(0,.018); d=l*u; x=t+b*u+late+s.lag(p)+(.012 if l==1 else 0)
            e=[(0,-2.5),(.12,.3),(.35,0),(.85,-1.2),(1,-3.5)] if d>.4 else [(0,-.5),(.3,0),(1,-2)]
            k=dict(env=e,rel=.16 if leg>.9 else .1,gain=gain,loose=.002)
            if n>1: s.sect(p,q,x,d*leg,w,n,**k)
            else:
                if scoop and d>.4: s.note(p,q-1,x-.045,.05,w-.1,env=[(0,-8),(1,-2)],rel=.05,gain=gain-3,loose=.001)
                s.note(p,q,x,d*leg,w,**k)
            b+=l
        s.tune_on=False
    def pluck(s,p,m,t,v,l=.4,**k): s.note(p,m,t+s.lag(p,.004),l,v+s.g.normal(0,.03),loose=.001,**k)
def two(x,f): return signal.sosfilt(signal.butter(2,f,'band',fs=R,output='sos'),x,axis=0)
def clap(o,x,v,n=5):
    """Friends clap: several pairs of hands, never quite together."""
    g=o.g; y=np.zeros((int(.34*R),2))
    for i in range(n):
        a=int((.012+abs(g.normal(0,.009)))*R); k=int(.16*R); z=g.normal(0,1,k)*np.exp(-np.arange(k)/R/g.uniform(.010,.022)); f=g.uniform(850,1500); z=two(z,(f*.7,f*2.3)); z/=np.abs(z).max(); p=g.uniform(.15,.85); y[a:a+k]+=np.stack([z*(1-p)**.5,z*p**.5],1)*g.uniform(.6,1)
    o.put(y*db(-24+22*(v-.6)),x-.012,'perc','slap',1,0)
def boom(o,x,v,deep=1):
    """Trailer drum: a big skin, one slower and lower under it, a knuckle on top, and air pushed below them."""
    v=float(v+o.g.normal(0,.015)); x=x+o.lag('boom',.002); o.hit('giant','hit_ff' if v>.84 else 'hit_f_' if v>.7 else 'hit_mf',x,v,loose=.001,ratio=.86); o.hit('bd','hit_f$' if v>.75 else 'hit_mf1',x,v-.04,loose=.001); o.hit('tom','tenor_ff_' if v>.8 else 'tenor_mf',x,v-.12,loose=.001,ratio=.8)
    if deep: low(o,x,92,43,.42,-20+24*(v-.8),'low')
def tomroll(o,x,v,step=B/6,n=6,a=0,b=.2,side=None):
    for j in range(n): o.hit('tom','tenor_f_' if j%2 else 'tenor_ff_',x+j*step+o.lag('tom',.002),v+a+(b-a)*j/n-(.07 if j%2 else 0),ratio=(1,.89,.8)[j*3//n],loose=.001)
def sub(o,x,m,l,v):
    """One round low tone with the bass: what small basses lack."""
    n=int((l+.08)*R); t=np.arange(n)/R; f=440*2**((m-69)/12); y=np.sin(2*np.pi*f*t)+.28*np.sin(4*np.pi*f*t)+.09*np.sin(6*np.pi*f*t); y=np.tanh(1.2*y)*np.minimum(1,t/.008)*np.where(t<l,np.exp(-t*.9),np.exp(-l*.9-(t-l)/.02)); o.wave(y,x,-34+24*(v-.6),'low')
def riser(o,a,b,gain,hz=(300,7000),tone=(50,74)):
    """Wind that closes in from b-a seconds away, and strings sliding up under it."""
    n=int((b-a)*R); t=np.arange(n)/n; y=np.zeros((n,2)); fs=np.geomspace(150,11000,14); c=np.geomspace(*hz,n)
    for f in fs: y+=two(o.g.normal(0,1,(n,2)),(f*.83,min(20000,f*1.2)))*np.exp(-(np.log2(f/c)/.75)**2)[:,None]*(f/1000)**-.35
    o.wave(y*(t**2.2)[:,None]*.05,a,gain,'low'); k=int((b-a)*8)
    for i in range(6): d=1+.004*(i-2.5); f=440*2**((tone[0]+(tone[1]-tone[0])*t**1.6-69)/12)*d; ph=np.cumsum(f)/R+i*.37; z=2*(ph%1)-1; z=signal.sosfilt(signal.butter(2,2600,fs=R,output='sos'),z); o.wave(z*t**2.4*.012*(1+.5*np.sin(2*np.pi*(5.5+i*.2)*t*(b-a))),a,gain,'low',side=(i-2.5)/3)
def pad(o,x,l,c,v,parts,n=2,sw=0):
    for p,lo,k in parts:
        for m in close(lo,c,k): o.sect(p,m,x-.04,l+.14,v,n,env=[(0,-3),(.4,sw),(1,-1.5)],att=.11,rel=.24)
def carry(o,x,c,l,v,parts,n=2):
    """Chords that last while they last: neighbours the same are one bow."""
    i=0
    while i<len(c):
        j=i
        while j<len(c) and c[j]==c[i]: j+=1
        pad(o,x+i*B,(j-i)*B,c[i],v(i) if callable(v) else v,parts,n); i=j
def root(c,lo=33): r=K[c][0]; return r if r>=lo else r+12
def oom(o,x,k,c,nx,v):
    """Light feet: low note, skipped note, and every second beat a step towards the next chord."""
    r=root(c); o.pluck('cb.pz',r,x,v+.04,B*.7,gain=2); o.pluck('vc.pz',r+12,x,v-.08,B*.6); sub(o,x,r,.24,v-.06)
    t=root(nx); g=r+7 if r+7<50 else r-5; g=(t+(1 if t<r else -1)*(2 if (t-2)%12 in(4,6,9,11,1) else 1)) if k%2 and t!=r else g
    o.pluck('cb.pz',g,x+2*U+.010,v-.10,U*.9); o.pluck('vc.pz',g+12,x+2*U+.010,v-.18,U*.9)
def lute(o,x,k,c,v):
    ms=close(50,c,4)
    if k%2==0:
        for i,m in enumerate(ms[:3]): o.pluck('strum',m,x+.013*i,v-.10,U*1.5)
    else:
        for i,m in enumerate(ms): o.pluck('strum',m,x+.009*i,v+.03,U*1.1)      # the chop is on two, with the hands
    for i,m in enumerate(ms[1:][::-1]): o.pluck('strum',m,x+2*U+.012+.008*i,v-.16-(k%4==0)*.05,U*.8)
def shuffle(o,x,k,v,bits):
    """kick on one, hands on two, a shaker that swings; bits: how much of it."""
    a=k%2; v+=(k%8==0)*.03
    if not a: o.hit('bd','hit_mf1',x+o.lag('bd',.002),v+.10,loose=.001); o.hit('frame','HDrumL_Hand',x,v+.04,loose=.002); low(o,x,80,45,.22,-24+20*(v-.6),'low')
    elif bits>=2: clap(o,x,v+.02,6); o.hit('frame','HDrumS_HitMuted_v3',x,v-.05,loose=.002)
    if k%8 in(3,6): o.hit('bd','hit_mp1',x+2*U,v-.04,loose=.003)
    for j in range(3): (j!=1 or bits>1) and o.hit('shake','LowFaster_Down' if j==0 else 'LowFaster_Up',x+j*U+(.010 if j==2 else 0)+o.lag('shake',.003),v-.22+(.07 if (j==0 and a) else 0)-.07*(j==1),loose=.001)
    if bits>=3:
        for j in {0:(2,),1:(1,2),2:(0,2),3:(2,)}[k%4]: o.hit('slit',f'slitdrum{1+(j+k)%2}_mp',x+j*U,v-.16+.05*(j==2),loose=.003)
def fill(o,x,v):
    for j,(q,s) in enumerate(((0,0),(1,0),(2,1),(3,1),(4,2),(5,2))): o.hit('tom','tenor_mf' if j<3 else 'tenor_f_',x+q*U/2*1.0,v-.10+.03*j,ratio=(1.12,1,.84)[s],loose=.002)
def chords(ph): return [c for p in ph for c in p]
# ---- the scenes. Each: f(o,x0,n): x0 seconds, n beats
def swoop(o,x0,n):
    # Each island rings the next note of the hook on another instrument: by the time one sees the boat one can already sing it.
    notes=[m for m,_ in Q]+[m for m,_ in AN]; calm=9; ch=chords([('D','D','Bm','Bm','G','A'),('D','D','G','G','A','D')])+['G','D','Bm','G','A','D','G']*3; ch=ch[:n]; ch[-1]='A'; k0=n-(2 if n>=14 else 1)
    ring=(('kal',0,.70),('oca',0,.60),('mar',0,.74),('fl',12,.60),('folk',0,.74),('cl',0,.62),('kal',0,.72),('rec',0,.62),('mar',12,.72),('ob',0,.58),('harp',0,.74),('oca',0,.64))
    for k in range(n):
        x=x0+k*B; p=k/n; c=ch[k]; r=root(c)
        if k<12:
            q,up,v=ring[k]; m=notes[k]
            if q in('kal','mar','folk','harp'): o.pluck(q,m+up,x,v+.05*p,.9,gain=3); o.pluck(q,m+up,x+2*U,v-.24,.4)
            else: o.note(q,m+up if m+up<=(84 if q!='ob' else 77) else m,x-.02,B*1.05,v+.08*p,env=[(0,-3),(.3,0),(1,-5)],rel=.3,gain=3)
            o.pluck('kal',m,x,.60,1.0); o.pluck('mar',m-12,x,.56+.1*p,.4)
        elif k<k0: k==12 and o.sing('oca',[(71,3),(69,3),(66,3),(67,3)][:k0-12],x,.52,scoop=1)
        else: j0=(k-k0)+(2-(n-k0)); o.sing('fl',[(69,1),(71,1),(73,1)] if j0==0 else [(76,1),(78,1),(81,1)],x,.62); [o.pluck(q,m,x+j*U,.58+.06*j,.4) for j,m in enumerate((69,71,73) if j0==0 else (74,76,78)) for q in('mar','folk')]
        o.pluck('cb.pz',r,x,.55+.12*p,.4,gain=2); sub(o,x,r,.40,.50+.10*p)
        run=[m for m in range(50,82) if m%12 in K[c][1]]; i0=int(p*6)
        for j in (range(6) if k<calm or k>=k0 else (0,2,4)): o.pluck('harp' if j%2 else 'folk',run[min(len(run)-1,i0+(j if k%2==0 else 5-j))],x+j*U/2,.36+.16*p+.05*(j==0),.6)
        o.hit('frame','HDrumL_Hand',x,.48+.14*p,loose=.002); k%2 and o.hit('shake','LowFaster_Down',x,.40+.12*p); o.hit('shake','LowFaster_Up',x+2*U+.01,.32+.14*p)
        if k>=k0 and k%2: clap(o,x,.52,4)
    carry(o,x0,ch[:n],n,lambda i:.36+.20*i/n,(('vla',57,2),('vln',66,1)),2); carry(o,x0+4*B,ch[4:n],n,lambda i:.40+.2*i/n,(('hn',50,2),),1)
    o.hit('cym','susCymb1_cresc_2s',x0+max(0,calm*B-2.0),.50,long=1.97,rel=.3); o.hit('cym','susCymb1_cresc_1s|susCymb1_cresc_1.5s',x0+n*B-1.4,.50,long=1.4,rel=.05); fill(o,x0+(n-1)*B,.70)
def play(o,x0,n):
    # Friends. One whistles the question, the gang answers and claps; the second time a clarinet has something to add; then the strings lift it.
    ph=[(CQ+CA,'a'),(CQ+CA,'b'),(CB,'c'),(CQ+CA,'d')]; full=n//8; rest=n-8*full; ch=[]
    order=[ph[i] for i in ((0,),(0,),(0,1),(0,1,2),(0,1,2,3),(0,1,2,3,3))[full]]
    if rest>=4 : order=order+[(CQ+CA,'e')]
    for q,(c,_) in enumerate(order): ch+=c
    ch=(ch+['A']*8)[:n]; ch[-1]='A'
    for k in range(n):
        x=x0+k*B; c=ch[k]; s=k//8; v=.62+.02*min(3,s); oom(o,x,k,c,ch[(k+1)%n],v); lute(o,x,k,c,.58+.02*s); shuffle(o,x,k,v,2 if s<1 else 3)
        if s>=1 and order[min(s,len(order)-1)][1]!='c':
            for j,i in enumerate((0,2,1) if k%2 else (0,1,2)): o.pluck('mar',close(62,c,3)[i],x+j*U,.50-.06*(j>0),.25)
        if k%8==7: fill(o,x,.62+.02*s)
    for s,(c,w) in enumerate(order):
        x=x0+s*8*B; left=n-8*s
        if w=='e': gang(o,x,.72,left); continue
        if w=='c':
            o.sing('vln',BR,x,.76,0,4,gain=5); o.sing('fl',BR,x,.70,0,late=.005,gain=4); o.sing('oca',BR,x,.62,0,late=.008,gain=3); o.sing('vla',[(62,3),(71,3),(69,3),(66,3),(62,3),(69,3),(67,3),(64,3)],x,.58,0,2); carry(o,x,c,8,.52,(('hn',50,1),),1); carry(o,x,c,8,.42,(('vc',50,1),),1)
            [o.pluck('harp',m,x+k*B+j*U/2,.38,.6) for k in range(8) for j,m in enumerate(close(62,c[k],4)+close(62,c[k],3)[::-1][1:])]; continue
        o.sing('oca',Q,x,.70,scoop=1); o.sing('fl',Q,x,.56,12 if w!='a' else 0,late=.004)
        if w!='a': o.sing('rec',Q,x,.5,late=.006)
        gang(o,x+4*B,.62 if w=='a' else .68,4)
        if w!='a': o.sing('cl',[(66,6),(66,3),(64,3),(62,3),(59,3),(61,3),(62,3)],x,.60)
        if w=='d': o.sing('vln',Q+AN,x,.68,0,3); o.sing('fl',Q+AN,x,.64,12); carry(o,x,c,8,.50,(('hn',50,2),('vla',57,1)),1)
def gang(o,x,v,beats):
    """The answer: everybody who is there, a little rough."""
    if beats<4: o.sing('cl',[(69,3)]*beats,x,v-.06); o.sing('bn',[(57,3)]*beats,x,v-.06); return
    for p,up,g,la in(('cl',0,0,.004),('bn',-12,1,.012),('mar',0,-1,0),('oca',0,-1,.010),('rec',0,-1,.016)): o.sing(p,AN,x,v,up,1,gain=g,late=la,leg=.86)
    o.sing('strum',AN,x,v,-12,late=.004)
    if beats>=6: [o.sing(p,[(73,3),(74,3)] if beats<8 else [(73,3),(74,3),(71,3),(73,3)],x+4*B,v-.06,up) for p,up in(('cl',0),('bn',-12))]
def sun(o,x0,n):
    # A breath of light in the dark: for once friends give the answer.
    ch=(list(CA)+['G','A']*4)[:n]
    if n>4: ch[-1]='A'
    for k in range(n): x=x0+k*B; c=ch[k]; oom(o,x,k,c,ch[(k+1)%n],.66); lute(o,x,k,c,.62); shuffle(o,x,k,.66,3); [o.pluck('mar',close(62,c,3)[i],x+j*U,.52-.05*(j>0),.25) for j,i in enumerate((0,1,2))]
    gang(o,x0,.70,4); o.sing('fl',AN,x0,.68,12); o.sing('oca',AN,x0,.68,scoop=1); o.sing('vln',AN,x0,.66,0,3); carry(o,x0,ch,n,.50,(('hn',50,2),('vla',57,1)),1); fill(o,x0+(n-1)*B,.6)
def dark(o,x0,n):
    # The same question, one note lower, all alone. What answers is not a friend, and every time it is nearer.
    s8=n//8; rest=n-8*s8; ch=['Dm']*rest; blocks=[]; pos=rest
    for i in range(s8): w='b' if (s8>=3 and i==s8-2) else 'q'; blocks.append((pos,w,i)); ch+=mCB if w=='b' else mCQ+mCA; pos+=8
    for k in range(n):
        x=x0+k*B; p=k/n; c=ch[k]; r=root(c); a=(k-rest)%2; v=.52+.16*p
        # A heart: strong, weak. It never stops.
        o.hit('bd','hit_mf1' if not a else 'hit_mp1',x,.66+.12*p-.06*a,loose=.002,ratio=.9); low(o,x,66,40,.34,-17+4*p-3*a,'low'); o.hit('bd','hit_mp1',x+U*1.05,.54+.08*p,loose=.003,ratio=.92); low(o,x+U*1.05,58,38,.26,-23+4*p,'low')
        if not a: o.pluck('cb.pz',r,x,v+.06,B*1.6,gain=2); sub(o,x,r,B*1.7,v-.02)
        else: o.pluck('vc.pz',r+12,x,v-.10,B)
        # A clock in the wood; it hurries towards the end.
        for j in ((0,) if p<.35 else (0,2) if p<.7 else (0,1,2)): o.hit('slit',f'slitdrum{(k+j)%2}_mp',x+j*U,.40+.14*p-.05*(j>0),loose=.002)
        ar=close(62,c,3)
        for j,i in enumerate((0,2,1)): (p>.25 or j==0 or k%2) and o.pluck('harp' if j else 'mar',ar[i],x+j*U,.34+.16*p-.04*(j==1),.7)
        if p>.55: [o.note('vc.sp',r+12,x+j*U,.11,.46+.24*p-.08*(j>0),loose=.004) for j in range(3)]
        if k%8==rest%8 and k: o.hit('gong','hit_p$|hit_pp$',x,.46+.1*p,long=2.5,rel=1.5)
    carry(o,x0,ch,n,lambda i:.36+.18*i/n,(('vla.tr',57,1),('vc',45,1),('vln.tr',69,1)),1)
    for b,w,i in blocks:
        x=x0+b*B; near=(i+1)/max(1,s8); o.hit('cym','susCymb1_bow',x+2*B,.42+.08*near,long=2.2,rel=1.2); w=='q' and [o.note('vibow',m,x+4*B,2.2,.42,att=.3,rel=.8) for m in (69,)]
        if w=='b':
            o.sing('vla',mB,x,.66,0,2); o.sing('cl',mB,x,.60,0,late=.006); o.sing('vc',mB,x,.62,-12,2); continue
        o.sing(*(('oca',mQ,x,.52) if i==0 else ('ob',[(m if m<78 else m,l) for m,l in mQ],x,.60)),scoop=i==0); i and o.sing('fl',mQ,x,.52)
        # his answer
        for p,up,v in(('bn',-24+12*0+0,.62),('tuba',-36,.60),('cb',-36,.62),('vc',-24,.60)): o.sing(p,AN if 1 else 0,x+4*B,v+.16*near,up+(12 if up==-36 and p=='tuba' else 0),late=.012)
        near>.6 and o.sing('tbn',AN,x+4*B,.58+.1*near,-24)
        o.note('didg',62,x+4*B,.1,.1) if 0 else None
    riser(o,x0+n*B-3,x0+n*B,-9,(250,5000),(50,69)); o.hit('bd','cresc_med',x0+n*B-2.2,.6,long=2.15,rel=.05); tomroll(o,x0+(n-1)*B,.60)
def tree(o,x0,n,a=4,b=5,single=0):
    # Up a tree. Hush: only the heart, a held breath of strings and the wooden clock. Two blows on beats a and b, and then everything runs. The hitting goes on the picture, the band answers on the beat.
    ch=['Dm']*a+['Bb','A']+['Dm','Dm','A','A','Dm','A']*3; ch=ch[:n]
    for k in range(n):
        x=x0+k*B; c=ch[k]; r=root(c)
        if k<a:
            o.hit('bd','hit_mf1' if k%2==0 else 'hit_mp1',x,.70-.04*(k%2),loose=.002,ratio=.9); low(o,x,66,40,.34,-16-3*(k%2),'low'); o.hit('bd','hit_mp1',x+U*1.05,.56,loose=.003,ratio=.92); o.hit('slit',f'slitdrum{k%2}_mp',x,.44,loose=.002); k%2==0 and o.pluck('cb.pz',r,x,.52,B*1.6,gain=2); sub(o,x,r,B*.9,.44)
        elif k<=b:
            if k==a or (k==b and not single): boom(o,x,.96); [o.sect(p,m,x,.18,.86,2,rel=.15) for p,m in(('hn.st',50),('hn.st',57),('tbn.st',45),('vc.sp',50),('vla.sp',57))]
            sub(o,x,38 if single else r,.46 if single else .3,.6); single and k>a and o.pluck('cb.pz',38,x,.6,.45,gain=2); o.hit('bd','hit_mp1',x+U*1.05,.56,loose=.003)
        else:
            boom(o,x,.90 if (k-b)%2 else .82); [o.hit('tom','tenor_f_' if j else 'tenor_ff_',x+j*U+o.lag('tom',.002),.62+.05*j,ratio=(1,.89,.8)[j],loose=.001) for j in range(3)]
            for j in range(3): o.note('cb.sp',r,x+j*U,.12,.82-.08*(j==1),gain=2,loose=.002); o.sect('vc.sp',r+12,x+j*U,.12,.82-.08*(j==1),2); sub(o,x+j*U,r,.13,.70)
            [o.note('vla.sp',close(62,c,3)[i],x+j*U/2+o.lag('vla',.003),.08,.64+.07*(j==0),loose=.001) for j,i in enumerate((0,1,2,1,2,1))]
    pad(o,x0,a*B,'Dm',.62,(('vc',45,2),('vla',57,1),('vln.tr',69,1)),2); sub(o,x0,38,a*B,.72)      # a low note is held: a hush, not a hole
    o.sing("oca",[(74,2),(69,1),(74,2),(69,1)][:max(2,min(4,2*(a//2)))],x0,.50,scoop=1)
    left=n-b-1
    if left>0: mel=[(74,2),(69,1),(76,2),(73,1),(77,2),(74,1),(79,2),(76,1)][:2*left]; mel+=[(81,3)]*(left-4); o.sing('hn',mel,x0+(b+1)*B,.80,-12,3); o.sing('vln',mel,x0+(b+1)*B,.78,0,3)
def chase(o,x0,n):
    # Now it runs. Strings saw, big drums; the hook's first two notes climb a step every bar because he gains.
    s8=n//8; rest=n-8*s8; ch=['Dm','Dm','Bb','A','Dm','Dm','A','A'][8-rest:] if rest else []; blocks=[]; pos=rest
    for i in range(s8): w=('q','u','b','q','u')[i%5] if s8>2 else ('q','u')[i]; blocks.append((pos,w,i)); ch+=dict(q=mCQ+mCA,u=CUP,b=mCB)[w]; pos+=8
    o.hit('crash','crash1_ff',x0,.66,long=1.8,rel=1); boom(o,x0,.98)
    PAT=((.92,.40,.62,.84,.46,.66),(.88,0,.60,.86,.62,.70),(.92,.44,0,.80,.50,.74),(.86,.52,.64,.90,.70,.80))      # four bars of big drums, none like the one before
    for k in range(n):
        x=x0+k*B; p=k/n; c=ch[k]; r=root(c); e=(k-rest)%8; pt=PAT[((k-rest)//2)%4][3*((k-rest)%2):][:3]
        for j,v in enumerate(pt):
            if v>=.8: boom(o,x+j*U,v+.05*p)
            elif v: o.hit('tom','tenor_f_' if v>.6 else 'tenor_mf',x+j*U+o.lag('tom',.002),v+.06+.05*p,ratio=(.89,1)[j%2],loose=.001)
        if (k-rest)%2: o.hit('brake','Hammer1_v2|Hammer_v2',x,.60+.06*p); clap(o,x,.60+.06*p,8); o.hit('frame','HDrumL_Hit_v3',x,.78)
        for j in range(6): o.hit('shake','LowFaster_Down' if j%2==0 else 'LowFaster_Up',x+j*U/2+o.lag('shake',.002),.50-.09*(j%2)+.05*(j==0)+.05*p,loose=.001)
        for j in range(3): g=.80+.06*p+(.08 if j==0 else -.06*(j==1)); q=r+(0,0,12)[j] if e!=7 else r+(0,3,4)[j]; o.note('cb.sp',r if r>=31 else r+12,x+j*U+o.lag('cb',.002),.12,g,gain=2,loose=.001); o.sect('vc.sp',q+12,x+j*U+o.lag('vc',.002),.12,g+.02,2,gain=1); sub(o,x+j*U,r,.13,g-.12)
        ar=close(62,c,3)
        for j,i in enumerate((0,1,2,1,2,1)): o.note('vla.sp',ar[i],x+j*U/2+o.lag('vla',.003),.08,.60+.10*p+.08*(j==0)-.05*(j%2),loose=.001)
        if e==7: tomroll(o,x,.66+.06*p)
    for b,w,i in blocks:
        x=x0+b*B; late=i/max(1,s8-1); b and w!='b' and o.hit('crash','crash1_mf|crash1_ff',x,.58+.06*late,long=1.6,rel=.8)
        c=ch[b:b+8]; mel=dict(q=mQ+AN,u=UP,b=mB)[w]
        o.sing('hn',mel,x,.82+.05*late,-12,3); o.sing('tbn',mel,x,.74+.06*late,-24,2) if w!='u' else o.sing('tbn',mel,x,.80,-24,2)
        o.sing('vln',mel,x,.80+.04*late,0,4); o.sing('fl',mel,x,.70,12 if max(m for m,_ in mel)<73 else 0); late>.3 and o.sing('tpt',mel,x,.74,-12,1)
        carry(o,x,c,8,.58+.10*late,(('vla.tr',57,2),('hn',50,2)),1); w=='u' and riser(o,x+4*B,x+8*B,-15)
        for k in range(8):      # brass spits between the notes
            if k in(3,7): [o.sect('tbn.st',m,x+k*B+j*U,.12,.78,2) for m in close(45,c[k],2) for j in(1,2)]
    if rest:
        x=x0; [o.sect('hn.st',m,x+j*B,.2,.84,2) for m in(50,57) for j in range(0,rest,2)]; o.sing('vln.tr',[(74,3*rest)],x,.60,0,2,leg=1)
def full(o,x0,n):
    # Sold. The tune at half its speed, over everything running at full speed; in its last two bars only the climb is left.
    slow=[(74,3),(69,3),(74,3),(69,3),(77,6),(76,6)] ; ans=[(74,3),(69,3),(74,3),(69,3),(73,6),(74,6)]; ch=(['Dm','Dm','Gm','Gm','Bb','Bb','A','A']+['Dm','Dm','Bb','Bb','A','A','A','A'])
    if n<14: ch=ch[:8]+['Bb','Bb','A','A','A','A'][:max(0,n-8)]
    ch=(ch+['A']*8)[:n]; ch[-1]='A'; o.hit('crash','crash1_ff',x0,.80,long=2.2,rel=1.2); o.hit('gong','hit_ff$',x0,.62,long=2.5,rel=1.5)
    for k in range(n):
        x=x0+k*B; p=k/n; c=ch[k]; r=root(c); boom(o,x,.98 if k%2==0 else .88); boom(o,x+2*U,.74+.1*p,0); last=n-k
        for j in range(6): o.hit('tom','tenor_f_' if j%2 else 'tenor_ff_',x+j*U/2+o.lag('tom',.002),.58+.16*p+(.08 if j in(0,3) else 0)-(.07 if j%2 else 0),ratio=(1,.89,.8,1,1.12,.89)[j] if last<=4 else (.89 if j<3 else 1),loose=.001)
        if k%2: o.hit('brake','Hammer1_v2|Hammer_v2',x,.70); clap(o,x,.68,9)
        for j in range(6): o.hit('shake','LowFaster_Down' if j%2==0 else 'LowFaster_Up',x+j*U/2+o.lag('shake',.002),.66-.09*(j%2)+.05*(j==0),loose=.001)
        k%4==0 and k and o.hit('crash','crash1_mf|crash1_ff',x,.66,long=1.6,rel=.8)
        for j in range(3): g=.90-.08*(j==1)+.04*(j==0); o.note('cb.sp',r if r>=31 else r+12,x+j*U,.12,g,gain=2,loose=.002); o.sect('vc.sp',r+12,x+j*U,.12,g,2,gain=1); sub(o,x+j*U,r,.13,g-.12)
        ar=close(62+(12*(last<=4)),c,3); [o.note('vln.sp',ar[i],x+j*U/2+o.lag('vs',.003),.08,.72+.1*p+.07*(j==0),loose=.001) for j,i in enumerate((0,1,2,1,2,1))]
        o.note('tuba',root(c,34),x,B*.8,.80) if k%2==0 else None
    mel=[];q=0
    body=slow+(ans if n>=16 else [])
    for m,l in body:
        if q<3*n: mel.append((m,min(l,3*n-q))); q+=l
    left=3*n-sum(l for _,l in mel)
    if left>0:      # what is left climbs
        up=[(74,2),(69,1),(76,2),(73,1),(77,2),(74,1),(79,2),(76,1),(81,3),(81,3),(81,3),(81,3)]; z=0
        for m,l in (up if left>=12 else up[-3:]):
            if z+l<=left: mel.append((m,l)); z+=l
        if z<left: mel.append((81,left-z))
    for p,u_,v,c in(('hn',-12,.92,4),('tbn',-24,.88,3),('tpt',-12,.84,2),('vln',0,.92,5),('fl',0,.80,1),('vla',-12,.84,2)): o.sing(p,mel,x0,v,u_,c,leg=.99)
    carry(o,x0,ch,n,.70,(('hn',50,2),('vla.tr',57,2),('vc',45,2)),2); riser(o,x0+max(0,n*B-4),x0+n*B,-3,(300,9000),(50,86)); [o.note('timp.r',m,x0+n*B-2,2,.8,env=[(0,-14),(1,3)],rel=.05) for m in(45,)]; o.hit('cym','susCymb1_cresc_2s',x0+n*B-2.0,.80,long=1.99,rel=.03)
def halt(o,x,n):
    boom(o,x,1.0); blow(o,x,.98,.3,(38,45,50,57,62)); [o.sect(p,m,x,.16,.9,3,rel=.1) for p,m in(('vln',74),('vln',69),('hn',62),('tbn',50))]
def title(o,x0,n):
    # The title asks, as large as there are players: Hungry, hungry, To-tem.
    boom(o,x0,1.0); blow(o,x0,1.0,2.4,(38,45,50,57,62)); low(o,x0,100,30,1.4,-6)
    for p,u_,v,c in(('hn',-12,.95,4),('tbn',-24,.90,3),('tpt',-12,.88,2),('vln',0,.93,5),('vln',12,.0,0),('fl',0,.82,1),('vla',-12,.84,2),('mar',0,.8,1)):
        if c: o.sing(p,Q,x0,v,u_,c,leg=.98)
    carry(o,x0,CQ,4,.74,(('hn',50,2),('vla',57,2),('vc',45,2)),2)
    for k in range(4): x=x0+k*B; c=CQ[k]; r=root(c); k and boom(o,x,.92 if k%2==0 else .82); oom(o,x,k,c,CQ[(k+1)%4],.82); lute(o,x,k,c,.72); k and shuffle(o,x,k,.76,3); k==3 and fill(o,x,.80)
def laugh(o,x0,n):
    # Everybody answers the title and goes up with the balloon, a step a beat; on beat n the hunter stands there: a sting, and he says To-tem himself, two dry notes on the beat.
    m=min(4,n-4); m=max(m,0); ch=list(CA)[:m]+['D','Em','G','A','Bm','G','Em','A','A','A','A','A'][:n-m]; ch=ch[:n]
    if n-m>=2: ch[-1]='A'
    for k in range(n):
        x=x0+k*B; c=ch[k]; p=max(0,k-m)/max(1,n-m); lute(o,x,k,c,.66); shuffle(o,x,k,.68 if k<m else .60,3)
        if k<m: oom(o,x,k,c,ch[k+1] if k+1<n else 'A',.72)
        else: o.pluck('cb.pz',root(c),x,.70,.4,gain=2); sub(o,x,root(c),.3,.60)
        ar=[q for q in range(62+int(12*p),100) if q%12 in K[c][1]][:6]; [o.pluck('harp' if j%2 else 'mar',min(q,95 if j%2 else 90),x+j*U/2,.52+.10*p,.5) for j,q in enumerate(ar)] if k>=m else [o.pluck('mar',close(62,c,3)[i],x+j*U,.56-.05*(j>0),.25) for j,i in enumerate((0,1,2))]
    if m: gang(o,x0,.74,4); [o.sing(p,AN[:6],x0,v,u_,c) for p,u_,v,c in(('oca',0,.72,1),('fl',12,.70,1),('vln',0,.72,3))]
    up=[(74,2),(69,1),(76,2),(71,1),(79,2),(74,1),(81,2),(76,1),(83,2),(78,1),(83,2),(79,1),(85,2),(81,1)]; k=n-m; mel=up[:2*max(0,min(7,k)-1)]; left=3*k-sum(l for _,l in mel); mel+=[(85 if k>6 else 81,left)]
    for p,u_,v,c in(('vln',0,.76,4),('fl',0,.70,1),('oca',-0,.66,1),('hn',-12,.66,2)): o.sing(p,[(min(a,84) if p in('oca','fl') and False else a,l) for a,l in mel],x0+m*B,v+0,u_ if p!='oca' else 0,c)
    carry(o,x0,ch,n,.54,(('hn',50,2),('vla',57,2)),1); o.hit('cym','susCymb1_cresc_2s',x0+n*B-2.0,.62,long=1.98,rel=.02)
    x=x0+n*B; boom(o,x,.94); [o.sect(p,q,x,.42,.86,3,rel=.25) for p,q in(('hn',50),('hn',53),('tbn',45),('tbn',38),('vc',50),('vla',57))]; o.sect('vln.tr',74,x,.9,.62,3,rel=.3); o.sect('vln.tr',77,x,.9,.62,2,rel=.3); o.note('tuba',38,x,.5,.84); o.hit('gong','hit_mf',x,.60,long=1.2,rel=.8)
    for k,q in((1,49),(2,50)):
        y=x+k*B; o.note('bn.st',q,y,.22,.86,gain=5,loose=.002); o.note('bn.st',q-12,y,.22,.86,gain=5,loose=.002); o.note('tuba.st',q-12,y,.22,.84,gain=4,loose=.002); o.pluck('cb.pz',q-12,y,.90,.4,gain=4); o.pluck('mar',q+12,y,.80,.4,gain=3); o.pluck('vc.pz',q,y,.86,.4,gain=3); o.hit('bd','hit_mf1',y,.74,loose=.002); k==2 and (o.hit('slit','slitdrum0_ff',y,.70),thumb(o,y+.02,62))
def end(o,x0,n):
    # and everybody answers, dancing. The last beat but one is a rest with a grin in it.
    m=n-2; ch=list(CA)+list(CQ+CA)*3; ch=ch[:m]; tail={4:CA,2:('A','D'),0:()}
    for k in range(m): x=x0+k*B; c=ch[k]; oom(o,x,k,c,ch[(k+1)%m] if k<m-1 else 'D',.72); lute(o,x,k,c,.66); shuffle(o,x,k,.70,3); [o.pluck('mar',close(62,c,3)[i],x+j*U,.56-.05*(j>0),.25) for j,i in enumerate((0,1,2))]; k==m-1 and fill(o,x,.70)
    k=0
    while k<m:
        x=x0+k*B; an=(k//4)%2==0; mel=AN if an else Q; q=0; z=[]
        for a,l in mel:
            if q<3*(m-k): z.append((a,l)); q+=l
        if an: gang(o,x,.72,4) if m-k>=4 else None
        for p,u_,v,c in(('oca',0,.72,1),('fl',12,.70,1),('vln',0,.72,3),('cl',0,.64,1)): o.sing(p,z,x,v,u_,c)
        k+=4
    carry(o,x0,ch,m,.54,(('hn',50,2),('vla',57,1)),1); x=x0+m*B      # last note
    boom(o,x,.80,0); blow(o,x,.60,.8,(50,57,62)); lute(o,x,0,'D',.82); clap(o,x,.80,9); sub(o,x,38,.35,.8); [o.note(p,q,x,.30,v,rel=.25,loose=.003) for p,q,v in(('fl',86-12,.7),('oca',74,.72),('mar',74,.78),('mar',62,.78),('cb.pz',38,.88),('cl',66,.66),('strum',62,.8))]; [o.sect('vln',q,x,.30,.80,3,rel=.25) for q in(74,78)]
SCENE=dict(tree=tree,laugh=laugh,sun=sun,swoop=swoop,play=play,dark=dark,chase=chase,full=full,halt=halt,title=title,end=end)
LV=dict(tree=-18.5,laugh=-16.5,sun=-17.5,swoop=-19.5,play=-18,dark=-21.5,chase=-16,full=-13.7,halt=-13.5,title=-13.8,end=-16.8); LEAD=4.2
TG=dict(tree=3,laugh=3,sun=2,play=1.5,dark=2.5,chase=3.5,title=2,end=3)      # how far the tune is lifted out of the band, dB
def source(kind):
    s=open(__file__).read().split('# ---- the scenes')[0]; return s+''.join(inspect.getsource(f) for f in(SCENE[kind],gang))+repr(TG.get(kind,0))
def one(a):
    (name,lv,_),n,sec,seed=a; os.makedirs(OWN+"/cache",exist_ok=True); tag=f"{OWN}/cache/sc-{hashlib.md5((repr((name,n,seed))+source(name.split(':')[0])).encode()).hexdigest()[:14]}.npy"
    if os.path.exists(tag): y=np.load(tag); return fade(a,y,lv,sec)      # a scene that did not change is not played again
    o=Band(sec+LEAD+3.2,seed); kind,*w=name.split(':'); o.tg=TG.get(kind,0); SCENE[kind](o,LEAD,n,*map(int,w)); y=o.mix(trim=dict(TRIM,low=-2)); np.save(tag+f'.{os.getpid()}.npy',y.astype(np.float32)); os.replace(tag+f'.{os.getpid()}.npy',tag); return fade(a,y,lv,sec)
def fade(a,y,lv,sec):
    p=y[int(LEAD*R):int((LEAD+max(sec,.4))*R)]; lv=LV[a[0][0].split(':')[0]] if lv is None else lv; g=lv-measure(p)[0]; return a[0],(y*db(g)).astype(np.float32),g
def warm(y):
    """The desk: a little body, less fizz, one gentle hand on the whole band."""
    y=signal.sosfilt(signal.butter(3,38,'high',fs=R,output='sos'),y,axis=0); lo=signal.sosfilt(signal.butter(1,170,fs=R,output='sos'),y,axis=0); hi=signal.sosfilt(signal.butter(1,6500,'high',fs=R,output='sos'),y,axis=0); mid=signal.sosfilt(signal.butter(1,(1500,5000),'band',fs=R,output='sos'),y,axis=0); y=y+lo*.05+mid*.30-hi*.12
    k=480; e=np.sqrt((kw(y)**2).sum(1)[:len(y)//k*k].reshape(-1,k).mean(1)); z=0; g=[]
    for v in e: z+=(v-z)*(.35 if v>z else .045); q=20*np.log10(z+1e-6); g.append(-.35*max(0,q+17))
    return y*db(np.interp(np.arange(len(y)),np.arange(len(g))*k+k/2,g))[:,None]
def plan(F):
    t=0; at={}; jobs=[]; mark={}
    for i,(k,n,lv) in enumerate(F.get('scenes') or [[k,F[k],None] for k in('swoop','play','dark','chase','full')]): key=(k,lv,i); at[key]=t; mark[k if k not in mark else f'{k}@{i}']=round(t,3); jobs.append((key,n,n*B,70+i)); t+=n*B
    for i,k in enumerate(('halt','title','end')):
        L=k=='end' and F.get('laugh'); key=('laugh' if L else k,None,20+i); at[key]=at[k]=t; jobs.append((key,L or F.get(k,0),max(.8,F.get(k,0)*B),90+i)); t+=F['stop'] if k=='halt' else F[k]*B
    return at,jobs,mark
def jobs_of(F): return plan(F)[1]
def track(F=FORM):
    at,jobs,mark=plan(F)
    whole=at['end']+(F['end']-2)*B+2.2; mark.update({'title':round(at['title'],3),'end':round(at['end'],3),'last stroke':round(at['halt'],3),'silence':round(at['halt']+.24,3),'last note':round(at['end']+(F['end']-2)*B,3),'whole':round(whole,3)}); y=np.zeros((int((whole+12)*R),2)); cut=int(mark['silence']*R); tt=int(at['title']*R)
    with ProcessPoolExecutor(int(os.environ.get('POOL','4'))) as p:
        for name,z,g in p.map(one,sorted(jobs,key=lambda j:-j[2])):
            i=int(round((at[name]-LEAD)*R)); z=z[max(0,-i):]; i=max(0,i); z=z[:len(y)-i].astype(float); print(f'{name[0]:9s} {at[name]:.2f} fader {g:.1f}')
            if name[0] in('title','end','laugh'): z[:max(0,tt-i-int(.02*R))]=0
            else:
                f=int(.03*R); c=cut-i
                if c<len(z): z[c-f:c]*=np.linspace(1,0,f)[:,None]; z[c:]=0
            y[i:i+len(z)]+=z
    return warm(y[:int(whole*R)]),mark
