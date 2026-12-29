"""inside Blender, on build/act.blend or film.blend: do planted feet stay put, can the legs reach, does anything snap?"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy, json, numpy as np; from common import OFF, D; import perform
N=json.load(open(D+'film.json'))['frames']; sc=bpy.context.scene; rig=bpy.data.objects['Rig']; S=perform.Story(rig); B=('ball_l','ball_r','foot_l','foot_r','calf_l','calf_r','pelvis','head','hand_l','hand_r'); W=[]
for f in range(1,N+1): sc.frame_set(f+OFF); W.append([(rig.matrix_world@rig.pose.bones[b].head)[:] for b in B])
W=np.array(W); bad=0
for k,q in ((0,'l'),(1,'r')):
    plan=np.array([S.foot(q,f)[0][:] for f in range(1,N+1)]); err=np.linalg.norm(W[:,k]-plan,axis=1)*1000; still=np.r_[False,np.linalg.norm(np.diff(plan,axis=0),axis=1)<1e-5]; i=0; out=[]
    while i<N:
        if still[i]:
            j=i
            while j<N and still[j]: j+=1
            s=W[max(0,i-1):j,k]; out.append((i+1,j,round(float(np.linalg.norm(np.ptp(s[:,:2],axis=0))*1000)))); i=j
        i+=1
    w=int(err.argmax()); worst=max([o[2] for o in out] or [0]); bad+=(worst>12)+(err.max()>15); print('FEET',q,'planted (from, to, slide mm)',out); print('FEET',q,'worst slide',worst,'mm (over 12 shows) | farthest from where it should be',round(float(err.max())),'mm on frame',w+1,'(over 15: lower the hips there)')
    print('FEET',q,'lowest',round(float(W[:,k,2].min()),3))
a=np.linalg.norm(np.diff(W,n=2,axis=0),axis=2)*1000
for j,n in enumerate(B): t=np.argsort(-a[:,j])[:4]; print('SNAP mm/frame2',n,[(int(i)+2,round(float(a[i,j]))) for i in t])
print('SNAP guide: up to 60 is normal, more is right only for a hit, landing or fright. A knee (calf) spike means the leg snapped straight.'); print('MOTION',('needs a look: %d'%bad) if bad else 'ok')
