"""dups.py <cut.json> <frames>: is every picture there, and does it differ from the one before?"""
import json,sys,numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor as P
cut=json.load(open(sys.argv[1])); L=[]; t=n=0
for s in cut['shots']:
    t+=s['sec']; b=round(s['in']*24); i=0
    while n<round(t*24): L.append((s['shot'],b+i)); i+=1; n+=1
def f(x):
    im=Image.open(f'{sys.argv[2]}/{x[0]}/{x[1]:04d}.jpg'); size=im.size; im.draft('L',(480,270)); return size,np.asarray(im.convert('L').resize((480,270)),np.float32)
with P(4) as p: F=list(p.map(f,L))
print(len(F),'pictures; sizes',{a for a,_ in F})
prev=None
for (s,k),(z,a) in zip(L,F):
    if prev and prev[0]==s:
        d=np.abs(a-prev[1]); m=d.mean()
        if m<0.12: print(f'{s} {k}: nearly the same, {m:.3f}, max {d.max():.0f}')
    prev=(s,a)
D={}
for i in range(1,len(L)):
    if L[i][0]==L[i-1][0]: D.setdefault(L[i][0],[]).append(np.abs(F[i][1]-F[i-1][1]).mean())
print('  '.join(f'{k} {np.median(v):.1f}/{max(v):.1f}' for k,v in D.items()))
for s,v in D.items():
    m=np.median(v)
    for i,x in enumerate(v[1:-1],1):
        if x>4*max(v[i-1],v[i+1],.3): print('single jump',s,i,round(float(x),1))
