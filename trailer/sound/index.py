"""Reads every sample once: its real pitch (the names are an octave off in places), where it starts, how loud it is. -> out/sound/index.json"""
import os,re,json,numpy as np,soundfile as sf
from concurrent.futures import ProcessPoolExecutor
os.environ['OMP_NUM_THREADS']='1'; os.chdir(os.path.dirname(os.path.abspath(__file__))+'/../out/sound')
B='lib/VSCO-2-CE/';C='lib/VCSL/'
P={ # patch: folder, pattern, pitched, lowest and highest real note it can be
'vln':(B+'Strings/Violin Section/susVib','',1,53,100),'vln.sp':(B+'Strings/Violin Section/Spic','',1,53,100),'vln.pz':(B+'Strings/Violin Section/Pizz','',1,53,100),'vln.tr':(B+'Strings/Violin Section/Trem','',1,53,100),
'vla':(B+'Strings/Viola Section/susvib','',1,46,90),'vla.sp':(B+'Strings/Viola Section/spic','',1,46,90),'vla.pz':(B+'Strings/Viola Section/pizz','',1,46,90),'vla.tr':(B+'Strings/Viola Section/trem','',1,46,90),
'vc':(B+'Strings/Cello Section/susvib','',1,34,80),'vc.sp':(B+'Strings/Cello Section/spic','',1,34,80),'vc.pz':(B+'Strings/Cello Section/pizzT','',1,34,80),'vc.tr':(B+'Strings/Cello Section/trem','',1,34,80),
'cb':(B+'Strings/Solo Contrabass/SusVib','',1,26,62),'cb.sp':(B+'Strings/Solo Contrabass/Spic','',1,26,62),'cb.pz':(B+'Strings/Solo Contrabass/Pizz','',1,26,62),'cb.tr':(B+'Strings/Solo Contrabass/Trem','',1,26,62),
'fid':(B+'Strings/Solo Violin/Arco Vib','',1,53,105),'harp':(B+'Strings/Harp','',1,23,103),'folk':(C+'Chordophones/Composite Chordophones/Folk Harp','',1,23,103),'strum':(C+'Chordophones/Composite Chordophones/Strumstick/Finger','',1,36,90),
'hn':(B+'Brass/F Horn/sus','',1,28,84),'hn.st':(B+'Brass/F Horn/stac','',1,28,84),'tbn':(B+'Brass/Tenor Trombone/sus','',1,28,78),'tbn.st':(B+'Brass/Tenor Trombone/stac','',1,28,78),'buzz':(B+'Brass/OldTrombone/Buzz','',1,28,78),
'tpt':(B+'Brass/Trumpet/sus','',1,50,90),'tpt.st':(B+'Brass/Trumpet/stac','',1,50,90),'tuba':(B+'Brass/Tuba/sus','',1,22,66),'tuba.st':(B+'Brass/Tuba/stac','',1,22,66),
'fl':(B+'Woodwinds/Flute/susvib','',1,57,100),'flnv':(B+'Woodwinds/Flute/susNV','',1,57,100),'ob':(B+'Woodwinds/Oboe/Vib','',1,56,95),'cl':(B+'Woodwinds/Clarinet/susLong','',1,48,96),'bn':(B+'Woodwinds/Bassoon/vib','',1,32,78),'bn.st':(B+'Woodwinds/Bassoon/stac','',1,32,78),
'oca':(C+'Aerophones/Edge-blown Aerophones/Ocarina, Typical/Sustains/SusVib','',1,60,100),'rec':(C+'Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/SusVib','Main',1,57,90),'kal':(C+'Idiophones/Plucked Idiophones/Kalimba, Kenya','',1,45,95),'kal2':(C+'Idiophones/Plucked Idiophones/Kalimba, Tanzania','',1,40,95),
'mar':(C+'Idiophones/Struck Idiophones/Marimba','',1,33,103),'harm':(C+'Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains/Vib','',1,45,100),'vibow':(C+'Idiophones/Struck Idiophones/Vibraphone/Bowed','',1,48,95),
'timp':(B+'Percussion/Timpani','Hit',1,34,62),'timp.r':(B+'Percussion/Timpani/Rolls','',1,34,62)}
U={'bd':C+'Membranophones/Struck Membranophones/Bass Drum 2','frame':C+'Membranophones/Struck Membranophones/Frame Drum','tom':C+'Membranophones/Struck Membranophones/Legacy Toms/tenor_lower','cym':C+'Idiophones/Struck Idiophones/Suspended Cymbal 1','crash':C+'Idiophones/Struck Idiophones/Clash Cymbals 1','brake':C+'Idiophones/Struck Idiophones/Brake Drum','anvil':C+'Idiophones/Struck Idiophones/Anvil','slit':B+'VSCO 1 Percussion/varWood/log_drum','shake':C+'Idiophones/Struck Idiophones/Shaker, Small','slap':C+'Idiophones/Struck Idiophones/Slapstick','ratch':C+'Idiophones/Struck Idiophones/Ratchet','gong':B+'VSCO 1 Percussion/varMetal/Gong','giant':B+'VSCO 1 Percussion/drums/other/ethnic/giant/mallet','didg':C+'Aerophones/Lip Aerophones/Didgeridoo'}
N=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
def run(x,k):
    c=np.concatenate(([0],np.cumsum(x)));return (c[k:]-c[:-k])/k
