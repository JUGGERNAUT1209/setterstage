"""movement + the letter in his hand + cloth -> build/act.blend"""
import math; import bpy; from mathutils import Vector,Matrix; from common import *; import acting, cloth, perform
LAST=240; sc=bpy.context.scene; O=bpy.data.objects; rig=O['Rig']; body=O['Body']; vl=bpy.context.view_layer; sc.render.fps=FPS; sc.frame_start=OFF+1; sc.frame_end=OFF+LAST
acting.animate(perform.Story,rig,body,LAST)
# iris: normal size on the walk, small with fright
el=O['Eye.L'].data.materials[0].node_tree.nodes; r=[n for n in el if n.type=='VALTORGB'][0].color_ramp.elements
print('RAMP',[round(x.position,3) for x in r])
for f,ps in ((137,(0,.865,.877,.92,.968,.980)),(141,(0,.900,.911,.943,.980,.988)),(240,(0,.893,.905,.938,.976,.986))):
    for x,p in zip(r,ps): x.position=p; x.keyframe_insert('position',frame=f+OFF)
sc.frame_set(OFF+236)
ENV=bpy.data.materials['Letter'].copy(); nt=ENV.node_tree; P0=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'],sp.inputs[0]); col=None
def M2(op,a,b_):
    n=nt.nodes.new('ShaderNodeMath'); n.operation=op
    for i,x in enumerate((a,b_)):
        if isinstance(x,(int,float)): n.inputs[i].default_value=x
        else: nt.links.new(x,n.inputs[i])
    return n.outputs[0]
def rect(x0,x1,z0,z1): return M2('MULTIPLY',M2('MULTIPLY',M2('GREATER_THAN',sp.outputs[0],x0),M2('LESS_THAN',sp.outputs[0],x1)),M2('MULTIPLY',M2('GREATER_THAN',sp.outputs[2],z0),M2('LESS_THAN',sp.outputs[2],z1)))
prev=None
for q,c in (((.77,.93,.62,.90),(.05,.17,.19)),((.79,.91,.66,.86),(.42,.52,.46)),((.30,.70,.50,.53),(.03,.035,.06)),((.30,.64,.40,.43),(.03,.035,.06)),((.30,.55,.30,.33),(.03,.035,.06))):
    x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; nt.links.new(rect(*q),x.inputs['Factor']); x.inputs[7].default_value=(*c,1); x.inputs[6].default_value=P0.inputs['Base Color'].default_value
    if prev: nt.links.new(prev,x.inputs[6])
    prev=x.outputs[2]
nt.links.new(prev,P0.inputs['Base Color'])
me=bpy.data.meshes.new('Letter'); n=9; me.from_pydata([((i/(n-1)-.5)*.21,.012*math.sin(i*.9)*math.cos(j*.7),(j/(n-1))*.135) for i in range(n) for j in range(n)],[],[(i*n+j,i*n+j+1,i*n+n+j+1,i*n+n+j) for i in range(n-1) for j in range(n-1)]); me.materials.append(ENV); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); L=O.new('Letter held',me); sc.collection.objects.link(L); L.modifiers.new('T','SOLIDIFY').thickness=.0025
tip=lambda n:rig.matrix_world@rig.pose.bones[n].tail
g=(tip('index_02_l')+tip('thumb_03_l'))/2; m=Matrix.Translation(g+Vector((0,0,-.02)))@Matrix.Rotation(math.radians(12),4,'Z')@Matrix.Rotation(math.radians(-16),4,'Y'); L.parent=rig; L.parent_type='BONE'; L.parent_bone='hand_l'; vl.update(); L.matrix_world=m
# cloth
cloth.skin_collider(rig,body)
cloth.garment('Jacket',LAST,pins=('Placket','Belt','Buckle','Bag strap','Button','Collar','Cuff'),radius=.022,hold=.3,shrink=-.055)
cloth.garment('Trousers',LAST,pins=('Belt',),radius=.05,hold=.4,shrink=-.045,pin_above=.98,hem=(.03,.6))
cloth.bake(); save('act')
