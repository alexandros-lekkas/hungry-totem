"""Two ears out of three channels: everybody, side (+ left), front. A round head of 8.75 cm (Rayleigh's sum), ears a little behind the middle, and an outer ear that shades what comes from behind."""
import numpy as np, json, sys
R=48000; N=1024; A=.0875; C=343.; TAPS=int(sys.argv[1]) if len(sys.argv)>1 else 64
SHELF=float(sys.argv[2]) if len(sys.argv)>2 else 18; CUT=float(sys.argv[6]) if len(sys.argv)>6 else 600
f=np.fft.rfftfreq(N,1/R); th=np.arange(0,360,5)*np.pi/180   # 0 in front, 90 left
def sphere(cosg):
    H=np.ones((len(f),len(cosg)),complex); c=-cosg
    for i,x in enumerate(2*np.pi*f*A/C):
        if x<1e-3: continue
        h=[1j*np.exp(-1j*x)/x,-np.exp(-1j*x)*(x-1j)/x**2]; p=[np.ones_like(c),c]; s=0
        for n in range(int(x*1.3)+16):
            if n>1: h.append((2*n-1)/x*h[-1]-h[-2]); p.append(((2*n-1)*c*p[-1]-(n-1)*p[-2])/n)
            d=-h[1] if n==0 else h[n-1]-(n+1)/x*h[n]
            s=s+(2*n+1)*(-1j)**(n+1)*p[n]/d
        H[i]=s/x**2
    return H
ear=100*np.pi/180
H=sphere(np.cos(th-ear))      # cos of angle between wave's way and ear
hi=1/(1+(3000/np.maximum(f,1))**4)
back=(1-np.cos(th))/2
WIDE=float(sys.argv[3]) if len(sys.argv)>3 else 8
H*=10**(WIDE*np.sin(th)[None,:]/20)   # on speakers there is no delay to hear, so the near side stays clearly louder
flip=(-np.arange(len(th)))%len(th)
H*=10**(-(SHELF*back[None,:]*hi[:,None])/20)/np.sqrt((abs(H)**2+abs(H[:,flip])**2)/2)   # both ears together are as loud from everywhere; only the highs fall behind you
B=np.stack([np.ones_like(th),np.sin(th),np.cos(th)],1); FACE=float(sys.argv[5]) if len(sys.argv)>5 else 0; EVEN=float(sys.argv[4]) if len(sys.argv)>4 else 1
W=np.zeros((len(f),3),complex); prev=None
for i in range(len(f)):
    k=(1+FACE*(.5+.5*np.cos(th))**2)/abs(H[i])**EVEN                           # the quiet ear counts as much as the loud one
    fit=lambda y: np.linalg.lstsq(B*k[:,None],y*k,rcond=None)[0]
    if f[i]<CUT: W[i]=fit(H[i])
    else:                                         # above that only loudness counts for a side
        W[i]=fit(abs(H[i])*np.exp(1j*np.angle(B@W[i-1])))
W*=(np.sqrt((abs(H)**2).mean(1))/np.sqrt((abs(B@W.T).T**2).mean(1)))[:,None]
W*=np.exp(-2j*np.pi*f*24/R)[:,None]
h=np.fft.irfft(W,N,axis=0)[:TAPS]; w=np.ones(TAPS); k=TAPS//3; w[-k:]=np.cos(np.linspace(0,np.pi/2,k))**2; h*=w[:,None]
h*=10**(-1.4/20); np.save('h.npy',h)
open('table.txt','w').write('\n'.join(' '.join(str(int(round(v*1e4))) for v in h[:,k]) for k in range(3)))
G=np.fft.rfft(h,N,axis=0)
def ears(deg):
    t=np.radians(deg); b=lambda t:np.array([1,np.sin(t),np.cos(t)]); return G@b(t), G@b(-t)
db=lambda x:20*np.log10(abs(x)+1e-9)
band=lambda X,a,b:10*np.log10((abs(X[(f>=a)&(f<b)])**2).mean())
print(' angle   L-R dB: 300-800  1-3k  3-8k | delay ms (<1.2k, target) | both ears 3-8k, all | mono sum 300-3k')
lo=(f>200)&(f<1200)
def itd(L,Rr): p=np.unwrap(np.angle(L*np.conj(Rr))[lo]); return -(p@f[lo])/(f[lo]@f[lo])/2/np.pi*1000
for d in (0,30,60,90,120,150,180):
    L,Q=ears(d); a=H[:,int(d/5)]; b=H[:,int(-d/5)%72]
    e=lambda x,y:10*np.log10((10**(band(L,x,y)/10)+10**(band(Q,x,y)/10))/2)
    print(f'{d:5}  {band(L,300,800)-band(Q,300,800):8.1f} {band(L,1000,3000)-band(Q,1000,3000):8.1f} {band(L,3000,8000)-band(Q,3000,8000):6.1f} (head {band(a,3000,8000)-band(b,3000,8000):5.1f}) | {itd(L,Q):6.2f} {itd(a,b):6.2f} | {e(3000,8000):5.1f} {e(200,8000):5.1f} | {band((L+Q)/2,300,3000):5.1f}')


print('angle | L-R dB in 100-200 200-400 400-800 .8-1.5k 1.5-3k 3-8k | both together, same bands')
G4=np.fft.rfft(h,8192,axis=0); f4=np.fft.rfftfreq(8192,1/R); BANDS=[(100,200),(200,400),(400,800),(800,1500),(1500,3000),(3000,8000)]
def show(name,s,c):
    L,Q=[G4@np.array([1,k*s,c]) for k in (1,-1)]; p=lambda X,b:(abs(X[(f4>=b[0])&(f4<b[1])])**2).mean()
    print(f'{name:>7} |'+''.join(f'{10*np.log10(p(L,b)/p(Q,b)):7.1f}' for b in BANDS)+'  |'+''.join(f'{10*np.log10(p(L,b)+p(Q,b)):7.1f}' for b in BANDS))
for d in (0,8,30,45,60,90,120,135,150,180): show(str(d),np.sin(np.radians(d)),np.cos(np.radians(d)))
for m in (.5,1,1.5): show(f'90 {m}m',m/2,1-m/2)
for hz in (200,300,400,500,700,900,1200):
    i=int(round(hz*8192/R)); L,Q=[G4[i]@np.array([1,k,0]) for k in (1,-1)]; print(f'{hz:6.0f} Hz at 90: {np.angle(L*np.conj(Q))/2/np.pi/hz*1000:6.2f} ms')