def one(a):
    patch,f,pitched,lo,hi=a
    try: x,r=sf.read(f,always_2d=True)
    except Exception as e: return None
    m=x.mean(1); 
    if len(m)<500: return None
    env=np.sqrt(np.maximum(0,run(np.pad(m**2,(int(r*.002),int(r*.002))),2*int(r*.002)))[:len(m)]); pk=env.max()
    if pk<1e-5: return None
    on=int(np.argmax(env>pk*.03)); st=m[on+int(.05*r):on+int(min(1.2,len(m)/r)*r)]
    k=int(r*.4); y=m[on:]; w=run(y**2,k) if len(y)>k else np.array([np.mean(y**2)])
    o=dict(patch=patch,file=f,rate=r,on=on,len=len(m)/r-on/r,rms=float(10*np.log10(w.max()+1e-12)),peak=float(20*np.log10(abs(x).max()+1e-9)),name=os.path.basename(f)[:-4])
    v=re.search(r'_(?:v|vl)(\d)|_(ppp|pp|p|mp|mf|ff|fff|f)(?=\d|_|$)|_(soft|med|loud)_',o['name']); o['v']=v.group(0).strip('_') if v else '1'
    if pitched:
        n=[z for z in re.findall(r'(?<![A-Za-z])([A-G])(#?)(-?\d)(?![A-Za-z0-9])',o['name'].replace('_',' '))]
        seg=st[:int(r*1.0)]; seg=seg-seg.mean(); L=1<<int(np.ceil(np.log2(len(seg)*2))) 
        S=np.abs(np.fft.rfft(seg*np.hanning(len(seg)),L*4)); fr=np.fft.rfftfreq(L*4,1/r)
        def score(mm):
            f0=440*2**((mm-69)/12); best=(-9,0)
            for c in range(-60,61,10):
                q=f0*2**(c/1200); e=0
                for h,wt in((1,1),(2,.8),(3,.6),(4,.5),(5,.4)):
                    if q*h>r*.45: break
                    i=int(q*h/fr[1]); e+=wt*np.log(S[max(0,i-2):i+3].max()+1e-6)
                # what lies between its harmonics speaks against it
                for h in(.5,1.5,2.5): i=int(q*h/fr[1]); e-=.6*np.log(S[max(0,i-2):i+3].max()+1e-6)
                best=max(best,(e,c))
            return best
        if n: pc=N[n[-1][0]]+(1 if n[-1][1] else 0); cand=[p for p in range(lo,hi+1) if p%12==pc]; o['named']=pc+12*(int(n[-1][2])+1)
        else: cand=list(range(lo,hi+1))
        if not cand: return None
        # names are right about the letter, and one octave off at most one way
        if n: cand=[p for p in cand if abs(p-o['named'])<=12] or cand
        s=[(score(p),p) for p in cand]; (e,c),p=max(s); o['midi']=p; o['cents']=c
        # finer tuning from the strongest of the first partials
        f0=440*2**((p-69)/12); i0,i1=int(f0*2**(-70/1200)/fr[1]),int(f0*2**(70/1200)/fr[1])+2; i=i0+int(np.argmax(S[i0:i1])); o['cents']=round(float(1200*np.log2(fr[i]/f0)),1)
    return o
if __name__=='__main__':
    J=[]
    for k,(d,pat,pi,lo,hi) in P.items(): J+=[(k,f'{d}/{f}',pi,lo,hi) for f in sorted(os.listdir(d)) if f.endswith('.wav') and pat in f]
    for k,d in U.items(): J+=[(k,f'{d}/{f}',0,0,0) for f in sorted(os.listdir(d)) if f.endswith('.wav')]
    with ProcessPoolExecutor(6) as e: R=[r for r in e.map(one,J,chunksize=8) if r]
    json.dump(R,open('index.json','w'))
    import collections
    for k in P:
        z=[r for r in R if r['patch']==k]; d=collections.Counter(r['midi']-r.get('named',r['midi']) for r in z)
        print(f"{k:7}{len(z):4} {min(r['midi'] for r in z)}-{max(r['midi'] for r in z)} octave {dict(d)} cents med {np.median([r['cents'] for r in z]):.0f} max {max(abs(r['cents']) for r in z):.0f} len {np.median([r['len'] for r in z]):.1f}s layers {sorted(set(r['v'] for r in z))} rms {np.median([r['rms'] for r in z]):.0f}")
    for k in U: z=[r for r in R if r['patch']==k]; print(k,len(z),sorted(set(r['name'] for r in z))[:40:3])
