"""shared by every script that runs inside Blender. FILM_DIR is the film's own folder."""
import bpy, os, sys, math
from mathutils import Vector, Matrix
FILM=os.environ['FILM_DIR'].replace('\\','/').rstrip('/'); D=FILM+'/'; KIT=os.path.dirname(os.path.abspath(__file__)).replace('\\','/')
for p in (KIT,D+'story'):
    if p not in sys.path: sys.path.insert(0,p)
FPS=24; OFF=60            # film frame 1 is Blender frame 61: the 60 before it are run-up for the cloth
def lin(h): return tuple((lambda c:c/12.92 if c<.04045 else ((c+.055)/1.055)**2.4)(int(h.lstrip('#')[i:i+2],16)/255) for i in (0,2,4))
def mat(name,col,rough=.6,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; s=m.node_tree.nodes['Principled BSDF']; s.inputs['Base Color'].default_value=(*col,1); s.inputs['Roughness'].default_value=rough
    for a,v in k.items(): s.inputs[a.replace('_',' ')].default_value=v
    return m
def link(o,c=None): (c or bpy.context.scene.collection).objects.link(o); return o
def save(name): bpy.ops.wm.save_as_mainfile(filepath=D+'build/'+name+'.blend'); print('SAVED',name)
