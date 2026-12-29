"""inside Blender: quick look at any .blend from any side. args: out.png  x,y,z>tx,ty,tz@lens ..."""
import bpy,sys,math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; sc=bpy.context.scene; cam=bpy.data.objects.new('SnapCam',bpy.data.cameras.new('SnapCam')); sc.collection.objects.link(cam); sc.camera=cam; cam.data.clip_start=.01; sc.timeline_markers.clear()
if not [o for o in bpy.data.objects if o.type=='LIGHT']:
    for e,r,c in ((3.5,(55,0,50),(1,.85,.65)),(1.0,(60,0,-60),(.6,.75,1))): l=bpy.data.lights.new('L','SUN'); l.energy=e; l.color=c; o=bpy.data.objects.new('L',l); o.rotation_euler=[math.radians(x) for x in r]; sc.collection.objects.link(o)
    w=bpy.data.worlds.new('W'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.45,.5,.6,1)
sc.render.engine='BLENDER_EEVEE'; sc.eevee.taa_render_samples=24; sc.view_settings.view_transform='AgX'; sc.render.resolution_x,sc.render.resolution_y,sc.render.resolution_percentage=700,900,100
for i,s in enumerate(a[1:]):
    s,l=s.split('@'); p,t=[Vector([float(x) for x in q.split(',')]) for q in s.split('>')]; cam.location=p; cam.rotation_euler=(t-p).to_track_quat('-Z','Y').to_euler(); cam.data.lens=float(l)
    sc.render.filepath=a[0].replace('.png','_%02d.png'%i); bpy.ops.render.render(write_still=True)
