"""Character tools. In story/character.py:
    import figure; figure.start(...)      # the bare person
    from figure import *                  # only AFTER start: P (points), J (joints), eyes, HS (eye line to crown)... exist now
then dress them: trousers(CLOTH), jacket(CLOTH), shoes(LEATHER,SOLE), eyes_in(), brows(HAIR), hair(HAIR)..., and finish with done().
The person stands at the origin facing -y, their left is +x, metres, feet at z 0."""
import bpy, bmesh, sys, os, importlib, math, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from common import mat, lin, save
EXP=['eye-left-opened-up','eye-right-opened-up','eye-left-closure','eye-right-closure','eyebrows-left-up','eyebrows-right-up','eyebrows-left-inner-up','eyebrows-right-inner-up',
     'eyebrows-left-down','eyebrows-right-down','eyebrows-left-extern-up','eyebrows-right-extern-up','mouth-open','mouth-depression','mouth-retraction','mouth-part-later','mouth-corner-puller','mouth-pursing','mouth-elevation']
import glob,os
ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def verts(g):
    i=gi[g]; return np.array([v.index for v in me.vertices if any(x.group==i for x in v.groups)])
# ---------- materials
def bump(m,scale,strength,kind='NOISE',dist=.002,coord='Object',detail=4):
    nt=m.node_tree; s=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); t=nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=detail
    bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=strength; bp.inputs['Distance'].default_value=dist
    nt.links.new(tc.outputs[coord],t.inputs['Vector']); nt.links.new(t.outputs[0],bp.inputs['Height'])
    if s.inputs['Normal'].links: nt.links.new(s.inputs['Normal'].links[0].from_socket,bp.inputs['Normal'])
    nt.links.new(bp.outputs[0],s.inputs['Normal']); return t
def cloth(name,col,rough=.85,weave=900,var=.18):
    m=mat(name,col,rough); nt=m.node_tree; s=nt.nodes['Principled BSDF']; s.inputs['Sheen Weight'].default_value=.25; s.inputs['Sheen Roughness'].default_value=.4
    tc=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=9; n.inputs['Detail'].default_value=6
    r=nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=1-var; r.inputs['To Max'].default_value=1+var
    h=nt.nodes.new('ShaderNodeHueSaturation'); h.inputs['Color'].default_value=(*col,1)
    nt.links.new(tc.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],h.inputs['Value']); nt.links.new(h.outputs[0],s.inputs['Base Color'])
    bump(m,weave,.35,dist=.0006,detail=1); bump(m,26,.25,dist=.004); return m
