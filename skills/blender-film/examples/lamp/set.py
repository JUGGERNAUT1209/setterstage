"""WHERE: a quiet cobbled street at night. Wall face y=0, camera side -y, she walks toward +x. One warm lamp at LAMP, everything else moonlight.
Moon comes from the camera's left and above, so her back is cool and her face, turned to the lamp, is warm."""
from setkit import *
new_scene(7); LAMP=(.66,-1.20,0); LS=.80
WALL=pbr('beige_wall_001','Plaster blue',lin('74839E'),.78,.45,val=.8); WALL2=pbr('beige_wall_001','Plaster far',lin('7C8CA8'),.72,.45); weather(WALL,damp='4E5A6E',streak='77869E')
COB=pbr('cobblestone_floor_04','Cobbles',lin('8E98AC'),.55,.42,disp=True,val=.95)
for n in COB.node_tree.nodes:
    if n.type=='NORMAL_MAP': n.inputs['Strength'].default_value=.5
    if n.type=='DISPLACEMENT': n.inputs['Scale'].default_value*=.3
    if n.type=='BSDF_PRINCIPLED':                      # a little damp, so lamp and moon leave streaks
        for l in list(n.inputs['Roughness'].links): COB.node_tree.links.remove(l)
        n.inputs['Roughness'].default_value=.38
TILE=pbr('clay_roof_tiles_02','Roof tiles',lin('46506A'),.7,.5,val=.8); DOOR=pbr('blue_plaster_weathered','Door paint',lin('2F5A66'),.6,.8); STONE=pbr('beige_wall_001','Stone trim',lin('A7B0C0'),.6,.9)
WOOD=mat('Dark wood',lin('2A2430'),.6); IRON=mat('Iron',lin('15181E'),.45,Metallic=.7); LINEN=mat('Linen',lin('93A0B8'),.9); DARK=mat('Dark room',lin('10141E'),.9); PANE=mat('Pane',lin('0C1322'),.22); GLASS=mat('Far glass',lin('1C2740'),.08); PAPER=mat('Poster',lin('C9C4B4'),.8)
WIN=dict(frame=DOOR,stone=STONE,linen=LINEN,glass=PANE,dark=DARK)
# ---- house front
DX0,DX1=-2.62,-1.70
wall('Main wall',-9,2.35,3.75,[(DX0,DX1,0,2.15),(-1.17,-.35,1.20,2.32),(-4.9,-4.1,1.20,2.32)],WALL)
planks('Door',DX0+.05,DX1-.05,.10,2.09,.16,5,DOOR,.035)
for a in (.42,1.05,1.72): box('Door rail',(DX0+.08,.098,a),(DX1-.08,.126,a+.11),DOOR)
for a,b in ((DX0,DX0+.055),(DX1-.055,DX1)): box('Door frame',(a,.06,0),(b,.18,2.15),DOOR)
box('Door frame',(DX0,.06,2.085),(DX1,.18,2.15),DOOR); box('Door step',(DX0-.12,-.30,-.05),(DX1+.12,.2,.10),STONE,.02,3); box('Lintel',(DX0-.10,-.035,2.15),(DX1+.10,.1,2.33),STONE,.012)
window(-.76,1.20,WIN,h=1.12); window(-4.5,1.20,WIN,h=1.12)
box('Base course',(DX1+.12,-.05,0),(2.35,.02,.26),STONE,.012); box('Base course',(-9,-.05,0),(DX0-.12,.02,.26),STONE,.012)
roof(-9.1,2.55,0,3.77,TILE,WOOD); box('Return wall',(2.05,.08,0),(2.345,6,3.75),WALL2,.02)
# drainpipe and a small bill on the wall, so the stretch behind her is not empty
box('Pipe',(1.62,-.10,.0),(1.70,-.02,3.7),IRON,.03,4); [box('Pipe clip',(1.59,-.11,z),(1.73,-.005,z+.05),IRON,.006) for z in (.6,1.9,3.1)]
# ---- the street turns behind the corner: far houses, all asleep
house(4.6,8.8,3.4,8,3.9,WALL2,TILE,DOOR,GLASS,1.7,[(5.6,1.3,.75,1.15),(7.4,1.3,.75,1.15),(6.5,2.7,.6,.8)]); house(9.6,14,1.0,6,4.8,WALL2,TILE,DOOR,GLASS,1.8,[(10.7,1.4,.75,1.15),(12.6,1.4,.75,1.15)]); house(1.5,8,13,18,6.2,WALL2,TILE,DOOR,GLASS,2.2,[(3.5,3,.8,1.2),(6,3,.8,1.2)])
box('Chimney',(5.4,5.2,4.6),(5.95,5.7,6.4),WALL2,.02)
# ---- ground
COB.displacement_method='BUMP'; ground('Lane',-6.4,4.6,-4.6,0,.018,COB,.018); ground('Far lane',-30,40,-30,30,2,COB).location.z=-.03
# ---- the lamp (Poly Haven street_lamp_01). Its lit parts get names the scene can key: Lamp glass, Lamp bulb
la=load_objs('street_lamp_01',['street_lamp_01'])[0]; la.name='Street lamp'; la.location=LAMP; la.scale=(LS,)*3; la.rotation_euler=(0,0,math.radians(18))
for s in la.material_slots:
    if s.material.name.startswith('street_lamp_01_glass'): s.material=glow('Lamp glass',(1,.50,.16),True)
    elif s.material.name.startswith('street_lamp_01_bulb'): s.material=glow('Lamp bulb',(1,.72,.38),False)
# the light sits inside the lantern: glass that casts a shadow makes the fast engine grainy, so the glass becomes its own object without one
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active=la; la.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
for o in list(bpy.context.selected_objects):
    n=o.data.materials[0].name; 
    if n.startswith('Lamp'): o.name=n; o.visible_shadow=False
halo('Lamp halo',(LAMP[0],LAMP[1],3.36*LS)); night()
lamp_light('Lamp light',(LAMP[0],LAMP[1],3.33*LS),0,(1,.50,.17),.035)
# the wall and the stones throw lamplight back into her face; this soft light does that job and is switched together with the lamp
b=lamp_light('Lamp bounce',(1.55,-2.60,2.05),0,(1,.54,.24),.9,'AREA',(.1,-1.35,1.55))
lamp_light('Sky on her face',(1.25,-2.7,2.7),0,(.50,.70,1),1.0,'AREA',(.05,-1.3,1.7))      # only in shot 2: open sky above the camera
save('set')
