"""WHAT HAPPENS. 144 film frames = 6 s. Her rest place is hips at x=.09; the lamp post stands at x=.66.
SHOT 1 full   1-48   walks into the lamp light. 22-23 it stutters, 26 it goes OUT. 28-34 a small flinch, two shorter steps, 44 stands in blue
SHOT 2 face   49-82  51 eyes are on the lamp, 53-63 the head follows, 64-80 waits: nothing. 71 blink, 73-80 lids and brows sink (are you serious?)
SHOT 3 post   83-113 84 eyes drop to the post, 85-91 arm draws back, 94 tap, 97 back, 100 tap: 101 light stutters, 104 ON. 104-110 head goes up to it
SHOT 4 smug  114-144 115 eyes leave the lamp, 117-124 head turns out to us and tilts, 119-127 one brow and one mouth corner rise, right hand goes to the hip, 133 pats the post like a good dog"""
from acting import *
OUT=26; TAP1=94; TAP2=100; ON=104; POST=V((.66,-1.20,0)); LANT=V((.66,-1.20,2.68))
class Story(Act):
    HEIGHT=1.79; BLINK=1.5; LINE=-1.28; EYE_LIMIT=24; FEET=dict(l=80,r=70)
    STEPS=[(-32,-3.15),(-20,-2.50),(-8,-1.85),(4,-1.20),(16,-.55),(28,.06),(40,.30)]; SIDE=['R','L','R','L','R','L','R']; REST_X=(48,.195)
    def pose(s,t):
        D=s.stand(t,face=60)
        fl=float(K(t,(27,0),(31,1,'o'),(42,.15),(48,0)))                      # flinch: the light died, the body hears it first
        up=float(K(t,(41,0),(49,.34),(53,.26),(57,.55,'i'),(62,1.04,'o'),(67,1),(84,1),(91,.05),(102,.05),(109,1,'o'),(115,.95),(124,.10)))
        sag=float(K(t,(72,0),(82,1),(88,0)))                                  # the wait costs her a little height
        back=float(K(t,(84,0),(90,1,'o'),(94,-.6,'i'),(97,.35),(100,-1,'i'),(112,-.3)))   # weight away from the post, then into it
        sm=float(K(t,(115,0),(126,1,'b')))
        breath=float(K(t,(106,0),(114,1),(126,.2)))
        D['lean']+=-5*fl-3*up-4*back+1.5*sag-2*sm; D['sp']+=-3*fl-3*up-3*back+3*sag-3*breath-2*sm
        D['neck']+=-6*fl-16*up+5*sag*0+2*float(K(t,(84,0),(91,1),(101,1),(107,0)))-5*sm; D['head']+=-5*fl-22*up+2*sag+5*float(K(t,(84,0),(91,1),(101,1),(107,0)))-6*sm
        turn=float(K(t,(28,0),(48,-3),(52,-3),(56,4,'i'),(62,15,'o'),(67,14),(84,14),(90,20),(104,20),(110,16),(116,16),(126,-24,'b')))
        D['hyaw']=turn; D['hroll']=float(K(t,(66,0),(78,-6),(86,0),(116,0),(127,12,'b')))+3*math.exp(-((t-135)/2.5)**2)
        D['P'].x+=-.018*fl-.030*back+.012*sm; D['P'].z+=-.004*sag-.012*max(0,-back); D['yaw']+=rad(5)*float(K(t,(84,0),(91,-1),(100,1),(113,1),(125,-1.4)))
        D['cy']+=rad(7)*float(K(t,(84,0),(90,-1,'o'),(94,.8,'i'),(97,.1),(100,1,'i'),(116,.5),(126,0)))
        # right arm: stays down, then settles on the hip with the smile
        s.arm(D,'r',t,(29,'down'),(33,((-.52,-.20,-.83),(-.30,-.62,-.72),(-.30,-.80,-.50)),'o'),(46,'down'),(113,'down'),(125,'hip','b'))
        # left arm: out to the post. Directions carry the draw-back, "grab" makes the contacts exact
        DOWN='down'; CO=((.40,-.30,-.86),(.10,-.98,.20),(.10,-.90,.42)); CO=tuple((-a,b,c) for a,b,c in CO)
        RE=((-.45,-.62,-.62),(-.30,-.94,.12),(-.30,-.86,.42))
        s.arm(D,'l',t,(29,'down'),(33,((-.45,-.10,-.88),(-.30,-.50,-.80),(-.30,-.70,-.60)),'o'),(46,'down'),(83,'down'),(90,CO,'o'),(94,RE,'i'),(97,CO),(100,RE,'i'),(144,RE))
        g=float(K(t,(89,0),(94,1,'i'),(144,1)))
        off=float(K(t,(89,.22),(94,0,'i'),(97,.19,'o'),(100,0,'i'),(130,0),(132,.055,'o'),(134.5,0,'i'),(136.5,.05,'o'),(139,0,'i')))
        D['grab']={'l':(V((POST.x-.125-off,POST.y-.030,1.335+.45*off)),g)}
        grip=float(K(t,(100,0),(106,1)))
        D['hands']['l']=dict(curl=(.16+.30*grip,.22+.45*grip,.25+.35*grip),fan=.04,spread=.12); D['hands']['r']=dict(curl=(.35,.6,.8),fan=.08,spread=.1)
        D['brow']=float(K(t,(27,.2),(31,1,'o'),(46,.3),(53,.3),(60,.9,'o'),(70,.7),(80,-.1),(100,.0),(104,1.1,'o'),(114,.8),(124,.45)))
        shrug=float(K(t,(27,0),(31,1,'o'),(44,0)));  D['clavicle_l']+=V((0,0,.12*shrug)); D['clavicle_r']+=V((0,0,.12*shrug))
        return D
    def look(s,t):
        ahead=(5,-1.35,1.5); post=(POST.x,POST.y,1.34); out=(1.5,-4.6,1.60)
        return V(K(t,(27,ahead),(30,(2.2,-1.6,1.9),'o'),(40,(2.6,-1.9,1.5)),(47,(2.6,-1.9,1.6)),(51,tuple(LANT),'o'),(83,tuple(LANT)),(86,post,'o'),(101,post),(104,tuple(LANT),'o'),(114.5,tuple(LANT)),(118,out,'o'),(144,out)))
    def face(s,t):
        b=s.blink(t,12,29,56,71,85,117,129); o={}
        wide=float(K(t,(27,0),(31,.7,'o'),(44,.2),(54,.3),(60,.5),(70,.4),(79,0),(101,0),(105,.9,'o'),(113,.6),(121,0)))
        flat=float(K(t,(70,0),(80,1),(92,.8),(101,.6),(104,0))); sm=float(K(t,(117,0),(127,1,'o')))
        lid={'left':.06+.30*flat+.38*sm,'right':.06+.30*flat+.50*sm}
        for q in ('left','right'):
            o[f'eye-{q}-closure']=max(lid[q],b); o[f'eye-{q}-opened-up']=wide*(1-min(1,b)); o[f'eyebrows-{q}-down']=.75*flat; o[f'eyebrows-{q}-up']=.7*wide
        o['eyebrows-left-up']=max(o['eyebrows-left-up'],1.1*sm); o['eyebrows-left-extern-up']=1.0*sm; o['eyebrows-right-down']=max(o['eyebrows-right-down'],.45*sm)
        o['mouth-open']=.45*float(K(t,(27,0),(31,1,'o'),(42,.2),(52,.2),(66,0),(101,0),(105,.8,'o'),(114,.3),(119,0)))
        o['mouth-depression']=.8*flat; o['mouth-elevation']=.5*flat; o['mouth-pursing']=.25*flat
        o['smirk-right']=.25*sm; o['smirk-left']=1.5*sm+.25*float(K(t,(103,0),(108,1),(117,.6),(122,0))); o['mouth-corner-puller']=.25*float(K(t,(103,0),(108,1),(118,0)))
        return o