# ---------- the person
def start(seed=4,macro={},race={},targets={},push={},skin='DB9F7A',blush='C9583F',redness=1.0,stubble=0.0,scalp='4A2E1E'):
    """Builds the bare person: MPFB body, pushed proportions, skeleton, painted skin.
    macro   gender 0 woman..1 man, age .0 baby .19 child .5 25 years 1 old, muscle, weight, height, proportions (all 0..1)
    targets MPFB shape names -> strength (nose, ears, chin, cheeks...). Unknown names are printed as MISSING.
    push    how far past real proportions: eyes, nose, head, neck, legs, feet. 0 everywhere = a real person; the defaults are a storybook figure"""
    global body,rig,me,b_,H,T,keys,gi,EXPR,el,er,body_i,base,nose,top,neckz,hip,ank,P,eyes,J,JT,SKIN,e0,e1,mid,ey,nt_,sc,lipi,HS,hipz,knee,an,wrist,crotch,waist,bvh
    X=dict(eyes=.62,nose=.42,head=.62,neck=.030,legs=.13,feet=.28); X.update(push); random.seed(seed)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ad=[k for k in bpy.context.preferences.addons.keys() if 'mpfb' in k]
    if not ad: raise SystemExit('MPFB is not installed in this Blender profile: run "film.py setup"')
    b_=ad[0]; H=importlib.import_module(b_+'.services.humanservice').HumanService; T=importlib.import_module(b_+'.services.targetservice').TargetService
    mac=T.get_default_macro_info_dict(); mac.update(gender=1.0,age=.5,muscle=.5,weight=.5,height=.5,proportions=.6); mac.update(macro); mac['race']=race or {'asian':.34,'caucasian':.33,'african':.33}
    body=H.create_human(mask_helpers=False,macro_detail_dict=mac); body.name='Body'
    def tgt(name,v):
        p=T.target_full_path(name)
        if not p: print('MISSING',name); return
        T.load_target(body,p,weight=v,name=name)
    for n,v in targets.items(): tgt(n,v)
    T.bake_targets(body)
    root=os.path.dirname(importlib.import_module(b_).__file__).replace('\\','/')+'/data/targets/expression/units/caucasian/'
    for n in EXP:
        f=root+n+'.target.gz'
        if os.path.exists(f): T.load_target(body,f,weight=0.0,name=n)
        else: print('NOEXP',n)
    me=body.data
    keys=me.shape_keys.key_blocks if me.shape_keys else None
    print('KEYS',[k.name for k in keys] if keys else None)
    gi={g.name:g.index for g in body.vertex_groups}
    def coords(k):
        a=np.empty(len(me.vertices)*3,'f'); (k.data if k else me.vertices).foreach_get('co',a); return a.reshape(-1,3).astype(float)
    a0=coords(keys[0]); a1=coords(keys['mouth-corner-puller'])      # one-sided smiles, cut from the two-sided one with a soft edge
    for n,sg in (('smirk-left',1),('smirk-right',-1)): k=body.shape_key_add(name=n,from_mix=False); k.value=0; k.data.foreach_set('co',(a0+(a1-a0)/(1+np.exp(-sg*a0[:,:1]/.006))).ravel().astype('f'))
    base=coords(keys[0] if keys else None)
    el,er=[base[verts('helper-%s-eye'%s)].mean(0) for s in 'lr']
    body_i=verts('body'); bz=base[body_i]
    nose=bz[(np.abs(bz[:,0])<.01)&(bz[:,2]>el[2]-.07)&(bz[:,2]<el[2]-.01)]; nose=nose[nose[:,1].argmin()]
    top=bz[:,2].max(); neckz=el[2]-.145; hip=base[verts('joint-l-upper-leg')].mean(0)[2]; ank=base[verts('joint-l-ankle')].mean(0)
    print('MARKS eye',el,'nose',nose,'top',top,'neck',neckz,'hip',hip,'ankle',ank)
    def push(p):
        p=p.copy()
        for e in (el,er):                                   # larger eyes
            d=np.linalg.norm((p-e)*[1,.8,1.05],axis=1); w=np.exp(-(d/.031)**2)[:,None]; p=p+(p-e)*w*X['eyes']*np.array([.85,1,1.12])
        d=np.linalg.norm(p-(nose+[0,.012,0]),axis=1); w=np.exp(-(d/.026)**2)[:,None]; p=p+(p-(nose+[0,.03,-.004]))*w*X['nose']   # bigger nose
        z=p[:,2]; w=ss(z,neckz-.03,neckz+.05)[:,None]*(np.abs(p[:,0:1])<.16)
        c=np.array([0,-.03,neckz]); p=p+(p-c)*w*X['head']*np.array([1,.935,1.065])   # big head
        z=p[:,2]; nk=ss(z,neckz-.10,neckz+.0)[:,None]; p=p+nk*[0,0,X['neck']]     # longer neck
        leg=np.minimum(p[:,2],hip); p[:,2]+=(leg-0)*X['legs']                      # long legs, everything above lifts with them
        f=1-ss(base[:,2],ank[2]-.01,ank[2]+.10)                               # big feet
        for s in (1,-1):
            m=(np.sign(p[:,0])==s)*f; m=m[:,None]; a=np.array([ank[0]*s,ank[1],0]); p=p+(p-a)*m*X['feet']*np.array([1,1.0714285714,.4285714286])
        return p
    new=[push(coords(k)) for k in keys] if keys else [push(base)]
    if keys:
        for k,a in zip(keys,new): k.data.foreach_set('co',a.astype('f').ravel())
    me.vertices.foreach_set('co',new[0].astype('f').ravel()); me.update()
    P=new[0]; el,er=[P[verts('helper-%s-eye'%s)] for s in 'lr']
    eyes=[(e.mean(0),(e.max(0)-e.min(0)).max()/2) for e in (el,er)]
    rig=H.add_builtin_rig(body,'game_engine'); rig.name='Rig'
    print('BONES',[b.name for b in rig.data.bones])
    bpy.context.view_layer.objects.active=rig; bpy.ops.object.mode_set(mode='EDIT'); eb=rig.data.edit_bones; _h=P[body_i][:,2].max()-eyes[0][0][2]; _e=eyes[0][0]
    for n,par,h,t in (('eye_l','head',eyes[0][0],(0,-.06,0)),('eye_r','head',eyes[1][0],(0,-.06,0)),('brow_l','head',_e+[0,0,.035],(0,-.05,0)),('brow_r','head',eyes[1][0]+[0,0,.035],(0,-.05,0)),('moust','head',[0,_e[1]-.02,_e[2]-.075],(0,-.05,0)),('cap','head',[0,_e[1]+.10,_e[2]+.545*_h],(0,0,.08)),('hair','head',[0,_e[1]+.16,_e[2]+.02],(0,0,-.12)),('bag','pelvis',[-.21,rig.data.edit_bones['pelvis'].head.y,rig.data.edit_bones['thigh_l'].head.z+.10],(0,0,-.2))):
        x=eb.new(n); x.head=Vector(h); x.tail=Vector(h)+Vector(t); x.parent=eb[par]; x.use_deform=False
    bpy.ops.object.mode_set(mode='OBJECT')
    J={b.name:np.array(b.head_local) for b in rig.data.bones}; JT={b.name:np.array(b.tail_local) for b in rig.data.bones}

    SKIN=skin_=mat('Skin',lin(skin),.5,Subsurface_Weight=.22,Subsurface_Scale=.012); skin_.node_tree.nodes['Principled BSDF'].inputs['Subsurface Radius'].default_value=(1,.35,.18)
    nt=skin_.node_tree; at=nt.nodes.new('ShaderNodeAttribute'); at.attribute_name='tone'; nt.links.new(at.outputs['Color'],nt.nodes['Principled BSDF'].inputs['Base Color'])
    bump(skin_,420,.12,dist=.0006,coord='Object',detail=2); bump(skin_,60,.10,dist=.0012,coord='Object')
    # painted skin: red nose, cheeks, ears; stubble shade on the jaw
    e0,e1=eyes[0][0],eyes[1][0]; mid=(e0+e1)/2; ey=abs(e0[0]); fr=P[body_i]; band=fr[(np.abs(fr[:,0])<.02)&(np.abs(fr[:,2]-(mid[2]-.05))<.04)]; nt_=band[band[:,1].argmin()]
    sc=ey/.031
    def g(c,r): return np.exp(-((np.linalg.norm(P-np.array(c),axis=1))/r)**2)
    A=np.array(lin(skin)); R=np.array(lin(blush)); SB=np.array(lin('A98775'))
    red=.75*redness*g(nt_,.030*sc)+.5*g([ey*1.5,nt_[1]+.045*sc,nt_[2]],.03*sc)+.5*g([-ey*1.5,nt_[1]+.045*sc,nt_[2]],.03*sc); ears=np.zeros(len(P)); ears[verts('ears')]=.5; red=np.clip(red+ears,0,.8)[:,None]
    jaw=(np.exp(-((P[:,2]-(nt_[2]-.075*sc))/(.035*sc))**2)*(P[:,1]<mid[1]+.09*sc)*(P[:,2]>J['neck_01'][2]+.03))[:,None]*stubble
    col=A*(1-jaw)+SB*jaw; col=col*(1-red)+R*red
    sy=(P[body_i][P[body_i][:,2]>mid[2]][:,1].min()+P[body_i][P[body_i][:,2]>mid[2]][:,1].max())/2; sw=(ss(P[:,1],sy-.0,sy+.03)*ss(P[:,2],mid[2]-.075*sc,mid[2]-.045*sc)*(ears==0))[:,None]*.9; col=col*(1-sw)+np.array(lin(scalp))*sw
    lipi=verts('lips'); col[lipi]=col[lipi]*.55+np.array(lin('B4584A'))*.45
    ca=me.color_attributes.new('tone','FLOAT_COLOR','POINT'); ca.data.foreach_set('color',np.c_[col,np.ones(len(col))].astype('f').ravel())
    me.materials.clear(); me.materials.append(skin_)

    HS=P[body_i][:,2].max()-mid[2]   # eye line to crown
    hipz=J['thigh_l'][2]; knee=J['calf_l'][2]; an=J['foot_l']; wrist=J['hand_l']; crotch=hipz-.085; waist=J['spine_02'][2]-.01
