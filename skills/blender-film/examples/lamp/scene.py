"""act + set + light cues + four cameras -> build/film.blend.
1 Full: she, the lamp and the dark street; the light goes. 2 From the lamp's side, looking down on her: what it would see. 3 Her, the post and the lantern in one frame: cause and effect. 4 Close: the smirk"""
from common import *; from shots import *; import perform
bring('set'); rig=O['Rig']
# ---- the lamp's own performance: (film frame, brightness)
CUE=((1,1),(21,1),(22,.45),(23,.95),(25,.95),(26,.10),(27,0),(100,0),(101,.75),(102,.12),(103,.10),(104,1.45),(107,1.0),(144,1.0))
for n,full in (('Lamp light',190),('Lamp bounce',22),('Lamp glass',2.2),('Lamp halo',.20)): cue(n,full,*CUE)
cue('Lamp bulb',60,*[(f,v) for f,v in CUE if f<26],(26,.15),(28,.05),(33,.008),(40,0),*[(f,v) for f,v in CUE if f>=100])      # the wire cools: a last red dot
cue('Sky on her face',1,(1,0),(48,0),(49,16),(82,16),(83,15),(100,15),(104,4),(113,4),(114,0),(144,0))      # not really there: open sky, so her face reads in the dark
def head(f): sc.frame_set(f+OFF); return rig.matrix_world@rig.pose.bones['head'].head+Vector((0,0,.12))
h2=head(68); h4=head(130); print('SAY heads',h2[:],h4[:])
c1,c2,c3,c4=cam('1 Full',37,2.8),cam('2 Face',62,2.0),cam('3 Post',27,2.8),cam('4 Smug',75,2.2)
for f,x in ((1,-1.75),(48,-1.55)): put(c1,(x,-6.7,1.0),(x+1.42,-1.1,1.43),f,(0,-1.28,1.3))
for f,k in ((49,1.0),(82,.92)): put(c2,h2+Vector((.80,-.88,.72))*k,h2+Vector((.07,0,-.055)),f,h2+Vector((.06,-.08,0)))
for f,k in ((83,0),(113,.10)): put(c3,Vector((.12,-3.45+k,1.12)),Vector((.36,-1.2,2.02)),f,(.2,-1.3,1.6))
for f,k in ((114,1.0),(144,.94)): put(c4,h4+Vector((.80,-1.95,-.05))*k,h4+Vector((.13,0,-.135)),f,h4+Vector((.05,-.10,0)))
cuts((1,c1),(49,c2),(83,c3),(114,c4)); finish(exposure=.35)
