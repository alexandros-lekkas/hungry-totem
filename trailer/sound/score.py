"""The music, hung on out/cut.json. python3 score.py [out.wav]"""
import sys
from film import *
from phrases import *
HERE=os.path.dirname(os.path.abspath(__file__))
u=.26
def stab(o,t,v=.9,ms=(38,44,50,56),long=.2):
    for m in ms: o.sect('tbn.st' if m<50 else 'hn.st',m,t,long,v,2,gain=1)
    for m in ms[:3]: o.sect('vc.sp',m,t,long,v,2,gain=1)
def groove(o,a,b,n,c,power=1):
    """n eighths of the dance between two cuts: bass on the bar, chords on the others, hands between."""
    z=(b-a)/n; r=K[c][0]
    for j in range(n):
        x=a+j*z; on=j%3==0
        if on: o.note('cb.pz',r if r>=31 else r+12,x,.35,.8); o.note('vc.pz',r+12,x,.3,.75); o.hit('frame','HDrumL_Hit_v3' if power>1 else 'HDrumL_Hit_v2',x,.86)
        else:
            for m in close(62,c,3): o.note('vla.pz',m,x,.16,.6,gain=-2)
            o.hit('frame','HDrumS_HitMuted_v2',x,.66)
        o.hit('shake','LowFaster_Down' if on else 'LowFaster_Up',x,.48); o.hit('shake','LowFaster_Up',x+z/2,.38); o.note('folk',close(66,c,4)[j%4],x,.5,.56); o.note('folk',close(66,c,4)[(j+2)%4],x+z/2,.4,.46)
        if power>1: 
            if on: o.hit('tom','tenor_mf',x,.74); o.hit('bd','hit_mf1',x,.78)
            else: o.hit('tom','tenor_mf',x,.5)
def sing(o,ms,a,z,power=1,c='D'):
    b=0
    for m,l in ms:
        x=a+b*z; e=[(0,-1),(.3,0),(.85,-1),(1,-4)]; o.note('fl',m+12,x,l*z*.9,.64)
        o.sect('vln',m if power<2 else m+12,x,l*z*.93,.76,3,env=e)
        if power<2: o.note('cl',under(m,c),x,l*z*.93,.56)
        else: o.sect('vla',m,x,l*z*.93,.74,2,env=e); o.sect('hn',m,x,l*z*.93,.8,3,env=e)
        if power>2: o.sect('tpt',m+12 if m<71 else m,x,l*z*.9,.8,2,env=e,gain=-2)
        b+=l
def rise(o,a,b,ms=(('cb.tr',38),('vla.tr',50),('vln.tr',63)),lo=-16,cym=1,v=.5):
    d=b-a-.02
    for p,m in ms: o.note(p,m,a,d,v,env=[(0,lo),(1,4)],rel=.03,att=.03)
    if cym: L=1.5 if d>1.0 else .9; o.hit('cym','susCymb1_cresc_1.5s',b-min(d,1.4),.7,long=min(d,1.4),rel=.03)
