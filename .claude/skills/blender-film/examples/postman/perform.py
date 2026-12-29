"""The postman: strolls up, a shadow, freezes, leaps back. Film frames 1-240 at 24 fps.
0-3.5 s walk | 3.5-5 s stops at the shadow | 5-6.5 s looks down, then up, holds his breath | 6.5-10 s dips, leaps, wobbles on one leg"""
from acting import *
SC=.82; GZ=.010; Y0=-1.28; S=.66; LAND=180
class Story(Act):
    SC=SC; GZ=GZ; LINE=Y0; REST_X=(112,-.31)
    STEPS=[(-18+12*i,-.98-S*(8-i)) for i in range(-2,9)]+[(90,-.42),(102,-.20)]      # last steps short: he is already slowing
    SIDE=['R' if i%2==0 else 'L' for i in range(len(STEPS))]
    def setup(s): s.k5=s.key5()
    def key5(s):
        yaw=rad(46); d={'thigh_r':(-.16,-.95,.02),'calf_r':(-.06,.10,-1),'thigh_l':(.10,-.30,-.95),'calf_l':(.04,.42,-.90)}
        R=Rz(yaw)@Rx(rad(-19)); out={}
        for q in 'lr':
            hip=R@(s.h('thigh_'+q)-s.pel); a=hip+Rz(yaw)@(V(d['thigh_'+q]).normalized()*s.L1+V(d['calf_'+q]).normalized()*s.L2); p=.62 if q=='l' else .12
            out[q]=a+Rz(yaw)@Rx(p)@s.ab[q]
        pz=s.ballz+GZ/SC-out['l'].z; px=(-.66)/SC-out['l'].x+0; py=(Y0+.02)/SC-out['l'].y; P=V((px,py,pz)); return dict(pel=P,l=out['l']+P,r=out['r']+P)
    def foot(s,q,t):
        b,p,pt,yaw=s.walk_foot(q,t); y=Y0+(.075 if q=='l' else -.075); bz=s.ballz*SC+GZ; last=[a for a,d in zip(s.STEPS,s.SIDE) if d.lower()==q][-1]
        if t>163:
            k=s.k5[q]*SC; tk,la=(171,LAND) if q=='l' else (168.5,181); b0=V((last[1],y,bz))
            if t<=tk: r=ease((t-165)/(tk-165),'i'); p=.75*r; pt=0; b=b0
            else:
                u=min(1,(t-tk)/(la-tk)); e=u if q=='l' else ease(u,'o'); b=b0.lerp(V(k),e); b.z+=(.20 if q=='l' else .16)*math.sin(PI*u); p1=.62 if q=='l' else .12
                p=float(K(u,(0,.75),(.45,.35 if q=='l' else -.15),(1,p1))); pt=float(K(u,(0,0),(.3,.55),(1,0 if q=='l' else .12))); 
                if q=='r':   # the raised leg keeps kicking for balance, then sinks a little
                    w=max(0,t-181); b+=V((.030,0,.055))*math.sin(w*2*PI/15)*math.exp(-w/13); b.z-=.10*float(K(t,(206,0),(232,1))); p+=.18*math.sin((t-184)*2*PI/15)*math.exp(-w/13) if t>184 else 0
            yaw=yaw+(rad(46)-yaw)*float(K(t,(170,0),(180,1)))
        return b,p,pt,yaw
    def pose(s,t):
        w=1-float(K(t,(93,0),(106,1))); c,sn=math.cos,math.sin; D={}; W=s.walk_body(t,w); ph=W['ph']       # w: how much of him is still walking
        x=s.walkx(t)
        yaw=rad(float(K(t,(100,80),(110,74),(166,74),(180,46,'o'))))
        lean=float(K(t,(88,-2),(101,1),(106,9,'o'),(113,-4),(120,-1.5),(134,-1.5),(141,-6,'o'),(163,-5),(169,17),(174,-12,'o'),(180,-22,'l'),(184,-28,'o'),(191,-17),(198,-20),(214,-18),(236,-13)))
        z=s.hipz*SC*0+K(t,(100,-.020),(106,-.030),(113,-.024),(134,-.026),(141,-.015,'o'),(163,-.016),(169,-.150),(172,-.01,'i'))*1
        base=(s.pel.z)*SC+GZ; P=V((x,Y0,base+W['hop']+(1-w)*float(z)))
        if t>163:
            k=V(s.k5['pel'])*SC; P0=V((s.walkx(163),Y0,base-.016)); PD=P0+V((.05,0,-.150)); up=171.5
            if t<=169: P=P0.lerp(PD,ease((t-163)/6,'s'))
            elif t<=up: P=PD.lerp(P0+V((-.03,0,.035)),ease((t-169)/(up-169),'i'))
            else:
                u=min(1,(t-up)/(LAND-up)); a=P0+V((-.03,0,.035)); P=a.lerp(k,u); P.z+=.20*4*u*(1-u)*.62
                d=max(0,t-LAND); P.z-=.085*sn(min(PI,d*PI/9)) if d<9 else 0; P+=V((-.045,0,0))*sn(d*2*PI/17)*math.exp(-d/12)        # lands soft, then fights for balance
                P.x+=.02*float(K(t,(208,0),(234,1)))
        wob=sn((t-LAND)*2*PI/17)*math.exp(-(t-LAND)/13) if t>LAND else 0
        shiver=(.35*sn(t*2.6)+.25*sn(t*4.1))*float(K(t,(140,0),(144,1),(160,1),(164,0)))
        D.update(P=P,yaw=yaw,lean=lean+shiver*.5,pyaw=W['pyaw'],roll=W['roll']+rad(5)*wob,
          sp=float(K(t,(96,-6),(108,3),(116,-1),(135,-1),(141,-5,'o'),(163,-4),(169,9),(176,-5),(192,-2))),cy=W['cy']+rad(-6)*wob)
        tl=t-1.5; hb=W['nod']
        D['neck']=float(K(tl,(96,-5),(110,2),(121,2),(128,5),(138,5),(143,-4,'o'),(163,-3),(170,9),(178,14),(186,16),(194,9),(212,8),(234,13)))+hb
        D['head']=float(K(tl,(96,-2),(110,0),(121,0),(128,9),(137,9),(142,-3,'o'),(163,-2),(170,6),(177,18),(186,19),(194,12),(212,12),(234,16)))+hb*.6+shiver
        D['hyaw']=float(K(tl,(8,-10),(60,-14),(96,-4),(121,-3),(128,-7),(142,-13),(163,-13),(177,-28,'o'),(188,-40),(214,-37),(232,-32)))
        D['hroll']=float(K(tl,(110,0),(165,0),(178,-9),(190,-7),(212,-7),(226,9)))+2.5*sn(ph)*w
        # arms, each joint a little later than the one above it
        def swing(t_):
            a=-.72*c(2*PI*(t_-6)/24-.30)+.05; b=a+.42+.30*max(0,a); return V((-.20,-sn(a),-c(a))),V((-.05,-sn(b),-c(b))),V((-.03,-sn(b+.18),-c(b+.18)))
        def arm(q,j,t_):
            wk=1-float(K(t_,(94,0),(107,1)))
            if q=='r':
                walk=swing(t_)[j]; st=((-.42,-.04,-.91),(-.30,-.30,-.91),(-.42,-.36,-.83))[j]; hold=((-.50,-.02,-.86),(-.36,-.36,-.86),(-.55,-.42,-.70))[j]; dip=((-.40,.55,-.75),(-.30,.05,-.95),(-.3,-.2,-.9))[j]; air=((-.78,.20,.55),(-.55,.05,.85),(-.6,.1,.8))[j]; fin=((-.80,.50,.02),(-.62,-.25,.72),(-.72,-.35,.42))[j]; end=((-.80,.42,-.22),(-.62,-.42,.60),(-.75,-.45,.25))[j]
            else:
                bob=.10*c(4*PI*(t_-6-9)/24); walk=((.32,-.30,-.90),(-.06,-.86,.42+bob),(-.10,-.80,.62+bob))[j]; reach=((.26,-.62,-.74),(-.05,-.93,.36),(-.05,-.90,.42))[j]
                walk=V(walk).lerp(V(reach),float(K(t_,(66,0),(92,1)))); st=((.28,-.58,-.76),(-.03,-.92,.40),(-.05,-.90,.44))[j]; hold=((.36,-.52,-.76),(-.12,-.82,.56),(-.05,-.72,.70))[j]; dip=((.42,-.10,-.90),(-.25,-.85,.15),(-.15,-.95,.1))[j]; air=((.70,-.15,.70),(.35,-.05,.95),(.3,-.1,.95))[j]; fin=((.62,-.42,.52),(.02,-.50,.86),(-.02,-.30,.95))[j]; end=((.62,-.50,.30),(.02,-.62,.78),(-.02,-.40,.90))[j]
            v=V(K(t_,(107,st),(135,st),(141,hold,'o'),(163,hold),(169.5,dip),(176,air,'o'),(184,fin),(208,fin),(234,end)))
            v=V(walk)*wk+v*(1-wk); v=v.normalized()
            if t_>181: d=(t_-181); g=math.exp(-d/14); v+=V((0,.10,.34 if q=='r' else -.30))*sn(d*2*PI/17)*g*(1,.8,.9)[j]
            v+=V((0,0,.02))*shiver; return v.normalized()
        for q in 'lr':
            for j,(n,lag) in enumerate((('upperarm_',0),('lowerarm_',1.6),('hand_',3.2))): D[n+q]=arm(q,j,t-lag)
        up=float(K(t,(134,0),(141,1,'o'),(163,.8),(169,.1),(176,1),(200,.8),(232,.3)))
        D['clavicle_l']=V((.96,-.08,.20+.24*up)); D['clavicle_r']=V((-.96,.10,.20+.20*up)); D['splay']=float(K(t,(100,0),(108,.45,'o'),(134,.45),(141,1,'o'),(163,1),(169,.3),(176,1,'o'),(236,.85)))
        o=1-D['splay']; D['hands']=dict(l=dict(curl=(.45,1.1,1.6),fan=0),r=dict(curl=(.35*o,.85*o,1.25*o),fan=.05*o,spread=D['splay']))
        D['brow']=float(K(t,(6,.25),(100,.35),(110,.1),(124,.15),(135,.1),(141,1.25,'b'),(166,.6),(176,1.2),(206,1.05),(222,.75),(238,.7))); D['moust']=float(K(t,(118,0),(141,0),(144,1,'o'),(162,.9),(176,1.4),(190,.6),(238,.2))); D['twitch']=math.sin(t*1.7) if 143<t<160 else 0
        return D
    def look(s,t):
        box=(1.72,-.25,1.35); tip=(-.02,-1.36,0); dog=(1.02,-1.69,.29)
        return V(K(t,(110,box),(121,box),(124,tip,'o'),(134,tip),(142,dog,'o'),(162,dog)))
    def extra(s,t): return {'hop':float(.055/SC*math.sin(PI*max(0,min(1,(t-174)/9))))}       # the cap leaves his head at the top of the leap
    def face(s,t):
        """face shape keys"""
        e=K(t,(8,.0),(120,.05),(124,0),(136,.1),(140,1.15,'o'),(162,1),(168,.6),(174,1.15,'o'),(210,1),(236,.7)); lid=lambda c:s.blink(t,c)
        bl=max(lid(34),lid(71),lid(122)*.9,lid(137)*1,lid(221),lid(228)); down=float(K(t,(121,0),(126,.28),(135,.28),(138,0)))
        w=float(K(t,(1,.75),(100,.75),(110,.25),(130,.25),(139,0)))       # a little whistle on the way
        o={'eye-%s-opened-up'%s:float(e)*(1-bl) for s in ('left','right')}; o.update({'eye-%s-closure'%s:max(.10*float(K(t,(100,1),(110,0))),bl,down) for s in ('left','right')})
        for s in ('left','right'): o['eyebrows-%s-up'%s]=float(K(t,(100,.2),(135,0),(141,1,'o'),(236,.7))); o['eyebrows-%s-inner-up'%s]=float(K(t,(135,0),(142,.9),(236,.8)))
        o['mouth-pursing']=w; o['mouth-open']=float(K(t,(136,0),(140,.45,'o'),(147,.12),(164,.10),(173,.75,'o'),(200,.55),(216,.45),(236,.2))); o['mouth-depression']=float(K(t,(138,0),(146,.6),(236,.45))); o['mouth-retraction']=float(K(t,(138,0),(146,.7),(174,.5),(236,.4))); o['mouth-corner-puller']=float(K(t,(1,.35),(98,.35),(110,0)))
        return o