# ---------- garments, cut from MPFB's clothing layer
def piece(name,group,keep,mats,off,solid=.003,sub=2,smooth=0,cuts=()):
    bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    for l in list(bm.verts.layers.shape): bm.verts.layers.shape.remove(l)
    s=set(verts(group).tolist()); kill=[v for v in bm.verts if v.index not in s or not keep(v.co)]; bmesh.ops.delete(bm,geom=kill,context='VERTS')
    bm.normal_update(); N=[v.normal.copy() for v in bm.verts]
    for v,n in zip(bm.verts,N): v.co=v.co+n*(off(v.co) if callable(off) else off)
    for _ in range(smooth): bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if not v.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    for co,no,sel in cuts:
        vs=[v for v in bm.verts if sel(v.co)]; S_=set(vs); es=[e for e in bm.edges if e.verts[0] in S_ and e.verts[1] in S_]; fs=[f_ for f_ in bm.faces if all(v in S_ for v in f_.verts)]
        bmesh.ops.bisect_plane(bm,geom=vs+es+fs,plane_co=co,plane_no=no,clear_outer=True)
    m=bpy.data.meshes.new(name); bm.to_mesh(m); bm.free(); o=bpy.data.objects.new(name,m); bpy.context.collection.objects.link(o)
    if m.shape_keys: o.shape_key_clear()
    for g_ in body.vertex_groups: o.vertex_groups.new(name=g_.name)
    m.materials.clear()
    for x in mats: m.materials.append(x)
    m.polygons.foreach_set('use_smooth',[True]*len(m.polygons)); m.polygons.foreach_set('material_index',[0]*len(m.polygons))
    finish(o,solid,sub); return o
def finish(o,solid=.003,sub=2):
    a=o.modifiers.new('Rig','ARMATURE'); a.object=rig; a.use_deform_preserve_volume=True
    if solid: s=o.modifiers.new('Thick','SOLIDIFY'); s.thickness=solid; s.offset=1; s.use_rim=True
    if sub: q=o.modifiers.new('Sub','SUBSURF'); q.levels=1; q.render_levels=sub
    o.parent=rig
def armd(c): # 0..1 along forearm to the wrist
    s='l' if c.x>0 else 'r'; a=J['lowerarm_'+s]; w=J['hand_'+s]; d=w-a; return float(np.dot(np.array(c)-a,d)/np.dot(d,d))
def isarm(c):
    x=abs(c.x); u,h=J['upperarm_l'],J['hand_l']
    return x>u[0]+.02 and c.z>u[2]+(h[2]-u[2])*(x-u[0])/(h[0]-u[0])-.14
def trousers(m=None,name='Trousers'): return piece(name,'helper-tights',lambda c: c.z<waist+.05 and c.z>an[2]-.02 and not isarm(c),[m],lambda c:.010+.016*float(ss(np.array(knee+.25-c.z),0,.45)),smooth=2,cuts=[((0,0,an[2]+.045),(0,0,-1),lambda c:True)])
def jacket(m=None,name='Jacket'): return piece(name,'helper-tights',lambda c: (c.z>crotch-.06 and not isarm(c) and c.z<J['neck_01'][2]+.012) or (isarm(c) and armd(c)<1.02),[m],
   lambda c:(.014+.010*float(ss(np.array(waist-c.z),-.02,.16))+.004*float(ss(np.array(armd(c)),.2,.9)) if isarm(c) else .015+.022*float(ss(np.array(waist-c.z),-.02,.20))),solid=.005,smooth=2,cuts=[((0,0,crotch+.004),(0,0,-1),lambda c:not isarm(c))]+[(tuple(J['lowerarm_'+x]+(J['hand_'+x]-J['lowerarm_'+x])*.93),tuple((J['hand_'+x]-J['lowerarm_'+x])/np.linalg.norm(J['hand_'+x]-J['lowerarm_'+x])),(lambda q:lambda c:isarm(c) and c.x*q>0)(1 if x=='l' else -1)) for x in 'lr'])
def shirt(m=None,low=.06): return piece('Shirt','helper-tights',lambda c: c.z>J['neck_01'][2]-low and abs(c.x)<.12 ,[m],.002,solid=.002)
def socks(m=None): return piece('Socks','helper-tights',lambda c: c.z<an[2]+.16,[m],lambda c:.004-.024*float(ss(np.array(an[2]+.02-c.z),0,.05)),solid=.002)
def skirt(m=None,name='Skirt',low=None):
    """knee-length or longer skirt from MPFB's skirt layer. low: hem height in metres"""
    low=knee-.10 if low is None else low; return piece(name,'helper-skirt',lambda c:c.z<waist+.05,[m],lambda c:.012,smooth=2,cuts=[((0,0,low),(0,0,-1),lambda c:True)])
