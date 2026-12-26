"""The colours of the film: Blender's own way from light to screen, as a table (lut.png)."""
import numpy as np, subprocess, os
from scipy.ndimage import map_coordinates
H=os.path.dirname(os.path.abspath(__file__)); N=48
_r=subprocess.run(['magick',H+'/lut.png','-depth','16','rgb:-'],capture_output=True).stdout
T=(np.frombuffer(_r,'<u2').reshape(N,N,N,3)/65535).astype(np.float32)
def film(c):
    """Linear light to the screen, as Blender does it."""
    i=np.clip((np.log2(np.maximum(c,2.0**-12))+12)/18.5*(N-1),0,N-1)
    return np.stack([map_coordinates(T[...,k],[i[...,0],i[...,1],i[...,2]],order=1) for k in range(3)],-1)
