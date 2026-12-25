"""Score and sounds together. python3 mix.py [out.wav] [shot:picture ...]: what sounds loudest there"""
from desk import *
QUIET={'P13','P12','S4','S2'}; NEXT={a['shot']:b['shot'] for a,b in zip(CUT,CUT[1:])}
GAME=json.load(open(HERE+'/levels.json'))      # the game's sounds, by shot
def s(shot,pic,n,g=0,k=0,till=None,**kw):
    """One sound at one picture. It does not ring far into the next shot; till is a picture number."""
    if not glob.glob(f'{SOUNDS}/{n}.*.f32'): print('this version of the game has no sound',n); return
    t=P(shot,pic); e=E(shot)+(-.03 if NEXT.get(shot) in QUIET else .12) if till is None else P(shot,till); far=kw.pop('over',0)
    if n in LEAD: t,kw=onto(n,k,t,kw)
    put(snd(n,k),t,g+GAME.get(shot,0),till=None if far else e,fade=kw.pop('fade',.12),name=n,**kw)
# A sound's own strongest moment belongs on the picture. Seconds it may start before that; what comes earlier in the recording is left out.
LEAD={'bite':.10,'splash':.10,'hook':.10,'yell':.12,'gatefall':.05,'install':.25,'gasp':.10,'oof':.06,'chain':.20,'crank':.25,'stir-bush':.15,'idle-fisherman':.40,'idle-clown':.17,'honk':.08,'jump':.05,'throw':.10,'em-thumb':.07,'gimmick-balloon':.12,'rustle':.10,'slide':.05,'squish':.06}
def onto(n,k,t,kw):
    x=snd(n,k); q=np.sqrt(np.convolve(x**2,np.ones(480)/480,'same')).argmax()/R; r=kw.get('rate',1); a=min(LEAD[n],q/r); kw['start']=q/r-a; kw['rise']=.02 if q/r-a>.02 else 0; return max(0,t-a),kw
MK_=lambda n:MARKS[n][1]
def feet(shot,pics,n,g,pan=0,rate=1,low=None,duck=0):
    for i,x in enumerate(pics): s(shot,x,n,g-(i%2)*1.5,k=i,pan=pan,rate=rate*(1+.03*(-1)**i),low=low,duck=duck)
def amb(shot,n,lv,k=0,rate=1,pan=0,low=None,to=None):
    a,b=P(shot),E(shot)+(TAIL if shot==CUT[-1]['shot'] else 0); stretch(n,[(max(0,a-.02),lv),(min(LENGTH,b+.02),lv if to is None else to)],k=k,rate=rate,pan=pan,low=low)
