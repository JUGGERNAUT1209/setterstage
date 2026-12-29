"""movement + cloth -> build/act.blend. Loose: the coat body (sleeves crease) and the long skirt of the coat, which swings on after she stops"""
import bpy, json; from common import *; import acting, cloth, perform
LAST=json.load(open(D+'film.json'))['frames']; sc=bpy.context.scene; O=bpy.data.objects; rig=O['Rig']; body=O['Body']; sc.render.fps=FPS; sc.frame_start=OFF+1; sc.frame_end=OFF+LAST
acting.animate(perform.Story,rig,body,LAST); cloth.skin_collider(rig,body,thick=.012)
cloth.garment('Jacket',LAST,pins=('Belt','Placket','Button','Collar','Cuff','Scarf tail'),radius=.022,hold=.35,shrink=-.03)
cloth.long_skirt('Jacket skirt',LAST,waist_z=1.49)
cloth.ride(rig,('Flap','Button'),on='Jacket skirt',below=1.45)      # the strip and the low buttons swing with the coat
cloth.trim_above('Trousers',.80)                                    # never seen under the coat, only pokes through
cloth.bake(); save('act')
