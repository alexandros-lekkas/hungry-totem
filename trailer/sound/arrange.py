import sys,json,numpy as np
from band import *
K={'D':(38,{2,6,9}),'G':(43,{7,11,2}),'A':(45,{9,1,4}),'Bm':(47,{11,2,6}),'Dx':(38,{2,5,8}),'Eb':(39,{3,7,10}),'Bb':(34,{10,2,5}),'Gb':(42,{6,10,1}),'A7x':(45,{9,1,4,10})}
def close(lo,c,n=3):
    o=[];m=lo
    while len(o)<n:
        if m%12 in K[c][1]: o.append(m)
        m+=1
    return o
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
def thumb(o,t,m):
    o.note('kal',m,t,1.6,.6,loose=0,fam='thumb'); o.note('folk',m+12 if m+12<=92 else m,t,1.2,.4,loose=0,fam='thumb',gain=-6)
K['Em']=(40,{4,7,11}); K['Fs']=(42,{6,10,1})
TRIM=json.load(open(HERE+'/trim.json'))
def holes(y,mark):
    """Level every quarter of a second, and every hole longer than that that nobody asked for."""
    p=(kw(y)**2).sum(1); q=int(.25*R); L=np.array([-.691+10*np.log10(p[i:i+q].mean()+1e-9) for i in range(0,len(p)-q+1,q)]); f=int(.05*R); S=np.array([-.691+10*np.log10(p[i:i+f].mean()+1e-9) for i in range(0,len(p)-f+1,f)]); bad=[];i=0
    while i<len(S):
        near=np.median(S[max(0,i-60):i+60]); j=i
        while j<len(S) and S[j]<near-10: j+=1
        if j-i>=3: bad.append((round(i*.05,2),round((j-i)*.05,2)))
        i=max(j,i+1)
    return L,bad
