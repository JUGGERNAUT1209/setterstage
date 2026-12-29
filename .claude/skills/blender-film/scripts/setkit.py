"""Set tools: real thickness, real gaps, uneven edges, scanned surfaces. Metres, z up. Nothing here is a flat card unless it is far away.
Sets are saved by story/set.py with save('set'). Keep the acting area clear and remember which way the camera looks."""
import bpy, bmesh, math, random, os
import numpy as np
from mathutils import Vector, Matrix, noise
from common import D, lin, mat, link, save
PH=D+'downloads/polyhaven/'
def new_scene(seed=7): random.seed(seed); bpy.ops.wm.read_factory_settings(use_empty=True)
def append(asset,kind,names):
    f=[x for x in os.listdir(PH+asset) if x.endswith('.blend')][0]
    with bpy.data.libraries.load(PH+asset+'/'+f,link=False) as (a,b): setattr(b,kind,[n for n in getattr(a,kind) if n in names])
    return getattr(b,kind)
def pbr(asset,name,tint=None,amt=0,scale=1.0,disp=False,val=1,sat=1):
    """copy of a Poly Haven material: box mapped in metres, optional tint"""
    m=append(asset,'materials',[asset])[0]; m.name=name; nt=m.node_tree; s=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]; uv=nt.nodes.new('ShaderNodeUVMap'); uv.uv_map='UVMap'; mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(scale,)*3; nt.links.new(uv.outputs[0],mp.inputs[0])
    for n in nt.nodes:
        if n.type=='TEX_IMAGE': nt.links.new(mp.outputs[0],n.inputs[0])
    l=s.inputs['Base Color'].links[0].from_socket; h=nt.nodes.new('ShaderNodeHueSaturation'); h.inputs['Value'].default_value=val; h.inputs['Saturation'].default_value=sat; nt.links.new(l,h.inputs['Color']); out=h.outputs[0]
    if tint:
        x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.inputs['Factor'].default_value=amt; nt.links.new(out,x.inputs[6]); x.inputs[7].default_value=(*tint,1); out=x.outputs[2]
    nt.links.new(out,s.inputs['Base Color'])
    if not disp:
        o=[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0]
        for k in list(o.inputs['Displacement'].links): nt.links.remove(k)
    return m
# old plaster: streaks and damp near the ground
def weather(m,damp='9C8468',streak='C99A62'):
    nt=m.node_tree; s=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]; c=s.inputs['Base Color'].links[0].from_socket
    g=nt.nodes.new('ShaderNodeNewGeometry'); sep=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'],sep.inputs[0])
    n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=1.6; n.inputs['Detail'].default_value=9; n.inputs['Roughness'].default_value=.65; nt.links.new(g.outputs['Position'],n.inputs['Vector'])
    a=nt.nodes.new('ShaderNodeMath'); a.operation='MULTIPLY_ADD'; a.inputs[1].default_value=-1.5; a.inputs[2].default_value=1.0; nt.links.new(sep.outputs['Z'],a.inputs[0])
    b=nt.nodes.new('ShaderNodeMath'); b.operation='ADD'; nt.links.new(a.outputs[0],b.inputs[0]); nt.links.new(n.outputs[0],b.inputs[1])
    r=nt.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.55; r.inputs['From Max'].default_value=1.45; r.inputs['To Max'].default_value=.62; nt.links.new(b.outputs[0],r.inputs[0])
    x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; nt.links.new(r.outputs[0],x.inputs['Factor']); nt.links.new(c,x.inputs[6]); x.inputs[7].default_value=(*lin(damp),1)
    n2=nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=.9; n2.inputs['Detail'].default_value=8; mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(3,3,.5); nt.links.new(g.outputs['Position'],mp.inputs[0]); nt.links.new(mp.outputs[0],n2.inputs['Vector'])
    r2=nt.nodes.new('ShaderNodeMapRange'); r2.inputs['From Min'].default_value=.45; r2.inputs['From Max'].default_value=.75; r2.inputs['To Max'].default_value=.35; nt.links.new(n2.outputs[0],r2.inputs[0]); y=nt.nodes.new('ShaderNodeMix'); y.data_type='RGBA'; nt.links.new(r2.outputs[0],y.inputs['Factor']); nt.links.new(x.outputs[2],y.inputs[6]); y.inputs[7].default_value=(*lin(streak),1)
    nt.links.new(y.outputs[2],s.inputs['Base Color'])
