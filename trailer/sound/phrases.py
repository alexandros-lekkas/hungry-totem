"""What the band can do at once: run, blow, sink, snap."""
import sys
from themes import *
S=T['B']; HOOK,ANS,CH,CA=S['hook'],S['ans'],S['ch'],S['ca']; WH,WA,WC,WCA=S['wh'],S['wa'],S['wch'],S['wca']
GROW=[(69,2),(66,1),(69,2),(66,1),(67,1),(66,1),(64,1),(62,3)]
OP=[('D',6),('G',2),('A',1),('D',3)]     # the fire: no shadow in the harmony yet
def run(o,t,end,n8,tune_=None,ch=WC,full=1,v=1):
    """The hunt. n8 eighths from t to end; low strings never rest, the tune lies over them twice as slow."""
    e8=(end-t)/n8; z=2*e8
    if tune_:
        b=0
        for m,l in tune_:
            a=t+b*z; d=l*z*.93; e=[(0,2),(.12,0),(.5,-2),(1,-1)]
            o.sect('hn',m,a,d,.97*v,4,env=e,gain=1); o.sect('tbn',m-12,a,d,.97*v,3,env=e); o.note('tuba',max(34,m-24),a,d,.85,env=e)
            if full: o.sect('tpt',m+12 if m+12<=83 else m,a,d,.94*v,2,env=e); o.sect('vln',min(86,m+12),a,d,.95,3,env=e)
            b+=l
    for j in range(n8):
        c=at(ch,j/2); r=K[c][0]; a=t+j*e8; p=j%6; acc=p in(0,3); fig=[0,0,1,0,0,6 if c=='Dx' else 1][p]; n=r+fig
        o.note('cb.sp',n if n>=31 else n+12,a,.12,.97 if acc else .76,gain=2); o.sect('vc.sp',n+12,a,.12,.98 if acc else .8,2,gain=3); o.sect('vla.sp',n+24,a,.11,.92 if acc else .72,2,gain=1)
        if p==0: o.hit('bd','hit_f$',a,.88); o.note('timp',41 if c=='Dx' else 42,a,.7,.92)
        elif acc: o.note('timp',47 if c=='Dx' else 46,a,.5,.84); o.hit('giant','hit_f_',a,.74)
        o.hit('tom','tenor_ff_' if acc else 'tenor_mf',a,.82 if acc else .58)
        if p%2: o.hit('frame','HDrumL_Hit_v3',a,.72)
        if full and p==3: o.hit('brake','Hammer_v3|Hammer1_v2',a,.74)
    b=0
    for c,l in ch:
        l=min(l,n8/2-b)
        if l<=0: break
        for m in close(74,c,3): o.note('vln.tr',m,t+b*z,l*z,.82*v,env=[(0,1),(.3,-2),(1,2)],gain=1)
        b+=l
def blow(o,t,size=1.0,ring=2.2,brass=(38,44,50,56,62)):
    """Three layers: skin and earth, iron, people."""
    o.hit('bd','hit_ff',t,.98*size); o.hit('giant','hit_ff',t,.95*size); o.note('timp',41,t,1.6,.98*size); o.hit('tom','tenor_fff',t,.9*size)
    o.hit('gong','hit_ff$',t,.72*size,long=ring*1.3,rel=2); o.hit('crash','crash1_ff',t,.78*size,long=ring,rel=1.4); o.hit('anvil','Hit1_v3',t,.66*size)
    for m in brass: o.sect('tbn.st' if m<57 else 'hn.st',m,t,.3,1.0*size,2,gain=1)
    for m in(38,44,50): o.sect('vc.sp',m,t,.25,1.0,2,gain=1)
    o.note('cb.sp',38,t,.3,1.0,gain=3); o.note('cb.sp',32,t,.3,1.0,gain=2)
def low(o,t,f0,f1,long,gain,fam='low'):
    """The deepest layer, below any instrument: a sine that falls. A phone does not play it; the other layers are there for that."""
    x=np.arange(int(long*R))/R; f=f1+(f0-f1)*np.exp(-x*5); y=np.sin(2*np.pi*np.cumsum(f)/R); y=np.tanh(1.8*y)*.6*np.exp(-x*3.2/long)*np.minimum(1,x/.004); o.wave(y,t,gain,fam)
def sea(o,t,end,gain,cut=None):
    n=int((end-t)*R); g=o.g; x=g.normal(0,1,(n+R,2)); x[:,1]=.6*x[:,0]+.8*x[:,1]; x=signal.sosfilt(signal.butter(1,(180,2600),'band',fs=R,output='sos'),x,axis=0)[R:]; a=np.arange(n)/R
    w=.35+.65*(.5+.5*np.sin(2*np.pi*a/5.3+1.1))**2; e=np.minimum(1,a/.25)*np.minimum(1,(a[-1]-a)/(cut or .3)); o.wave(x*(w*e)[:,None]*.05,t,gain,'sea')
def snap(o,t,v):
    """The edge of a blow, which is all a phone can play of it."""
    o.hit('slap','.',t,v,loose=0,gain=3); o.hit('crash','crash1_short',t,.8*v,loose=0,gain=2); o.hit('brake','Hammer_v3|Hammer1_v2',t,.8*v,loose=0)
def thumb(o,t,m):
    o.note('kal',m,t,1.6,.6,loose=0,fam='thumb'); o.note('folk',m+12 if m+12<=92 else m,t,1.2,.4,loose=0,fam='thumb',gain=-6)