def play():
    k=MK; o=Orch(LENGTH,seed=44)
    o.stops=sorted((x,0) for x in (P('P3')-.02,P('S2')-.01,k('looks at us')-.02,k('hammer')-.05,P('P13')-.03,P('P8')-.05,k('coconut')+.02,P('S3')-.02,k('swing')-.06,P('P9')-.02,P('P12')-.02,k('bang')-.04,P('P11')-.02,k('keg')-.12,P('S5')-.02,P('P19')-.02,P('S6'),P('P20')-.02,P('S7')-.01,k('shut')-.10,k('shut')+.34,P('P21')-.03,P('P24')-.02))
    # Hunted, from the first picture. The hook is a blow in it; the leap is its end.
    t=P('S1'); e=P('P3'); n=12; blow(o,t,.84,.8); run(o,t,e,n,None,ch=[('Dx',4),('Eb',2)],full=0); snap(o,k('chop'),.7); stab(o,k('chop'),.95)
    z=(e-t)/n
    for m,b,l in((68,3,2),(65,5,1),(68,6,2),(65,8,1),(66,9,3)): 
        for p,q,c in(('hn',m,3),('tbn',m-12,2),('vln',m+12,3)): o.sect(p,q,t+b*z,l*z*.93,.92,c,env=[(0,2),(.12,0),(1,-1)])
    rise(o,k('leap')-.4,e,(('vln.tr',74),('vla.tr',63)))
    # The fire. A short upbeat and then one bar of the tune for every half of a shot, and more people with each cut.
    a,b,c,d,e=P('P3'),P('P4'),P('P6'),P('P5'),P('S2'); z=(b-a)/4
    for i,m in enumerate((62,)): o.note('folk',m,a,.6,.6); o.note('folk',57,a,.6,.5); o.hit('frame','HDrumS_HitMuted_v2',a,.7)
    groove(o,a+z,b,3,'D'); sing(o,HOOK[0:2],a+z,z,.5)
    groove(o,b,c,6,'Bm'); sing(o,HOOK[2:7],b,(c-b)/6,1,'Bm')
    groove(o,c,d,6,'D',2); sing(o,[(66,3),(71,2),(67,1)],c,(d-c)/6,2)
    groove(o,d,e,6,'A',2); sing(o,ANS[2:7],d,(e-d)/6,3,'A'); o.hit('cym','susCymb1_cresc_1.5s',e-1.0,.66,long=.98,rel=.03)
    for p in(('propeller',74),('drum',78),('battery',81)): o.note('folk',p[1],k(p[0]),.8,.8,fam='thumb'); o.note('mar',p[1],k(p[0]),.4,.7,fam='thumb')
    # The last note of the tune never comes. Fingers instead, each a step higher, and then the one nobody pointed at.
    o.note('cb',38,e,.9,.5,env=[(0,0),(1,-14)]); o.hit('bd','hit_mf1',e,.8); o.hit('slit','slitdrum0_mp',e,.7,ratio=.7)
    pts=[k('point 1'),k('point 2'),k('not me'),k('point 3')]
    for i,(x,m) in enumerate(zip(pts,(50,51,None,53))):
        if m: o.note('vc.pz',m,x,.2,.8); o.note('cb.pz',m-12,x,.2,.7); o.note('bn',m+12,x,.13,.68,rel=.06); o.hit('slit','slitdrum1_ff',x,.72)
        else: o.note('bn',61,x,.10,.6,rel=.05); o.note('bn',60,x+.16,.16,.55,rel=.06)
    o.sect('vla.tr',62,e+.2,k('looks at us')-e-.3,.3,2,env=[(0,-14),(1,0)],rel=.04)
    x=k('looks at us'); o.note('kal',65,x+.02,1.0,.5); o.note('kal',68,x+.02,1.0,.45); o.note('vibow',68,x,.9,.45,gain=-3,att=.1)
    # The hammer.
    rise(o,P('PK'),k('hammer')-.06,(('cb.tr',38),('vla.tr',56),('vln.tr',68)),-10,1,.6); x=k('hammer'); blow(o,x,.95,.8); snap(o,x,.8); low(o,x,110,33,1.2,-5)
    # Something walks behind one who works. Four steps a bar, always a little nearer.
    a=P('P7'); x=k('thrown'); n=8; z=(x-a)/n
    for j in range(n):
        q=a+j*z; m=38+(j%2)+(j//4); o.note('cb.pz',m,q,.2,.6+.05*j); o.note('vc.sp',m+12,q,.1,.5+.06*j); o.hit('bd','hit_mp1' if j<5 else 'hit_f$',q,.6+.04*j)
        if j>3: o.note('vla.sp',m+24,q+z/2,.09,.5+.06*j)
    rise(o,a+.5,x-.03,(('vc.tr',44),('vla.tr',51),('vln.tr',62)),-14,1); blow(o,x,.9,.5,(38,44,50)); low(o,x,95,35,.9,-7)
    # In the barrel nobody plays. One low note holds its breath.
    a=P('P13'); o.note('cb',38,a+.35,E('P13')-a-.45,.25,env=[(0,-14),(.6,0),(1,-4)],att=.4,gain=10,fam='after')
    for i,m in enumerate((57,58)): o.note('bn',m,k('barrel')+.55+i*.42,.07,.35,rel=.05,gain=4,fam='after')
    # Coconut.
    a=P('P8'); x=k('coconut'); z=(x-a)/4
    for i,m in enumerate((62,63,64,65)): o.note('vla.sp',m,a+i*z,.1,.6+.07*i); o.note('vc.pz',m-12,a+i*z,.12,.7)
    snap(o,x,.8); o.hit('slit','slitdrum0_ff',x,1.1,ratio=.75,loose=0); o.hit('slit','slitdrum1_ff',x,1.0,loose=0); o.hit('giant','hit_ff',x,.8,loose=0); o.note('timp',41,x,.5,.85,loose=0)
    q=k('falls'); w=(q-x-.30)/6; [o.note('bn',62-2*i,x+.26+i*w,w*.7,.62-.02*i,rel=.05) for i in range(6)]      # he takes his time to fall over
    o.note('tuba',38,q,.24,.8,env=[(0,1),(1,-10)]); o.hit('bd','hit_f$',q,.8); o.note('timp',41,q,.4,.7); [o.note(p,69,q+.22,.1,.62) for p in('vln.pz','fl')]
    # Two of him: the tune on a bassoon, and another a half-step off, always a moment late.
    a=k('smoke in'); [o.note('folk',m,a+i*.03,.5,.55,loose=0) for i,m in enumerate((62,66,69,74,78,81))]; o.hit('crash','crash1_short',a+.04,.5)
    for n1,ms in((k('same 1'),((57,0),(57,.13),(54,.26))),(k('same 2'),((57,0),(57,.13),(62,.26)))):
        for m,x in ms: o.note('bn',m,n1+x,.10,.78,rel=.06); o.note('cl',m+1,n1+x+.05,.10,.66,rel=.06); o.note('vc.pz',m-7,n1+x,.12,.6)
    x=k('smoke out'); [o.note('folk',m,x+i*.025,.5,.55,loose=0) for i,m in enumerate((81,77,74,68,65,62))]; o.hit('crash','crash1_short',x,.55)
    y=k('swing'); rise(o,x+.05,y-.06,(('cb.tr',38),('vla.tr',56),('vln.tr',68)),-8,1,.6); blow(o,y,.98,.8); snap(o,y,.85); low(o,y,110,33,1.1,-5)
    # Out of the way of it.
    a=P('P9'); b=E('P9'); run(o,a,b,6,None,ch=[('Dx',3)],full=0); x=k('miss'); o.hit('bd','hit_ff',x,.9); o.hit('giant','hit_ff',x,.9); [o.note('vln.sp',m,a+i*.045,.05,.8) for i,m in enumerate((68,69,70,71,72,73,74,75))]
    # A bush with eyes: one note, so soft that you ask whether it was there.
    a=P('P12'); o.note('vln',86,a+.25,E('P12')-a-.35,.22,env=[(0,-12),(.6,0),(1,-3)],att=.4,gain=8,fam='after')
    # He aims.
    a=P('P10'); x=k('bang'); rise(o,a,x-.05,(('vla.tr',63),('vln.tr',69)),-12,0); o.hit('slit','slitdrum1_ff',a+.02,.7)
    o.hit('bd','hit_ff',x,.95,loose=0); o.hit('tom','tenor_fff',x,.9,loose=0); snap(o,x,1.0); stab(o,x,1,(45,56,62,68),.12)
    b=E('P10'); [o.note('bn',m,b-.42+i*.15,.12,.62,rel=.04) for i,m in enumerate((61,60,59))]
    # The keg, and after it nobody plays any more.
    a=P('P11'); x=k('keg'); rise(o,a,x-.13,(('cb.tr',38),('vc.tr',44),('vla.tr',56),('vln.tr',69)),-6,0,.7); blow(o,x,1.05,1.3,(38,44,50,56,62)); snap(o,x,1.0); low(o,x,130,28,1.8,-3); o.hit('gong','hit_fff',x,.8,long=1.0,rel=.6)
    # The offer: a heart that is not his, the tune in the wrong key, and it goes in.
    a=P('S4'); e=E('S4'); q=a+.25; j=0
    while q<e-.3: o.hit('bd','hit_mp1',q,.62+.02*j,long=.4,fam='after'); o.hit('bd','hit_pp1',q+.22,.58+.02*j,long=.3,fam='after'); low(o,q,58,42,.35,-19); low(o,q+.22,52,40,.3,-22); q+=.78-.05*j; j+=1
    b=k('in him'); z=(b-a-.5)/9
    for m,s,l in((68,0,2),(65,2,1),(68,3,2),(65,5,1),(66,6,1),(65,7,1),(63,8,1)):
        o.note('flnv',m,a+.5+s*z,l*z*.98,.5,env=[(0,-5),(.4,0),(1,-2)],rel=.3,gain=7,cents=-10 if s>4 else 0); o.note('vibow',m+12,a+.5+s*z,l*z+.3,.5,gain=2,att=.15,rel=.5)
    rise(o,k('takes it')-.3,e,(('cb.tr',38),('vc.tr',44),('vla.tr',51)),-14,1); o.note('kal',62,b,1,.7,fam='thumb'); o.note('kal',68,b+.02,1,.7,fam='thumb'); o.hit('gong','hit_mp$',b,.6,long=.6,rel=.3)
    # Sold. Behind the two something comes out of the water, a step at a time.
    a=P('S5'); e=E('S5'); s=k('sells'); o.hit('slit','slitdrum0_ff',s,.7); o.note('vc.pz',50,s,.3,.8); o.note('cb.pz',38,s,.3,.8)
    y=k('surfaces'); z=(e-y)/6
    for i,m in enumerate((38,39,41,42,44,45)):
        x=y+i*z; o.sect('cb' if m<43 else 'vc',m,x,z*.96,.5+.07*i,2,gain=2); o.sect('tbn',m,x,z*.96,.45+.08*i,2,gain=1); o.sect('hn',m+6 if m+6>=44 else m+12,x,z*.96,.42+.08*i,2); o.hit('bd','hit_f$',x,.66+.05*i); o.note('timp',41,x,.3,.6+.05*i)
    rise(o,y+.2,e,(('vla.tr',62),('vln.tr',74)),-14,1)
    # Gone.
    a=P('P19'); b=P('S6'); o.hit('bd','hit_f$',a,.85); run(o,a,b,8,[(69,1.33),(66,.67),(69,1.33),(66,.67)],ch=[('D',2),('Bm',2)],full=0,v=.85); sea(o,b,E('P20'),1,.5)
    thumb(o,k('thumb'),69)
    # The one he sold him to says what will happen now. A breath held in the basses, one note under the blade that sinks as it goes across, and then the finger from the fire again, only this time it is a hook.
    a=P('P20'); q=k('draw'); r=k('drawn'); x=k('points hook'); e=E('P20')
    o.sect('cb',38,a+.05,e-a-.1,.4,2,env=[(0,-10),(.5,0),(1,-3)],att=.2,rel=.1); w=(r-q)/4
    for i,m in enumerate((69,68,66,65)): o.note('vibow',m,q+i*w,w+.12,.42,att=.08,rel=.12); o.sect('vla.tr',m-12,q+i*w,w*.98,.3,2,rel=.05)
    for h in(a+.02,a+.24): o.hit('bd','hit_pp1',h,.6,long=.4)
    o.note('vc.pz',54,x,.2,.8); o.note('cb.pz',42,x,.2,.7); o.note('bn',66,x,.13,.66,rel=.06); o.hit('slit','slitdrum1_ff',x,.72)
    # A head as big as a house. Stone hums; they argue; it breathes in.
    a=P('S7'); r=k('totem'); q=k('sucks'); s=k('shut'); x=k('they see')
    for m,y0 in((38,r),(45,r+.12),(50,r+.25),(56,r+.4)):
        for p in('vc','vla','hn') if m>=48 else('vc','cb'):
            if min(w['midi'] for w in BY[p])<=m: o.sect(p,m,y0,q-y0+.1,.48,2,env=[(0,-14),(.3,2),(.55,-4),(1,-2)],att=.2,rel=.3,fam='hum',gain=3)
    o.hit('bd','roll_fast_mf$',r-.1,.62,long=.7,rel=.3); stab(o,x,.62,(38,39,50),.25)
    for n1,ms in((k('points'),(62,62)),(k('shrugs'),(61,57))): [o.note('bn',m,n1+i*.15,.1,.66,rel=.05) for i,m in enumerate(ms)]
    rise(o,q,s-.10,(('cb.tr',38),('vc.tr',44),('vla.tr',56),('vln.tr',69),('vln.tr',80)),-12,0,.75); n=9; w=(s-.12-q)/n; [o.note(p,m0+i,q+i*w,w,.6+.04*i,gain=-1) for i in range(n) for p,m0 in(('vla.sp',60),('vln.sp',72))]
    blow(o,s,1.06,1.0,(38,44,50,56,62)); low(o,s,135,27,.7,-1); o.note('tuba',34,s,.5,1.0,env=[(0,3),(1,-8)]); o.sect('tbn',36,s,.45,1.0,2,env=[(0,3),(1,-8)])
    # The title: two notes, and in the right key.
    a=k('lights'); b=P('P21'); z=(b-a)
    for m,x,l in((69,a,z*.42),(66,a+z*.42,z*.58)):
        e=[(0,1),(.2,0),(1,-4)]; o.sect('hn',m,x,l*.97,.88,4,env=e); o.sect('tbn',m-12,x,l*.97,.85,3,env=e); o.sect('vc',m-12,x,l*.97,.8,2,env=e); o.note('timp',45,x,.8,.68)
        for n in(50,57,62): o.note('vla' if n>50 else 'vc',n,x,l*.97,.66)
        o.hit('bd','hit_f$',x,.74); o.note('cb',38,x,l*.97,.62); o.note('vln.sp',m+12,x,.2,.8)
    # Three things you should know, three beats, and what happens in each.
    cs=[P('P21'),P('P22'),P('P23'),P('P24')]
    for i,(m,c) in enumerate(((69,'D'),(71,'G'),(73,'A'))):
        x=cs[i]; n=round((cs[i+1]-x)/u); z=(cs[i+1]-x)/n; o.sect('vln.sp',m+12,x,.25,.95,3); o.sect('hn.st',m if m<72 else m-12,x,.3,.95,3); o.sect('tpt.st',m,x,.25,.9,2); o.hit('bd','hit_ff',x,.9); o.hit('tom','tenor_fff',x,.84); o.hit('crash','crash1_short',x,.7)
        for m2 in close(50,c,3): o.sect('vc.sp',m2,x,.25,.95,2)
        o.note('cb.sp',K[c][0],x,.3,.95,gain=2)
        for j in range(1,2*n): o.hit('frame','HDrumS_HitMuted_v3',x+j*z/2,.58+.02*j+(.1 if j%2==0 else 0)); j%2==0 and [o.note('vla.sp',q2,x+j*z/2,.12,.72) for q2 in close(57,c,3)]
    rise(o,cs[3]-.9,cs[3],(('vln.tr',73),('vla.tr',64)),-12,1); stab(o,k('crash'),.8,(38,45,50),.12)
    # Everybody at the fire, the killer too. The whole tune once, and it ends where all the arms go up; three claps, and once more.
    a=P('P24'); x=k('arms 1'); y=k('arms 2'); z=(x-a)/9; chs=('D','Bm','G'); o.stops=sorted(o.stops+[(x-.05,0),(y-.06,0)])
    o.hit('crash','crash1_ff',a,.62,long=1,rel=.8)
    for q in range(3): groove(o,a+3*q*z,a+3*(q+1)*z,3,chs[q],2)
    sing(o,HOOK[:7],a,z,3)
    for q in range(3):
        for m in close(53,chs[q],2): o.note('hn',m,a+3*q*z,3*z-.02,.62,att=.05)
        for m in close(48,chs[q],2): o.note('vc',m,a+3*q*z,3*z-.02,.66)
    def hey(t,l,top,v):
        for p,ms,c in(('hn.st',(57,62),3),('tpt.st',(69,top),2),('tbn.st',(45,50),2),('vln.sp',(74,top+12),3),('vla.sp',(62,66),2),('vc.sp',(50,57),2)):
            for m in ms: o.sect(p,m,t,l,v,c)
        o.note('cb.sp',38,t,l,.95,gain=2); o.note('cb.pz',38,t,l,.9); o.hit('bd','hit_ff',t,.95,loose=0); o.hit('tom','tenor_fff',t,.85,loose=0); o.hit('frame','HDrumL_HitMuted_v3',t,.95,loose=0); o.hit('slit','slitdrum0_ff',t,.8,loose=0)
        [o.note('folk',m,t+i*.012,1,.6,loose=0) for i,m in enumerate((50,57,62,66,top))]
    hey(x,.24,66,.92); o.hit('crash','crash1_short',x,.6)
    for i,(q,m) in enumerate(zip((80,84,88),(57,59,61))):
        t=P('P24',q); o.hit('frame','HDrumS_HitMuted_v3',t,.8+.06*i); o.hit('slit','slitdrum1_ff',t,.6+.06*i); o.note('vc.pz',m,t,.12,.75); o.note('vla.pz',m+12,t,.12,.7); o.note('folk',m+12,t,.12,.5)
    hey(y,.2,74,1.0); o.hit('crash','crash1_short',y,.85,loose=0); snap(o,y,.5)
    return o
LEV=[('S1',None,-13.5),('P3',None,-19.5),('P4',None,-17.5),('P6',None,-16),('P5',None,-15),('S2',None,-23),('looks at us',0,-30),('PK',None,-18),('hammer',0,-12.5),('P7',None,-19),('thrown',0,-13),('P13',None,-38),('P8',None,-20),('coconut',0,-15),('S3',None,-21),('smoke out',0,-19),('swing',0,-12.5),('P9',None,-14),('P12',None,-42),('P10',None,-20),('bang',0,-13),('P11',None,-17),('keg',0,-10.5),('S4',.7,-25),('takes it',0,-21),('S5',None,-22),('surfaces',0,-17),('P19',None,-15),('S6',None,-27),('P20',None,-26),('points hook',0,-24),('S7',None,-30),('totem',0,-20),('points',0,-29),('sucks',0,-17),('shut',0,-9.5),('T',None,-30),('lights',0,-14.5),('P21',None,-13.5),('P24',None,-13.5),('arms 1',0,-14),('arms 2',0,-11.5)]
if __name__=='__main__':
    o=play(); y=o.mix(trim=json.load(open(HERE+'/trim.json')) if os.path.exists(HERE+'/trim.json') else {}); n=int(round(LENGTH*R)); y=y[:n]
    pts=[(max(0,P(a)+(b or 0) if has(a) else MK(a)-.01),v,a) for a,b,v in LEV]; names=[p[2] for p in pts]; g=[]; silent=[]
    # Faders per part, measured over the whole of it; what has almost nothing in it is not pulled up without end.
    for (t,v,a),nx in zip(pts,[p[0] for p in pts[1:]]+[LENGTH]):
        L=measure(y[int(t*R):int(max(nx,t+.55)*R)])[0]; g.append(float(np.clip(v-L,-24,14))) 
        if L<=-69: silent.append(a)
    print('silent',silent)
    T=[];V=[]
    for (t,_,_),x in zip(pts,g):
        if t>0: T+=[t-.02]; V+=[V[-1] if V else x]
        T+=[t]; V+=[x]
    y=y*db(np.interp(np.arange(n)/R,T,V))[:,None]; print('faders',[(l[0],round(x,1)) for l,x in zip(names,g)])
    q=sys.argv[1] if len(sys.argv)>1 else MADE+'/score.wav'; sf.write(q,y,R,subtype='FLOAT'); print(len(y)/R,'s',len(o.log),'notes','peak %.2f'%np.abs(y).max(),'LUFS %.1f'%measure(y)[0]); json.dump(sorted(o.log,key=lambda l:l[0]),open(MADE+'/score.json','w'))
