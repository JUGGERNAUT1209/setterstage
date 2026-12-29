"""Real strands on a moving animal: planted once on a still pose, then carried by the skin triangle under each root."""
import bpy, numpy as np
from common import D, lin
F=None
def tri(V,T): a,b,c=V[T[:,0]],V[T[:,1]],V[T[:,2]]; e=b-a; e/=np.linalg.norm(e,axis=1)[:,None]+1e-12; n=np.cross(e,c-a); n/=np.linalg.norm(n,axis=1)[:,None]+1e-12; return a,np.stack([e,np.cross(n,e),n],2)
def points(name):
    """world positions of the finished mesh this frame. Call e.to_mesh_clear() when done with m"""
    o=bpy.data.objects[name]; e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m=e.to_mesh(); V=np.empty(len(m.vertices)*3,'f'); m.vertices.foreach_get('co',V); mw=np.array(e.matrix_world); return e,m,V.reshape(-1,3)@mw[:3,:3].T+mw[:3,3]
def plant(name,colours,facing,count=150000,length=.0125,height=None,shorter=None,seed=3,width=.00042):
    """name: the animal's mesh. colours: {material name: hex} that carry fur. facing: unit vector nose-ward, the fur lies the other way.
    length in metres (.012 suits a .33 m tall dog). shorter(P)->0..1 multiplies length by place (face, legs)."""
    global F
    rng=np.random.default_rng(seed); e,m,V=points(name); m.calc_loop_triangles(); names=[x.name.split('.')[0] if x else '' for x in bpy.data.objects[name].data.materials]; T=np.array([t.vertices for t in m.loop_triangles]); mi=np.array([m.polygons[t.polygon_index].material_index for t in m.loop_triangles]); VN=np.array([v.normal for v in m.vertices])@np.array(e.matrix_world.to_3x3().normalized()).T
    ar=np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1)/2; fwd=np.array(facing); st={}
    for k,hexc in colours.items():
        sel=np.where(mi==names.index(k))[0]; pr=ar[sel]/ar[sel].sum(); N=int(count*ar[sel].sum()/ar.sum()); t=sel[rng.choice(len(sel),N,p=pr)]; u=rng.random((N,2)); fl=u.sum(1)>1; u[fl]=1-u[fl]; bc=np.c_[1-u.sum(1),u]
        P=(V[T[t]]*bc[:,:,None]).sum(1); Nn=(VN[T[t]]*bc[:,:,None]).sum(1); Nn/=np.linalg.norm(Nn,axis=1)[:,None]
        flow=-fwd*.8+np.array([0,0,-.55]); flow=flow-Nn*(Nn@flow)[:,None]; flow/=np.linalg.norm(flow,axis=1)[:,None]+1e-6
        ln=length*(shorter(P) if shorter else 1)*rng.uniform(.7,1.2,N); d=Nn*.55+flow*.85+rng.normal(0,.16,(N,3)); d/=np.linalg.norm(d,axis=1)[:,None]; L=ln[:,None]
        pts=np.stack([P-Nn*.0006,P+d*L*.5+Nn*L*.10,P+d*L+np.array([0,0,-.12])*L],1); a0,R=tri(V,T[t]); st['T_'+k]=T[t]; st['L_'+k]=np.einsum('nji,nkj->nki',R,pts-a0[:,None])
        hc=bpy.data.hair_curves.new('Fur '+k); hc.add_curves([3]*N); hc.attributes['position'].data.foreach_set('vector',pts.astype('f').ravel()); ra=hc.attributes.get('radius') or hc.attributes.new('radius','FLOAT','POINT'); ra.data.foreach_set('value',np.tile([width,width*.81,width*.12],N).astype('f'))
        fm=bpy.data.materials.new('Fur '+k); fm.use_nodes=True; nt=fm.node_tree; p=nt.nodes['Principled BSDF']; p.inputs['Roughness'].default_value=.55; p.inputs['Sheen Weight'].default_value=.3; hi=nt.nodes.new('ShaderNodeHairInfo'); mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=.72; mr.inputs['To Max'].default_value=1.22; hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Color'].default_value=(*lin(hexc),1); nt.links.new(hi.outputs['Random'],mr.inputs[0]); nt.links.new(mr.outputs[0],hs.inputs['Value']); nt.links.new(hs.outputs[0],p.inputs['Base Color'])
        hc.materials.append(fm); bpy.context.scene.collection.objects.link(bpy.data.objects.new('Fur '+k,hc))
    e.to_mesh_clear(); np.savez(D+'build/fur.npz',**st); F=None
def update(name):
    """call from story/live.py each frame: the fur follows the skin. Returns the mesh points"""
    global F
    if F is None: F=dict(np.load(D+'build/fur.npz'))
    e,m,V=points(name); e.to_mesh_clear()
    for k in [x[2:] for x in F if x.startswith('T_')]:
        a,R=tri(V,F['T_'+k]); P=np.einsum('nij,nkj->nki',R,F['L_'+k])+a[:,None]; hc=bpy.data.hair_curves['Fur '+k]; hc.attributes['position'].data.foreach_set('vector',P.astype('f').ravel()); hc.update_tag()
    return V