R_=lambda a,b,st:[a+i*st for i in range(int((b-a)/st)+1)]
# ---- places
for q,*r in (('S1','surf',-33),('S1','lap',-33),('P1','surf',-31),('P3','fire',-29),('P3','crickets',-40),('P4','leaves',-36),('P4','crickets',-39),('P6','hum',-34),('P5','surf',-33),('P5','lap',-32),('S2','fire',-31),('S2','crickets',-40),('PK','leaves',-38),('P7','surf',-30),('P13','crickets',-42),('P13','leaves',-41),('P8','leaves',-37),('S3','crickets',-41),('S3','leaves',-40),('P9','leaves',-38),('P12','crickets',-44),('P12','leaves',-43),('P10','crickets',-41),('P11','leaves',-38),('S4','hum',-38),('S5','surf',-32),('S5','lap',-32),('P19','surf',-31),('P19','running',-27),('S6','surf',-33),('S6','lap',-31),('P20','surf',-36),('P20','lap',-32),('S7','lap',-32),('S7','surf',-39),('P21','fire',-28),('P22','leaves',-36),('P23','surf',-31),('P24','fire',-29),('P24','surf',-40)): amb(q,*r)
stretch('running',[(P('S6'),-30),(P('S6',30),-37),(E('S6'),-42)]); stretch('surf',[(P('S5',34),-60),(P('S5',50),-27),(E('S5'),-23)],k=1)
stretch('falls',[(P('S7',27),-60),(P('S7',36),-22),(P('S7',50),-31),(P('S7',68),-38)]); stretch('surf',[(P('S7',70),-40),(P('S7',86),-20),(P('S7',89.6),-18)],k=1,rate=1.2)
stretch('fire',[(P('S4'),-38),(E('S4'),-38)],low=1500); stretch('lava',[(P('T',8),-60),(P('T',12),-34),(E('T'),-34)])
# ---- S1 the pier, P1 the leap
feet('S1',R_(15,62,6),'step-planks',20,.05,duck=3); feet('S1',R_(18,62,8),'boot-planks',7,-.2,.92)
s('S1',14,'idle-fisherman',8,k=1,rate=.88,pan=-.2); s('S1',27,'swish',9,rate=.8,pan=-.2); s('S1',34,'thwack',7,duck=4); s('S1',34,'wreck',-2,rate=1.2,till=46); s('S1',35,'oof',8,k=1,pan=.1); s('S1',45,'hook',2,pan=-.1); s('S1',54,'swish',7,k=1,pan=-.15); s('S1',52,'breath-out',8,k=1); [s('S1',x,'creak',-2,k=i,rate=1.3) for i,x in enumerate((24,48))]; s('S1',30,'chain',-2,till=44)
feet('P1',(14,19),'step-planks',15,duck=3); s('P1',24,'boot-planks',5,k=2); s('P1',25,'jump',10); s('P1',26,'cloth',10); s('P1',29,'swish',4,k=1); s('P1',18,'idle-fisherman',9,k=2,rate=.9,pan=-.3)
# ---- the evening
feet('P3',(17,23,29,35),'step-dirt',8); s('P3',21,'cloth',6); s('P3',33,'cloth',6,k=1)
s('P4',9,'rustle',5); s('P4',11,'crank',-1,k=1); s('P4',15,'thwack',-3); s('P4',15,'grab',7); s('P4',16,'chain',1,till=26); feet('P4',R_(22,45,6),'step-grass',10); feet('P4',R_(25,45,6),'step-grass',6,.3)
s('P6',6,'crank',4,duck=1); s('P6',12,'thwack',0,duck=2); s('P6',12,'install',1); s('P6',21,'gimmick-rumble',4,rate=.8,cave=.3); s('P6',22,'chain',5,k=1,rate=.8,till=37,cave=.3); s('P6',35,'slam',4,rate=.8,cave=.4)
feet('P5',(1,7,13),'step-planks',12); s('P5',15,'breath-in',5,k=1); s('P5',17,'throw',9); s('P5',18,'swish',6,rate=.9); s('P5',22,'land',12); s('P5',22,'crate',4,rate=.85,duck=2); s('P5',22,'install',3); s('P5',25,'creak',4,k=1); s('P5',26,'splash',-1,k=1,rate=.9); s('P5',28,'em-wave',5,pan=.2); s('P5',28,'cloth',9,pan=.2)
# ---- the finger goes round
s('S2',18,'em-point',3,k=0,pan=-.35); s('S2',19,'cloth',7,pan=-.35); s('S2',31,'em-point',3,k=1,pan=-.1); s('S2',31,'cloth',7,k=1,pan=-.1); s('S2',38,'breath-in',10,k=1,pan=.15); s('S2',41,'cloth',7,k=2,pan=.15); s('S2',51,'em-point',3,k=2,pan=.15); s('S2',50,'cloth',7,pan=.15)
s('S2',66,'boot-dirt',2,pan=.35); s('S2',68,'creak',-3,k=2,rate=1.5,pan=.35); s('S2',72,'cloth',4,k=1,pan=.35); s('S2',62,'crack',2,rate=1.1)
# ---- the hammer
s('PK',11,'breath-in',8,k=2); s('PK',19,'swish',8,rate=.75); s('PK',23,'punch',9,duck=6); s('PK',23,'bonk',3); s('PK',23,'slam',4,rate=.8); s('PK',24,'yell',4,k=1,rate=1.1,air=.35,till=30); s('PK',30,'land',12,pan=.1); s('PK',31,'slide',5,pan=.1); s('PK',31,'oof',4,k=2,pan=.1)
# ---- behind the one who carries
s('P7',1,'drip',7); s('P7',2,'splash',0,rate=.8); [s('P7',x,'drip',5,k=i+1,pan=-.1) for i,x in enumerate((9,15,22,28))]; feet('P7',R_(5,41,7),'step-dirt',9,.15); feet('P7',R_(9,38,9),'boot-squelch',6,-.15,.85); s('P7',30,'idle-fisherman',9,k=2,rate=.85,till=40,fade=.05); s('P7',38,'swish',8,rate=.8); s('P7',42,'punch',10,duck=6); s('P7',42,'thwack',3); s('P7',43,'yell',6,k=2,rate=1.12,air=.3); s('P7',43,'crate',0,rate=1.2)
# ---- nobody is in this barrel
s('P13',9,'dive',1); s('P13',11,'boot-planks',2,k=1,rate=1.2,low=2500); s('P13',12,'crate',-2,low=2500); s('P13',15,'creak',-4,k=1,rate=1.2)
for i,x in enumerate((14,21,28)): s('P13',x,'boot-dirt',3+i*1.5,k=i,pan=-.5+.3*i,rate=.92); s('P13',x+2,'squish',-8+i,k=i,pan=-.5+.3*i)
s('P13',34,'idle-clown',6,rate=.9,pan=.1); s('P13',24,'breath-in',-4,k=1,low=1800,till=30); s('P13',40,'creak',-7,k=2,rate=1.5)
# ---- coconut
feet('P8',(7,13),'boot-dirt',5,.1,.9); s('P8',13,'throw',9); s('P8',14,'swish',6,rate=1.3); s('P8',19,'coconut',11,duck=5); s('P8',19,'bonk',8); s('P8',21,'stunned',2); s('P8',25,'groan',7,k=1,till=46)
s('P8',30,'plop',5,rate=.8,pan=-.1); s('P8',35,'plop',2,k=1,rate=.9,pan=-.1); s('P8',39,'boot-dirt',1,k=2,pan=.1); s('P8',47,'land',13,pan=.1); s('P8',47,'slam',5,rate=.75,pan=.1,duck=3); s('P8',47,'boot-dirt',6,k=1,rate=.7,pan=.1)
# ---- two of him
s('S3',18,'swish',7); s('S3',19,'gimmick-balloon',5,duck=2); s('S3',19,'blast-far',-6,rate=1.7); s('S3',25,'gasp',6); [s('S3',x,'cloth',7,k=i,pan=.25*(-1)**j) for i,x in enumerate((31,41,51)) for j in(0,1)]; feet('S3',(34,46),'step-dirt',5,-.25); feet('S3',(34.7,46.7),'step-dirt',5,.25); s('S3',53,'em-wave',2,pan=-.2); s('S3',54,'em-wave',1,k=1,pan=.25)
s('S3',60,'blast-far',-4,rate=1.5,pan=.25); s('S3',60,'gimmick-balloon',7,k=1,pan=.25); s('S3',63,'idle-clown',6,k=1,rate=.9,pan=.25,till=74); s('S3',72,'swish',9,rate=.75,pan=.1); s('S3',75,'punch',10,duck=6); s('S3',75,'bonk',5); s('S3',75,'honk',2,rate=1.2); s('S3',76,'yell',5,k=1,rate=.9)
# ---- missed
feet('P9',(4,8),'step-dirt',9); s('P9',11,'dive',9); s('P9',14,'swish',9,rate=.7); s('P9',18,'slam',11,duck=4); s('P9',18,'boot-dirt',8); s('P9',19,'slide',6); s('P9',21,'oof',4,k=1)
# ---- the bush (what is in the picture now has a blow in it, but it goes)
for i,q in enumerate((14,21)): s('P12',q,'step-grass',4-i*2,k=i,pan=-.1)
s('P12',MK_('bush up'),'rustle',14,k=2,pan=.1,over=1); s('P12',MK_('bush up'),'stir-bush',9,k=1,pan=.1); s('P12',MK_('bush up')+2,'gasp',7,pan=-.1); s('P12',55,'swish',6,rate=.8,pan=.1)
if BY_['P12']['pictures'][1]>57: s('P12',58,'thwack',8,over=1,duck=4)      # only if the cut still shows the blow
# ---- one shot
s('P10',14,'cloth',9); s('P10',18,'musket-click',9)
for i,(q,v) in enumerate(((13,-4),(20,0),(27,3),(34,5))): s('P10',q,'boot-dirt',6+v,k=i,pan=.1,rate=.88); s('P10',q,'boot-squelch',v,k=i,pan=.1,rate=.85)
s('P10',22,'breath-in',8,k=1); s('P10',28,'musket-hiss',8,till=38,fade=.02); s('P10',38,'musket-bang',9,duck=9); s('P10',42,'idle-fisherman',9,k=1,rate=.8,pan=.1); s('P10',46,'land',12,pan=.1); s('P10',46,'chain',5,k=0,pan=.1); s('P10',53,'breath-out',9,k=1)
# ---- the keg
s('P11',28,'blast-hiss',4,till=40,fade=.12); s('P11',37,'blast-hiss',6,k=1,rise=.12,till=48,fade=.1); s('P11',45,'blast-hiss',8,k=2,rise=.1,rate=1.1,till=54,fade=.02); s('P11',47,'gasp',8); feet('P11',(49,52),'step-grass',10); feet('P11',(48,51),'step-grass',7,.3); s('P11',54,'blast-bang',11,duck=8,over=1); s('P11',54,'wreck',3,rate=.9,over=1); s('P11',55,'yell',5,k=2,rate=1.05,air=.5,pan=.2,till=66)
# ---- the offer
s('S4',38,'gimmick-rumble',-4,rate=.6,cave=.5); s('S4',45,'cloth',7); s('S4',52,'breath-out',8,k=2); s('S4',64,'cloth',8,k=2); s('S4',67,'squish',8,rate=.9,cave=.2); s('S4',74,'swish',4,rate=.8); s('S4',80,'heart',3,cave=.3); s('S4',82,'squish',10,k=1,rate=.75,cave=.3); s('S4',84,'gimmick-pulled',-2,rate=.8,cave=.4); s('S4',86,'gasp',9,k=1,rate=.85); s('S4',91,'fire',2,rate=1.4,cave=.3)
# ---- for sale
s('S5',21,'em-wave',3,pan=-.2); s('S5',30,'em-point',4,k=1,pan=.2); s('S5',31,'cloth',7,pan=.2); s('S5',38,'splash',2,rate=.65); s('S5',40,'chain',4,k=1,rate=.75); [s('S5',x,'drip',7,k=i,pan=.2*(-1)**i) for i,x in enumerate((46,51,57,63))]; s('S5',54,'idle-fisherman',9,rate=.8); s('S5',66,'boot-planks',4,k=1,pan=.3); s('S5',72,'boot-planks',5,k=2,pan=.35); s('S5',69,'gasp',9,pan=-.15); s('S5',75,'swish',5,rate=.7)
# ---- off
s('P19',67,'splash',3,rate=.9); s('P19',88,'splash',0,k=1,rate=.9); s('P19',79,'em-wave',5,pan=-.1); s('P19',97,'em-wave',6,k=1,pan=.1); s('P19',97,'cloth',9); s('P19',73,'creak',1,k=1); s('P19',98,'creak',0,k=2)
feet('S6',(15,20,25),'step-planks',10); s('S6',28,'slide',2); s('S6',29,'creak',2,k=1); s('S6',34,'breath-out',9,k=2); s('S6',42,'cloth',8); s('S6',43,'em-thumb',3); s('S6',60,'creak',-3,k=2,rate=.8); s('S6',66,'gull',-5,pan=.5)
# ---- two on a pier
s('P20',13,'creak',3,k=1,rate=.9); s('P20',19,'cloth',7,pan=-.1); put(blade((MK('drawn')-MK('draw'))*.95),MK('draw'),5+GAME['P20'],pan=-.1,name='blade'); s('P20',30,'chaos-laugh',4,rate=.85,pan=.05); s('P20',43,'cloth',7,k=1,pan=-.15); s('P20',44,'swish',3,k=1,rate=.9,pan=-.15)
# ---- behind them
s('S7',27,'gimmick-rumble',8,rate=.6,cave=.3,till=62,fade=.4,rise=.2); s('S7',29,'splash',8,rate=.6,air=.4); s('S7',31,'beast-crash',1,rate=.6,cave=.5); s('S7',35,'splash',6,k=1,rate=.7,pan=.2); [s('S7',x,'drip',9-i*.5,k=i,cave=.6,pan=.4*(-1)**i) for i,x in enumerate((41,47,55,61))]
s('S7',38,'gasp',11,pan=.1); s('S7',44,'em-point',9,k=2,pan=.1); s('S7',44,'cloth',10,pan=.1); s('S7',52,'cloth',10,k=1,pan=-.3); s('S7',56,'cough',6,k=1,rate=1.15,pan=-.3)
s('S7',66,'groan',10,k=1,rate=.6,cave=.4,till=76); s('S7',71,'swish',10,rate=.5,cave=.3); s('S7',74,'yell',8,k=1,rate=1.15,till=88,fade=.03,air=.4,pan=-.1); s('S7',90,'bite',10,rate=.8,cave=.5,duck=6,over=1); s('S7',90,'gatefall',6,rate=.62,cave=.6,till=97); s('S7',90,'slam',12,rate=.6); s('S7',99,'creak',2,k=0,rate=.85,into='after',air=0); s('S7',103,'drip',4,k=2,into='after',air=0)
# ---- the title, with a burp
put(burp(),P('T',9)-.30,8+GAME['T'],cave=.42,air=.1,name='burp'); s('T',31,'drip',2,k=2,cave=.9)
# ---- three beats
s('P21',6,'jump',9,pan=-.2); s('P21',7,'yell',2,rate=1.25,till=15); s('P21',15,'punch',7,duck=4); s('P21',15,'wreck',3); s('P21',16,'oof',8,k=1); s('P21',17,'fire',4,rate=1.3); s('P21',22,'slide',5)
feet('P22',(13,18,23),'step-grass',10); feet('P22',(15,20,25),'step-grass',7,.25); s('P22',28,'slam',5,rate=1.1,pan=.2,duck=2) ; s('P22',28,'slide',10,k=1,rate=1.2,pan=.2); s('P22',30,'oof',9,k=2,pan=.2); s('P22',33,'land',9,pan=.2)
s('P23',7,'jump',9,pan=.2); s('P23',9,'yell',2,k=1,rate=1.2,till=17); s('P23',17,'splash',11,duck=3,pan=.2); s('P23',20,'dive',9,pan=-.1); s('P23',27,'splash',11,k=1,duck=3,pan=-.1); [s('P23',x,'wade',6,k=i) for i,x in enumerate((32,37))]
# ---- everybody
feet('P24',R_(12,60,6),'step-dirt',12,-.05); s('P24',20,'swish',1,k=1,rate=.9,pan=.25); s('P24',26,'cloth',6,pan=-.4); s('P24',45,'chaos-laugh',5,k=1,rate=.85,pan=.25,till=66)
for q in (68,80,92):
    for i,(n,p) in enumerate((('step-dirt',-.4),('step-dirt',-.05),('boot-dirt',.3))): s('P24',q+i*.2,n,7-(i==2)*5,k=q+i,pan=p)