def coat(m=None,name='Jacket',low=None):
    """long coat: the skirt layer hanging from the waist, worn under jacket() with a belt() over the seam"""
    low=knee if low is None else low; return piece(name+' skirt','helper-skirt',lambda c:c.z<waist+.06,[m],lambda c:.022,smooth=2,cuts=[((0,0,low),(0,0,-1),lambda c:True)])
def shoe(s,SHOE,SOLE,laces=True):
    bm=bmesh.new(); bm.from_mesh(me)
    for l in list(bm.verts.layers.shape): bm.verts.layers.shape.remove(l)
    keep=set(body_i.tolist()); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in keep or v.co.x*s<=0 or v.co.z>an[2]+.09 or abs(v.co.x)>.45],context='VERTS'); bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
    bm.normal_update()
    for v,n in [(v,v.normal.copy()) for v in bm.verts]: v.co+=n*.010
    m=bpy.data.meshes.new('Shoe'); bm.to_mesh(m); bm.free(); o=bpy.data.objects.new('Shoe.'+('L' if s>0 else 'R'),m); bpy.context.collection.objects.link(o)
    r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=.007; q=o.modifiers.new('s','SMOOTH'); q.factor=.6; q.iterations=26
    dg=bpy.context.evaluated_depsgraph_get(); m2=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=m2
    bm=bmesh.new(); bm.from_mesh(m2); bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),plane_co=(0,an[1],an[2]+.034),plane_no=Vector((0,.10,1)).normalized(),clear_outer=True); bm.to_mesh(m2); bm.free(); q=o.modifiers.new('T','SOLIDIFY'); q.thickness=.005; q.offset=1
    for v in m2.vertices: v.co.z=max(v.co.z,.014)
    # sole slab from the outline
    pts=[Vector((v.co.x,v.co.y)) for v in m2.vertices if v.co.z<.045]; from mathutils.geometry import convex_hull_2d
    h=[pts[i] for i in convex_hull_2d(pts)]; c=sum(h,Vector((0,0)))/len(h); ring=[]
    for k in range(48):
        t=k/48*math.tau; d=Vector((math.cos(t),math.sin(t))); ring.append(c+d*(max(p.dot(d) for p in [q-c for q in h])*.0+max(((q-c).length*max(0,(q-c).normalized().dot(d))**40) for q in h)+.006))
    ring=[(ring[k-1]+ring[k]*2+ring[(k+1)%48])/4 for k in range(48)]
    bm=bmesh.new(); lo=[bm.verts.new((p.x,p.y,0)) for p in ring]; hi=[bm.verts.new((p.x,p.y,.024)) for p in ring]; bm.faces.new(lo[::-1]); bm.faces.new(hi)
    for k in range(48): bm.faces.new((lo[k],lo[(k+1)%48],hi[(k+1)%48],hi[k]))
    sm=bpy.data.meshes.new('Sole'); bm.to_mesh(sm); bm.free(); so=bpy.data.objects.new('Sole.'+('L' if s>0 else 'R'),sm); bpy.context.collection.objects.link(so); bv=so.modifiers.new('b','BEVEL'); bv.width=.004; bv.segments=2
    sm.materials.append(SOLE); m2.materials.clear(); m2.materials.append(SHOE)
    side='l' if s>0 else 'r'; ball=J['ball_'+side]; bt=BVHTree.FromPolygons([v.co for v in m2.vertices],[tuple(p.vertices) for p in m2.polygons]); ax=Vector(ball-an_(side)); ax.z=0; ax.normalize(); sd=Vector((-ax.y,ax.x,0)); lv=[];lf=[]
    for i in range(4 if laces else 0):
        c0=Vector((*an_(side)[:2],0))+ax*(.062+.026*i); P1=[bt.ray_cast(Vector((c0.x,c0.y,.5))+sd*(.030*(k/4-1)),Vector((0,0,-1)))[0] for k in range(9)]
        if any(p is None for p in P1): continue
        b0=len(lv)
        for k,p in enumerate(P1): lv+=[p+Vector((0,0,.0045))+ax*(.004*q+.006*((k/4-1)*(1 if i%2 else -1))) for q in (-1,1)]
        lf+=[(b0+2*k,b0+2*k+1,b0+2*k+3,b0+2*k+2) for k in range(8)]
    lm=bpy.data.meshes.new('Laces'); lm.from_pydata(lv,[],lf); lo_=bpy.data.objects.new('Laces.'+side,lm); bpy.context.collection.objects.link(lo_); lm.materials.append(SOLE); q=lo_.modifiers.new('T','SOLIDIFY'); q.thickness=.004
    for x in (o,so,lo_):
        x.data.polygons.foreach_set('use_smooth',[True]*len(x.data.polygons)); gf=x.vertex_groups.new(name='foot_'+side); gb=x.vertex_groups.new(name='ball_'+side)
        for v in x.data.vertices:
            w=float(ss(np.array(ball[1]-v.co.y),-.02,.03)); gf.add([v.index],1-w,'REPLACE'); gb.add([v.index],w,'REPLACE')
        a=x.modifiers.new('Rig','ARMATURE'); a.object=rig; x.parent=rig
    return o
an_=lambda q:J['foot_'+q]
def shoes(leather,sole,laces=True): return shoe(1,leather,sole,laces),shoe(-1,leather,sole,laces)
# ---------- rigid parts, held by a bone
def hold(o,bone):
    o.parent=rig; o.parent_type='BONE'; o.parent_bone=bone; bpy.context.view_layer.update(); bb=rig.data.bones[bone]
    o.matrix_parent_inverse=(rig.matrix_world@bb.matrix_local@Matrix.Translation((0,bb.length,0))).inverted()
def mesh(name,v,f,m,smooth=True,sub=0):
    d=bpy.data.meshes.new(name); d.from_pydata(v,[],f); d.update(); d.materials.append(m); d.polygons.foreach_set('use_smooth',[smooth]*len(d.polygons)); o=bpy.data.objects.new(name,d); bpy.context.collection.objects.link(o)
    if sub: q=o.modifiers.new('Sub','SUBSURF'); q.levels=1; q.render_levels=sub
    return o
