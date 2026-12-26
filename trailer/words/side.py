"""Puts the pictures of one light each together: moon, fire, the bought word."""
import numpy as np, look, sys
from PIL import Image
from scipy.ndimage import gaussian_filter as G0
def G(a,s):
    k=int(max(1,s//4));
    if k<2: return np.stack([G0(a[...,i],s) for i in range(3)],-1)
    h,w=a.shape[:2]; return np.stack([np.asarray(Image.fromarray(G0(np.asarray(Image.fromarray(a[...,i]).resize((w//k,h//k),Image.BOX)),s/k)).resize((w,h),Image.BICUBIC)) for i in range(3)],-1)
def load(p):
    import os; return {k:np.load(f'{p}/{k}.npy').astype('f4') for k in ('moon','fire','sold') if os.path.exists(f'{p}/{k}.npy')}
