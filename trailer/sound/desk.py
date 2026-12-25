"""The mixing desk: the game's own sounds, the places, the burp, the master. mix.py says what sounds when."""
import sys,json,glob,numpy as np,soundfile as sf
from scipy import signal
from film import *
from band import R,master,measure,kw,soft,limit
SOUNDS=MADE+'/effects'
db=lambda x:10**(x/20); N=int(round(LENGTH*R)); rg=np.random.default_rng(5)
SND={}
def snd(n,k=0):
    t=len(glob.glob(f'{SOUNDS}/{n}.*.f32')); assert t,n; k%=t
    if (n,k) not in SND: SND[n,k]=signal.resample_poly(np.fromfile(f'{SOUNDS}/{n}.{k}.f32',dtype='<f4').astype(float),R//16000,2)
    return SND[n,k]
out={'fx':np.zeros((N,2)),'beds':np.zeros((N,2)),'air':np.zeros((N,2)),'cave':np.zeros((N,2)),'after':np.zeros((N,2))}; log=[]; key=np.zeros(N)
def lay(x,t,g=0,pan=0,rate=1,till=None,fade=.05,air=.18,cave=0,low=None,duck=0,name='made',into='fx',start=0,rise=0):
    if rate!=1: x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
    x=x[int(start*R):]*db(g)
    if low: x=signal.sosfilt(signal.butter(2,low,fs=R,output='sos'),x)
    if rise: n=min(len(x),int(rise*R)); x=x.copy(); x[:n]*=np.linspace(0,1,n)**1.5
    i=int(round(t*R)); n=min(len(x),N-i)
    if till is not None: n=min(n,int((till-t+fade)*R))
    if n<=0: return
    x=x[:n].copy()
    if till is not None and len(x)>=int((till-t+fade)*R)-2: f=min(n,int(fade*R)); x[-f:]*=np.linspace(1,0,f)
    a=(pan+1)*np.pi/4; y=np.stack([x*np.cos(a),x*np.sin(a)],1)*2**.5
    out[into][i:i+n]+=y; out['air'][i:i+n]+=y*air; out['cave'][i:i+n]+=y*cave
    if duck: key[i:i+int(.12*R)]=np.maximum(key[i:i+int(.12*R)],duck)
    log.append((round(t,3),name,x,i))
def put(x,t,g=0,**kw): lay(x,t,g,**kw)
def stretch(n,pts,k=0,rate=1,pan=0,low=None):
    """A sound that runs, as loud as the points say: (second, LUFS)."""
    x=snd(n,k); x=x if rate==1 else np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
    f=int(.3*R); body=x[:-f].copy(); w=np.linspace(0,1,f); body[:f]=body[:f]*np.sqrt(w)+x[-f:]*np.sqrt(1-w)      # joins its own end
    a,b=pts[0][0],pts[-1][0]; n=int((b-a)*R); y=np.resize(np.roll(body,-int(rg.integers(len(body)))),n)
    if low: y=signal.sosfilt(signal.butter(2,low,fs=R,output='sos'),y)
    y=np.stack([y,y],1); y*=db(-measure(np.stack([x,x],1))[0])
    q=a+np.arange(n)/R; y*=db(np.interp(q,[c for c,_ in pts],[c for _,c in pts]))[:,None]; e=int(.03*R); y[:e]*=np.linspace(0,1,e)[:,None]; y[-e:]*=np.linspace(1,0,e)[:,None]
    if pan: y*=np.array([min(1,1-pan),min(1,1+pan)])
    else: y[:,1]=np.roll(y[:,1],int(.011*R))      # a little wide
    i=int(a*R); m=min(n,N-i); out['beds'][i:i+m]+=y[:m]
def burp():
    """A belly the size of a house: a slow, uneven flutter of the throat behind an open mouth, with a gulp of air before it."""
    n=int(1.25*R); t=np.arange(n)/R; f0=np.interp(t,[0,.06,.2,.55,.9,1.25],[50,78,70,60,47,34]); wob=np.interp(t,np.arange(0,1.3,.021),rg.normal(0,1,len(np.arange(0,1.3,.021))))
    ph=np.cumsum(f0*(1+.075*wob))/R; c=ph%1; src=np.where(c<.62,np.sin(np.pi*c/.62)**2,0); src=np.diff(src,prepend=0)*30; k=ph.astype(int); amp=rg.uniform(.45,1.1,k.max()+2); amp[::2]*=.72; src=src*amp[k]
    src+=rg.normal(0,.10,n)*(c<.5)      # wind through it, only while it is open
    y=np.zeros(n); H=int(.01*R); W=np.hanning(2*H); 
    F=lambda q:np.interp(q,[0,.08,.25,.6,1.0,1.25],[260,470,560,500,380,300]); G=lambda q:np.interp(q,[0,.08,.25,.6,1.0,1.25],[700,900,1080,960,780,650])
    for i in range(0,n-2*H,H):
        s=src[i:i+2*H]*W; q=i/R; S=np.fft.rfft(s,8*H); f=np.fft.rfftfreq(8*H,1/R); g=sum(a/(1+((f-c)/b)**2) for c,b,a in((F(q),70,1),(G(q),95,.75),(2150,180,.3),(3000,260,.16)))+.02; z=np.fft.irfft(S*g)[:4*H]; e=min(n-i,4*H); y[i:i+e]+=z[:e]
    y*=np.interp(t,[0,.03,.12,.5,.95,1.2,1.25],[0,.7,1,.95,.6,.05,0]); y=np.tanh(y/np.abs(y).max()*2.2); return y*db(-15-measure(np.stack([y,y],1))[0])
def blade(sec):
    """A thin edge drawn over rope and leather: breath of steel that catches and slips, a little lower towards the end."""
    g=np.random.default_rng(9); n=int(sec*R); t=np.arange(n)/R/sec; x=g.normal(0,1,n); y=np.zeros(n)
    for f,w,a in((2900,.10,1),(4300,.08,.8),(6900,.12,.5)): y+=a*signal.sosfilt(signal.butter(2,[f*(1-w),f*(1+w)],'band',fs=R,output='sos'),x)
    ph=np.cumsum(np.interp(t,[0,.5,1],[34,52,30]))/R; y*=.45+.55*(1-ph%1)**2; y*=np.interp(t,[0,.12,.55,.9,1],[0,.7,1,.6,0]); return y*db(-20-measure(np.stack([y,y],1))[0])
def room(sec,lo,hi,seed):
    g=np.random.default_rng(seed); n=int(sec*1.6*R); t=np.arange(n)/R; h=g.normal(0,1,(n,2))*np.exp(-6.9*t/sec)[:,None]; h[:int(.012*R)]=0
    h=signal.sosfilt(signal.butter(1,[lo,hi],'band',fs=R,output='sos'),h,axis=0); return h/np.sqrt((h**2).sum(0))
wet=lambda x,h:signal.fftconvolve(x,h,axes=0)[:N]
def hush(x,a,b,to=0):
    q=np.arange(N)/R; return x*(1-(1-to)*np.clip((q-a)/.03,0,1)*(q<b))[:,None]
