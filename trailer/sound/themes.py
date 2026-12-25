"""Three tunes of eight notes, each: alone on a flute, joined, happy with a drum, silence, in the wrong key, huge, and two notes of it as an answer.
python themes.py A|B|C  ->  theme-A.wav, theme-A.json"""
import sys,json,numpy as np
from band import *
K={'D':(38,{2,6,9}),'G':(43,{7,11,2}),'A':(45,{9,1,4}),'Bm':(47,{11,2,6}),'Dx':(38,{2,5,8}),'Eb':(39,{3,7,10}),'Bb':(34,{10,2,5}),'Gb':(42,{6,10,1}),'A7x':(45,{9,1,4,10})}
T={
'A':dict(name='call home',u=.62,bar=4,hook=[(57,.5),(57,.5),(62,1.5),(66,.5),(64,1),(62,1),(59,1),(57,2)],ans=[(57,.5),(57,.5),(62,1.5),(66,.5),(69,1),(66,1),(64,1),(62,2)],ch=[('D',4),('G',2),('D',2)],ca=[('D',4),('Bm',1),('A',1),('D',2)],
 wh=[57,57,62,65,63,62,58,56],wa=[57,57,62,65,68,65,63,62],wch=[('Dx',4),('Bb',2),('Dx',2)],wca=[('Dx',4),('Bb',1),('Eb',1),('Dx',2)],up=12,thumb=(1,2)),
'B':dict(name='thumbs',u=.417,bar=3,hook=[(69,2),(66,1),(69,2),(66,1),(67,1),(66,1),(64,1),(66,3)],ans=[(71,2),(67,1),(69,2),(66,1),(64,1),(66,1),(61,1),(62,3)],ch=[('D',3),('Bm',3),('G',2),('A',1),('Bm',3)],ca=[('G',3),('D',3),('A',3),('D',3)],
 wh=[68,65,68,65,66,65,63,62],wa=[70,67,68,65,63,65,61,62],wch=[('Dx',6),('Gb',2),('Eb',1),('Dx',3)],wca=[('Eb',3),('Dx',3),('A7x',3),('Dx',3)],up=0,thumb=(0,1)),
'C':dict(name='shanty',u=.56,bar=4,hook=[(62,1.5),(64,.5),(66,1),(69,1),(71,1.5),(69,.5),(66,1),(64,1)],ans=[(62,1.5),(64,.5),(66,1),(69,1),(71,.5),(69,.5),(66,.5),(64,.5),(62,2)],ch=[('D',4),('G',2),('D',1),('A',1)],ca=[('D',4),('G',1),('A',1),('D',2)],
 wh=[62,63,65,68,70,68,65,63],wa=[62,63,65,68,70,68,65,63,62],wch=[('Dx',4),('Eb',2),('Dx',1),('Eb',1)],wca=[('Dx',4),('Bb',1),('Eb',1),('Dx',2)],up=12,thumb=(2,3))}
def at(ch,b):
    for c,l in ch:
        if b<l-1e-6: return c
        b-=l
    return ch[-1][0]
def under(m,c,gap=3):
    n=m-gap
    while n%12 not in K[c][1]: n-=1
    return n
def close(lo,c,n=3):
    o=[];m=lo
    while len(o)<n:
        if m%12 in K[c][1]: o.append(m)
        m+=1
    return o
def tune(notes,t,u):
    b=0
    for m,l in notes: yield m,t+b*u,l*u,b,l; b+=l
