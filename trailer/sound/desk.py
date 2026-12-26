"""A desk for any length: the game's own sounds and made ones at a second, each with side, room and depth. Nothing here knows a grid."""
import sys,os,glob,numpy as np,soundfile as sf
HERE=os.path.dirname(os.path.abspath(__file__))
from band import R,measure,kw,soft,limit
from scipy import signal
db=lambda x:10**(x/20); SOUNDS=os.environ.get('SOUNDS',HERE+'/snd'); SND={}
def snd(n,k=0):
    t=len(glob.glob(f'{SOUNDS}/{n}.*.f32')); assert t,n; k%=t
    if (n,k) not in SND: SND[n,k]=signal.resample_poly(np.fromfile(f'{SOUNDS}/{n}.{k}.f32',dtype='<f4').astype(float),3,2)
    return SND[n,k]
def peak_at(x):
    """Where a sound is strongest: that moment belongs on the action."""
    return int(np.sqrt(np.convolve(x**2,np.ones(480)/480,'same')).argmax())
def room(sec,lo,hi,seed):
    g=np.random.default_rng(seed); n=int(sec*1.6*R); t=np.arange(n)/R; h=g.normal(0,1,(n,2))*np.exp(-6.9*t/sec)[:,None]; h[:int(.012*R)]=0
    h=signal.sosfilt(signal.butter(1,[lo,hi],'band',fs=R,output='sos'),h,axis=0); return h/np.sqrt((h**2).sum(0))
class Desk:
    def __init__(s,sec): s.N=int(round(sec*R)); s.sec=sec; s.fx=np.zeros((s.N,2)); s.beds=np.zeros((s.N,2)); s.air=np.zeros((s.N,2)); s.cave=np.zeros((s.N,2)); s.key=np.zeros(s.N); s.log=[]; s.g=np.random.default_rng(5)
    def lay(s,x,t,lv,name='made',pan=0,rate=1,till=None,fade=.05,rise=0,air=.18,cave=0,low=None,high=None,duck=0,hit=False,lead=.12):
        """lv: LUFS-like level of its loudest 100 ms, so numbers can be compared. hit: its strongest moment falls on t."""
        if isinstance(x,tuple): name=x[0]; x=snd(*x)
        elif isinstance(x,str): name=x; x=snd(x)
        if rate!=1: x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
        if low: x=signal.sosfilt(signal.butter(2,low,fs=R,output='sos'),x)
        if high: x=signal.sosfilt(signal.butter(2,high,'high',fs=R,output='sos'),x)
        p=peak_at(x)
        if hit:
            q=min(p,int(lead*R)); x=x[p-q:]; t-=q/R
            if p>q: rise=max(rise,.01)
        w=np.sqrt(np.convolve(kw(np.stack([x,x],1))[:,0]**2,np.ones(4800)/4800,'same').max())
        x=x*db(lv+.691-3)/(w+1e-9)
        top=db(lv+17); x=np.where(np.abs(x)>top*.6,np.sign(x)*(top*.6+top*.4*np.tanh((np.abs(x)-top*.6)/(top*.4))),x)
        if rise: n=min(len(x),int(rise*R)); x=x.copy(); x[:n]*=np.linspace(0,1,n)**1.5
        i=int(round(t*R));
        if i<0: x=x[-i:]; i=0
        n=min(len(x),s.N-i)
        if till is not None: n=min(n,int((till-t+fade)*R))
        if n<=0: return
        cut=n<len(x); x=x[:n].copy()
        if cut: f=min(n,int(fade*R)); x[-f:]*=np.linspace(1,0,f)
        a=(np.clip(pan,-1,1)+1)*np.pi/4; y=np.stack([x*np.cos(a),x*np.sin(a)],1)*2**.5
        s.fx[i:i+n]+=y; s.air[i:i+n]+=y*air; s.cave[i:i+n]+=y*cave
        if duck: j=i+min(n,p if not hit else int(lead*R)); s.key[i:j+int(.06*R)]=np.maximum(s.key[i:j+int(.06*R)],duck)
        s.log.append((round(t,3),name,lv))
    def bed(s,n,pts,k=0,rate=1,pan=0,low=None):
        """A place: [(second, LUFS)...]"""
        x=snd(n,k); x=x if rate==1 else np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x); f=int(.3*R); body=x[:-f].copy(); w=np.linspace(0,1,f); body[:f]=body[:f]*np.sqrt(w)+x[-f:]*np.sqrt(1-w)
        a,b=max(0,pts[0][0]),min(s.sec,pts[-1][0]); n=int((b-a)*R); y=np.resize(np.roll(body,-int(s.g.integers(len(body)))),n)
        if low: y=signal.sosfilt(signal.butter(2,low,fs=R,output='sos'),y)
        y=np.stack([y,y],1); y*=db(-measure(np.stack([x,x],1))[0]); y*=db(np.interp(a+np.arange(n)/R,*zip(*pts)))[:,None]; e=min(int(.06*R),n//2); y[:e]*=np.linspace(0,1,e)[:,None]; y[-e:]*=np.linspace(1,0,e)[:,None]
        if pan: y*=np.array([min(1,1-pan),min(1,1+pan)])
        else: y[:,1]=np.roll(y[:,1],int(.011*R))
        i=int(a*R); m=min(n,s.N-i); s.beds[i:i+m]+=y[:m]
    def out(s):
        W=lambda x,h:signal.oaconvolve(x,h,axes=0)[:s.N]
        return s.fx+W(s.air,room(.9,250,5000,3))+W(s.cave,room(2.1,60,3000,4))+s.beds
    def duck(s):
        k=s.N//48; q=s.key[:k*48].reshape(-1,48).max(1); e=np.empty(k); z=0.
        for i,v in enumerate(q): z=v if v>z else z*np.exp(-1/180); e[i]=z
        return np.interp(np.arange(s.N),np.arange(k)*48,e)