def lathe(name,prof,m,cx,rx,ry,n=48,fn=None,sub=1,cap=True):
    v=[];f=[]
    for r,z in prof:
        for k in range(n):
            t=k/n*math.tau; p=Vector((cx[0]+math.cos(t)*rx*r,cx[1]+math.sin(t)*ry*r,cx[2]+z)); v.append(fn(p,t,r,z) if fn else p)
    for i in range(len(prof)-1):
        for k in range(n): a=i*n+k; b_=i*n+(k+1)%n; f.append((a,b_,b_+n,a+n))
    if cap: f.append(tuple((len(prof)-1)*n+k for k in range(n)))
    return mesh(name,v,f,m,sub=sub)
# ---------- eyes and hair
def eyes_in(iris=(.20,.10,.04),size=1.0):
    white=mat('Eye',(.86,.84,.8),.08,Coat_Weight=1.0,Coat_Roughness=.02); nt=white.node_tree; s=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); sep=nt.nodes.new('ShaderNodeSeparateXYZ'); ramp=nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Object'],sep.inputs[0]); mth=nt.nodes.new('ShaderNodeMath'); mth.operation='MULTIPLY'; mth.inputs[1].default_value=-1; nt.links.new(sep.outputs['Y'],mth.inputs[0]); nt.links.new(mth.outputs[0],ramp.inputs[0]); nt.links.new(ramp.outputs[0],s.inputs['Base Color'])
    el_=ramp.color_ramp; el_.elements[0].position=.0; el_.elements[0].color=(.83,.80,.76,1); el_.elements[1].position=.985; el_.elements[1].color=(.004,.003,.003,1)
    for p,c in ((.885,(.83,.80,.76,1)),(.895,(.03,.015,.008,1)),(.93,(*[v*.75 for v in iris],1)),(.978,(*iris,1))): x=el_.elements.new(p); x.color=c
    for (c,r),n in zip(eyes,('L','R')):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,radius=1); o=bpy.context.object; o.name='Eye.'+n; o.data.materials.append(white); bpy.ops.object.shade_smooth(); o.scale=[r*size]*3; o.location=c; bpy.context.view_layer.update(); hold(o,'eye_'+n.lower())
def scalp_tree():
    global bvh
    bvh=BVHTree.FromPolygons([Vector(p) for p in P],[tuple(p.vertices) for p in me.polygons if all(i in set() or True for i in p.vertices) and p.vertices[0] in set(body_i.tolist())])
def surf(x,z,y0=-1): h=bvh.ray_cast(Vector((x,y0,z)),Vector((0,1,0))); return h[0],h[1]
def strands(name,curves,m,bone='head',r0=.0022):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; c.bevel_depth=1; c.bevel_resolution=1; c.resolution_u=3
    for pts,r in curves:
        s=c.splines.new('NURBS'); s.points.add(len(pts)-1); s.use_endpoint_u=True; s.order_u=3
        for i,(q,p) in enumerate(zip(s.points,pts)): t=i/(len(pts)-1); q.co=(*p,1); q.radius=r*r0*(1-.85*t**2)*(.55+.45*min(1,t*4))
    c.materials.append(m); o=bpy.data.objects.new(name,c); bpy.context.collection.objects.link(o); hold(o,bone); return o
def moustache(m,n=420):
    lipz=P[lipi][:,2].max(); mz=(nt_[2]-.012*sc+lipz)/2; M=[]
    for i in range(n):
        s=random.choice((-1,1)); u=random.random()**.9; row=random.random()
        x0=s*(.002+u*.030*sc); z0=mz+.010*sc*(1-u*.55)*(1-row*1.1)+.002*sc; h=surf(x0,z0)
        if h[0] is None: continue
        p=h[0]+h[1]*.001; L=(.022+.026*u)*sc*random.uniform(.85,1.15); d=Vector((s*(.55+.75*u),-.10,-.95+.70*u)).normalized(); pts=[p]
        for k in range(1,5): t=k/4; q=p+d*L*t+Vector((s*.006*t*t,-.012*(1-row*.4)*math.sin(t*2.4)*sc*.9,.010*u*t*t*sc)); pts.append(q)
        M.append((pts,random.uniform(.8,1.35)))
    strands('Moustache',M,m,'moust',r0=.0019)
def brows(m,n=260,thick=1.0):
    B=[]
    for i in range(n):
        s=random.choice((-1,1)); u=random.random(); x0=s*(ey*.42+u*ey*1.25); z0=mid[2]+(.031+.010*math.sin(u*2.6))*sc+random.uniform(-.0035,.0035)*sc; h=surf(x0,z0)
        if h[0] is None: continue
        p=h[0]+h[1]*.0005; d=Vector((s*.9,-.12,.42-.75*u)).normalized(); L=.012*sc; B.append(([p,p+d*L*.5+h[1]*.0035,p+d*L+h[1]*.002],random.uniform(.8,1.2)))
    strands('Brow.L',[b for b in B if b[0][0].x>0],m,'brow_l',r0=.0016*thick); strands('Brow.R',[b for b in B if b[0][0].x<=0],m,'brow_r',r0=.0016*thick)
