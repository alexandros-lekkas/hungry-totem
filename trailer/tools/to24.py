"""to24.py <from folder, 60 a second> <to folder>: 24 a second. Each picture is the light of 1/40 s, weighed over the ones it covers, so steps stay even."""
import sys,os,numpy as np
from PIL import Image
a,b=sys.argv[1:3]; os.makedirs(b,exist_ok=True); n=len([f for f in os.listdir(a) if f.endswith('.jpg')]); O=1.5; i=0
load=lambda k:(np.asarray(Image.open(f'{a}/{k:04d}.jpg').convert('RGB'),np.float32)/255)**2.2
while 2.5*i+O<=n:
    s,e=2.5*i,2.5*i+O; acc=0
    for k in range(int(s),int(np.ceil(e))): acc=acc+load(k)*(min(e,k+1)-max(s,k))/O
    Image.fromarray(((acc**(1/2.2))*255+.5).astype('uint8')).save(f'{b}/{i:04d}.jpg',quality=96,subsampling=0); i+=1
print(b,i)