def uvbox(me):
    uv=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); 
    for p in me.polygons:
        a=max(range(3),key=lambda i:abs(p.normal[i]))
        for l in p.loop_indices: c=me.vertices[me.loops[l].vertex_index].co; uv.data[l].uv=((c.y,c.z),(c.x,c.z),(c.x,c.y))[a]
def box(name,lo,hi,m,bev=.006,seg=2):
    x,y,z=zip(lo,hi); v=[(x[i],y[j],z[k]) for i in (0,1) for j in (0,1) for k in (0,1)]; f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); uvbox(me); me.materials.append(m); o=link(bpy.data.objects.new(name,me))
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg
    return o
def wall(name,x0,x1,z1,holes,m,depth=.28,y=0,step=.06,wob=.012):
    """plaster wall with real openings and a slightly uneven hand-trowelled face"""
    xs=sorted({x0,x1,*[h[0] for h in holes],*[h[1] for h in holes],*np.arange(x0,x1,step)}); zs=sorted({0,z1,*[h[2] for h in holes],*[h[3] for h in holes],*np.arange(0,z1,step)})
    bm=bmesh.new(); V={}
    inh=lambda a,b:any(h[0]-1e-6<=a and b[0]<=h[1]+1e-6 and h[2]-1e-6<=b[1] and b[2]<=h[3]+1e-6 for h in holes)
    def vv(i,k):
        if (i,k) not in V: V[i,k]=bm.verts.new((xs[i],y-wob*(noise.noise(Vector((xs[i]*1.3,3.1,zs[k]*1.3)))+.4*noise.noise(Vector((xs[i]*5,9,zs[k]*5)))),zs[k]))
        return V[i,k]
    for i in range(len(xs)-1):
        for k in range(len(zs)-1):
            if not inh(xs[i],(xs[i+1],zs[k],zs[k+1])): bm.faces.new((vv(i,k),vv(i+1,k),vv(i+1,k+1),vv(i,k+1)))
    e=[e for e in bm.edges if e.is_boundary]; r=bmesh.ops.extrude_edge_only(bm,edges=e); 
    for v in r['geom']:
        if isinstance(v,bmesh.types.BMVert): v.co.y=y+depth
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); uvbox(me); me.materials.append(m); o=link(bpy.data.objects.new(name,me)); b=o.modifiers.new('b','BEVEL'); b.width=.012; b.segments=3; b.limit_method='ANGLE'; b.angle_limit=math.radians(50); return o
def roof(x0,x1,y,z,TILE,WOOD,run=1.6,rise=.75,over=.38):
    """rows of real half-round tiles, so the eave reads against the sky"""
    n=int((x1-x0)/.17); rows=int(run/.30); bm=bmesh.new(); up=Vector((0,run,rise)).normalized()
    for r in range(rows):
        for i in range(n):
            c=Vector((x0+(i+.5)*(x1-x0)/n+random.uniform(-.006,.006),y-over,z))+up*(r*.30+random.uniform(-.012,.012)); w=.088; tw=random.uniform(-.03,.03); q=[]
            for e,(d,rr) in enumerate(((0,1.0),(.36,.82))):
                for k in range(7): t=math.pi*k/6; q.append(bm.verts.new(c+up*d+Vector((math.cos(t)*w*rr+tw*d,0,math.sin(t)*w*rr*.8+.02*(1-e)))))
            for k in range(6): bm.faces.new((q[k],q[k+1],q[k+8],q[k+7]))
    me=bpy.data.meshes.new('Roof'); bm.to_mesh(me); bm.free(); uvbox(me); me.materials.append(TILE); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); o=link(bpy.data.objects.new('Roof tiles',me)); s=o.modifiers.new('t','SOLIDIFY'); s.thickness=.014
    b=box('Roof bed',(x0,y-over+.03,z-.03),(x1,y-over+.05,z),WOOD); me=bpy.data.meshes.new('bed'); a=Vector((0,y-over+.02,z-.03)); e=a+up*run; me.from_pydata([(x0,a.y,a.z),(x1,a.y,a.z),(x1,e.y,e.z),(x0,e.y,e.z)],[],[(0,1,2,3)]); me.materials.append(WOOD); link(bpy.data.objects.new('Roof boards',me))
    for i in range(int((x1-x0)/.5)+1): box('Rafter',(x0+i*.5-.035,y-over+.06,z-.12),(x0+i*.5+.035,y+.05,z-.04),WOOD)
