"""truth.py <film.mp4> <cut.json> <frames>: is picture n of the finished film really the one the cut asks for?"""
import json,sys,subprocess,numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor as P
W,H=320,180; cut=json.load(open(sys.argv[2])); L=[]; t=n=0
for s in cut['shots']:
    t+=s['sec']; b=round(s['in']*24); i=0
    while n<round(t*24): L.append((s['shot'],b+i)); i+=1; n+=1
def f(x):
    im=Image.open(f'{sys.argv[3]}/{x[0]}/{x[1]:04d}.jpg'); im.draft('L',(W,H)); return np.asarray(im.convert('L').resize((W,H),Image.BOX),np.float32)[36:140]
raw=subprocess.run(['ffmpeg','-v','error','-threads','4','-i',sys.argv[1],'-vf',f'scale={W}:{H}:flags=area:out_range=pc,format=gray','-fps_mode','passthrough','-f','rawvideo','-'],capture_output=True).stdout
A=np.frombuffer(raw,np.uint8).reshape(-1,H,W).astype(np.float32)[:,36:140]
with P(4) as p: S=list(p.map(f,L))
print(sys.argv[1],len(A),'pictures, wanted',len(L)); bad=0
for i in range(min(len(A),len(L))):
    d={j:np.abs(A[i]-S[i+j]).mean() for j in (-1,0,1) if 0<=i+j<len(S)}
    if min(d,key=d.get)!=0 or d[0]>6: bad+=1; print(i,L[i],{k:round(float(v),2) for k,v in d.items()}) if bad<12 else 0
print('wrong place:',bad)