def write(key,mute=()):
    s=T[key]; o=Orch(52,seed=ord(key)); u=s['u']; up=s['up']; L=sum(l for _,l in s['hook']); marks={}; t=.4
    # 1. One flute by the fire. Its loudness breathes with the line.
    marks['alone']=t; N=len(s['hook'])
    for i,(m,a,l,b,_) in enumerate(tune(s['hook'],t,u)):
        o.note('fl',m+up,a,l*.97,.42+.12*np.sin(np.pi*i/(N-1)),env=[(0,-3),(.25,0),(.8,-1),(1,-5)],att=.05,rel=.3)
    for b in (L-2,L-1): o.note('folk',62 if b==L-2 else 69,t+b*u,1.6,.3)
    t+=L*u
    # 2. A second voice, a harp, and low strings that come in from nothing.
    marks['joined']=t
    for part,ch in((s['hook'],s['ch']),(s['ans'],s['ca'])):
        for i,(m,a,l,b,_) in enumerate(tune(part,t,u)):
            o.note('fl',m+up,a,l*.98,.52+.1*np.sin(np.pi*i/(N-1)),env=[(0,-3),(.25,0),(.8,-1),(1,-4)],rel=.3)
            h=under(m+up,at(ch,b)); o.note('cl',h,a+.01,l*.98,.42,env=[(0,-4),(.3,0),(1,-4)],rel=.3)
        b=0; k=0
        while b<L-1e-6:
            c=at(ch,b); tones=close(57,c,4); o.note('folk',tones[[0,1,2,3,2,1][k%6] if s['bar']==3 else [0,2,1,3][k%4]],t+b*u,1.3,.34+.08*(k%(2*s['bar'])==0)); k+=1; b+=.5
        b=0
        for c,l in ch:
            r=K[c][0]; r+=12 if r<41 else 0; first=part is s['hook']
            o.note('vc',r,t+b*u,l*u+.1,.36 if first else .46,env=[(0,-5),(.4,0),(1,-2)],att=.12,rel=.4)
            for j,m in enumerate(close(55,c,2)): o.note('vla',m,t+b*u,l*u+.12,.32 if first else .42,env=[(0,-6),(.5,0),(1,-3)],att=.15,rel=.45)
            b+=l
        t+=L*u
    # 3. Happy: everybody, a hand drum, a plucked bass; faster, and up an octave where the room is.
    marks['happy']=t; v=u*.80
    for q,(part,ch) in enumerate(((s['hook'],s['ch']),(s['ans'],s['ca']))):
        for i,(m,a,l,b,_) in enumerate(tune(part,t,v)):
            e=[(0,-2),(.3,0),(.85,-1),(1,-4)]; hi=m+up
            o.sect('vln',min(hi,86),a,l*.95,.66+.08*q,3,env=e); o.note('fl',hi+12 if hi+12<=94 else hi,a,l*.9,.62); o.note('vla',max(48,hi-12),a,l*.95,.6,env=e)
            o.note('cl',under(hi,at(ch,b)),a,l*.95,.55)
        b=0
        for c,l in ch:
            r=K[c][0]; hn=[m for m in close(53,c,2)]
            for m in hn: o.note('hn',m,t+b*v,l*v,.5+.08*q,env=[(0,-4),(.5,0),(1,-2)],att=.06)
            for m in close(48,c,2): o.note('vc',m,t+b*v,l*v,.55,env=[(0,-3),(.4,0),(1,-2)])
            b+=l
        for b in np.arange(0,L,.5):
            c=at(ch,b); r=K[c][0]; beat=b%s['bar']; on=beat==0; mid=(s['bar']==4 and beat==2)
            if on or mid: o.note('cb.pz',r if r>=31 else r+12,t+b*v,.5,.75); o.note('vc.pz',r+12,t+b*v,.4,.7)
            elif b%1==0:
                for m in close(60,c,3): o.note('vla.pz',m,t+b*v,.3,.55,gain=-3)
            o.hit('frame','HDrumL_Hit_v2' if on else 'HDrumS_HitMuted_v2' if b%1==0 else 'HDrumS_Hand|HDrumL_Hand',t+b*v,.82 if on else .68 if b%1==0 else .5,fam='perc')
            o.hit('shake','LowFaster_Down' if b%1==0 else 'LowFaster_Up',t+b*v,.55 if b%1==0 else .45)
            o.note('folk',close(66,c,4)[int(b*2)%4],t+b*v,.9,.55)
        t+=L*v
    # Everything stops on wood.
    marks['stop']=t; o.hit('slit','slitdrum0_ff',t,.9); o.hit('frame','HDrumL_HitMuted_v3',t,.95); o.note('cb.pz',38,t,.35,.9); o.note('vc.pz',50,t,.35,.9)
    for m in(62,69,74): o.sect('vln.sp',m,t,.2,.85,2)
    t+=1.9
    # 4. The wrong key: bowed metal and a flute without warmth, over a heart.
    marks['wrong']=t; w=u*1.0
    for i,(m,(_,l)) in enumerate(zip(s['wh'],s['hook'])):
        a=t+sum(x for _,x in s['hook'][:i])*w; o.note('flnv',m+up,a,l*w*.98,.45,env=[(0,-5),(.4,0),(1,-3)],rel=.5,cents=-12 if i>=4 else 0)
        if l>=1: o.note('vibow',min(88,m+(12 if up==0 else up)),a,l*w+.5,.5,gain=-5,att=.2,rel=.9)
    dur=L*w
    for m in(26,38): o.note('cb.tr' if m>30 else 'cb',max(m,30) if m>30 else 38,t,dur+.6,.5,env=[(0,-18),(.6,-5),(1,2)],att=.4,rel=.1)
    o.note('vc.tr',44,t+dur*.4,dur*.6+.6,.5,env=[(0,-16),(1,3)],rel=.08); o.note('vla.tr',51,t+dur*.6,dur*.4+.6,.5,env=[(0,-16),(1,3)],rel=.08)
    q=t
    while q<t+dur-.2: o.hit('bd','hit_pp',q,.55,long=.5); o.hit('bd','hit_pp',q+.27,.45,long=.4); q+=1.05
    t+=dur+.6
    o.hit('cym','susCymb1_cresc_2s',t-2.0,.72,long=2.0,rel=.06); o.hit('bd','cresc_short',t-2.2,.6,long=2.2,rel=.06)
    # 5. The same tune, huge.
    marks['huge']=t; e8=.17; z=2*e8
    def big(when,v=1,gong=True):
        o.hit('bd','hit_ff',when,.95*v); o.hit('giant','hit_ff',when,.9*v); o.note('timp',38 if False else 41,when,1.6,.95*v,cents=0)
        if gong: o.hit('crash','crash1_ff',when,.74*v,long=2.2,rel=1.4); o.hit('gong','hit_ff$',when,.7*v,long=3,rel=2)
    k=0
    for rep in(0,1):
        for part,wn,ch in((s['hook'],s['wh'],s['wch']),(s['ans'],s['wa'],s['wca'])):
            for i,(m,(_,l)) in enumerate(zip(wn,part)):
                a=t+sum(x for _,x in part[:i])*z; d=l*z*.92; lo=m if m>=62 else m; ff=.93+.05*rep; e=[(0,2),(.12,0),(.5,-2),(1,-1)]
                o.sect('hn',min(76,lo),a,d,ff,3,env=e); o.sect('tbn',min(64,lo-12 if lo-12>=34 else lo),a,d,ff,2,env=e); o.note('tuba',max(34,lo-24),a,d,.85,env=e)
                if rep: o.sect('tpt',min(83,lo+12),a,d,.92,2,env=e); o.sect('vln',min(86,lo+12),a,d,.95,3,env=e)
                else: o.sect('vla',lo,a,d,.9,2,env=e)
            for j in range(int(L*2)):
                b=j/2; c=at(ch,b); r=K[c][0]; a=t+j*e8; bar=int(s['bar']*2); p=j%bar; acc=p==0 or (p==3 if bar==6 else p in(3,6))
                n=r+12*(r<36); fig=[0,0,1,0,0,(6 if c=='Dx' else 1),0,1][p%8]
                o.note('cb.sp',n+fig if n+fig>=31 else n+12,a,.12,.95 if acc else .75,gain=2); o.sect('vc.sp',n+12+fig,a,.12,.98 if acc else .78,2,gain=3); o.note('vla.sp',n+24+fig,a,.11,.9 if acc else .7,gain=1)
                if p==0 : o.hit('bd','hit_f$',a,.86); o.note('timp',41 if c not in('Eb','Gb') else 42,a,.7,.9)
                elif acc: o.note('timp',47 if c!='Eb' else 46,a,.5,.82); o.hit('giant','hit_f_',a,.72)
                o.hit('tom','tenor_ff_' if acc else 'tenor_mf',a,.8 if acc else .56,gain=0)
                if rep and p%2==1: o.hit('frame','HDrumL_Hit_v3',a,.7)
                if rep and acc and p: o.hit('brake','Hammer_v3|Hammer1_v2',a,.72); 
            b=0
            for c,l in ch:
                for m in close(74 if rep else 65,c,3): o.note('vln.tr',m,t+b*z,l*z,.7+.1*rep,env=[(0,1),(.3,-2),(1,2)],gain=1)
                if rep:
                    for m in close(60,c,3): o.note('tpt.st',m,t+b*z,.2,.9,gain=-2)
                b+=l
            t+=L*z
        big(t-L*z*2 if rep==0 else t-L*z*2,.95,rep==1)
        if rep==0: o.hit('cym','susCymb1_cresc_1.5s',t-1.5,.7,long=1.5,rel=.1)
    # The last hit: skin, metal and strings, brass at once; then only the hall.
    marks['last']=t; big(t,1.03)
    for p,ms in(('hn.st',(50,56,62)),('tbn.st',(38,44,50)),('tuba',(38,)),('tpt.st',(68,74)),('cb.sp',(38,)),('vc.sp',(38,44)),('vln.sp',(68,74,80))):
        for m in ms: o.sect(p,m,t,.28,1.0,2,gain=2)
    t+=3.0
    # 6. Two notes, and two back.
    marks['thumb']=t; i,j=s['thumb']; H=s['hook']; g=.42
    for who,d in(('kal',0),('folk',1.15)):
        for n,x in((i,0),(j,g)): m=H[n][0]+(12 if who=='folk' and up else 0); o.note(who,m,t+d+x,1.5,.5,loose=.003)
    o.sec=t+4.2
    return o,marks,s
if __name__=='__main__':
    key=sys.argv[1]; o,marks,s=write(key); y=o.mix(trim=json.load(open('trim.json')) if os.path.exists('trim.json') else {})
    n=int(o.sec*R); y=y[:n]
    sect=list(marks.items())+[('end',o.sec)]; rep={}
    for (a,p),(b,q) in zip(sect[:-1],sect[1:]):
        rep[a]={'at':round(p,2),'all':round(measure(y[int(p*R):int(max(q,p+.5)*R)])[0],1),**{f:round(measure(x[int(p*R):int(max(q,p+.5)*R)])[0],1) for f,x in o.stem.items()}}
    mk=marks; y,g=ride(y,[(0,-24),(mk['joined'],-21.5),(mk['happy'],-15.5),(mk['wrong'],-23),(mk['huge'],-10.5),(mk['thumb'],-25)]); print('faders',g)
    m=master(y,f'theme-{key}.wav',lufs=-14)
    json.dump({'name':s['name'],'marks':marks,'before':rep,'notes':len(o.log)},open(f'theme-{key}.json','w'),indent=1)
    print(key,s['name'],round(o.sec,1),'s',len(o.log),'notes'); [print('  ',a,r) for a,r in rep.items()]
