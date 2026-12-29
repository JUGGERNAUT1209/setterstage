"""The postman: a lanky storybook figure in a navy uniform with cap, moustache and bag"""
import figure
figure.start(seed=4,macro=dict(gender=1.0,age=0.62,muscle=0.42,weight=0.5,height=0.62,proportions=0.6),race={'asian':0.15,'caucasian':0.65,'african':0.2},stubble=.55,
  targets={'nose-volume-incr':.7,'nose-scale-horiz-incr':.6,'nose-scale-depth-incr':.8,'nose-point-width-incr':.8,'nose-hump-incr':.25,'nose-point-up':.3,
  'chin-width-decr':.5,'chin-prominent-decr':.3,'head-oval':.5,'head-age-incr':.15,'l-ear-scale-incr':.7,'r-ear-scale-incr':.7,'l-ear-wing-incr':.8,'r-ear-wing-incr':.8,
  'l-cheek-volume-incr':.5,'r-cheek-volume-incr':.5,'l-eye-bag-incr':.25,'r-eye-bag-incr':.25,'neck-scale-horiz-decr':.7,'neck-scale-depth-decr':.5,
  'measure-shoulder-dist-decr':.7,**{f'{x}-eye-height{i}-incr':.9 for x in 'lr' for i in (1,2,3)},**{f'{x}-eye-scale-incr':.6 for x in 'lr'},'eyebrows-trans-up':.3,'torso-scale-horiz-decr':.3})
from figure import *
NAVY=cloth('Uniform navy',lin('2B3A63')); TROU=cloth('Trousers navy',lin('27324F')); LEATHER=mat('Bag leather',lin('8A5226'),.48); bump(LEATHER,160,.3,dist=.0012); bump(LEATHER,7,.25,dist=.004)
SHOE=mat('Shoe leather',lin('4A2A1A'),.32); bump(SHOE,120,.12,dist=.001); SOLE=mat('Sole',lin('1E1512'),.8); BRASS=mat('Brass',lin('D8A548'),.28,Metallic=1.0)
SHIRT=cloth('Shirt',lin('EDE7DA')); HAIR=mat('Hair',lin('3E2415'),.5,Sheen_Weight=.15); RED=cloth('Cap band',lin('7E2A2C')); SOCK=cloth('Sock',lin('B5873C')); PAPER=mat('Letter',lin('F6F0E2'),.8)
TRO=trousers(TROU); JAC=jacket(NAVY); SHI=shirt(SHIRT,.004); socks(SOCK); shoes(SHOE,SOLE); eyes_in(); scalp_tree()
moustache(HAIR); brows(HAIR); hair(HAIR)
# cap
cz=mid[2]+.545*HS; w=P[body_i]; w=w[np.abs(w[:,2]-cz)<.012]; rx=(w[:,0].max()-w[:,0].min())/2+.010; ry=(w[:,1].max()-w[:,1].min())/2+.012; cc=(0,(w[:,1].max()+w[:,1].min())/2,cz)
tilt=Matrix.Translation(cc)@Matrix.Rotation(math.radians(-7),4,'X')@Matrix.Translation(-Vector(cc)); fn=lambda p,t,r,z:tilt@(p+Vector((0,0,-.0*r)))
band=lathe('Cap band',[(1.0,-.004),(1.012,0),(1.02,.017),(1.012,.034),(.99,.038)],RED,cc,rx,ry,fn=fn,cap=False)
def crown(p,t,r,z): back=math.sin(t); p=p+Vector((0,.010*(z/.1),-.024*back*r*(z/.1))); return tilt@p
top=lathe('Cap crown',[(.985,.030),(1.03,.036),(1.13,.066),(1.17,.090),(1.12,.108),(.90,.116),(.55,.119),(.2,.120),(.05,.120)],NAVY,cc,rx,ry,fn=crown,sub=2)
v=[];f=[]; n=25; mrows=7
for i in range(n):
    t=math.radians(-90-68+136*i/(n-1)); e=max(0,math.cos((t+math.pi/2)*1.25))
    for k in range(mrows): u=k/(mrows-1); r=1.0+u*.62*e**.8; v.append(tilt@Vector((cc[0]+math.cos(t)*rx*r,cc[1]+math.sin(t)*ry*r,cc[2]+.004-.052*u*u*e-.012*u*e)))
