"""The village lane at the last hour of sun. Wall face is y=0, camera side is -y, sun comes from +x"""
from setkit import *
new_scene(7); sc=bpy.context.scene
PLASTER=pbr('beige_wall_001','Plaster cream',lin('F6E2A4'),.68,.45,val=1.25); PLAST2=pbr('beige_wall_001','Plaster ochre',lin('E3B778'),.6,.45); PLAST3=pbr('beige_wall_001','Plaster white',lin('EFE6D2'),.6,.45,val=1.25)
for m in (PLASTER,PLAST2,PLAST3): weather(m)
COB=pbr('cobblestone_floor_04','Cobbles',lin('D9BC90'),.55,.42,disp=True,val=1.35)
for n_ in COB.node_tree.nodes:
    if n_.type=='NORMAL_MAP': n_.inputs['Strength'].default_value=.45
    if n_.type=='DISPLACEMENT': n_.inputs['Scale'].default_value*=.3; TILE=pbr('clay_roof_tiles_02','Roof tiles',lin('B4553A'),.25,.5,val=1.2); TEAL=pbr('blue_plaster_weathered','Teal paint',lin('3F8A8C'),.55,.8)
STONE=pbr('beige_wall_001','Stone trim',lin('CDB795'),.5,.9); WOOD=mat('Dark wood',lin('4B3423'),.6); IRON=mat('Iron',lin('20242B'),.45,Metallic=.8); BRASS=mat('Brass',lin('C9963F'),.3,Metallic=1.0); POST=mat('Letterbox red',lin('C6261F'),.28,Coat_Weight=.5,Coat_Roughness=.15); GLASS=mat('Window',lin('2A3440'),.08); PANE=mat('Pane',(.9,.95,1),.02,Transmission_Weight=1.0,IOR=1.12); LINEN=mat('Linen',lin('E9DFC8'),.9); DARK=mat('Dark room',lin('2B2622'),.9); LABEL=mat('Label',lin('F3E8CF'),.7)
WIN=dict(frame=TEAL,stone=STONE,linen=LINEN,glass=PANE,dark=DARK)
# ---- the house he walks past
DX0,DX1=-1.95,-1.02
wall('Main wall',-9.0,2.75,3.5,[(DX0,DX1,.0,2.12),(.02,.80,1.18,2.23),(-3.79,-3.01,1.18,2.23),(-6.6,-5.7,.0,2.12)],PLASTER)
planks('Door',DX0+.05,DX1-.05,.10,2.06,.16,5,TEAL,.035)
for a in (.42,1.05,1.72): box('Door rail',(DX0+.08,.098,a),(DX1-.08,.126,a+.11),TEAL)
for a,b in ((DX0,DX0+.055),(DX1-.055,DX1)): box('Door frame',(a,.06,0),(b,.18,2.12),TEAL)
box('Door frame',(DX0,.06,2.055),(DX1,.18,2.12),TEAL); box('Door step',(DX0-.12,-.30,-.05),(DX1+.12,.2,.10),STONE,.02,3); box('Lintel',(DX0-.10,-.035,2.12),(DX1+.10,.1,2.30),STONE,.012)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.032,location=(DX1-.16,.075,1.05)); bpy.context.object.data.materials.append(BRASS); bpy.ops.object.shade_smooth()
window(.41,1.18,WIN); window(-3.40,1.18,WIN); [box('Door 2 frame',q,r,TEAL) for q,r in (((-6.62,.06,0),(-6.53,.18,2.14)),((-5.77,.06,0),(-5.68,.18,2.14)),((-6.62,.06,2.04),(-5.68,.18,2.14)),((-6.62,.17,0),(-5.68,.20,2.14)))]; planks('Door 2',-6.55,-5.75,.10,2.06,.16,5,TEAL,.035); box('Door step',(-6.72,-.30,-.05),(-5.58,.2,.10),STONE,.02,3); box('Lintel',(-6.7,-.035,2.12),(-5.6,.1,2.30),STONE,.012)
box('Base course',(DX1,-.035,0),(2.75,.02,.20),STONE,.012); box('Base course',(-5.7,-.035,0),(DX0,.02,.20),STONE,.012)
roof(-9.1,2.9,0,3.52,TILE,WOOD)
# ---- letterbox on the wall
LX=1.72; LZ=1.28
b=box('Letterbox',(LX-.19,-.24,LZ-.30),(LX+.19,-.01,LZ+.22),POST,.03,4); b=box('Letterbox hood',(LX-.215,-.275,LZ+.20),(LX+.215,-.005,LZ+.265),POST,.025,4); box('Slot',(LX-.125,-.246,LZ+.105),(LX+.125,-.238,LZ+.130),IRON,.003); box('Slot flap',(LX-.145,-.262,LZ+.130),(LX+.145,-.238,LZ+.155),POST,.006); box('Notice',(LX-.10,-.244,LZ-.15),(LX+.10,-.239,LZ+.02),LABEL,.002); box('Lock',(LX+.13,-.247,LZ-.10),(LX+.155,-.238,LZ-.06),BRASS,.003)
# ---- lane closing to the right and houses beyond it: depth and a lit gap
box('Return wall',(2.45,.005,0),(2.75,5,3.5),PLASTER,.02)
house(5.4,9.6,3.2,8,3.6,PLAST2,TILE,TEAL,GLASS,1.5,[(6.4,1.2,.7,1.1),(8.2,1.2,.7,1.1)]); house(10.5,15,1.2,6,4.4,PLAST3,TILE,TEAL,GLASS,1.6,[(11.6,1.3,.7,1.1),(13.4,1.3,.7,1.1)]); house(2,8,13,18,5.0,PLAST3,TILE,TEAL,GLASS,1.8,[(3.5,2.6,.8,1.2),(6,2.6,.8,1.2)]); house(-24,-16,.4,6,4.2,PLAST2,TILE,TEAL,GLASS,1.5,[(-8,1.2,.7,1.1)])
# ---- ground: near lane displaced for real, far lane flat
COB.displacement_method='BUMP'
ground('Lane',-8.4,4.6,-4.2,.0,.016,COB,.018); ground('Far lane',-30,40,-30,30,2,COB).location.z=-.03
# ---- plants
pot=load_objs('potted_plant_02',['potted_plant_02_pot','potted_plant_02_leaves','potted_plant_02_dirt'])
place(pot,(1.20,-.27,0),.86,.6)
lamp=load_objs('street_lamp_02',['street_lamp_02']); print('LAMP',lamp[0].dimensions[:],lamp[0].location[:]); LAMP=lamp[0]
cel=load_objs('celandine_01',['celandine_01_%s_LOD0'%c for c in 'abcde']); 
for o in cel: o.hide_render=True; o.hide_viewport=True; print('CEL',o.name,o.dimensions[:])
for i in range(230):
    x=random.uniform(-8.6,3.3)
    if DX0-.25<x<DX1+.2 or -6.8<x<-5.5 or random.random()>.35+.65*(noise.noise(Vector((x*1.1,0,5)))>-.05): continue
    o=random.choice(cel).copy(); o.hide_render=False; o.hide_viewport=False; link(o); s=random.uniform(.6,1.25); o.location=(x,-.045-abs(random.gauss(0,.05)),.0); o.scale=(s,)*3; o.rotation_euler=(random.uniform(-.15,.25),0,random.uniform(0,6.28))
tr=load_objs('island_tree_02',['island_tree_02_LOD0','island_tree_02_LOD1','island_tree_02_geometry_nodes']); print('TREE',[(o.name,o.dimensions[:],len(o.data.vertices) if o.type=='MESH' else 0,[m.type for m in o.modifiers]) for o in tr])
sun_light(); sky()
save('set')
