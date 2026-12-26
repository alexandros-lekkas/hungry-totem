import re
from mix import *
E=Edit(sys.argv[1]); at,to,m,S=E.at,E.to,E.m,E.S;
GONE=[]
class Quiet(Desk):
    """No speech. The game's wordless throats stay (ah, la, brrr, gasp, scream, oof); its "hey" (wave) and "ey-ey, oi" (come) could be heard as words, so the same throat calls "ah!" instead."""
    def lay(s,x,t,*a,**k):
        if isinstance(x,tuple) and (q:=re.match(r'say-(wave|come|thumb)-(.+)',x[0])): GONE.append((round(float(t),2),x[0])); x=(f'say-point-{q[2]}',(0,2)[x[1]%2]); k.pop('lead',None)
        return super().lay(x,t,*a,**k)
def hands(d,t,lv=-22,pan=0,seed=0):
    """One clap: two wooden-dry palms."""
    g=np.random.default_rng(seed+int(t*100)); k=int(.12*R); f=g.uniform(900,1400); z=g.normal(0,1,k)*np.exp(-np.arange(k)/R/.014); d.lay(signal.sosfilt(signal.butter(2,(f*.7,f*2.2),'band',fs=R,output='sos'),z),t,lv,'clap',pan=pan,air=.3)