def hair(m,n=6500,top=.62,length=(.016,.026)):
    """short hair at the sides and back up to top (0 = eye line, 1 = crown). For longer hair use combed_hair()"""
    hc=np.array([0,(P[body_i][P[body_i][:,2]>mid[2]][:,1].min()+P[body_i][P[body_i][:,2]>mid[2]][:,1].max())/2,mid[2]]); S=[]
    earkd=KDTree(len(P))
    for i in verts('ears'): earkd.insert(Vector(P[i]),int(i))
    earkd.balance()
    for i in range(n):
        t=random.uniform(-.42,math.pi+.42); z=mid[2]+random.uniform(-.42,top)*HS; d=Vector((math.cos(t),math.sin(t),0)); h=bvh.ray_cast(Vector((0,hc[1],z))+d*.5,-d)
        if h[0] is None: continue
        if h[0].y<hc[1]-.012*sc and z<mid[2]+.2*HS: continue
        if h[0].y<hc[1]+.02*sc and z<mid[2]-.34*HS: continue
        if earkd.find(h[0])[2]<(.008 if z>mid[2] else .016): continue
        if h[0].y<hc[1]+.012*sc and z<mid[2]+.02*HS: continue
        p=h[0]; dd=Vector((0,.25,-1)).normalized(); L=random.uniform(*length); S.append(([p,p+h[1]*.004+dd*L*.5,p+h[1]*.0025+dd*L],1))
    strands('Hair',S,m,r0=.0016)
def combed_hair(m,gather=(0,.115,.02),n=5200,lift=.006,parting=.0,bone='head'):
    """a full head of hair combed back over the skull to one point (bun, ponytail, plait). gather: from the middle of the eyes, metres (right, back, up) before the head was enlarged"""
    G=Vector(mid)+Vector(gather)*sc*1.25; sv=set(verts('scalp').tolist()); tris=[]; me.calc_loop_triangles()
    for t in me.loop_triangles:
        if all(i in sv for i in t.vertices): tris.append([Vector(P[i]) for i in t.vertices])
    ar=[((b-a).cross(c-a)).length for a,b,c in tris]; skull=Vector((0,(P[list(sv)][:,1].min()+P[list(sv)][:,1].max())/2,mid[2]+.25*HS)); S=[]
    for a,b,c in random.choices(tris,ar,k=n):
        u,v=random.random(),random.random(); u,v=(1-u,1-v) if u+v>1 else (u,v); p=a+(b-a)*u+(c-a)*v; pts=[]; hgt=random.uniform(.3,1)*lift*sc
        for k in range(7):
            f=k/6; q=p.lerp(G,f); d=(q-skull).normalized(); h=bvh.ray_cast(skull+d*.6,-d); s_=h[0]+h[1]*(hgt*min(1,f*5)+.0008) if h[0] is not None else q; pts.append(s_)
        S.append((pts,random.uniform(.9,1.5)))
    strands('Hair combed',S,m,bone,r0=.0021); return G
def bun(m,at,size=.045,n=900):
    """wound strands round a ball at the point combed_hair() returned"""
    r=size*sc; c=Vector(at)+(Vector(at)-Vector(mid)).normalized()*r*.55; S=[]
    for _ in range(n):
        ax=Vector((random.gauss(0,.35),random.gauss(1,.2),random.gauss(.2,.35))).normalized(); u=ax.orthogonal().normalized(); v=ax.cross(u); a=random.uniform(0,6.28); h=random.uniform(-.85,.85); w=math.sqrt(1-h*h); rr=r*random.uniform(.93,1.04)
        S.append(([c+(ax*h*.8+(u*math.cos(a+k*.32)+v*math.sin(a+k*.32))*w)*rr for k in range(7)],random.uniform(1,1.7)))
    strands('Bun',S,m,'head',r0=.0021); bpy.ops.mesh.primitive_uv_sphere_add(radius=r*.93,location=c); o=bpy.context.object; o.name='Bun core'; o.data.materials.append(m); bpy.context.view_layer.update(); hold(o,'head')
# ---------- trimmings that sit on a garment and bend with it
def tree(o): return BVHTree.FromObject(o,bpy.context.evaluated_depsgraph_get())
def skinto(o,src):  # copy nearest weights so trim bends with the cloth
    kd=KDTree(len(src.data.vertices)); [kd.insert(v.co,v.index) for v in src.data.vertices]; kd.balance()
    for g_ in src.vertex_groups:
        if g_.name not in o.vertex_groups: o.vertex_groups.new(name=g_.name)
    for v in o.data.vertices:
        _,i,_=kd.find(v.co)
        for g_ in src.data.vertices[i].groups:
            if g_.weight>0: o.vertex_groups[g_.group].add([v.index],g_.weight,'REPLACE')
    a=o.modifiers.new('Rig','ARMATURE'); a.object=rig; a.use_deform_preserve_volume=True; o.modifiers.move(len(o.modifiers)-1,0); o.parent=rig
def ribbon(name,pts,nrm,width,thick,m,closed=False,src=None,sub=1):
    v=[];f=[];n=len(pts)
    for i in range(n):
        a=pts[(i+1)%n if closed else min(i+1,n-1)]-pts[(i-1) if (closed or i) else 0]; side=a.cross(nrm[i]).normalized()
        for k in (-1,-.5,0,.5,1): v.append(pts[i]+side*width/2*k)
    for i in range(n if closed else n-1):
        j=(i+1)%n
        for k in range(4): f.append((i*5+k,i*5+k+1,j*5+k+1,j*5+k))
    o=mesh(name,v,f,m,sub=sub); q=o.modifiers.new('T','SOLIDIFY'); q.thickness=thick; q.offset=0; o.modifiers.move(len(o.modifiers)-1,0)
    if src: skinto(o,src)
    return o
def disc(name,p,n,r,m,flat=.4):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,segments=20,ring_count=10); o=bpy.context.object; o.name=name; o.data.materials.append(m); bpy.ops.object.shade_smooth()
    o.data.transform(Matrix.Translation(p)@n.to_track_quat('Z','Y').to_matrix().to_4x4()@Matrix.Diagonal((1,1,flat,1))); return o
def loop(tr,o0,ax1,ax2,n,off): # belt / strap: outward rays inside a plane
    P_=[];N_=[]
    for k in range(n):
        t=k/n*math.tau; d=(ax1*math.cos(t)+ax2*math.sin(t)).normalized(); h=tr.ray_cast(o0+d*.6,-d)
        if h[0] is not None: P_.append(h[0]+h[1]*off); N_.append(d)
    for _ in range(3): P_=[(P_[i-1]+P_[i]*2+P_[(i+1)%len(P_)])/4 for i in range(len(P_))]
    return P_,N_