for i in range(n-1):
    for k in range(mrows-1): a=i*mrows+k; f.append((a,a+1,a+mrows+1,a+mrows))
peak=mesh('Cap peak',v,f,SHOE_:=mat('Peak',lin('151B2E'),.18,Coat_Weight=.6),sub=2); q=peak.modifiers.new('T','SOLIDIFY'); q.thickness=.005; peak.modifiers.move(1,0)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.016,segments=24,ring_count=12); badge=bpy.context.object; badge.name='Cap badge'; badge.scale=(1,.35,1); badge.data.materials.append(BRASS); badge.location=tilt@Vector((0,cc[1]-ry*1.085,cc[2]+.058)); bpy.ops.object.shade_smooth()
bpy.context.view_layer.update()
for o in (band,top,peak,badge): hold(o,'cap')

# ---------- JAC trimmings, seated on the cloth by ray casts
bpy.context.view_layer.update()
jt=tree(JAC)
def onjacket(x,z): h=jt.ray_cast(Vector((x,-1,z)),Vector((0,1,0))); return h[0],h[1]
zt=J['neck_01'][2]-.035; zb=crotch+.012; line=[onjacket(.012,zt+(zb-zt)*i/30) for i in range(31)]
line=[(p,n) for p,n in line if p]; ribbon('Placket',[p+n*.004 for p,n in line],[n for p,n in line],.040,.004,NAVY,src=JAC)
for i in range(6):
    p,n=onjacket(.012,zt-.03+(zb+.05-zt)*i/5); 
    if p: skinto(disc('Button',p+n*.008,n,.0105,BRASS),JAC)
# torso-only surface so rays do not catch the sleeves
bm=bmesh.new(); bm.from_mesh(JAC.data); bmesh.ops.delete(bm,geom=[v for v in bm.verts if isarm(v.co)],context='VERTS'); torso=BVHTree.FromBMesh(bm); bm.free()
bc=Vector((0,J['spine_01'][1]-.02,waist-.02)); p,n=loop(torso,bc,Vector((1,0,0)),Vector((0,1,0)),56,.010); ribbon('Belt',p,n,.042,.006,LEATHER,True,JAC)
h=onjacket(0,bc.z); disc_=mesh('Buckle',[h[0]+Vector((x*.028,-.013-.004*(k),z*.024)) for k in (0,1) for x,z in ((-1,-1),(1,-1),(1,1),(-1,1))],[(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],BRASS,False); disc_.modifiers.new('b','BEVEL').width=.004; skinto(disc_,JAC)
shl=Vector((.075,J['clavicle_l'][1]+.0,J['neck_01'][2]-.02)); hipR=Vector((-.17,J['pelvis'][1]-.02,hipz-.03)); cen=(shl+hipR)/2; a1=(shl-hipR).normalized(); a2=Vector((0,1,0)); p,n=loop(torso,cen,a1,a2,72,.012); STRAP=(p,n)
ribbon('Bag strap',p,n,.034,.005,LEATHER,True,JAC)
# bag
bagc=Matrix.Translation((-.245,J['pelvis'][1]-.01,hipz-.085))@Matrix.Rotation(math.radians(90),4,'Z')@Matrix.Rotation(math.radians(-4),4,'X')
parts=[box('Bag',.30,.095,.22,LEATHER,.026)]
fl=box('Bag flap',.312,.115,.13,LEATHER,.022); fl.matrix_world=Matrix.Translation((0,.004,.056)); parts.append(fl)
for sx in (-.075,.075):
    q=box('Bag tab',.026,.012,.075,LEATHER,.004); q.matrix_world=Matrix.Translation((sx,.062,-.012)); parts.append(q); q=box('Bag buckle',.034,.012,.026,BRASS,.004); q.matrix_world=Matrix.Translation((sx,.066,-.022)); parts.append(q)
q=box('Letter in bag',.20,.006,.13,PAPER,.001); q.matrix_world=Matrix.Translation((.02,-.01,.115))@Matrix.Rotation(.12,4,'Y'); parts.append(q)
for q in parts: q.matrix_world=bagc@Matrix.Rotation(math.pi,4,'Z')@q.matrix_world; bpy.context.view_layer.update(); hold(q,'bag')
# collar: short stand with folded points
collar(NAVY,JAC); cuffs(NAVY,JAC)
done()
