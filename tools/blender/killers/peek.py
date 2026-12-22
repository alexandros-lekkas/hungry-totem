"""peek.py <raw.json> <out.png> [views]: a plain picture on the processor, no graphics card. Shapes and point colours only, no painted cloth."""
import sys,json,numpy as np; from PIL import Image
d=json.load(open(sys.argv[1])); H=900
def ras(m,turn,cx=0,cy=.95,span=2.0,tilt=0):
    p=np.array(m['position']).reshape(-1,3); n=np.array(m['normal']).reshape(-1,3); c=np.array(m['color']).reshape(-1,4); f=np.array(m['index']).reshape(-1,3)
    k=np.floor(c[:,3]/2+.002); o=np.where((k>.5)&(k!=5),np.clip((c[:,3]/2-k)/.9375,0,1),1); col=np.where(((k>.5)&(k!=5))[:,None],c[:,:3]**2,c[:,:3])
    a,b=np.cos(turn),np.sin(turn); R=np.array([[a,0,b],[0,1,0],[-b,0,a]]); ct,st=np.cos(tilt),np.sin(tilt); R=np.array([[1,0,0],[0,ct,-st],[0,st,ct]])@R; p=p@R.T; n=n@R.T
    L=np.array([-.45,.65,.62]); L/=np.linalg.norm(L); li=(.32+.25*n[:,1:2]*.5+.95*np.maximum(0,n@L)[:,None])*o[:,None]**1.3; col=np.clip(col*li*1.5,0,1)
    W=int(H*.8); s=H/span; X=np.stack([(p[:,0]-cx)*s+W/2,H/2-(p[:,1]-cy)*s,p[:,2]],1); Z=np.full((H,W),-9.); I=np.full((H,W,3),.68)
    for t in f:
        q=X[t]; e1,e2=q[1]-q[0],q[2]-q[0]; ar=e1[0]*e2[1]-e1[1]*e2[0]
        if ar>=0: continue
        x0,x1=max(0,int(np.ceil(q[:,0].min()))),min(W-1,int(q[:,0].max())); y0,y1=max(0,int(np.ceil(q[:,1].min()))),min(H-1,int(q[:,1].max()))
        if x1<x0 or y1<y0: continue
        gx,gy=np.meshgrid(np.arange(x0,x1+1)-q[0,0],np.arange(y0,y1+1)-q[0,1]); u=(gx*e2[1]-gy*e2[0])/ar; v=(gy*e1[0]-gx*e1[1])/ar; w=1-u-v; z=w*q[0,2]+u*q[1,2]+v*q[2,2]
        ok=(u>=-1e-6)&(v>=-1e-6)&(w>=-1e-6)&(z>Z[y0:y1+1,x0:x1+1]); 
        if ok.any(): Z[y0:y1+1,x0:x1+1][ok]=z[ok]; I[y0:y1+1,x0:x1+1][ok]=(w[ok,None]*col[t[0]]+u[ok,None]*col[t[1]]+v[ok,None]*col[t[2]])
    return Image.fromarray((np.where(I<=.0031308,I*12.92,1.055*np.clip(I,1e-6,1)**(1/2.4)-.055)*255).astype('uint8'))
B=d['body']; V=dict(front=lambda:ras(B,0),side=lambda:ras(B,1.5708),back=lambda:ras(B,3.1416),q=lambda:ras(B,.7),head=lambda:ras(B,0,0,1.6,.62),headside=lambda:ras(B,1.2,0,1.6,.62),headback=lambda:ras(B,3.1,0,1.6,.62),feet=lambda:ras(B,.5,.0,.2,.75),hand=lambda:ras(B,-1.2,0,.75,.55),log=lambda:ras(d['weapon'],1.3,.56,0,.75,.5),log2=lambda:ras(d['weapon'],-1.7,-.56,0,.75,-.6),weapon=lambda:ras(d['weapon'],1.5708,.1,0,1.8))
vs=(sys.argv[3] if len(sys.argv)>3 else 'front,side,back,head').split(','); I=[V[v]() for v in vs]; b=Image.new('RGB',(sum(i.width for i in I),H)); x=0
for i in I: b.paste(i,(x,0)); x+=i.width
b.save(sys.argv[2])
