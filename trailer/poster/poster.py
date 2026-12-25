"""poster.py: the title over the two pictures -> poster/poster.jpg and poster/poster-tall.jpg. wide.png and tall.png are pictures of the story camera with 24 moments, title.png the game's title from Blender."""
import os; from PIL import Image, ImageFilter
P=os.path.dirname(os.path.abspath(__file__))+'/'; T=Image.open(P+'title.png')
def put(name,w,cx,cy,out,dark=.4):
    """The title, w wide, its middle at cx, cy (shares of the picture), with some night behind it."""
    b=Image.open(P+name).convert('RGBA'); W,H=b.size; t=T.resize((int(w*W),int(w*W*T.height/T.width)),Image.LANCZOS); x,y=int(cx*W-t.width/2),int(cy*H-t.height/2)
    s=Image.new('L',b.size); s.paste(t.getchannel('A'),(x,y)); q=s.filter(ImageFilter.GaussianBlur(W*.022)).point(lambda v:int(min(255,v*1.5)*dark)); b=Image.composite(Image.new('RGBA',b.size,(3,7,10,255)),b,q)
    b.alpha_composite(t,(x,y)); b.convert('RGB').save(P+out,quality=95,subsampling=0)
put('wide.png',.42,.292,.195,'poster.jpg'); put('tall.png',.86,.5,.155,'poster-tall.jpg')