def box(name,sx,sy,sz,m,bev,sub=2):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); d=bpy.data.meshes.new(name); bm.to_mesh(d); bm.free(); d.transform(Matrix.Diagonal((sx,sy,sz,1))); d.materials.append(m); o=bpy.data.objects.new(name,d); bpy.context.collection.objects.link(o)
    q=o.modifiers.new('b','BEVEL'); q.width=bev; q.segments=4; d.polygons.foreach_set('use_smooth',[True]*6); return o
def torso_only(o):
    """the garment without its sleeves, so rays for a belt do not catch them"""
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[v for v in bm.verts if isarm(v.co)],context='VERTS'); t=BVHTree.FromBMesh(bm); bm.free(); return t
def belt(m,on,z=None,width=.042,off=.010):
    p,n=loop(torso_only(on),Vector((0,J['spine_01'][1]-.02,waist-.02 if z is None else z)),Vector((1,0,0)),Vector((0,1,0)),56,off); return ribbon('Belt',p,n,width,.006,m,True,on)
def collar(m,on):
    """short stand with folded points. Hides the join between shirt, neck and jacket"""
    nz=J['neck_01'][2]+.004; 
    v=[];f=[];n=40
    wv=P[verts('helper-tights')]; wv=wv[(wv[:,2]>nz-.012)&(np.abs(wv[:,0])<.1)]; nrx=(wv[:,0].max()-wv[:,0].min())/2; nry=(wv[:,1].max()-wv[:,1].min())/2; ncy=(wv[:,1].max()+wv[:,1].min())/2
    for i in range(n+1):
        t=math.radians(-90+9)+math.radians(342)*i/n; c_,s_=math.cos(t),math.sin(t); fr_=max(0,-s_)**3; back=(s_+1)/2
        for r,z in ((1.02,-.012),(.98,.026+.012*back),(1.03,.034+.012*back),(1.16,.018+.006*back),(1.30,-.012-.030*fr_)): v.append((c_*nrx*r,ncy+s_*nry*r-.012*fr_*(r-1)*3,nz+z-.022*fr_*1.0))
    for i in range(n):
        for k in range(4): a=i*5+k; f.append((a,a+1,a+6,a+5))
    col_=mesh('Collar',v,f,m,sub=2); q=col_.modifiers.new('T','SOLIDIFY'); q.thickness=.004; col_.modifiers.move(1,0); skinto(col_,on); return col_
def cuffs(m,on):
    bm=bmesh.new(); bm.from_mesh(on.data); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not isarm(v.co)],context='VERTS'); sleeves=BVHTree.FromBMesh(bm); bm.free()      # or the rays catch the hip
    for s in 'lr':
        a,w=J['lowerarm_'+s],J['hand_'+s]; d=Vector(w-a).normalized(); c=Vector(a)+Vector(w-a)*.88; u=d.orthogonal().normalized(); k=d.cross(u); P_,N_=loop(sleeves,c,u,k,28,.006)
        if len(P_)>20: ribbon('Cuff.'+s,P_,N_,.045,.004,m,True,on)
def buttons(m,on,z0,z1,n=5,x=.012,r=.0105):
    t=tree(on)
    for i in range(n):
        h=t.ray_cast(Vector((x,-1,z0+(z1-z0)*i/max(1,n-1))),Vector((0,1,0)))
        if h[0] is not None: skinto(disc('Button',h[0]+h[1]*.005,h[1],r,m),on)
def long_coat(m,low,leather,name='Jacket'):
    """one line from shoulder to calf: body cut at the waist, skirt under it, wide belt over the join. low: hem height. Returns (body, skirt).
    Movement: cloth.garment() for the body, cloth.long_skirt() for '<name> skirt', cloth.ride() for strips and buttons below the belt"""
    sk=coat(m,name,low); wcut=waist-.012
    c=piece(name,'helper-tights',lambda c:(c.z>waist-.10 and not isarm(c) and c.z<J['neck_01'][2]+.012) or (isarm(c) and armd(c)<1.02),[m],lambda c:.022 if isarm(c) else .034-.016*float(ss(np.array(waist+.12-c.z),0,.12)),solid=.006,smooth=5,cuts=[((0,0,wcut),(0,0,-1),lambda c:not isarm(c))]+
      [(tuple(J['lowerarm_'+x]+(J['hand_'+x]-J['lowerarm_'+x])*.93),tuple((J['hand_'+x]-J['lowerarm_'+x])/np.linalg.norm(J['hand_'+x]-J['lowerarm_'+x])),(lambda q:lambda c:isarm(c) and c.x*q>0)(1 if x=='l' else -1)) for x in 'lr'])
    bpy.context.view_layer.update(); belt(leather,c,z=waist+.012,width=.066,off=.014); return c,sk
def front_strip(m,o,z0,z1,name='Placket'):
    """the doubled strip that buttons sit on, down the middle of the front"""
    t=tree(o); L=[t.ray_cast(Vector((.014,-1,z0+(z1-z0)*i/30)),Vector((0,1,0))) for i in range(31)]; L=[h for h in L if h[0] is not None]; ribbon(name,[h[0]+h[1]*.004 for h in L],[h[1] for h in L],.055,.005,m,src=o)