def planks(name,x0,x1,z0,z1,y,n,m,t=.03):
    for i in range(n): a=x0+(x1-x0)*i/n; b=x0+(x1-x0)*(i+1)/n; box(name,(a+.003,y-t,z0),(b-.003,y,z1),m,.005)
def curtain(x0,x1,z0,z1,y,LINEN):
    n=60; v=[];f=[]
    for i in range(n+1):
        x=x0+(x1-x0)*i/n
        for z in (z0,(z0+z1)/2,z1): v.append((x,y+.022*math.sin(i*.75)*(1.25-.5*(z-z0)/(z1-z0)),z))
    for i in range(n):
        for k in (0,1): a=i*3+k; f.append((a,a+3,a+4,a+1))
    me=bpy.data.meshes.new('Curtain'); me.from_pydata(v,[],f); me.materials.append(LINEN); me.polygons.foreach_set('use_smooth',[True]*len(f)); link(bpy.data.objects.new('Curtain',me))
def window(cx,z0,M,w=.78,h=1.05,shut=True,ajar=.0):
    """window with real depth: frame, glass, curtains, dark room, open shutters. M: dict of materials frame, stone, linen, glass, dark"""
    TEAL,STONE,LINEN,PANE,DARK=(M[k] for k in ("frame","stone","linen","glass","dark"))
    x0,x1=cx-w/2,cx+w/2; curtain(x0,x0+w*.36,z0,z0+h,.25,LINEN); curtain(x1-w*.36,x1,z0,z0+h,.25,LINEN); box('Room',(x0-.3,.6,z0-.3),(x1+.3,.62,z0+h+.3),DARK,0); box('Sill',(x0-.09,-.09,z0-.07),(x1+.09,.1,z0),STONE,.01); box('Glass',(x0,.155,z0),(x1,.158,z0+h),PANE,0)
    for a,b in ((x0,x0+.05),(cx-.025,cx+.025),(x1-.05,x1)): box('Frame',(a,.12,z0),(b,.17,z0+h),TEAL,.004)
    for a in (z0,z0+h*.5-.02,z0+h-.05): box('Frame',(x0+.002,.126,a),(x1-.002,.164,a+.045),TEAL,.004)
    if shut:
        for s in (-1,1):
            a=x0-w/2-.01 if s<0 else x1+.01; k=len(bpy.data.objects); st=set(bpy.data.objects); planks('Shutter',a,a+w/2,z0-.01,z0+h+.01,-.03,3,TEAL,.028)
            for zz in (.15,.80): box('Batten',(a+.02,-.082,z0+h*zz),(a+w/2-.02,-.058,z0+h*zz+.07),TEAL,.004)
            hx=x0 if s<0 else x1; R=Matrix.Translation((hx,-.03,0))@Matrix.Rotation(math.radians(s*random.uniform(4,16)*-1),4,'Z')@Matrix.Translation((-hx,.03,0))
            for o in set(bpy.data.objects)-st: o.matrix_world=R@o.matrix_world
