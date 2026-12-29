"""act + set + dog + light + four cameras -> build/film.blend"""
import math; from math import cos,sin; import bpy,bmesh; import numpy as np; from mathutils import Vector,Matrix,Quaternion
from common import *; from shots import *; import acting, perform, fur, live
vl=bpy.context.view_layer; rig=O['Rig']; rad=math.radians; DOG=live.DOG
bring('set'); AZ,EL=rad(20),rad(16); sv=Vector((cos(AZ)*cos(EL),-sin(AZ)*cos(EL),sin(EL))); sc['sun']=list(sv)
# ---------------- dog
before=set(O); bpy.ops.import_scene.gltf(filepath=D+'downloads/dog/shiba.glb'); new=[o for o in O if o not in before]; arm=[o for o in new if o.type=='ARMATURE'][0]; dog=O['ShibaInu']
for t in arm.animation_data.nla_tracks: t.mute=True
act=[a for a in bpy.data.actions if a.name.startswith('Idle_2') and 'Head' not in a.name][0]; arm.animation_data.action=act
try: arm.animation_data.action_slot=act.slots[0]
except Exception as e: print('slot',e)
sc.frame_set(12); base={pb.name:(pb.matrix_basis.copy(),pb.matrix.copy()) for pb in arm.pose.bones}; arm.animation_data_clear()
for pb in arm.pose.bones: pb.matrix_basis=base[pb.name][0]; pb.rotation_mode='QUATERNION'
vl.update()
for o in new:
    if o.name.startswith('Icosphere') or o.type=='EMPTY' and not o.children: O.remove(o)
me=dog.data; ws=dog.matrix_world.to_scale().x; bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.002/ws); bm.to_mesh(me); bm.free()
for a in ('sharp_edge','sharp_face','custom_normal'):
    if a in me.attributes: me.attributes.remove(me.attributes[a])
me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); dog.name='Dog'
A=arm.matrix_world.inverted()@dog.matrix_world; hj=A.inverted()@arm.data.bones['Head'].head_local; hg={g.index for g in dog.vertex_groups if g.name.startswith(('Head','Ear'))}
for v in me.vertices: w=sum(g.weight for g in v.groups if g.group in hg); v.co=hj+(v.co-hj)*(1+.17*w)
q=dog.modifiers.new('S','SUBSURF'); q.levels=2; q.render_levels=2
root=O.new('DogRoot',None); sc.collection.objects.link(root); top=[o for o in O if o in new and o.parent is None][0] if True else None
vl.update(); e_,_,V=fur.points('Dog'); e_.to_mesh_clear(); zmin=V[:,2].min(); s=.33/2.95; top.parent=root; top.location.z-=zmin
MAN=Vector((-.62,-1.28,0)); f_=(MAN-DOG).normalized(); ang=math.atan2(f_.y,f_.x)+math.pi/2; root.scale=(s,)*3; root.rotation_euler=(0,0,ang+rad(8))
P=acting.K
for f in range(80,125):
    d=float(P(f,(85,1.75),(112,0,'o'))); g=max(0,min(1,(112-f)/6)); root.location=DOG-f_*d+Vector((0,0,.012+.012*abs(math.sin(f*math.pi/7))*g)); root.keyframe_insert('location',frame=f+OFF)
root.location=(30,0,0); root.keyframe_insert('location',frame=79+OFF)
ax=arm.matrix_world.to_3x3().inverted()
def spin(name,rots,f):
    b_,m_=base[name]; C=(m_@b_.inverted()).to_3x3().normalized(); R=Matrix.Identity(3)
    for a,deg in rots: R=R@Matrix.Rotation(rad(deg),3,(ax@Vector(a)).normalized())
    pb=arm.pose.bones[name]; pb.rotation_quaternion=(C.inverted()@R@C@b_.to_3x3()).to_quaternion(); pb.keyframe_insert('rotation_quaternion',frame=f+OFF)
for f in range(84,247):
    t=live.tilt(f); lk=float(P(f,(112,0),(120,1),(168,1),(178,1.35,'o'),(188,1.05)))
    yw=t*2.0; spin('Neck3',[((0,0,1),yw*.4),((0,1,0),t*.35),((1,0,0),-6*lk)],f); spin('Head',[((0,0,1),yw*.6),((0,1,0),t*.65),((1,0,0),-10*lk)],f)
    e=26*math.exp(-((f-178)/3)**2)-22*math.exp(-((f-150)/1.6)**2)
    for sd,k in (('L',1),('R',-1)): spin('Ear2.'+sd,[((1,0,0),-e*(1 if sd=='L' else .5))],f)
    w=float(P(f,(210,0),(217,1),(240,1))); 
    for i,n in enumerate(('Tail1','Tail2','Tail3')): spin(n,[((0,0,1),w*(24,20,16)[i]*math.sin((f-210)*2*math.pi/6.5-i*.7))],f)
