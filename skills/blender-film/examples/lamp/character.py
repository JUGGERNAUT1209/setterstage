"""WHO: a night watchwoman. Silhouette: a tall thin exclamation mark. Long dark coat in one line from shoulder to calf, long neck in a thick scarf, sharp short dark bob."""
import figure
figure.start(seed=11,macro=dict(gender=0.0,age=.52,muscle=.42,weight=.22,height=.85,proportions=.75),race={'asian':.3,'caucasian':.4,'african':.3},
  push=dict(eyes=.55,nose=.34,head=.42,neck=.05,legs=.20,feet=.20),
  targets={**{f'{x}-eye-height{i}-incr':.6 for x in 'lr' for i in (1,2,3)},**{f'{x}-eye-scale-incr':.5 for x in 'lr'},**{f'{x}-eye-corner2-up':.5 for x in 'lr'},
   'nose-point-up':.35,'nose-scale-depth-incr':.6,'nose-scale-vert-incr':.3,'nose-point-width-decr':.3,'chin-width-decr':.6,'chin-prominent-incr':.35,'head-oval':.6,'l-cheek-bones-incr':.6,'r-cheek-bones-incr':.6,
   'mouth-scale-horiz-incr':.3,'measure-shoulder-dist-decr':.3,'measure-bust-circ-decr':.7,'measure-hips-circ-decr':.6,'measure-waist-circ-decr':.4,'neck-scale-horiz-decr':.6,'neck-scale-depth-decr':.4},
  skin='C98E69',blush='B9543F',redness=.45,scalp='1A1416')
from figure import *
COAT=cloth('Coat',lin('1C2539')); LEG=cloth('Trousers',lin('1D2230')); LEATHER=mat('Leather',lin('3A2218'),.35); BOOT=mat('Boot',lin('2A1B16'),.3); SOLE=mat('Sole',lin('15100E'),.8)
HAIR=mat('Hair',lin('120E11'),.52,Sheen_Weight=.1); SCARF=cloth('Scarf',lin('D07A2C'),weave=260); BRASS=mat('Brass',lin('D8A548'),.28,Metallic=1.0)
trousers(LEG); hem=an[2]+.30; c,sk=long_coat(COAT,hem,LEATHER); collar(COAT,c); cuffs(COAT,c)
front_strip(COAT,c,J['neck_01'][2]-.02,waist+.05,'Placket'); front_strip(COAT,sk,waist-.03,hem+.008,'Flap')
buttons(BRASS,c,J['neck_01'][2]-.10,waist+.09,4,x=.014,r=.0125); buttons(BRASS,sk,waist-.10,hem+.42,3,x=.014,r=.0125); shoes(BOOT,SOLE,laces=False)
eyes_in(iris=(.05,.16,.15)); scalp_tree(); brows(HAIR,n=420,thick=.7)
bob(HAIR)
tone=me.color_attributes['tone'].data      # no skin colour shining through the parting
for i in verts('scalp'): tone[int(i)].color=(*lin('1A1416'),1)
scarf(SCARF,c)
# ---- ring of keys on the belt, camera side; hangs from the spring bone "bag"
x0=J['pelvis'][1]; kx,ky,kz=-.222,x0-.055,waist-.055
R=.034; K_=[tube('Key ring',[(kx,ky+R*math.cos(i/24*math.tau),kz-R+R*math.sin(i/24*math.tau)) for i in range(24)],.0035,BRASS)]
for j,a_ in enumerate((-.35,.05,.4)):
    d=Vector((-.12,math.sin(a_),-math.cos(a_))).normalized(); p0=Vector((kx-.004*j,ky+R*math.sin(a_),kz-R-R*math.cos(a_))); K_+=[tube('Key',[p0,p0+d*.075],.0045,BRASS,False),tube('Key bow',[p0+Vector((0,.013*math.cos(i/12*math.tau),.013*math.sin(i/12*math.tau))) for i in range(12)],.0035,BRASS),tube('Key bit',[p0+d*.066,p0+d*.066+Vector((0,.018,.004))],.006,BRASS,False)]
bpy.context.view_layer.update(); [hold(o,'bag') for o in K_]
done()