def house(x0,x1,y0,y1,h,m,TILE,TEAL,GLASS,rh=1.3,win=()):
    box('House',(x0,y0,0),(x1,y1,h),m,.03); bm=bmesh.new(); r=.35; ym=(y0+y1)/2
    v=[bm.verts.new(p) for p in ((x0-r,y0-r,h),(x1+r,y0-r,h),(x1+r,ym,h+rh),(x0-r,ym,h+rh),(x0-r,y1+r,h),(x1+r,y1+r,h))]; bm.faces.new((v[0],v[1],v[2],v[3])); bm.faces.new((v[3],v[2],v[5],v[4])); me=bpy.data.meshes.new('R'); bm.to_mesh(me); bm.free(); uvbox(me); me.materials.append(TILE); o=link(bpy.data.objects.new('House roof',me)); s=o.modifiers.new('t','SOLIDIFY'); s.thickness=.12
    for (x,z,w,hh) in win: box('Far window',(x-w/2,y0-.02,z),(x+w/2,y0+.02,z+hh),GLASS,.004); box('Far shutter',(x-w/2-.36,y0-.05,z),(x-w/2,y0,z+hh),TEAL,.004); box('Far shutter',(x+w/2,y0-.05,z),(x+w/2+.36,y0,z+hh),TEAL,.004)
def ground(name,x0,x1,y0,y1,step,m,disp=0):
    nx=int((x1-x0)/step);ny=int((y1-y0)/step); X,Y=np.meshgrid(np.linspace(x0,x1,nx+1),np.linspace(y0,y1,ny+1)); v=np.c_[X.ravel(),Y.ravel(),np.zeros(X.size)]; i=np.arange(nx*ny); r=i//nx; c=i%nx; a=r*(nx+1)+c; f=np.c_[a,a+1,a+nx+2,a+nx+1]
    me=bpy.data.meshes.new(name); me.from_pydata(v.tolist(),[],f.tolist()); uvbox(me); me.materials.append(m); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); o=link(bpy.data.objects.new(name,me))
    if disp:
        im=[n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and 'disp' in n.image.name.lower()][0]; t=bpy.data.textures.new(name,'IMAGE'); t.image=im
        q=o.modifiers.new('d','DISPLACE'); q.texture=t; q.texture_coords='UV'; q.uv_layer='UVMap'; q.strength=disp; q.mid_level=.62
        SC=[n for n in m.node_tree.nodes if n.type=='MAPPING'][0].inputs['Scale'].default_value[0]      # displacement and shader must share one mapping
        uv=me.uv_layers['UVMap']; a=np.empty(len(uv.data)*2,'f'); uv.data.foreach_get('uv',a); l2=me.uv_layers.new(name='Disp'); l2.data.foreach_set('uv',a*SC); q.uv_layer='Disp'
    return o
def load_objs(asset,names): 
    r=append(asset,'objects',names); [link(o) for o in r]; return r
def place(objs,loc,s,rz=0):
    e=bpy.data.objects.new('Place',None); link(e)
    for o in objs:
        if o.parent is None: o.parent=e
    e.location=loc; e.scale=(s,)*3; e.rotation_euler=(0,0,rz); return e
def sun_light(az=20,el=16,energy=9.5,colour=(1,.71,.39),soft=.6):
    """az: 0 = from +x, 90 = from behind the camera (-y). el: height in degrees. soft: bigger = softer shadow edge"""
    AZ,EL=math.radians(az),math.radians(el)     # sun sits to the right, a little to the camera's side
    d=Vector((math.cos(AZ)*math.cos(EL),-math.sin(AZ)*math.cos(EL),math.sin(EL))); L=bpy.data.lights.new('Sun','SUN'); L.energy=energy; L.color=colour; L.angle=math.radians(soft); o=link(bpy.data.objects.new('Sun',L)); o.rotation_euler=d.to_track_quat('Z','Y').to_euler(); bpy.context.scene['sun']=list(d)
def lamp_light(name,loc,energy,colour,size=.1,kind='POINT',target=None,angle=60):
    L=bpy.data.lights.new(name,kind); L.energy=energy; L.color=colour
    if kind=='AREA': L.size=size
    else: L.shadow_soft_size=size
    if kind=='SPOT': L.spot_size=math.radians(angle); L.spot_blend=.6
    o=link(bpy.data.objects.new(name,L)); o.location=loc
    if target is not None: o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return o
def sky(horizon=(.80,.66,.58),zenith=(.12,.27,.66),mid=((.12,(.62,.66,.78)),(.32,(.32,.47,.80))),strength=.62):
    w=bpy.data.worlds.new('Sky'); bpy.context.scene.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']; tc=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); rp=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],sp.inputs[0]); nt.links.new(sp.outputs['Z'],rp.inputs[0]); nt.links.new(rp.outputs[0],bg.inputs[0])
    e=rp.color_ramp.elements; e[0].position=0; e[0].color=(*horizon,1); e[1].position=.75; e[1].color=(*zenith,1); 
    for at,c in mid: x=e.new(at); x.color=(*c,1)
    bg.inputs[1].default_value=strength
