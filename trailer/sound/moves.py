"""What happens in the long takes, as noises. Every function takes a Desk, seconds of the film, and the seconds of its actions; nothing counts pictures.
"""
from desk import *
import json
HIT=-10      # one loudness for every big hit: hammer, hook, shot, blast. The shot is no louder than the others.
def feet(d,ts,who='me',ground='dirt',lv=None,pan=0,near=None,air=.2):
    """Footfalls at these seconds. who: me (light, soft), friend, hood (heavy, wet, with rope and iron on him). near: 0 far .. 1 at your neck, a number or f(second)."""
    f=near if callable(near) else (lambda t:near if near is not None else 1)
    for i,t in enumerate(ts):
        q=float(np.clip(f(t),0,1)); p=pan(t) if callable(pan) else pan
        if who=='hood':
            g=(lv if lv is not None else -15)-15*(1-q); low=900+9000*q**1.5
            d.lay((f'boot-{ground}',i),t,g-(i%2)*1.5,pan=p,rate=.80+.03*(i%2),low=low,air=.6-.4*q,cave=.10*(1-q))
            if q>.35: d.lay(('land',i),t,g-5,pan=p,rate=.55,low=500+900*q)      # his weight: felt more than heard
            if q>.5 and i%2: d.lay(('boot-squelch',i),t+.02,g-8,pan=p,rate=.85)
            if i%4==1: d.lay(('chain',i),t+.05,g-9,pan=p,rate=.8,low=low,hit=True)
            if i%5==3: d.lay(('creak',i),t+.03,g-11,pan=p,rate=1.3,low=low)
        else:
            g=(lv if lv is not None else (-24 if who=='me' else -28))-(i%2)*2.5+(-1)**(i//2)*.6; d.lay((f'step-{ground}',i),t,g,pan=p-.06+.12*(i%2),rate=1+.04*(-1)**i,air=air)
            if i%6==4: d.lay(('cloth',i),t+.04,g-4,pan=p)
def strides(a,b,first,last=None):
    """Seconds of footfalls from a to b, the gap going from first to last."""
    last=last or first; t=[a];
    while True:
        u=(t[-1]-a)/(b-a); n=t[-1]+first*(last/first)**u
        if n>=b: return t
        t.append(n)
def breath(d,a,b,hard=.5,pan=0,lv=-27):
    """In and out, as short as the run is hard."""
    t=a;i=0
    while t<b-.15:
        u=(t-a)/(b-a); h=hard(u) if callable(hard) else hard; n=.95-.50*h; d.lay(('breath-in' if i%2==0 else 'breath-out',i//2+i%2),t,lv+4*h-(i%2)*1,pan=pan,rate=1+.18*h,hit=True); t+=n*(.46 if i%2==0 else .54); i+=1
def branches(d,ts,lv=-24):
    for i,t in enumerate(ts): p=.7*(-1)**i; d.lay(('rustle' if i%3 else 'stir-bush',i),t,lv-(i%2)*2,pan=p,rate=1.15,hit=True); i%2 and d.lay(('twig',i),t+.03,lv-3,pan=-p)
def chase(d,a,b,ground='dirt',gap=(.23,.205),hunter=(.33,.26),near=(.15,1),pan=0,wood=0,first=None,look=None):
    """He runs, the hunter gains. gap: seconds between his steps at start and end; near: how close the hunter is at start and end; first: when the hunter is first heard; look: he looks back."""
    f=a+.12*(b-a) if first is None else first; N=lambda t:near[0]+(near[1]-near[0])*np.clip((t-f)/(b-f),0,1)**1.3
    feet(d,strides(a,b,*gap),'me',ground,-23,pan); feet(d,strides(f,b,*hunter),'hood',ground,-13,pan=lambda t:.35*np.sin(t*1.7),near=N); breath(d,a+.5,b,lambda u:.35+.6*u,pan*.5)
    if not wood: branches(d,[t+(i*7%5-2)*.05 for i,t in enumerate(np.arange(a+.5,b-.2,.82))])
    m=f+.45*(b-f); d.lay(('idle-fisherman',1),m,-23,rate=.85,pan=.3,cave=.1,hit=True,lead=.4); d.lay(('own-fisherman',0),b-1.0,-19,rate=1.05,pan=.1,hit=True,lead=.5,till=b+.3)
    if look is not None: d.lay(('gasp',1),look,-20,hit=True); d.lay(('cloth',2),look-.08,-26)
def blow(d,t,what='hook',pan=0,yell=True):
    """He swings (the wind-up starts 0.35 s before) and hits."""
    d.lay(('wind-fisherman',0),t-.35,-21,pan=pan,hit=True); d.lay(('swing',1),t-.10,-18,rate=.8,pan=pan,hit=True); d.lay(('hit-fisherman',0),t,HIT,pan=pan*.5,duck=5); d.lay(('punch',1),t,HIT-3); d.lay(('slam',0),t,HIT-6,rate=.75)
    if yell: d.lay(('oof',1),t+.03,-17);
def fall(d,t,heavy=True,pan=0,ground='dirt'):
    d.lay(('slam',1),t,HIT-3 if heavy else -18,rate=.68 if heavy else 1,pan=pan,duck=2); d.lay(('land',0),t,-14 if heavy else -18,rate=.6 if heavy else 1,pan=pan); d.lay((f'boot-{ground}',2),t+.09,-21,rate=.8,pan=pan); heavy and d.lay(('chain',0),t+.06,-21,rate=.8,pan=pan)
def noose(d,step,free=None,tugs=(),ground='grass'):
    """Rope loop: twig under the foot, the rope runs out, a jerk, upside down. tugs: he kicks. free: he is out and falls 0.45 s later."""
    d.lay(('twig',0),step-.03,-18); d.lay(('sprung',0),step,-12,duck=3); d.lay(('whip',0),step+.02,-15,rate=1.1,hit=True); d.lay(('stir-bush',1),step+.12,-17,rate=1.2,hit=True); d.lay(('yell',1),step+.10,-15,rate=1.2,rise=.02,till=step+.9,fade=.15,start=0) if 0 else d.lay(('wail',0),step+.12,-17,rate=1.15)
    up=step+.55; d.lay(('rope-tug',0),up,-14,rate=.8,hit=True,duck=2); d.lay(('oof',2),up+.05,-19)
    end=free if free is not None else up+3; t=up+.45; i=0
    while t<end-.1: d.lay(('creak',i),t,-23-min(4,i),rate=.82+.05*(i%2),pan=.4*(-1)**i,hit=True); t+=1.02+.06*(i%3); i+=1      # he swings; the branch complains
    for i,x in enumerate(tugs): d.lay(('rope-tug',i),x,-17,rate=1.05+.04*i,hit=True); d.lay(('hush-out' if i%2 else 'breath-in',i),x+.08,-23,hit=True); d.lay(('cloth',i),x-.04,-23)
    if free is not None: d.lay(('sprung',1),free,-16); d.lay(('swish',1),free+.12,-20,hit=True); fall(d,free+.45,False); d.lay(('oof',0),free+.48,-18); d.lay(('step-grass',1),free+.75,-22); d.lay(('step-grass',2),free+.98,-22)
def riddle(d,turns,right,up=None,part=None,what='part-battery'):
    """Three drums turn (each at its second), the last one sits (right), the gate goes up, the part is taken."""
    for i,t in enumerate(turns): d.lay(('drum',i),t,-15,hit=True,rate=.94+.04*i,cave=.12); d.lay(('grab',i),t-.22,-25)
    d.lay(('latch',0),right,-13,hit=True,cave=.15,duck=2); up=right+.35 if up is None else up
    d.lay(('unlock',0),up,-19,hit=True); d.lay(('gate',0),up,-14,cave=.2,air=.3); d.lay(('bars',0),up+1.56,-15,rate=.9,cave=.25)
    if part is not None: d.lay((what,0),part,-15,hit=True,lead=.6); d.lay(('grab',1),part-.05,-20)
def musket(d,cock,shot,hood=None,down=None,near=(.1,.9),ground='dirt',hiss=.25):
    """He cocks it, holds his breath while the hunter runs at him, shot, nothing for a moment, the heavy one falls."""
    d.lay(('cloth',1),cock-.35,-24); d.lay(('musket-click',0),cock,-15); d.lay(('breath-in',0),cock+.25,-24,hit=True)
    a=hood if hood is not None else cock-.2; N=lambda t:near[0]+(near[1]-near[0])*np.clip((t-a)/(shot-a),0,1)**1.4; feet(d,strides(a,shot-.12,.36,.27),'hood',ground,-13,pan=.05,near=N); d.lay(('own-fisherman',0),shot-.55,-20,hit=True,lead=.4,till=shot-.03,fade=.03)
    d.lay(('heart',0),max(a+.1,shot-1.6),-25); d.lay(('heart',0),max(a+.6,shot-.8),-23); d.lay(('musket-hiss',0),shot-hiss,-18,till=shot,fade=.02)
    d.lay(('musket-bang',0),shot,HIT-2,duck=6,air=.35,cave=.06); d.lay(('musket-far',0),shot+.09,-24,low=2500,air=.6)
    if down is not None: d.lay(('miss-fisherman',0),shot+.16,-17,rate=.9); fall(d,down,True,.05,ground); d.lay(('breath-out',2),down+.45,-23,hit=True)
def balloon(d,land,aboard=(),lift=None,end=None,left=None):
    """It comes down (burner before it), the basket hits the ground, people climb in, it lifts and takes the sound with it. left: the one who stays calls."""
    for i,x in enumerate((land-2.1,land-.95)): x>0 and d.lay(('balloon-burner',i),x,-19+2*i,low=5000,air=.4,pan=.1)
    d.bed('canvas',[(max(0,land-2.4),-42),(land,-32),((lift or land+3)+.3,-33),((end or (lift or land+3)+3),-48)]); d.lay(('balloon-land',0),land,-14,duck=2); d.lay(('ropes',0),land+.1,-27,till=lift or land+3,fade=.3)
    for i,x in enumerate(aboard): d.lay(('step-planks',i),x,-20,pan=.1*(-1)**i); d.lay(('climb' if 1 else 'cloth',i),x-.18,-22,hit=True); d.lay(('creak',i),x+.12,-24,hit=True)
    if lift is not None: d.lay(('balloon-burner',2),lift-.25,-14,air=.3,duck=2); d.lay(('balloon-lift',0),lift,-16,air=.3); d.lay(('balloon-burner',0),lift+1.7,-21,low=3500,air=.6,pan=.15); d.lay(('balloon-burner',1),lift+3.0,-26,low=2200,air=.8,pan=.2)
    if left is not None: d.lay(('say-come-0',0),left,-20,pan=-.2,hit=True,lead=1.6); d.lay(('step-grass',0),left-.4,-23); d.lay(('step-grass',1),left-.15,-23)
def shore(d,out,ts,blow_at=None):
    """Out of the sea behind somebody: water parts, runs off him, he comes ashore."""
    d.lay(('rise',0),out,-18,hit=True,lead=.6,air=.4); d.lay(('splash',1),out+.05,-20,rate=.65,hit=True,lead=.3); [d.lay(('drip',i),out+.35+i*.27,-25-i*.5,pan=.3*(-1)**i) for i in range(6)]
    feet(d,ts,'hood','water',-15,near=lambda t:.5+.5*(t-ts[0])/max(.1,ts[-1]-ts[0])); blow_at and blow(d,blow_at)
