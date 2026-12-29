"""inside Blender: a strip of small side-on pictures, seconds not minutes. args: outdir frames bare|dressed
bare: puts story/perform.py on build/character.blend. dressed: looks at build/act.blend with its baked cloth"""
import sys, os, math; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy, json; from common import OFF, D; from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; out,fr=a[0],[int(x) for x in a[1].split(',')]; sc=bpy.context.scene; rig=bpy.data.objects['Rig']; os.makedirs(out,exist_ok=True)
if a[2]=='bare':
    import acting, perform; acting.animate(perform.Story,rig,bpy.data.objects['Body'],json.load(open(D+'film.json'))['frames'])
def flat(name,v,c): m=bpy.data.meshes.new(name); m.from_pydata(v,[],[(0,1,2,3)]); k=bpy.data.materials.new(name); k.diffuse_color=(*c,1); m.materials.append(k); sc.collection.objects.link(bpy.data.objects.new(name,m))
flat('ground',[(-12,-4,0),(12,-4,0),(12,2,0),(-12,2,0)],(.6,.6,.6))
for i in range(49): x=-12+i*.5; flat('line',[(x,-4,.001),(x+.02,-4,.001),(x+.02,2,.001),(x,2,.001)],(.2,.2,.2))
cam=bpy.data.objects.new('StripCam',bpy.data.cameras.new('StripCam')); sc.collection.objects.link(cam); sc.camera=cam; cam.data.lens=62; sc.timeline_markers.clear()
sc.render.engine='BLENDER_WORKBENCH'; s=sc.display.shading; s.light='STUDIO'; s.color_type='MATERIAL'; s.show_shadows=True; s.show_cavity=True; s.background_type='VIEWPORT'; s.background_color=(.75,.75,.75); sc.view_settings.view_transform='Standard'; sc.view_settings.exposure=.9; sc.render.resolution_x,sc.render.resolution_y,sc.render.resolution_percentage=420,460,100
for m in bpy.data.materials:
    if m.use_nodes and 'Principled BSDF' in m.node_tree.nodes: m.diffuse_color=m.node_tree.nodes['Principled BSDF'].inputs[0].default_value
for i,f in enumerate(fr):
    sc.frame_set(f+OFF); h=rig.matrix_world@rig.pose.bones['pelvis'].head; cam.location=(h.x,h.y-5.2,h.z*1.02); cam.rotation_euler=(math.radians(90),0,0); sc.render.filepath=f'{out}/a{i:03d}.png'; bpy.ops.render.render(write_still=True)
