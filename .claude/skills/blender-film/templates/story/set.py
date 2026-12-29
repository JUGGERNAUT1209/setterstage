"""WHERE. Wall face is y=0, the camera looks from -y toward +y, the person walks along y=-1.28 toward +x"""
from setkit import *
new_scene(7)
PLASTER=mat('Plaster',lin('D9C7A3'),.9); PAVE=mat('Paving',lin('9A9084'),.85); WOOD=mat('Wood',lin('4B3423'),.6)
wall('Wall',-7,5,3.4,[(-1.9,-1.0,0,2.1)],PLASTER); planks('Door',-1.86,-1.04,.02,2.08,.16,5,WOOD); ground('Ground',-14,14,-10,0,.5,PAVE)
sun_light(az=35,el=28,energy=6,colour=(1,.82,.60)); sky(); save('set')