for q in (68,92): s('P24',q,'cloth',9,k=q,pan=-.2); s('P24',q,'swish',5,k=2,pan=.2)
# ---- together
wetair=wet(out['air'],room(.9,250,5000,3)); wetcave=wet(out['cave'],room(2.1,60,3000,4)); fx=out['fx']+wetair+wetcave; beds=out['beds']
for a,b,z in((MK('keg')-.05,MK('keg')-.004,0),(MK('shut')-.055,MK('shut')-.004,.05),(MK('hammer')-.04,MK('hammer')-.004,.1)): fx=hush(fx,a,b,z)
# After the bite almost nothing: the room goes with it, and one drop falls. The title ends it.
a,b=MK('shut'),P('T',9)-.31; still=lambda to,a=a,b=b:np.interp(np.arange(N)/R,[a+.24,a+.46,b-.02,b],[1,db(to),db(to),1])[:,None]
fx=fx*still(-34)+out['after']; beds=beds*still(-12)
music,_=sf.read(MADE+'/score.wav'); music=np.pad(music,((0,max(0,N-len(music))),(0,0)))[:N]
k=len(key)//48; q=key[:k*48].reshape(-1,48).max(1); e=np.empty(k); z=0.
for i,v in enumerate(q): z=v if v>z else z*np.exp(-1/180); e[i]=z
duck=np.interp(np.arange(N),np.arange(k)*48,e); MUS=float(os.environ.get('MUS','0')); m=music*still(-34)*db(MUS-duck)[:,None]
y=signal.sosfilt(signal.butter(2,28,'high',fs=R,output='sos'),m+fx+beds,axis=0); g=db(-14-measure(y)[0])
for _ in range(5): z=limit(soft(y*g,1.0),.785); g*=db(-14-measure(z)[0])
name=sys.argv[1] if len(sys.argv)>1 else MADE+'/mix.wav'
a=int(.004*R); z[:a]*=np.linspace(0,1,a)[:,None]; f=int((.3 if TAIL else .035)*R); z[-f:]*=np.linspace(1,0,f)[:,None]
n=int(round((LENGTH-TAIL)*R)); cut_=z[:n].copy(); f=int(.035*R); cut_[-f:]*=np.linspace(1,0,f)[:,None]; sf.write(name,cut_,R,subtype='PCM_24'); print(os.path.basename(name),round(len(z)/R,2),'s LUFS %.2f TP %.2f drive %.1f'%(measure(z)[0],20*np.log10(np.abs(signal.resample_poly(z,4,1,axis=0)).max()),20*np.log10(g)))
# ---- can each one be heard?
bands=[(60,150),(150,400),(400,1000),(1000,2500),(2500,6000),(6000,12000)]; B=lambda b,x:signal.sosfilt(signal.butter(2,b,'band',fs=R,output='sos'),x); tot=(m+fx+beds).mean(1); bf=[B(b,tot) for b in bands]; weak=[]
for t,n,x,i in log:
    L=min(len(x),int(.25*R)); best=-99
    for b,T in zip(bands,bf):
        a=np.mean(B(b,x[:L])**2)+1e-12; o=max(np.mean(T[i:i+L]**2)-a,a*.03)+1e-9
        if 10*np.log10(a)>-62: best=max(best,10*np.log10(a/o))
    if best<-6: 
        q=[c for c in CUT if c['at']<=t+1e-3][-1]; weak.append(f"{q['shot']}:{round((t-q['at'])*24+q['pictures'][0])}:{n}:{best:.0f}")