def joy(d,t):
    """A pat on the back, then a few claps."""
    d.lay(('land',1),t,-21,rate=1.3,pan=-.15); d.lay(('cloth',0),t+.02,-24,pan=-.15); d.lay(('land',2),t+.17,-23,rate=1.35,pan=-.1)
    for i,(x,p) in enumerate(((.30,.35),(.33,-.3),(.50,.33),(.52,-.32),(.70,.36),(.73,-.28))): hands(d,t+x,-25-(i//2),p,i)
d=Quiet(E.end); boat=at('BD')
HOOD=LEAP=None; QE=to('Q11')
if 'hood' in E.M: q0=0 if E.M['leap'][1]<S['Q11']['first'] else S['Q11']['first']; LEAP2=at('Q11')+(E.M['leap2'][1]-q0)/24 if 'leap2' in E.M else E.S['Q11']['at']+(E.M['leap'][1]-q0)/24+.01; LEAP,HOOD=(at('Q11')+(E.M[k][1]-q0)/24 for k in('leap','hood'))      # these two count from the start of the shot      # the last shot: the balloon (left1) or, without these marks, the dance
TREE='hit1' in E.M and S['Q6']['take'].find('q6b')<0; k0=round(at('Q6')/.5); SIX=[(f"tree:{round(m('hit1')/.5)-k0}:{round(m('hit2')/.5)-k0}" if 'hit2' in E.M else f"tree:{round(m('hit1')/.5)-k0}:{int(m('snatch')/.5+.4)-k0-1}:1"),at('Q6'),None] if TREE else ['dark',at('Q6'),-20.5]      # up the tree, when its marks (hit1, hit2, fall, up) are there; the barrel until then
F=form(dict(scenes=[['swoop',0,None],['play',boat,None],['dark',at('DR'),None],['chase',at('PL'),-17.2],SIX,['sun',at('Q4p'),None],['dark',at('TR'),-19.5],['chase',at('Q7'),-15.6],['full',at('Q9'),None]],title=at('T'),end=E.end,**({'hood':HOOD} if HOOD else {})))
for n,a,b,lv in(('surf',0,boat,-31),('lap',5.8,boat,-30),('surf',5.7,boat,-31),('fire',boat,to('BD'),-31),('leaves',at('Q3'),to('Q3'),-38),('surf',at('Q4f'),to('Q4f'),-33),('lap',at('Q4f'),to('Q4f'),-32),('crickets',at('LG'),m('eyes'),-37),('leaves',at('LG'),to('Q2'),-39),('leaves',at('PL'),to('PL'),-37),('surf',at('Q6'),to('Q6'),-39),('surf',at('Q4p'),to('Q4p'),-33),('lap',at('Q4p'),to('Q4p'),-32),('leaves',at('TR'),to('Q7'),-38),('surf',at('Q5'),to('Q5'),-29),('surf',at('Q8'),to('Q10'),-33),('running',at('Q9'),to('S6'),-30),('lap',at('Q10'),to('Q10'),-32),*((('leaves',at('Q11'),QE,-37),('crickets',at('Q11'),QE,-39)) if HOOD else (('fire',at('Q11'),E.end,-31),('crickets',at('Q11'),E.end,-41)))): place(d,n,a,b,lv)
# The swoop: a breath of wind and a knock of wood into every new island, every half second up to 3.5 s; it stands; one dive over the trees (4.3 to 6.5 s), beach at 5.8, then water and the broken boat creaks.
for i in range(1,8):
    if i*.5<boat-1: d.lay(('swish',i),i*.5,-23,rate=.62+.02*(i%3),pan=.5*(-1)**i,air=.35,hit=True,lead=.18); d.lay((f'wood-{(50,54,58,62)[i%4]}',0),i*.5,-23,pan=-.3*(-1)**i,air=.3); d.lay(('land',i),i*.5,-26,rate=.6)
n=int(2.4*R); s=np.arange(n)/n; w=np.zeros(n); g=np.random.default_rng(8)
for f0 in np.geomspace(220,5200,9): w+=signal.sosfilt(signal.butter(2,(f0*.8,f0*1.25),'band',fs=R,output='sos'),g.normal(0,1,n))*np.exp(-(np.log2(f0/(350+2600*np.sin(np.pi*s**1.1)**2))/.9)**2)*(f0/600)**-.4
d.lay(w*np.sin(np.pi*s**1.15)**1.6,4.25,-20,'rush',air=.25); [d.lay(('rustle',i),x,-27,pan=.6*(-1)**i,rate=1.2,hit=True) for i,x in enumerate((4.85,5.15,5.45))]
d.lay(('gull',0),1.2,-31,pan=.6,low=4000,air=.6); d.lay(('creak',1),boat-1.5,-23,rate=.85,hit=True); d.lay(('creak',2),boat-.65,-24,rate=.95,hit=True); d.lay(('say-shiver-3',0),boat-1.0,-27,pan=.3)
# The board: the hand takes CHAOS (1.2), the sky turns red, START (3.0).
t=m('chaos') if 'chaos' in E.M else boat+1.2; b=m('crash') if 'chaos' in E.M else t+.3; g=m('start') if 'start' in E.M else boat+3.0
d.lay(('em-point',0),t-.15,-25); d.lay(('clack',0),t,-15,hit=True,duck=2); d.lay(('wood-46',0),t+.01,-18); d.lay(('chaos-jolt',0),b,-15,air=.3,hit=True,duck=2); d.lay(('slam',0),b,-18,rate=.6); d.lay(('chaos-laugh',0),b+.25,-23,low=3500,air=.5,cave=.1); [d.lay((f'say-shiver-{i}',0),b+.45+.12*j,-24,pan=p) for j,(i,p) in enumerate(((0,-.4),(4,.4)))]
d.lay(('clack',1),g,-14,hit=True,duck=2); d.lay(('bell',0),g+.02,-19); d.lay(('say-la-3',0),g+.18,-23,pan=.4); d.lay(('say-la-0',1),g+.30,-24,pan=-.3)
# Bell house: bell .07, gate .9, runs 1.25, in 2.1, has the can 2.45, turns 2.8, out 3.3.
t=at('Q3')-S['Q3']['first']/24; d.lay(('bell',1),m('click') if E.M['click'][1]>2 else t+.07,-13,hit=True,lead=.05,cave=.2,duck=2); d.lay(('latch',0),m('gate')-.25,-18,hit=True); d.lay(('unlock',0),m('gate')-.02,-19,hit=True); d.lay(('gate',0),m('gate'),-14,cave=.2,air=.3,till=t+2.5,fade=.4); feet(d,strides(t+1.25,t+2.15,.25),'me','dirt',-21); feet(d,strides(t+2.15,t+2.42,.2),'me','stone',-22); d.lay(('grab',1),t+2.40,-20); d.lay(('part-fuel',0),t+2.45,-14,hit=True,lead=.3,duck=2); d.lay(('found',0),t+2.62,-22); d.lay(('say-la-0',0),t+2.85,-22); feet(d,strides(t+3.0,to('Q3')-.04,.24,.22),'me','grass',-20); [d.lay(('clank-fuel',i),x,-26,rate=1.1) for i,x in enumerate((t+3.3,t+3.8))]
for sh,k,c,p in(('Q4f','fuel in','cheer2','clank-fuel'),('Q4p','prop in','cheer1','clank-propeller')):
    feet(d,strides(at(sh)+.05,m(k)-.25,.27),'me','planks',-22); d.lay(('throw',0),m(k)-.18,-24,hit=True); d.lay(('install',0),m(k),-16,hit=True,duck=2); d.lay((p,0),m(k)+.02,-17); d.lay(('creak',1),m(k)+.25,-26,hit=True); d.lay(('say-wave-0',0),m(c),-21,pan=-.3); d.lay(('say-wave-3',1),m(c)+.18,-22,pan=.35); d.lay(('say-la-4',0),m(c)+.42,-24,pan=.1); joy(d,m(c)+.1)
# The wall: two run up, green jumps, hangs, pulls himself up, turns; the friend does the same, lighter; far back two eyes open.
a=at('LG'); K=lambda k,s:m(k) if k in E.M else a+s; j1,g1,u1,tn,j2,g2,u2,ey=(K(k,s) for k,s in(('jump1',1.4),('grab1',1.65),('up1',2.5),('turn',2.9),('jump2',3.0),('grab2',3.25),('up2',4.1),('eyes far',4.9)))
side=lambda a0,b0,p:(lambda t:.45+(p-.45)*float(np.clip((t-a0)/(b0-a0),0,1)))      # both run in from the right, the wall is a little left of the middle
feet(d,strides(a+.03,j1-.05,.25,.21),'me','dirt',-19,pan=side(a,j1,-.03)); feet(d,strides(a+.13,j2-.05,.28,.24),'friend','dirt',-24,pan=side(a+.4,j2,-.05))
CLEAR=(ey-.12,ey+.75)      # the eyes: nothing of the friend's climb over the low note but his last step, softly
for j,g,u,o,p,q in((j1,g1,u1,0,-.08,0),(j2,g2,u2,-5,-.15,1)):
    L=lambda x,t,lv,**k:None if q and CLEAR[0]<t<CLEAR[1] else d.lay(x,t,lv,**k)
    d.lay(('jump',q),j,-17+o,pan=p); d.lay(('cloth',q),j+.03,-24+o,pan=p); d.lay(('hands-stone',q),g,-14+o,pan=p,hit=True); d.lay(('slap',0),g+.02,-20+o,pan=p,rate=.9); d.lay(('land',q),g+.07,-20+o,pan=p,rate=.8)
    n=max(2,int((u-g)/.24)); [L(('scrape' if i%2==0 else 'boot-stone',i),t,-23+o-(i%2),pan=p+.04*(-1)**i,rate=1.25+.1*(i%3),hit=True,till=min(t+1.3*(u-g-.2)/n,CLEAR[0]+.05 if q else 1e9)) for i in range(n) for t in(g+.16+i*(u-g-.2)/n,)]
    L(('breath-in',q),g+.12,-24+o,pan=p,hit=True); d.lay(('oof',q),min((g+u)/2,CLEAR[0]-.28) if q else (g+u)/2,-21+o,pan=p,rate=(.9,1.12)[q],hit=True,till=CLEAR[0]+.04 if q else None); L(('breath-out',q),u+.05,-24+o,pan=p,hit=True)
    d.lay(('step-stone',q),u-.02,-19+o-(5 if q else 0),pan=p); L(('step-stone',q+1),u+.16,-20+o,pan=p)
d.lay(('cloth',2),tn,-24,pan=-.08); d.lay(('step-stone',3),tn+.05,-24,pan=-.08)
s=np.arange(int(2.0*R))/R; v=np.minimum(1,s/.10)*np.exp(-s/.75)*np.clip((2-s)/.2,0,1); d.lay(sum(g*np.sin(2*np.pi*36.71*h*s*(1-.012*s)) for h,g in((1,1),(2,.7),(3,.28),(4,.14),(6,.05)))*v,ey,-13.5,'eyes far',pan=.25,air=.2)
# Alone. Four steps, one breath, then steps that are not his.
feet(d,[at('DR')+x for x in(.05,.52,.98)],'me','dirt',-22); d.lay(('hush-in',0),m('eyes')-.35,-25,hit=True); feet(d,strides(m('eyes')+.15,to('DR')-.15,.72,.62),'hood','dirt',-16,pan=lambda t:-.45+.3*(t-m('eyes'))/2,near=lambda t:.25+.5*(t-m('eyes'))/(to('DR')-m('eyes'))); d.lay(('gasp',0),m('gasp'),-19,hit=True)
d.lay(('tug',0),m('pull'),-21,hit=True); d.lay(('drop-earth',0),m('free'),-19); d.lay(('part-propeller',0),m('free')+.06,-17,hit=True); d.lay(('found',0),m('free')+.18,-23); feet(d,strides(m('free')+.42,to('Q2')-.05,.26,.23),'me','grass',-22); feet(d,strides(m('free')+.55,to('Q2')-.05,.27,.24),'friend','grass',-25,pan=.35); d.lay(('say-come-0',1),m('free')+.75,-23,pan=.35)
# The unbroken chase: looks back 2.7, the hook misses 5.4 (seconds of the take).
t=at('PL')-S['PL']['first']/24; chase(d,at('PL')+.03,t+5.2,'dirt',(.24,.21),(.38,.27),(.12,.95),first=at('PL')+.35,look=t+2.7); d.lay(('wind-fisherman',0),t+5.05,-19,hit=True); d.lay(('swing',1),t+5.4,-12,rate=.8,hit=True,duck=3); d.lay(('miss-fisherman',0),t+5.5,-17,rate=.9); d.lay(('oof',0),t+5.5,-22); feet(d,strides(t+5.45,to('PL')-.03,.21),'me','dirt',-20); feet(d,strides(t+5.9,to('PL')-.03,.36),'hood','dirt',-14,near=.6)
if TREE:
    a=at('Q6'); u=m('up') if 'up' in E.M else a+1.2; h1=m('hit1'); H=[h1]+([m('hit2')] if 'hit2' in E.M else []); h2=H[-1]; f=m('fall') if 'fall' in E.M else h2+.35; st=m('hood stops') if E.M['hood stops'][0]=='Q6' else h1-.6; go=m('snatch') if 'snatch' in E.M else f+.4
    feet(d,strides(a+.02,max(a+.05,u-.75),.23),'me','dirt',-21); [d.lay(('climb',i),x,-20,hit=True) for i,x in enumerate(np.arange(max(a+.1,u-.7),u,.28))]; d.lay(('stir-bush',0),u,-20,hit=True)
    feet(d,strides(a+.06,st+.02,.33),'hood','dirt',-15,pan=-.2,near=lambda x:.35+.55*(x-a)/max(.2,st-a)); d.lay(('hush-in',1),(st+h1)/2-.05,-24,hit=True)      # he stands. Nobody breathes out. Then the blow.
    for h in H: d.lay(('wind-fisherman',0),h-.22,-25,hit=True); d.lay(('slam',0),h,-11,rate=.8,hit=True,duck=3); d.lay(('wood-38',0),h,-14); d.lay(('bonk',0),h,-18,rate=.7); d.lay(('stir-bush',1),h+.06,-17,hit=True); d.lay(('leaves',0),h+.1,-27,till=h+1.1,fade=.5); d.lay(('twig',0),h+.12,-20)
    d.lay(('gasp',1),h1+.14,-20,hit=True); d.lay(('yell',0),max(h2+.1,f-.45),-20,till=f-.02); fall(d,f,False); d.lay(('oof',1),f+.03,-16)
    'snatch' in E.M and [d.lay(('grab',1),go,-18),d.lay(('part-propeller',0),go+.02,-19,hit=True)]; feet(d,strides(go+.12,to('Q6')-.03,.23,.20),'me','dirt',-19); feet(d,strides(go+.25,to('Q6')-.03,.34),'hood','dirt',-14,near=.7)
else:
    t=m('in barrel'); d.lay(('hide-barrel',0),t,-17,hit=True); d.lay(('hush-in',1),t+.5,-26,hit=True); feet(d,strides(t+.35,m('hood stops'),.5),'hood','sand',-17,pan=lambda x:-.6+.5*(x-t),near=lambda x:.35+.4*(x-t)/1.4); d.lay(('idle-fisherman',0),m('hood stops')+.25,-20,rate=.9,hit=True,lead=.5); feet(d,strides(m('hood stops')+.95,to('Q6'),.5),'hood','sand',-17,pan=.4,near=.4)
# Rope loop with a friend: rope 1.4, loose 4.4, run 4.9, miss 5.6.
x0=at('TR')-S['TR']['first']/24; T=lambda s:x0+s; feet(d,strides(at('TR')+.04,T(1.36),.25),'me','dirt',-21); noose(d,T(1.4),T(4.4),(T(2.75),T(3.5))); feet(d,strides(T(2.4),T(5.5),.62,.30),'hood','dirt',-15,pan=lambda t:-.3+.1*(t-T(2.4)),near=lambda t:.2+.7*np.clip((t-T(2.4))/3.1,0,1)); d.lay(('gasp',1),T(2.45),-21,hit=True)
feet(d,strides(T(3.6),T(4.25),.22),'friend','dirt',-21,pan=.35); d.lay(('say-come-0',1),T(3.75),-22,pan=.35); d.lay(('swish',0),T(4.3),-22,hit=True); feet(d,strides(T(4.95),to('TR')-.03,.23),'me','dirt',-21); feet(d,strides(T(5.02),to('TR')-.03,.24),'friend','dirt',-24,pan=.3); d.lay(('swing',1),T(5.6),-15,rate=.8,hit=True); d.lay(('miss-fisherman',0),T(5.68),-19,rate=.9)
musket(d,at('Q7')+.55,m('bang'),at('Q7')+.9,m('down')); feet(d,strides(m('down')+.55,to('Q7')-.05,.25),'me','dirt',-21)
shore(d,m('rise'),[m('rise')+.55]); d.lay(('gasp',1),m('sees'),-18,hit=True); feet(d,strides(m('sees')+.12,to('Q5')-.05,.25,.22),'me','sand',-22); feet(d,strides(m('sees')+.5,to('Q5')-.05,.36,.30),'hood','water',-14,pan=.25,near=lambda x:.5+.4*(x-m('sees'))/2.8); breath(d,m('sees')+.7,to('Q5'),.6)
chase(d,at('Q8')+.03,m('last in')-.2,'planks',(.235,.21),(.36,.28),(.35,1),wood=1,first=at('Q8')+.1,look=at('Q8')+2.6); d.lay(('jump',0),m('last in')-.28,-18); d.lay(('install',0),m('last in'),-14,hit=True,duck=3); d.lay(('clank-battery',0),m('last in')+.03,-16); d.lay(('slam',2),m('last in')+.05,-16,rate=.9)
d.lay(('splash',0),at('Q9')+.05,-20,rate=.8,hit=True); d.lay(('own-fisherman',0),at('Q9')+1.0,-18,hit=True,lead=.5,pan=-.3); d.lay(('say-wave-4',0),at('Q9')+1.7,-22,pan=.3)
d.lay(('em-thumb',0),m('thumb'),-17); d.lay(('creak',0),at('S6')+.5,-25,hit=True); d.lay(('say-come-5',0),at('S6')+.5,-27,low=2500,pan=.4,air=.6)
d.lay(('creak',2),at('Q10')+.3,-24,rate=.9,hit=True); t=m('throat'); d.lay(('scrape',0),t-.45,-19,rate=.7,high=700,pan=-.1); d.lay(('chaos-laugh',1),t+.05,-19,rate=.82,pan=-.05,rise=.02)
if HOOD:
    # He runs, leaps for the basket, it goes without him: ropes, burner, a grab at nothing, down he comes. He turns round. Two small steps back; the big one breathes.
    a=at('Q11'); feet(d,strides(a+.03,LEAP-.05,.24,.20),'me','grass',-19); breath(d,a+.1,LEAP,.8); d.bed('canvas',[(a,-40),(LEAP,-31),(QE,-46)]); d.lay(('balloon-burner',2),max(a,LEAP-.35),-16,air=.3); d.lay(('balloon-lift',0),max(a,LEAP-.15),-18,air=.3); d.lay(('jump',0),LEAP,-17); d.lay(('ropes',0),LEAP+.1,-23,till=LEAP+1.4,fade=.4); d.lay(('swish',0),LEAP+.28,-19,hit=True); d.lay(('land',1),LEAP+.5,-19); d.lay(('jump',1),LEAP2,-16); d.lay(('swish',1),LEAP2+.26,-17,hit=True); d.lay(('grab',0),LEAP2+.30,-20); fall(d,LEAP2+.62,False,ground='grass'); d.lay(('oof',0),LEAP2+.64,-16)
    d.lay(('say-wave-4',0),LEAP2+.95,-24,pan=.3,low=3500,air=.6); d.lay(('balloon-burner',0),LEAP2+1.0,-24,low=2800,air=.7,pan=.2); d.lay(('boot-grass',0),HOOD-.42,-24,pan=-.2); d.lay(('cloth',1),HOOD-.18,-25)
    d.lay(('chain',0),HOOD+.02,-18,rate=.8,hit=True); d.lay(('own-fisherman',0),HOOD+.22,-15,hit=True,lead=.2,till=QE); d.lay(('peep',0) if glob.glob(SOUNDS+'/peep.*') else ('gasp',0),HOOD+.12,-19,hit=True)
else:
    [feet(d,strides(at('Q11')+.02+o,QE-1.2,.5),w,'dirt',lv,pan=p) for o,w,lv,p in((0,'me',-22,0),(.03,'friend',-24,-.4),(.015,'friend',-24,.4))]; d.lay(('own-fisherman',0),m('bow'),-20,hit=True,lead=.4,pan=.2); d.lay(('gimmick-laugh',1),QE-1.5,-20,rate=.92,pan=.2)
if 'title1' not in S['T']['take']:      # the title is the camp at the fire, the hood among them
    place(d,'fire',at('T'),to('T'),-27); b=at('T')+.88; d.lay(('slam',1),b,-15,rate=.55,low=700,hit=True,air=.25); d.lay(('boot-stone',0),b,-19,rate=.6,low=1600,hit=True); d.lay(('land',0),b+.09,-22,rate=.5,low=500,hit=True);      # the stone letters land
    d.lay(('idle-fisherman',0),at('T')+1.75,-22,rate=.8,hit=True,lead=.6,pan=.1,cave=.05)
if 'END' in S:      # at his computer at night: the same tune, on the next beat, small and thin out of its speaker; when the eyes open everything stops dry
    import score as T2
    a=at('END'); eyes=m('eyes end') if 'eyes end' in E.M else (at('END')+(E.M['eyes'][1]-S['END']['first'])/24 if E.M['eyes'][0]=='END' else a+3.03); ty=m('type') if 'type' in E.M else a      # the shot's fixed times: a key every .145 s from its first picture, eyes open 3.00 to 3.09
    b0=at('T')+.5*np.ceil((a-.25-at('T'))/.5); o=T2.Band(8,31); CH=T2.CQ+T2.CA
    for v,l,n in(('oca',.68,0),('mar',.66,0),('cl',.56,0)): o.sing(v,T2.Q+T2.AN,1.0,l)
    for k in range(8): T2.lute(o,1+k*.5,k,CH[k],.60); T2.oom(o,1+k*.5,k,CH[k],CH[(k+1)%8],.62)
    x=o.mix(trim=T2.TRIM,room='hut').mean(1)[int(.97*R):]; x=signal.sosfilt(signal.butter(4,(480,3300),'band',fs=R,output='sos'),x); x=np.tanh(x/np.abs(x).max()*2.2); x=x[:int((eyes-b0+.03)*R)]; d.lay(x,b0-.03,-20,'small speaker',pan=.12,air=.10,till=eyes,fade=.012)
    n=int((eyes-a+.012)*R); s=np.arange(n)/R; h=sum(np.sin(2*np.pi*f*s+i)*g for i,(f,g) in enumerate(((100,1),(200,.5),(300,.3),(400,.12))))+.5*signal.sosfilt(signal.butter(2,(300,1800),'band',fs=R,output='sos'),d.g.normal(0,1,n)); h*=np.minimum(1,s/.05)*np.minimum(1,(eyes-a+.012-s)/.012).clip(0); d.lay(h,a,-34,'computer',air=.05)
    t=ty; i=0
    while t<eyes-.06: d.lay(('clack' if i%7==6 else 'click',i),t,-25-2.5*(i*5%3)-(0 if i%7 else 2),rate=1.25+.08*(i*3%4),pan=-.08+.05*(i%4),air=.12,till=eyes,fade=.01); t+=.145; i+=1
print('hey and oi turned into ah:',GONE); assert not [x for x in d.log if re.match('say-(wave|come|thumb)',str(x[1]))]
q,mu,fx,mark=finish(d,F,sys.argv[2],None); look(q,mu,fx,E,{k:m(k) for k in('fuel in','prop in','bang','down','last in')}|({'hood':HOOD} if HOOD else {})|({'eyes end':eyes} if 'END' in S else {})|{'grab1':g1,'grab2':g2,'eyes far':ey}|{'chaos':m('crash') if 'chaos' in E.M else boat+1.5,'bell':m('click'),'miss':at('PL')-S['PL']['first']/24+5.4,'title':mark['title']})
