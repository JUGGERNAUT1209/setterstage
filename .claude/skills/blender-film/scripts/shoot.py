"""inside Blender: render film frames. args: outdir E|C percent samples frames [mb]     frames: 1-240 | 1,5,9 | 1-240/2"""
import sys, os, time, importlib.util; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy; from common import OFF, D
live=importlib.import_module('live') if importlib.util.find_spec('live') else None
a=sys.argv[sys.argv.index('--')+1:]; sc=bpy.context.scene; out,eng,pc,sp,fr=a[:5]; os.makedirs(out,exist_ok=True); F=[]
for p in fr.split(','):
    st=int(p.split('/')[1]) if '/' in p else 1; x=p.split('/')[0].split('-'); F+=range(int(x[0]),int(x[-1])+1,st)
sc.render.resolution_percentage=int(pc); sc.render.use_persistent_data=True
if eng=='E': sc.render.engine='BLENDER_EEVEE'; sc.eevee.taa_render_samples=int(sp)
else:
    sc.render.engine='CYCLES'; c=sc.cycles; p=bpy.context.preferences.addons['cycles'].preferences; c.device='CPU'; kind='CPU'
    for k in ('OPTIX','CUDA','HIP','METAL','ONEAPI'):
        try: p.compute_device_type=k; p.get_devices()
        except Exception: continue
        if any(d.type==k for d in p.devices):
            for d in p.devices: d.use=d.type==k
            c.device='GPU'; kind=k; break
    print('RENDERING on',kind,flush=True)
    c.samples=int(sp); c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.denoising_use_gpu=c.device=='GPU'; c.max_bounces=8; c.transparent_max_bounces=16
    sc.render.use_motion_blur=len(a)>5; sc.render.motion_blur_shutter=.45
for f in F:
    fn=f'{out}/f{f:04d}.png'
    if os.path.exists(fn): continue                      # so a stopped render carries on where it was
    t=time.time(); sc.frame_set(f+OFF)
    if live: live.update(f)
    sc.render.filepath=fn; bpy.ops.render.render(write_still=True); print('FRAME',f,round(time.time()-t,1),flush=True)
