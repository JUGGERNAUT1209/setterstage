"""rebuilt on every rendered frame: the fur, and the shadow stand-in with its ears"""
import bpy, math, numpy as np
from mathutils import Vector, Matrix
import fur
DOG=Vector((1.12,-1.72,0))
CARD=np.array([(-.10,.05),(-.115,.12),(-.125,.155),(-.175,.185),(-.205,.215),(-.210,.245),(-.200,.275),(-.180,.335),(-.150,.310),(-.110,.280),(-.070,.266),(0,.262),(.070,.266),(.110,.280),(.150,.310),(.180,.335),(.200,.275),(.210,.245),(.205,.215),(.175,.185),(.125,.155),(.115,.12),(.10,.05)])
def update(f):
    """f: film frame"""
    V=fur.update('Dog')
    c=bpy.data.objects['Shadow caster']; sv=Vector(bpy.context.scene['sun']); h=Vector((sv.x,sv.y,0)).normalized(); s=Vector((-h.y,h.x,0)); B=Matrix((h,s,(0,0,1))).transposed(); S=np.array(B@Matrix.Diagonal((1,2.6,.44))@B.transposed())
    root=bpy.data.objects['DogRoot'].matrix_world.translation; r=np.array((root.x,root.y,0)); c.data.vertices.foreach_set('co',((V-r)@S.T+r).astype('f').ravel()); c.data.update()
    # ears: bob with the trot, one twitch when it stops, tilt with the head
    g=max(0,min(1,(112-f)/6)); bob=.012*math.sin(f*2*math.pi/7)*g; q=CARD.copy(); q[:,1]+=bob+.010*math.sin(f*2*math.pi/14)*g; q[:,0]+=.02*math.sin(f*2*math.pi/14)*g
    for c0,i,amp in ((116,7,.035),(119,15,.028),(150,7,.03)): w=math.exp(-((f-c0)/1.4)**2); q[i,1]-=amp*w; q[i,0]*=1+.25*w
    t=tilt(f); a=math.radians(t); y=q[:,1]-.19; q=np.c_[q[:,0]*math.cos(a)-y*math.sin(a)*.6,.19+y*math.cos(a)+q[:,0]*math.sin(a)*.35]
    p=np.array([root-h*.13+s*x+Vector((0,0,z)) for x,z in q]); p[:,2]=np.maximum(p[:,2]*.87,.0); e=bpy.data.objects['Shadow ears'].data; e.vertices.foreach_set('co',p.astype('f').ravel()); e.update()
def tilt(f):
    k=((200,0),(206,27),(210,20),(213,22),(400,22))
    for (a,x),(b,y) in zip(k,k[1:]):
        if a<=f<=b: u=(f-a)/(b-a); return x+(y-x)*u*u*(3-2*u)
    return 0