# ---------- night
def night(az=112,el=40):
    """moon and a blue sky. Measured starting point: with finish(exposure=.35), a lamp of 190 W, and a weak blue area light on the face for shots in the dark"""
    o=sun_light(az=az,el=el,energy=1.0,colour=(.42,.60,1),soft=2.0); bpy.data.objects['Sun'].name='Moon'
    sky(horizon=(.10,.20,.42),zenith=(.012,.030,.11),mid=((.12,(.06,.13,.32)),(.32,(.03,.07,.20))),strength=.42)
def glow(name,col,mixed=False):
    """material that can be switched on with shots.cue(). mixed=True: lantern glass, False: bulb. Starts dark"""
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); out=nt.nodes.new('ShaderNodeOutputMaterial'); e=nt.nodes.new('ShaderNodeEmission'); e.name='Glow'; e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=0
    b=nt.nodes.new('ShaderNodeBsdfTransparent' if mixed else 'ShaderNodeBsdfDiffuse'); b.inputs[0].default_value=(.80,.86,.92,1) if mixed else (.6,.6,.6,1); a=nt.nodes.new('ShaderNodeAddShader'); nt.links.new(e.outputs[0],a.inputs[0]); 
    if mixed:
        g=nt.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=.12; g.inputs[0].default_value=(.5,.6,.8,1); x=nt.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value=.12; nt.links.new(b.outputs[0],x.inputs[1]); nt.links.new(g.outputs[0],x.inputs[2]); nt.links.new(x.outputs[0],a.inputs[1])
    else: nt.links.new(b.outputs[0],a.inputs[1])
    nt.links.new(a.outputs[0],out.inputs[0]); return m
def halo(name,loc,radius=.95,col=(1,.48,.16)):
    """soft glow in the air round a lamp, for both render engines. Switch with shots.cue(name,.20,...)"""
    H=bpy.data.materials.new(name); H.use_nodes=True; nt=H.node_tree; nt.nodes.clear(); out=nt.nodes.new('ShaderNodeOutputMaterial'); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(*col,1); t=nt.nodes.new('ShaderNodeBsdfTransparent'); a=nt.nodes.new('ShaderNodeAddShader')
    lw=nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.5; iv=nt.nodes.new('ShaderNodeMath'); iv.operation='SUBTRACT'; iv.inputs[0].default_value=1; nt.links.new(lw.outputs['Facing'],iv.inputs[1]); pw=nt.nodes.new('ShaderNodeMath'); pw.operation='POWER'; pw.inputs[1].default_value=4.5; nt.links.new(iv.outputs[0],pw.inputs[0])
    geo=nt.nodes.new('ShaderNodeNewGeometry'); fr=nt.nodes.new('ShaderNodeMath'); fr.operation='SUBTRACT'; fr.inputs[0].default_value=1; nt.links.new(geo.outputs['Backfacing'],fr.inputs[1]); m1=nt.nodes.new('ShaderNodeMath'); m1.operation='MULTIPLY'; nt.links.new(pw.outputs[0],m1.inputs[0]); nt.links.new(fr.outputs[0],m1.inputs[1])
    m2=nt.nodes.new('ShaderNodeMath'); m2.name='Glow'; m2.operation='MULTIPLY'; m2.inputs[1].default_value=0; nt.links.new(m1.outputs[0],m2.inputs[0]); nt.links.new(m2.outputs[0],e.inputs[1]); nt.links.new(e.outputs[0],a.inputs[0]); nt.links.new(t.outputs[0],a.inputs[1]); nt.links.new(a.outputs[0],out.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius,segments=64,ring_count=32,location=loc); h=bpy.context.object; h.name=name; h.data.materials.append(H); bpy.ops.object.shade_smooth()
    for k in ('visible_shadow','visible_diffuse','visible_glossy','visible_transmission'): setattr(h,k,False)
