from moves import *
import score as track
form=track.form
def music(F):
    y,m=track.track(F)
    return y.astype("float32").astype(float),m
class Edit:
    def __init__(s,d): s.S={x['shot']:x for x in json.load(open(d+'/times.json'))}; s.M=json.load(open(d+'/marks.json')); L=list(s.S.values()); s.end=L[-1]['at']+L[-1]['sec']
    def at(s,n): return s.S[n]['at']
    def to(s,n): return s.S[n]['at']+s.S[n]['sec']
    def m(s,k): n,p=s.M[k][:2]; x=s.S[n]; return x['at']+(p-x['first'])/24
def place(d,n,a,b,lv,**k): d.bed(n,[(max(0,a-.08),-70),(a+.04,lv),(b-.04,lv),(min(d.sec,b+.08),-70)],**k)
def finish(d,F,out,sil,mus=0,lufs=-14.3,under=()):
    """under: [(from, to, dB)...]: people talk, the band plays on more softly."""
    y,mark=music(F); n=d.N; y=np.pad(y,((0,max(0,n-len(y))),(0,0)))[:n]; fx=d.out(); t=np.arange(n)/R; a,b=mark['silence'],mark['title']; g=np.interp(t,[a-.02,a+.04,b-.03,b],[1,db(-40),db(-40),1])[:,None]; fx=fx*g
    v=np.zeros(n)
    for p,q,x in under: v=np.minimum(v,np.interp(t,[p-.35,p,q,q+.6],[0,x,x,0]))
    m=y*db(mus-.75*d.duck()+v)[:,None]; z=m+fx; z=signal.sosfilt(signal.butter(2,28,'high',fs=R,output='sos'),z,axis=0); g=db(lufs-measure(z)[0])
    for _ in range(4): q=limit(soft(z*g,1.0),.785); g*=db(lufs-measure(q)[0])
    f=int(.25*R); q[-f:]*=np.linspace(1,0,f)[:,None]; sf.write(out,q,R,subtype='PCM_24'); L,bad=track.holes(m*g,mark); print('form',F); print('marks',mark); print('LUFS %.1f peak %.2f'%(measure(q)[0],np.abs(q).max()),'music holes',bad)
    return q,m*g,fx*g,mark
def look(q,m,fx,E,hits):
    l=lambda x,a,b:round(float(measure(np.pad(x[int(a*R):int(b*R)],((0,int(.4*R)),(0,0))))[0]),1); p=lambda t:round(float(max(20*np.log10(np.sqrt((kw(q[int((t+i*.02)*R):int((t+i*.02+.1)*R)])**2).sum(1).mean())+1e-9) for i in range(-2,5))),1)
    for n,x in E.S.items(): print(f"{n:5s}{x['at']:7.2f}{x['sec']:6.2f}  music {l(m,x['at'],E.to(n))}  noises {l(fx,x['at'],E.to(n))}  all {l(q,x['at'],E.to(n))}")
    print('hits',{k:(round(t,2),p(t)) for k,t in hits.items()})
