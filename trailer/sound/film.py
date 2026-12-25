"""Where a picture of the film is in time. Everything in score.py and mix.py is placed by shot and picture number, so a changed cut moves the sound with it."""
import json,os,sys
HERE=os.path.dirname(os.path.abspath(__file__)); MADE=HERE+'/../out/sound'
CUT=json.load(open(HERE+'/../out/cut.json'))['shots']; BY_={s['shot']:s for s in CUT}
def P(shot,pic=None):
    """Second of the film at which this picture shows; without a number, where the shot begins."""
    s=BY_[shot]; return s['at'] if pic is None else s['at']+(pic-s['pictures'][0])/24
def E(shot): return BY_[shot]['at']+BY_[shot]['sec']
TAIL=.7      # everything is made this much longer, so that the last note can ring; mix.py cuts it to the film
LENGTH=max(s['at']+s['sec'] for s in CUT)+TAIL; has=lambda n:n in BY_
MARKS=json.load(open(HERE+'/marks.json')); MK=lambda n:P(*MARKS[n])      # the pictures where something happens