def scarf(m,on):
    """two fat loops round the neck and a tail down the front of the garment `on`. Name 'Scarf tail' in its cloth pins"""
    nz=J['neck_01'][2]; nv=P[body_i]; nv=nv[(np.abs(nv[:,2]-(nz+.03))<.02)&(np.abs(nv[:,0])<.12)]; ncy=(nv[:,1].min()+nv[:,1].max())/2; nr=(nv[:,0].max()-nv[:,0].min())/2
    def wrap(name,z,r,fat,tilt,ph):
        v=[];f=[];n=56;k=14
        for i in range(n):
            t=i/n*math.tau; rr=r+.006*math.sin(3*t+ph); c0=Vector((math.sin(t)*rr*1.12,ncy-.008-math.cos(t)*rr*1.05,z-tilt*math.cos(t)+.006*math.sin(2*t+ph))); o=Vector((math.sin(t),-math.cos(t),0))
            for j in range(k): a=j/k*math.tau; w=fat*(1+.10*math.sin(3*a+2*t+ph)+.07*math.sin(5*t+ph)); v.append(c0+o*math.cos(a)*w*.75+Vector((0,0,math.sin(a)*w)))
        for i in range(n):
            for j in range(k): f.append((i*k+j,((i+1)%n)*k+j,((i+1)%n)*k+(j+1)%k,i*k+(j+1)%k))
        o=mesh(name,v,f,m,sub=1); hold(o,'neck_01'); return o
    wrap('Scarf 1',nz+.014,nr+.044,.038,-.002,0); wrap('Scarf 2',nz+.052,nr+.026,.028,.012,2)
    t=tree(on); L=[t.ray_cast(Vector((.085+.012*math.sin(i*.35),-1,nz-.026*i)),Vector((0,1,0))) for i in range(14)]; L=[h for h in L if h[0] is not None]
    ribbon('Scarf tail',[h[0]+h[1]*.016 for h in L],[h[1] for h in L],.085,.016,m,src=on)
def tube(name,pts,r,m,closed=True):
    q=bpy.data.curves.new(name,'CURVE'); q.dimensions='3D'; q.bevel_depth=r; s_=q.splines.new('POLY'); s_.points.add(len(pts)-1); s_.use_cyclic_u=closed
    for a_,b_ in zip(s_.points,pts): a_.co=(*b_,1)
    q.materials.append(m); o=bpy.data.objects.new(name,q); bpy.context.collection.objects.link(o); return o
def bob(m,n=6500,hemz=-.062,part=.045):
    """short straight cut from a side parting. hemz: where it ends, below the middle of the eyes (metres). Set scalp='...' in start() to the hair colour, or skin shows in the parting"""
    sv=list(set(verts('scalp').tolist())); S=[]; Q=P[sv]; cy=(Q[:,1].min()+Q[:,1].max())/2; C=Vector((0,cy,mid[2]+.30*HS)); me.calc_loop_triangles(); ss_=set(sv)
    tris=[[Vector(P[i]) for i in t.vertices] for t in me.loop_triangles if all(i in ss_ for i in t.vertices)]; ar=[((b-a).cross(c_-a)).length for a,b,c_ in tris]; wide=abs(Q[:,0]).max()
    for a,b,c_ in random.choices(tris,ar,k=n):
        u,v=random.random(),random.random(); u,v=(1-u,1-v) if u+v>1 else (u,v); p=a+(b-a)*u+(c_-a)*v; d=(p-C).normalized(); th=math.atan2(d.x,-d.y)      # 0 = front, + = her left
        side=1 if p.x>part*sc else -1; f_=abs(th); goal=side*max(math.radians(62),f_) if f_<math.radians(100) else th
        if f_>math.radians(100) and side*th<0: goal=th
        el0=math.asin(max(-1,min(1,d.z))); hz=mid[2]+hemz*sc+random.uniform(-.006,.006)*sc; L=random.uniform(.35,1)*.012*sc; pts=[]; rmax=0; K_=9
        for k in range(K_):
            f=k/(K_-1); t_=th+(goal-th)*min(1,f*1.5)**.8; z=p.z+(hz-p.z)*f; 
            # arc over the skull first, then straight down
            e=el0+(math.radians(-38)-el0)*f; dd=Vector((math.sin(t_)*math.cos(e),-math.cos(t_)*math.cos(e),math.sin(e))); h=bvh.ray_cast(C+dd*.6,-dd)
            q=h[0]+h[1]*(L*min(1,f*4)+.001) if h[0] is not None else C+dd*.1
            r=math.hypot(q.x,q.y-cy); 
            if q.z<mid[2]+.35*HS: r=max(r,rmax*(1.0 if f<.8 else .97)); q=Vector((math.sin(t_)*r,cy-math.cos(t_)*r,q.z))
            rmax=max(rmax,r); pts.append(q)
        zz=pts[-1].z; k0=next((i for i,q in enumerate(pts) if q.z<mid[2]+.1*HS),K_-1); a0=pts[k0-1]
        for i in range(k0,K_): g=(i-k0+1)/(K_-k0); pts[i].z=a0.z+(hz-a0.z)*g
        S.append((pts,random.uniform(1.1,1.8)))
    strands('Hair bob',S,m,'head',r0=.0021)
def done(name='character',hands=True):
    """hide the skin that clothes cover (so it cannot poke through) and save build/character.blend"""
    vg=body.vertex_groups.new(name='show'); hand=lambda c: abs(c[0])>abs(J['upperarm_l'][0]) and c[2]>hipz-.3 and armd(Vector(c))>.80
    sh=[int(i) for i in body_i if P[i][2]>J['neck_01'][2]-.03 and abs(P[i][0])<.25 or hand(P[i])]; vg.add(sh,1,'REPLACE')
    for m in list(body.modifiers):
        if m.type=='MASK': body.modifiers.remove(m)
    mk=body.modifiers.new('Show','MASK'); mk.vertex_group='show'; q=body.modifiers.new('Sub','SUBSURF'); q.levels=1; q.render_levels=2
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    bpy.context.scene['marks']={'eye':list(map(float,mid)),'nose':list(map(float,nt_)),'hip':float(hipz)}
    bpy.data.orphans_purge(do_recursive=True); rig['height']=float(P[body_i][:,2].max()); print('HEIGHT',round(rig['height'],3),'m before scaling. Set HEIGHT in story/perform.py to the size you want'); save(name)
