"""Cloth: garments are simulated over the whole performance, so sleeves and hems trail the body.
Numbers here are the ones that survived testing. What went wrong before, so you do not repeat it:
- a subdivision modifier in front of a baked cloth must have render_levels == levels, or the garment turns into webs at render time only;
- without a light hold on every point, a fast move throws the cloth through the body;
- without a run-up, frame 1 shows cloth still falling from the rest pose. The 60 frames before film frame 1 are for this."""
import bpy, time
from mathutils.kdtree import KDTree
from common import OFF
O=bpy.data.objects
def near(prefixes):
    """distance finder to every object whose name starts with one of these: cloth is pinned under belts, straps, buttons"""
    pts=[v.co for o in O if o.type=='MESH' and o.name.startswith(tuple(prefixes)) for v in o.data.vertices]; k=KDTree(max(1,len(pts)))
    [k.insert(p,i) for i,p in enumerate(pts)]; k.balance(); return k if pts else None
def skin_collider(rig,body,thick=.004):
    """thick: .012 under a long skirt or coat"""
    o=O.new('Skin collider',body.data.copy()); bpy.context.scene.collection.objects.link(o); o.shape_key_clear()
    for v in body.vertex_groups: o.vertex_groups.new(name=v.name)
    o.parent=rig; o.modifiers.new('A','ARMATURE').object=rig; o.modifiers.new('M','MASK').vertex_group='body'; o.modifiers.new('C','COLLISION')
    o.collision.thickness_outer=thick; o.collision.cloth_friction=8; o.hide_render=True; return o
def garment(name,last,pins=(),radius=.03,hold=.3,shrink=-.05,pin_above=None,hem=None,weights=None,mass=.25,stiff=22,bend=.35,start=2):
    """pins: names of trims that hold the cloth. hold: how much every point follows the body (.3 jacket, .4 trousers, .1 cape or skirt).
    shrink<0 = cut larger than the body, more folds. pin_above: height (m, rest pose) over which it is fixed, e.g. a waistband.
    hem=(height,weight) keeps ankle hems near the leg. weights(v)->0..1 for anything else."""
    o=O[name]; g=o.vertex_groups.get('pin') or o.vertex_groups.new(name='pin'); k=near(pins) if pins else None; low=min(v.co.z for v in o.data.vertices)
    for v in o.data.vertices:
        d=k.find(v.co)[2] if k else 9; w=1.0 if d<radius else max(0,1-(d-radius)/.03)
        if pin_above is not None and v.co.z>pin_above: w=1
        if hem and v.co.z<low+hem[0]: w=max(w,hem[1])
        if weights: w=max(w,weights(v))
        g.add([v.index],max(w,hold),'REPLACE')
    q=o.modifiers.new('S0','SUBSURF'); q.levels=1; q.render_levels=1; o.modifiers.move(len(o.modifiers)-1,1); c=o.modifiers.new('Cloth','CLOTH'); o.modifiers.move(len(o.modifiers)-1,2); s=c.settings
    s.vertex_group_mass='pin'; s.shrink_min=shrink; s.quality=6; s.mass=mass; s.tension_stiffness=stiff; s.compression_stiffness=stiff; s.bending_stiffness=bend; s.air_damping=2; s.pin_stiffness=10
    c.collision_settings.use_collision=True; c.collision_settings.collision_quality=2; c.collision_settings.distance_min=.004; c.point_cache.frame_start=start; c.point_cache.frame_end=OFF+last
    if 'Sub' in o.modifiers: o.modifiers['Sub'].render_levels=1
def long_skirt(name,last,waist_z,pins=('Belt',),firm=.70,loose=.14,**k):
    """long skirt or coat tails on someone who walks. A light hold everywhere (.1) lets the legs punch through; firm at the thighs and loose at the hem works.
    Use skin_collider(thick=.012) with it. waist_z: rest-pose height above which it is fixed (the belt)"""
    o=O[name]; z0=min(v.co.z for v in o.data.vertices); a=dict(radius=.03,hold=loose,shrink=-.01,pin_above=waist_z,mass=.35,bend=.8); a.update(k)
    garment(name,last,pins=pins,weights=lambda v:loose+(firm-loose)*max(0,min(1,(v.co.z-z0-.10)/(waist_z-z0-.45)))**1.3,**a); m=o.modifiers['Cloth']; m.settings.quality=10; m.collision_settings.collision_quality=5
def ride(rig,names,on,below=None):
    """trims that move with loose cloth instead of holding it still (buttons and strips down a coat front). Call after garment(), before bake(). below: only objects under this height"""
    old=rig.data.pose_position; rig.data.pose_position='REST'; bpy.context.scene.frame_set(1); t=O[on]
    for o in [o for o in O if o.type=='MESH' and o.name.startswith(tuple(names)) and (below is None or max(v.co.z for v in o.data.vertices)<below)]:
        for m in list(o.modifiers):
            if m.type=='ARMATURE': o.modifiers.remove(m)
        m=o.modifiers.new('Ride','SURFACE_DEFORM'); m.target=t; o.modifiers.move(len(o.modifiers)-1,0); bpy.context.view_layer.update()
        with bpy.context.temp_override(object=o,active_object=o): bpy.ops.object.surfacedeform_bind(modifier='Ride')
        m.is_bound or print('WARNING',o.name,'could not be tied to',on)
    rig.data.pose_position=old
def trim_above(name,z):
    """delete the part of a garment that is never seen, e.g. trousers above the knee under a long coat"""
    import bmesh; t=O[name].data; bm=bmesh.new(); bm.from_mesh(t); bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.co.z>z],context='VERTS'); bm.to_mesh(t); bm.free()
def bake(start=2):
    t=time.time(); bpy.context.scene.frame_set(start); bpy.ops.ptcache.bake_all(bake=True)
    c=[(o.name,m.point_cache.is_baked) for o in O for m in o.modifiers if m.type=='CLOTH']; print('CLOTH seconds',round(time.time()-t),c)