CO={'Main':'DB9650','Main_Light':'F5E9D6','Black':'17110F','Eyes_White':'EDE6DA','Eyes_Pupil':'0D0806','Eyes_Black':'120C0A'}
for x in me.materials:
    k=x.name.split('.')[0]; p=x.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*lin(CO[k]),1); p.inputs['Roughness'].default_value=.7 if k.startswith('Main') else .12; p.inputs['Metallic'].default_value=0
# fur is planted once on a still pose, then follows the skin
sc.frame_set(OFF+195); fw=np.array(f_)
def shorter(P): face=np.clip(((P-np.array(DOG))@fw-.155)/.04,0,1); return (1-.72*face)*np.where(P[:,2]/.32<.35,.5,1)
fur.plant('Dog',{k:CO[k] for k in ('Main','Main_Light')},f_,shorter=shorter)
e,m,V=fur.points('Dog'); faces=[tuple(p.vertices) for p in m.polygons]
# the shadow is bigger and meaner than the dog: a stand-in mesh that only the sun sees
cm=bpy.data.meshes.new('Caster'); cm.from_pydata(V.tolist(),[],faces); caster=O.new('Shadow caster',cm); sc.collection.objects.link(caster); em=bpy.data.meshes.new('Ears'); em.from_pydata([(x,0,z) for x,z in live.CARD],[],[tuple(range(len(live.CARD)))]); ears=O.new('Shadow ears',em); sc.collection.objects.link(ears)
for a in ('visible_camera','visible_diffuse','visible_glossy','visible_transmission'): setattr(caster,a,False); setattr(ears,a,False)
for o in [O['Dog'],O['Fur Main'],O['Fur Main_Light']]: visible(o,(1,False),(156,False),(157,True),(240,True),shadow=True)      # the dog itself is saved for the reveal
# ---------------- light
sun=O['Sun']; sun2=sun.copy(); sun2.data=sun.data.copy(); sun2.name='Sun on ground'; sun2.data.energy*=1.5; sun2.data.angle=rad(.35); sc.collection.objects.link(sun2)
def coll(n,objs): c=bpy.data.collections.new(n); [c.objects.link(o) for o in objs]; return c
sun2.light_linking.receiver_collection=coll('ground',[O['Lane'],O['Far lane']])
for prop,objs in (('receiver_collection',[O['Lane'],O['Far lane']]),('blocker_collection',[caster,ears])):
    c=coll('not '+prop,objs); setattr(sun.light_linking,prop,c)
    for x in c.collection_objects: x.light_linking.link_state='EXCLUDE'
# ---------------- dressing
la=O['street_lamp_02']; la.location=(1.62,-.005,2.30); la.scale=(.5,)*3; O.remove(O['island_tree_02_geometry_nodes']); O.remove(O['island_tree_02_LOD0']); t1=O['island_tree_02_LOD1']; t1.location=(4.6,3.4,-.1); t1.scale=(1.15,)*3; t1.rotation_euler=(0,0,.6)
for loc,sz,rz in (((-3.55,-1.0,.35),.95,2.4),((6.7,-1.75,1.35),.85,1.2),((-8.2,-.9,.3),.95,.8)): t=t1.copy(); sc.collection.objects.link(t); t.location=loc; t.scale=(sz,)*3; t.rotation_euler=(0,0,rz); t.name='Tree %.1f'%loc[0]
visible([o for o in O if o.name.startswith('Tree -3.')][0],(1,False),(84,False),(85,True),(240,True))      # its trunk would grow out of his head in the walk: there it only casts shade
# ---------------- four cameras
act_=perform.Story(rig); c1,c2,c3,c4=cam('1 Walk',38,2.8),cam('2 Shoes',42,2.8),cam('3 Face',75,2.2),cam('4 Leap',43,2.4)
xa,xb=act_.walkx(4),act_.walkx(80); v=(xb-xa)/76
for f in range(1,87): x=xa+v*(f-4); put(c1,(x-.55,-6.0,1.45),(x+.45,-1.0,1.02),f,(x,perform.Y0,1.2))
for f in (85,120): put(c2,(-.01,-2.85,1.72),(.0,-1.46,.02),f,(-.05,-1.36,.05))
sc.frame_set(OFF+140); h=rig.matrix_world@rig.pose.bones['head'].head+Vector((0,0,.17)); print('HEAD',h[:])
for f,k in ((121,1.0),(156,.94)): put(c3,h+Vector((1.32,-1.55,-.02))*k*1.2,h+Vector((.05,0,-.045)),f,h+Vector((.06,-.08,0)))
for f in (157,240): put(c4,(-1.75,-6.3,1.72),(.12,-1.0,.99),f,(-.45,-1.35,.9))
cuts((1,c1),(85,c2),(121,c3),(157,c4)); finish()
