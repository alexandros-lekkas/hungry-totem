"""How far each recording lies from its named note, by its first harmonics together. -> out/sound/cents.json"""
import json,sys,numpy as np,band as B
from multiprocessing import Pool
def one(r):
    x,rr=B.load(r['file']); x=x.mean(1)[r['on']+int(.03*rr):]; x=x[:int(min(1.6,max(.25,r['len']*.6))*rr)]
    N=1<<19; X=np.abs(np.fft.rfft(x*np.hanning(len(x)),N)); X=X/ (X.max()+1e-9); f0=440*2**((r['midi']-69)/12)
    def sc(c): 
        f=f0*2**(c/1200)*np.arange(1,7); f=f[f<rr*.45]; i=(f*N/rr).astype(int); return (np.maximum(X[i],X[i+1])**.6).sum()
    d=np.arange(-75,76,3); s=np.array([sc(c) for c in d]); far=max(sc(c) for c in range(-560,-140,8)); far=max(far,max(sc(c) for c in range(140,560,8)))
    return r['file'],int(d[s.argmax()]),round(float(s.max()/(far+1e-9)),2),r['patch'],r['midi'],r['name']
if __name__=='__main__':
    use='fl flnv cl vln vla vc cb hn tbn tpt tuba vibow folk kal vln.sp vla.sp vc.sp cb.sp vla.pz vc.pz cb.pz vln.tr vla.tr vc.tr cb.tr hn.st tbn.st tpt.st oca rec bn ob harm vln.pz'.split()
    z=[r for p in use for r in B.BY[p]]
    with Pool(6) as p: o=p.map(one,z,chunksize=8)
    json.dump({a:c if q>1.1 else 0 for a,c,q,*_ in o},open(B.HERE+'/cents.json','w'))
    import collections; G=collections.defaultdict(list); [G[a[3]].append(a) for a in o]
    for k,v in G.items():
        print(k,len(v),'median',int(np.median([a[1] for a in v])),'spread',int(np.std([a[1] for a in v])),'unsure',[(a[5][-26:],a[4],a[2]) for a in v if a[2]<1.1][:5])