print(len(log),'cues, hidden',len(weak),':',' '.join(weak))
def lev(x,t,w=.25): i=int(t*R); return -.691+10*np.log10((kw(x[max(0,i-4800):i+int(w*R)])[-int(w*R):]**2).sum(1).mean()+1e-9)
print('shot      at   music  game   all  loudest')
for c in CUT:
    a,b=int(c['at']*R),int((c['at']+c['sec'])*R); f=lambda x:10*np.log10((kw(x[a:b])**2).sum(1).mean()+1e-9)-.691
    w=np.sqrt(np.convolve((kw(z[a:b])**2).sum(1),np.ones(4800)/4800,'same')); j=int(w.argmax()); print(f"{c['shot']:5s}{c['at']:7.2f}{f(m*g):7.1f}{f((fx+beds)*g):7.1f}{f(z):7.1f}  {20*np.log10(w.max()):6.1f} at picture {c['pictures'][0]+j/R*24:.0f}")
def who(t,w=.12):
    r=[]
    for a,n,x,i in log:
        j=int(t*R)-i
        if j<len(x) and j+int(w*R)>0: r.append((round(float(2.3+10*np.log10((kw(np.stack([x,x],1))[max(0,j):j+int(w*R)]**2).mean()+1e-9)+20*np.log10(g)),1),n))
    return sorted(r)[::-1][:5]
for a in sys.argv[2:]: q,b=a.split(':'); t=P(q,float(b)); print(a,round(t,2),who(t),'music %.1f beds %.1f air %.1f cave %.1f'%tuple(lev(v*g,t,.12) for v in (m,beds,wetair,wetcave)))
