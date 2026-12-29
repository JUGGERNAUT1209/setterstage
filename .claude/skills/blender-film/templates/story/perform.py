"""WHAT HAPPENS, on which film frame. Write the beats here in words first, then the numbers.
0-2.5 s walks in | 2.5-3.3 s stops, has noticed something above | 3.3-5 s looks up at it, straightens"""
from acting import *
class Story(Act):
    HEIGHT=1.45; BLINK=1.4; LINE=-1.28
    STEPS=[(-30+12*i,-4.98+.62*i) for i in range(7)]+[(54,-.80),(63,-.42)]; SIDE=['R' if i%2==0 else 'L' for i in range(9)]
    def pose(s,t):
        D=s.stand(t,face=60); up=float(K(t,(74,0),(80,-.18),(92,1,'b')))        # a small dip the wrong way first, then up: anticipation
        D['neck']+=-10*up; D['head']+=-14*up; D['lean']+=-3*up; D['hyaw']+=-12*up; D['brow']=float(K(t,(76,.2),(88,1,'b')))
        s.arm(D,'r',t,(80,'down'),(94,'chest','o')); s.arm(D,'l',t,(80,'down')); return D
    def look(s,t): return V(K(t,(66,(6,-1.3,1.5)),(74,(1.6,-1.4,2.6),'o')))     # eyes go first, the head follows
    def face(s,t):
        b=s.blink(t,20,58,75,110); u=float(K(t,(78,0),(90,1,'o'))); o={}
        for q in ('left','right'): o[f'eye-{q}-closure']=max(.08,b); o[f'eye-{q}-opened-up']=.6*u*(1-min(1,b)); o[f'eyebrows-{q}-up']=.8*u
        o['mouth-open']=.35*u; return o
