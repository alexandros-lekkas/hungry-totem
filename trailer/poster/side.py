"""Puts the pictures of one light each together: moon, fire, the bought word."""
import numpy as np, look, sys
from PIL import Image
from scipy.ndimage import gaussian_filter as G0
def G(a,s):
    k=int(max(1,s//4)); 
    if k<2: return np.stack([G0(a[...,i],s) for i in range(3)],-1)
    h,w=a.shape[:2]; return np.stack([np.asarray(Image.fromarray(G0(np.asarray(Image.fromarray(a[...,i]).resize((w//k,h//k),Image.BOX)),s/k)).resize((w,h),Image.BICUBIC)) for i in range(3)],-1)
def lit(L,moon=1.,fire=1.,sold=1.,d='c3'):
    """Light in the cuts, on the stone round them and in the mist before it."""
    f=L['fire']*fire*.20
    if 'sold' in L: f=f+L['sold']*sold*.20
    w=f.shape[1]/1280; tone=L['moon'].mean(-1,keepdims=True); tone=.35+1.3*tone/(tone+.06)          # how the stone lies there
    core=np.minimum(f,1.6); near=G(core,14*w)*.55+G(core,46*w)*.75; air=G(core,5*w)*.22+G(core,120*w)*.35
    return L['moon']*moon*np.array([1.0,1.0,1.12])*.95+.004*np.array([.7,.9,1.5])+f+near*tone*.5+air*.55
def load(p): 
    import os; return {k:np.load(f'{p}/{k}.npy').astype('f4') for k in ('moon','fire','sold') if os.path.exists(f'{p}/{k}.npy')}
def show(c): return Image.fromarray((look.film(np.maximum(c,0))*255+.5).astype('u1'))
