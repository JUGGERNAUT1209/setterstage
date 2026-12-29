"""movement + anything held in the hand + cloth -> build/act.blend"""
import bpy, json; from common import *; import acting, cloth, perform
LAST=json.load(open(D+'film.json'))['frames']; sc=bpy.context.scene; rig=bpy.data.objects['Rig']; body=bpy.data.objects['Body']; sc.render.fps=FPS; sc.frame_start=OFF+1; sc.frame_end=OFF+LAST
acting.animate(perform.Story,rig,body,LAST); cloth.skin_collider(rig,body)
cloth.garment('Jacket',LAST,pins=('Belt','Button','Collar','Cuff'),radius=.022,hold=.3,shrink=-.055)
cloth.garment('Trousers',LAST,pins=('Belt',),radius=.05,hold=.4,shrink=-.045,pin_above=.90,hem=(.03,.6))
cloth.bake(); save('act')
