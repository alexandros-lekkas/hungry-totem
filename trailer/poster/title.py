"""title.py: the title shut, open and glowing from rise.py's lights in out/title/, then its 73 pictures as a shot of the film: out/frames/title/"""
import math, os
from side import *
def title(L,fire=.10,moon=1.):
    w=L['moon'].shape[1]
    m=L['moon']; h=m.shape[0]; y,x=np.mgrid[0:h,0:w]/h
    # The moon falls on the words; the wall around them goes dark (rounded box around both lines).
    q=np.hypot(np.maximum(np.abs(x-.893)-.60,0),np.maximum(np.abs(y-.505)-.23,0)); v=np.exp(-(q/.20)**2)*.72+.28
    L['moon']=m*(v*1.22)[...,None]
    f=L['fire']*fire; g=np.minimum(f,2.0); return L['moon']*moon+f+G(g,10*w/960)*.16+G(g,60*w/960)*.22+L['eyes']+G(L["eyes"],5*w/960)*.12
if __name__=='__main__':
    OUT=os.path.dirname(os.path.abspath(__file__))+'/../out/'; IN=OUT+'title/'; out=OUT+'frames/title'; os.makedirs(out,exist_ok=True)
    def lights(tag): return {n:np.load(f'{IN}{tag}{n}-1.000.npy').astype('f4') for n in ('moon','fire','eyes')}
    shut, wide, embers = show(title(lights('shut-'),.12)), show(title(lights(''),.12)), show(title(lights(''),.20))
    W, H = 1920, 1080; BURP = 0.37
    for i in range(73):
        t = i / 24; k = t - BURP
        if k < 0: im = shut
        else: im = Image.blend(wide, embers, max(0, min(1, 0.5 - 0.5 * math.cos((k - 0.05) * 3.4) + 0.12 * math.sin(k * 17))))
        z = 1.012 + 0.012 * t + (0.022 * math.exp(-k * 7) if k >= 0 else -0.010 * max(0, 1 + k / 0.2))
        s = math.exp(-k * 9) * 7 if k >= 0 else 0; dx, dy = s * math.sin(k * 90), s * math.cos(k * 71)
        f = im.width / W; w, h = im.width / z, im.height / z; x, y = (im.width - w) / 2 + dx * f, (im.height - h) / 2 + dy * f
        im.resize((W, H), Image.LANCZOS, box=(max(0, x), max(0, y), min(im.width, x + w), min(im.height, y + h))).save(f'{out}/{i:04d}.jpg', quality=96, subsampling=0)
