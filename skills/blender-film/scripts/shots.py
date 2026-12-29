"""Cameras, cuts, and what each shot is allowed to see. Frames are film frames (1 = first frame of the film)."""
import bpy, json
from mathutils import Vector
from common import D, OFF, FPS, save
sc=bpy.context.scene; O=bpy.data.objects
CFG=json.load(open(D+'film.json'))
def cam(name,lens,fstop):
    c=O.new(name,bpy.data.cameras.new(name)); sc.collection.objects.link(c); c.data.lens=lens; c.data.dof.use_dof=True; c.data.dof.aperture_fstop=fstop; c.rotation_mode='QUATERNION'; return c
def put(c,p,t,f,focus=None):
    """camera at p looking at t on frame f; focus = the point that must be sharp (default t)"""
    p,t=Vector(p),Vector(t); c.location=p; c.rotation_quaternion=(t-p).to_track_quat('-Z','Y'); c.data.dof.focus_distance=((Vector(focus) if focus is not None else t)-p).length
    for x in ('location','rotation_quaternion'): c.keyframe_insert(x,frame=f+OFF)
    c.data.dof.keyframe_insert('focus_distance',frame=f+OFF)
def cuts(*pairs):
    """(first frame, camera)... Must agree with "cuts" in film.json, which the glitch check reads"""
    for f,c in pairs: m=sc.timeline_markers.new(c.name,frame=f+OFF); m.camera=c
    sc.camera=pairs[0][1]; a=[f for f,_ in pairs][1:]
    if a!=CFG['cuts']: print('WARNING cuts here',a,'but film.json says',CFG['cuts'])
def visible(o,*pairs,shadow=False):
    """(frame, True/False)... keeps a surprise, or a tree behind a head, out of a shot. shadow=True hides its shadow as well"""
    for f,v in pairs:
        o.visible_camera=v; o.keyframe_insert('visible_camera',frame=f+OFF)
        if shadow: o.visible_shadow=v; o.keyframe_insert('visible_shadow',frame=f+OFF)
def linear(idb):
    ad=idb.animation_data; a=ad and ad.action
    for fc in ([c for l in a.layers for s in l.strips for b in s.channelbags for c in b.fcurves] if a and hasattr(a,'layers') else a.fcurves if a else []):
        for k in fc.keyframe_points: k.interpolation='LINEAR'
def cue(name,full,*pairs):
    """a light that changes on a beat. name: a light object, or a material made with setkit.glow()/halo(). full: its value at level 1. pairs: (frame, level). List the frames in film.json "light_changes" """
    if name in O and O[name].type=='LIGHT': d=O[name].data; own,path=d,'energy'
    else: nt=bpy.data.materials[name].node_tree; d=nt.nodes['Glow'].inputs[1]; own,path=nt,'default_value'
    for f,v in pairs: setattr(d,path,full*v); d.keyframe_insert(path,frame=f+OFF)
    linear(own)
def bring(blend,objects=True,world=True):
    """append everything from build/<blend>.blend"""
    with bpy.data.libraries.load(D+f'build/{blend}.blend',link=False) as (a,b):
        if objects: b.objects=a.objects
        if world: b.worlds=a.worlds
    for o in b.objects: sc.collection.objects.link(o)
    if world and b.worlds: sc.world=b.worlds[0]
def finish(look='AgX - Medium High Contrast',exposure=.1):
    sc.frame_start,sc.frame_end=OFF+1,OFF+CFG['frames']; sc.render.fps=FPS; sc.render.resolution_x,sc.render.resolution_y=CFG['size']; sc.view_settings.view_transform='AgX'; sc.view_settings.look=look; sc.view_settings.exposure=exposure; save('film')
