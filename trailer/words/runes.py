"""Our own capitals, cut with a chisel: straight strokes that end in points. runes(text, h) gives the ink and which word each pixel is from."""
import numpy as np
from PIL import Image, ImageDraw
P={ # polylines, height 1, y up
'A':[[(0,0),(.36,1),(.72,0)],[(.12,.32),(.62,.34)]],
'B':[[(0,0),(0,1)],[(0,.98),(.5,.84),(.46,.62),(0,.53)],[(0,.53),(.6,.38),(.56,.13),(0,.02)]],
'C':[[(.62,.82),(.36,1),(0,.68),(0,.32),(.36,0),(.62,.18)]],
'D':[[(0,0),(0,1)],[(0,.99),(.36,.92),(.66,.62),(.64,.32),(.34,.06),(0,.01)]],
'E':[[(0,0),(0,1)],[(0,.98),(.54,1)],[(0,.53),(.44,.52)],[(0,.02),(.56,0)]],
'F':[[(0,0),(0,1)],[(0,.98),(.56,1)],[(0,.52),(.44,.51)]],
'G':[[(.62,.83),(.36,1),(0,.68),(0,.32),(.34,0),(.62,.16),(.62,.46)],[(.62,.46),(.36,.45)]],
'H':[[(0,0),(0,1)],[(.62,0),(.62,1)],[(0,.51),(.62,.53)]],
'I':[[(0,0),(0,1)]],
'J':[[(.42,1),(.42,.2),(.2,0),(0,.18)]],
'K':[[(0,0),(0,1)],[(.58,1),(0,.46)],[(.18,.6),(.6,0)]],
'L':[[(0,1),(0,0)],[(0,.02),(.52,0)]],
'M':[[(0,0),(.08,1)],[(.08,1),(.42,.3),(.76,1)],[(.76,1),(.84,0)]],
'N':[[(0,0),(0,1)],[(0,1),(.62,0)],[(.62,0),(.62,1)]],
'O':[[(.35,1),(0,.66),(0,.33),(.35,0),(.7,.33),(.7,.66),(.35,1)]],
'P':[[(0,0),(0,1)],[(0,.98),(.54,.82),(.5,.56),(0,.44)]],
'Q':[[(.35,1),(0,.66),(0,.33),(.35,0),(.7,.33),(.7,.66),(.35,1)],[(.42,.28),(.76,-.06)]],
'R':[[(0,0),(0,1)],[(0,.98),(.54,.82),(.5,.6),(0,.48)],[(.16,.5),(.6,0)]],
'S':[[(.52,.86),(.28,1),(.02,.8),(.1,.6),(.46,.42),(.54,.2),(.28,0),(0,.15)]],
'T':[[(0,1),(.66,.98)],[(.33,.99),(.33,0)]],
'U':[[(0,1),(0,.28),(.3,0),(.6,.28),(.6,1)]],
'V':[[(0,1),(.35,0),(.7,1)]],
'W':[[(0,1),(.22,0),(.47,.7),(.72,0),(.94,1)]],
'X':[[(0,1),(.6,0)],[(.6,1),(0,0)]],
'Y':[[(0,1),(.32,.48),(.64,1)],[(.32,.5),(.32,0)]],
'Z':[[(0,.98),(.58,1),(0,0),(.6,.02)]],
'.':[[(0,.0),(.05,.11)]], ',':[[(.05,.1),(-.03,-.14)]], "'":[[(.04,1.02),(0,.76)]], '’':[[(.04,1.02),(0,.76)]], '-':[[(0,.45),(.3,.47)]]}
W=lambda c: max(x for s in P[c] for x,_ in s)
def wedge(a,b,fa,fb,tip):
    a,b=np.array(a),np.array(b); d=(b-a); l=np.hypot(*d); d=d/l; n=np.array([-d[1],d[0]])
    return [tuple(v) for v in (a-d*tip, a+n*fa+d*tip*.3, b+n*fb-d*tip*.3, b+d*tip, b-n*fb-d*tip*.3, a-n*fa+d*tip*.3)]
def runes(text,h,fat=.062,gap=.2,space=.42,seed=3,k=3,pad=.5):
    r=np.random.default_rng(seed); text=text.upper(); H=h*k; m=pad*H
    wide=sum((W(c)+gap) if c!=' ' else space for c in text)*H; im=Image.new('L',(int(wide+2*m),int(H*1.1+2*m))); wd=Image.new('L',im.size); d=ImageDraw.Draw(im); dw=ImageDraw.Draw(wd)
    x=m; word=1
    for c in text:
        if c==' ': x+=space*H; word+=1; continue
        dy=r.normal(0,.012); x0=x
        for s in P[c]:
            q=[(px+r.normal(0,.008),py+dy+r.normal(0,.008)) for px,py in s]
            for i in range(len(q)-1):
                f=fat*r.uniform(.9,1.12); g=wedge(q[i],q[i+1],f,f*r.uniform(.6,.85),.05 if len(q)==2 or i in(0,len(q)-2) else .02)
                d.polygon([(x+a*H,im.height-m-b*H-.04*H) for a,b in g],fill=255)
        x+=(W(c)+gap)*H; dw.rectangle([x0-gap/2*H,0,x-gap/2*H,im.height],fill=word)
    z=(im.width//k,im.height//k); return im.resize(z,Image.LANCZOS), wd.resize(z,Image.NEAREST)
if __name__=='__main__':
    o=Image.new('L',(1500,520))
    for i,t in enumerate(("ABCDEFGHIJKLM","NOPQRSTUVWXYZ","Don’t trust your friends.")): a,_=runes(t,90,pad=.2); o.paste(a,(10,10+i*160))
    o.save('l/runes.png')
