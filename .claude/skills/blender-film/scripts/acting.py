"""Movement engine. A story file subclasses Act and says WHAT happens on which film frame; this file works out the skeleton.
Everything is a function of the film frame t, so a beat is moved by changing one number. World metres. In body space he faces -y and his left is +x."""
import math, numpy as np
from mathutils import Vector, Matrix, Quaternion
from common import OFF
PI=math.pi; rad=math.radians; V=Vector
def ease(u,e):
    u=max(0,min(1,u))
    return {'s':u*u*(3-2*u),'o':1-(1-u)**3,'i':u**3,'l':u,'b':1+2.2*(u-1)**3+1.2*(u-1)**2}[e]     # b goes past and comes back
def K(t,*keys):
    if t<=keys[0][0]: return np.array(keys[0][1],float)
    for (a,x,*_),(b,y,*e) in zip(keys,keys[1:]):
        if t<=b: w=ease((t-a)/(b-a),e[0] if e else 's'); return np.array(x,float)*(1-w)+np.array(y,float)*w
    return np.array(keys[-1][1],float)
def Rz(a): return Matrix.Rotation(a,3,'Z')
def Rx(a): return Matrix.Rotation(a,3,'X')
def Ry(a): return Matrix.Rotation(a,3,'Y')
# arm poses for the RIGHT arm in body space (he faces -y, his right is -x): (upper arm, forearm, hand). The left arm is mirrored for you.
ARMS=dict(down=((-.30,-.04,-.95),(-.20,-.24,-.94),(-.16,-.30,-.93)),relaxed=((-.36,.02,-.93),(-.20,-.42,-.88),(-.18,-.52,-.83)),hold=((-.30,-.40,-.86),(.05,-.90,.42),(.05,-.88,.46)),
 reach=((-.24,-.85,-.46),(-.06,-.98,.10),(-.04,-.99,.06)),up=((-.62,-.30,.72),(-.35,-.20,.92),(-.30,-.15,.94)),out=((-.92,-.10,-.36),(-.94,-.24,.10),(-.94,-.28,.16)),hip=((-.66,.34,-.66),(.70,-.40,-.58),(.80,-.50,-.30)),
 chin=((-.22,-.62,-.74),(.34,-.30,.88),(.40,-.10,.90)),chest=((-.34,-.36,-.86),(.78,-.52,.30),(.90,-.30,.20)),behind=((-.30,.50,-.80),(.40,.36,-.84),(.60,.20,-.76)),shield=((-.46,-.66,.30),(.42,-.42,.80),(.45,-.20,.86)))
def arm_dir(q,name,j): v=V(ARMS[name][j]) if isinstance(name,str) else V(name[j]); return V((-v.x,v.y,v.z)) if q=='l' else v
class Act:
    HEIGHT=None              # how tall the figure should stand, in metres. Sets SC from the figure's own height
    SC=.82; GZ=.010          # figure scale and ground height. Give HEIGHT instead unless you know why
    LINE=-1.28               # y of the line he walks on
    FEET=dict(l=82,r=76)     # which way each foot points while walking (degrees, 90 = +x)
    STEPS=[]; SIDE=[]        # (contact frame, x of the ball of the foot), 'L'/'R'. 12 frames a step = a stroll, 8 = a hurry
    REST_X=None              # (frame, x) where the hips come to rest; None = between the last two footprints, 10 frames after the last step
    BLINK=1.0                # enlarged eyes need 1.4 to 1.5, or a white line stays open
    EYE_LIMIT=34             # eyes turn this far, the head must do the rest
    CLOTH_YAW=80             # facing at the very start of the cloth run-up
    def __init__(s,rig):
        if s.HEIGHT: s.SC=s.HEIGHT/rig['height']
        s.rig=rig; s.log={}; s.miss={}; s.rest={b.name:b.matrix_local.copy() for b in rig.data.bones}; s.par={b.name:(b.parent.name if b.parent else None) for b in rig.data.bones}; s.order=[b.name for b in rig.data.bones]
        h=lambda n:s.rest[n].translation.copy(); s.h=h; s.L1=(h('calf_l')-h('thigh_l')).length; s.L2=(h('foot_l')-h('calf_l')).length
        s.ab={q:h('ball_'+q)-h('foot_'+q) for q in 'lr'}; s.ballz=h('ball_l').z; s.hipz=h('thigh_l').z; s.pel=h('pelvis')
        s.nrest={}
        for q in 'lr':
            u=(h('lowerarm_'+q)-h('upperarm_'+q)).normalized(); l=(h('hand_'+q)-h('lowerarm_'+q)).normalized(); s.nrest[q]=u.cross(l).normalized()
        s.setup()
    # ---- what a story file fills in ------------------------------------------------
    def setup(s): pass
    def pose(s,t): raise NotImplementedError
    def foot(s,q,t): return s.walk_foot(q,t)
    def look(s,t): return V((9,0,1.5))
    def face(s,t): return {}
    # ---- a complete pose to start from: walks on STEPS, slows, stands and breathes. A story changes only what its beat needs
    def stand(s,t,face=80,lean=0,drop=None):
        """face: where he looks once stopped (80 = the way he walks, 0 = toward -y, usually the camera). Returns the pose dict:
        P hips (world) | yaw body facing | lean, sp, neck, head: degrees, + forward (drop lowers the hips) | hyaw head turn, + to his left | hroll head tilt | roll, pyaw, cy: hip and chest twist (radians)
        clavicle_ upperarm_ lowerarm_ hand_ + l/r directions | hands curl/fan/spread | brow 0 calm 1 high | grab {q:(wrist point in the world, 0..1)}"""
        if drop is None: L=(s.L1+s.L2)*s.SC; a=abs(s.STEPS[-1][1]-s.STEPS[-2][1])/2+.075 if len(s.STEPS)>1 else .05; drop=math.sqrt(L*L-a*a)-L-.018     # a wide stance needs lower hips
        T0=s.STEPS[-1][0] if s.STEPS else -99; w=1-float(K(t,(T0-9,0),(T0+4,1))) if s.STEPS else 0; W=s.walk_body(t,w) if s.STEPS else dict(hop=0,pyaw=0,roll=0,cy=0,nod=0); br=math.sin(t*2*PI/84)
        D=dict(P=V((s.walkx(t) if s.STEPS else 0,s.LINE,s.pel.z*s.SC+s.GZ+W['hop']+(1-w)*(drop+.002*br))),yaw=rad(80+(face-80)*float(K(t,(T0-4,0),(T0+9,1)))),lean=-2*w+lean*(1-w),pyaw=W['pyaw'],roll=W['roll'],cy=W['cy'],sp=-6*w-1.2*br*(1-w),neck=-4*w+2*(1-w)+W['nod'],head=W['nod']*.6+.8*br*(1-w),hyaw=0,hroll=0,brow=.2)
        for q,m in (('l',1),('r',-1)): D['clavicle_'+q]=V((.96*m,-.06,.20+.012*br*(1-w)))
        D['_w']=w; D['hands']={q:dict(curl=(.30,.55,.75),fan=.06) for q in 'lr'}
        for q in 'lr': s.arm(D,q,t,(0,'down'))
        return D
    def swing(s,q,t):
        """arm in a walk, opposite to its leg"""
        W=s.walk_body(t,1); a=.72*math.cos(W['ph']-.30)*(-1 if q=='r' else 1)+.05; b=a+.42+.30*max(0,a); m=1 if q=='l' else -1; sn,c=math.sin,math.cos
        return V((.20*m,-sn(a),-c(a))),V((.05*m,-sn(b),-c(b))),V((.03*m,-sn(b+.18),-c(b+.18)))
    def arm(s,D,q,t,*keys):
        """keys: (frame, pose name or three directions, ease). Forearm and hand arrive 1.6 and 3.2 frames after the upper arm, which is what makes it look alive"""
        w=D['_w']
        for j,(n,lag) in enumerate((('upperarm_',0),('lowerarm_',1.6),('hand_',3.2))):
            v=V(K(t-lag,*[(k[0],arm_dir(q,k[1],j),*k[2:]) for k in keys])); D[n+q]=(s.swing(q,t-lag)[j]*w+v*(1-w)).normalized() if w>0 else v.normalized()
    def extra(s,t): return {}        # e.g. {'hop':.03} lifts the hat
    def blink(s,t,*frames): return s.BLINK*max([0]+[max(0,1-abs(t-c)/2.6) for c in frames])
    # ---- walking --------------------------------------------------------------------
    def walkx(s,t):
        STEPS=s.STEPS; k=[(STEPS[i][0],(STEPS[i-1][1]+STEPS[i][1])/2) for i in range(1,len(STEPS))]
        k.append(s.REST_X or (STEPS[-1][0]+10,(STEPS[-1][1]+STEPS[-2][1])/2))
        T=[a for a,_ in k]; X=[b-.105 for _,b in k]      # hips sit over the ankles, not the toes
        if t>=T[-1]: return X[-1]
        i=max(0,min(len(T)-2,next((j for j in range(len(T)-1) if t<T[j+1]),len(T)-2)))
        m=[(X[min(j+1,len(X)-1)]-X[max(j-1,0)])/(T[min(j+1,len(X)-1)]-T[max(j-1,0)]) for j in range(len(X))]; m[-1]=0; h=T[i+1]-T[i]; u=(t-T[i])/h
        return (2*u**3-3*u*u+1)*X[i]+(u**3-2*u*u+u)*h*m[i]+(-2*u**3+3*u*u)*X[i+1]+(u**3-u*u)*h*m[i+1]
    def walk_foot(s,q,t):
        """ball position (world), foot pitch, toe pitch, yaw: planted feet never move"""
        SC,GZ,STEPS,SIDE=s.SC,s.GZ,s.STEPS,s.SIDE
        y=s.LINE+(.075 if q=='l' else -.075); bz=s.ballz*SC+GZ; pl=[p for p,sd in zip(STEPS,SIDE) if sd.lower()==q]; yaw=rad(s.FEET[q])
        last=pl[-1]; i=max([j for j,p in enumerate(pl) if p[0]<=t] or [0]); c,x=pl[i]; nxt=pl[i+1] if i+1<len(pl) else None; dt=t-c
        if nxt is None or dt<=14.5:
            p=-.36*(1-ease(dt/3.5,'o')) if dt<4 else 0
            if nxt and dt>7: p=.80*ease((dt-7)/7.5,'i')*1.0
            b=V((x,y,bz+max(0,-p)*.13)); pt=min(p,0) if p<0 else 0
        else:
            u=(dt-14.5)/(nxt[0]-c-14.5); X=x+(nxt[1]-x)*ease(u,'s'); b=V((X,y,bz+.125*math.sin(PI*min(1,u**.8))+.047*u**3)); p=float(K(u,(0,.80),(.22,.95),(.62,.05),(1,-.36))); pt=float(K(u,(0,.0),(.25,.7),(.7,-.1),(1,-.36)))
        return b,p,pt,yaw
    def walk_body(s,t,w):
        """height, twist and sway of the hips in a walk; w = how much of him is still walking (1..0)"""
        c,sn=math.cos,math.sin; t0=s.STEPS[[i for i,q in enumerate(s.SIDE) if q=='R'][0]][0]%24; ph=2*PI*(t-t0)/24
        return dict(hop=w*(-.058+.034*c(4*PI*(t-t0-7.5)/24)),pyaw=rad(9)*c(ph)*w,roll=rad(4.5)*sn(ph)*w,cy=rad(-9)*c(ph-.35)*w,nod=2.2*c(4*PI*(t-t0-11)/24)*w,ph=ph,t0=t0)
    # ---- solve one frame into bone matrices (armature space = world / SC)
    def solve(s,t,T=None):
        D=s.pose(t); SC=s.SC; M={}; rest,par=s.rest,s.par; Y=Rz(D['yaw']); Yi=Y.transposed()
        def carry(b): p=par[b]; return M[p]@rest[p].inverted()@rest[b] if p else rest[b].copy()
        def put(b,R,h): M[b]=Matrix.Translation(h)@R.to_4x4()
        def turn(b,X=0,YY=0,Z=0): m=carry(b); put(b,(Y@Rz(Z)@Rx(X)@Ry(YY)@Yi)@m.to_3x3(),m.translation)
        def aim(b,d,h=None,roll=None):
            m=carry(b); R=m.to_3x3(); d=V(d).normalized(); R=(R@V((0,1,0))).normalized().rotation_difference(d).to_matrix()@R
            if roll:
                loc,n,am=roll; cur=R@(rest[b].to_3x3().transposed()@loc); n=n-d*n.dot(d); cur=cur-d*cur.dot(d)
                if n.length>.05 and cur.length>.05: a=cur.angle(n); a*=1 if cur.cross(n).dot(d)>0 else -1; R=Matrix.Rotation(a*am,3,d)@R
            put(b,R,h if h is not None else m.translation)
        for b in s.order:
            if par[b] is None: M[b]=rest[b].copy()
        R0=Rz(D['yaw']+D['pyaw'])@Rx(rad(D['lean']))@Ry(D['roll']); put('pelvis',R0@rest['pelvis'].to_3x3(),D['P']/SC)
        cz=(D['cy']-D['pyaw'])/3; un=-D['roll']*.6/3
        for b in ('spine_01','spine_02','spine_03'): turn(b,rad(D['sp']/3),un,cz)
        turn('neck_01',rad(D['neck']),0,rad(D['hyaw'])*.38-D['cy']*.5); turn('head',rad(D['head']),rad(D['hroll']),rad(D['hyaw'])*.62-D['cy']*.5)
        for q in 'lr':
            aim('clavicle_'+q,Y@D['clavicle_'+q]); u,l=Y@D['upperarm_'+q],Y@D['lowerarm_'+q]
            if q in D.get('grab',{}):              # hand to a real point: solve shoulder, elbow, wrist
                tg,gw=D['grab'][q][:2]; sh=carry('upperarm_'+q).translation; A1=(s.h('lowerarm_'+q)-s.h('upperarm_'+q)).length; A2=(s.h('hand_'+q)-s.h('lowerarm_'+q)).length; v=V(tg)/SC-sh; d=max(abs(A1-A2)+.01,min(v.length,(A1+A2)*.995)); s.miss[t,q]=(round((v.length-d)*SC,3),round(gw,2)); v.normalize(); a=math.acos(max(-1,min(1,(A1*A1+d*d-A2*A2)/(2*A1*d)))); po=Y@V((.55 if q=='l' else -.55,.25,-.80)); po=(po-v*po.dot(v)).normalized(); u2=v*math.cos(a)+po*math.sin(a); l2=(v*d-u2*A1).normalized(); u=(u.normalized()*(1-gw)+u2*gw).normalized(); l=(l.normalized()*(1-gw)+l2*gw).normalized()
            n=u.cross(l); aim('upperarm_'+q,u,roll=(s.nrest[q],n,.85)); aim('lowerarm_'+q,l); aim('hand_'+q,Y@D['hand_'+q])
            hm=M['hand_'+q].to_3x3()@rest['hand_'+q].to_3x3().transposed(); hd=(M['hand_'+q].to_3x3()@V((0,1,0))).normalized(); ac=(hm@(s.h('index_01_'+q)-s.h('pinky_01_'+q))).normalized(); th=hm@(s.h('thumb_03_'+q)-s.h('hand_'+q)); palm=(th-hd*th.dot(hd)-ac*th.dot(ac)).normalized()
            for i,f in enumerate(('index','middle','ring','pinky')):
                H=D.get('hands',{}).get(q,{}); cu=H.get('curl',(.30,.70,1.0)); fan=H.get('fan',.05); sp=(.30,.06,-.18,-.42)[i]*H.get('spread',0)
                for k in (1,2,3): c_=cu[k-1]+fan*i; aim(f'{f}_0{k}_{q}',hd*math.cos(c_)+palm*math.sin(c_)+ac*sp)
            for k in (1,2,3): M[f'thumb_0{k}_{q}']=carry(f'thumb_0{k}_{q}')
            b,p,pt,fy=s.foot(q,t); F=Rz(fy)@Rx(p); ank=b/SC-F@s.ab[q]; hip=carry('thigh_'+q).translation; v=ank-hip; d=min(v.length,(s.L1+s.L2)*.9985); v=v.normalized(); a=math.acos(max(-1,min(1,(s.L1**2+d*d-s.L2**2)/(2*s.L1*d)))); pole=Rz((fy+D['yaw'])/2)@V((.10 if q=='l' else -.10,-1,0)).normalized(); n=pole.cross(v).normalized()*1.0; td=Matrix.Rotation(-a,3,n)@v
            if td.dot(pole)<v.dot(pole): td=Matrix.Rotation(a,3,n)@v
            X=V((1,0,0)); nn=pole.cross(v).normalized(); aim('thigh_'+q,td,roll=(X,nn,1)); knee=hip+td*s.L1; aim('calf_'+q,(hip+v*d)-knee); put('foot_'+q,F@rest['foot_'+q].to_3x3(),carry('foot_'+q).translation); put('ball_'+q,Rz(fy)@Rx(pt)@rest['ball_'+q].to_3x3(),carry('ball_'+q).translation)
            e_=(ank-hip).length-(s.L1+s.L2); s.log[t,q]=round(e_*SC,3)
        T=T or {}; hq=M['head'].to_3x3()@rest['head'].to_3x3().transposed()
        tgt=s.look(t)/SC; fwd=hq@V((0,-1,0))
        for q in 'lr':
            m=carry('eye_'+q); w=(tgt-m.translation).normalized(); a=fwd.angle(w); w=Quaternion().slerp(fwd.rotation_difference(w),min(1,rad(s.EYE_LIMIT)/max(a,1e-5)))@fwd; aim('eye_'+q,w)
        br=D.get('brow',.2); tw=D.get('moust',0); wag=D.get('twitch',0)
        for q in 'lr': m=carry('brow_'+q); sg=1 if q=='l' else -1; put('brow_'+q,(hq@Ry(sg*(.02+.17*br))@hq.transposed())@m.to_3x3(),m.translation+hq@V((0,-.004*br,.017*br-.003)))
        m=carry('moust'); put('moust',(hq@Rx(T.get('moust',0)-.035*tw)@Ry(.05*wag)@hq.transposed())@m.to_3x3(),m.translation+hq@V((0,-.002*tw,-.001*tw)))
        m=carry('cap'); put('cap',(hq@Rx(T.get('cap',0))@hq.transposed())@m.to_3x3(),m.translation+(hq@V((0,0,1)))*T.get('hop',0))
        if 'hair' in rest: m=carry('hair'); put('hair',(hq@Rx(T.get('hair',0))@Ry(T.get('hairy',0))@hq.transposed())@m.to_3x3(),m.translation)
        m=carry('bag'); put('bag',(Y@Rx(T.get('bagx',0))@Ry(T.get('bagy',0))@Yi)@(Y@Rx(-rad(D['lean'])*.75)@Yi)@m.to_3x3(),m.translation)
        for b in s.order:
            if b not in M: M[b]=carry(b)
        return M,D
    def follow(s,a,b):
        """springs: bag, hat, moustache and long hair trail behind the body. Hang anything on the bones bag, cap, moust or hair with figure.hold() and it follows"""
        T={}; dt=1/24; st={k:[0,0] for k in ('bagx','bagy','cap','moust','hair','hairy')}; pp=[]; 
        for t in range(a-2,b+1): M,D=s.solve(t); pp.append((M['pelvis'].translation*s.SC,M['head'].translation*s.SC,D['yaw']))
        for i,t in enumerate(range(a,b+1)):
            j=i+2; ac=lambda k:(pp[j][k]-2*pp[j-1][k]+pp[j-2][k])/dt**2; A=Rz(-pp[j][2])@ac(0); B=ac(1); A=V([max(-25,min(25,v)) for v in A]); bz=max(-25,min(25,B.z)); o={}
            for k,f,w,z,lim in (('bagx',-A.y*2.2,7.5,.16,.75),('bagy',A.x*1.6-abs(A.z)*.5,7.5,.18,.5),('cap',bz*.55,14,.30,.12),('moust',-bz*1.5,19,.20,.22),('hair',-A.y*2.0+bz*.8,9,.16,.6),('hairy',A.x*1.6,9,.16,.45)):
                for _ in range(4): st[k][1]+=(f-w*w*st[k][0]-2*z*w*st[k][1])*dt/4; st[k][0]+=st[k][1]*dt/4
                o[k]=max(-lim,min(lim,st[k][0]))
            o.update(s.extra(t)); T[t]=o
        return T
def animate(story,rig,body,last,first=-24):
    """story: the Act subclass. Writes keys on the skeleton and the face. Returns the story object"""
    A=story(rig); rig.scale=(A.SC,)*3; T=A.follow(first,last); pb=rig.pose.bones; prev={}
    for b in pb: b.rotation_mode='QUATERNION'
    inv={b:A.rest[b].inverted() for b in A.rest}; tracks={b:([],[],[]) for b in A.rest}
    def keys(f,M,mix=1):
        for b in A.order:
            p=A.par[b]; base=(M[p]@inv[p]@A.rest[b]) if p else A.rest[b]; l=base.inverted()@M[b]; q=l.to_quaternion(); 
            if b in prev and prev[b].dot(q)<0: q.negate()
            prev[b]=q; loc=l.translation if b in ('pelvis','cap','moust','brow_l','brow_r') else V((0,0,0)); tracks[b][0].append(f); tracks[b][1].append(loc.copy()); tracks[b][2].append(q.copy())
    # run-up for the cloth: from the rest pose, already on his way, into the walk
    M0,_=A.solve(first,T[first]); R=Rz(rad(A.CLOTH_YAW)).to_4x4(); base={b:Matrix.Translation(M0['pelvis'].translation)@R@Matrix.Translation(-A.pel)@A.rest[b] for b in A.rest}; keys(first-34,base)
    for t in range(first,last+1): M,_=A.solve(t,T[t]); keys(t,M)
    import bpy
    act=bpy.data.actions.new('Performance'); rig.animation_data_create().action=act
    for b,(fr,lo,qu) in tracks.items():
        for path,data,n in (('location',lo,3),('rotation_quaternion',qu,4)):
            if path=='location' and b not in ('pelvis','cap','moust','brow_l','brow_r'): continue
            for i in range(n):
                fc=act.fcurve_ensure_for_datablock(rig,f'pose.bones["{b}"].{path}',index=i) if hasattr(act,'fcurve_ensure_for_datablock') else act.fcurves.new(f'pose.bones["{b}"].{path}',index=i)
                fc.keyframe_points.add(len(fr)); fc.keyframe_points.foreach_set('co',np.array([[f+OFF,d[i]] for f,d in zip(fr,data)],'f').ravel()); fc.update()
    kb=body.data.shape_keys.key_blocks
    for t in range(1,last+1):
        for n,v in A.face(t).items():
            if n in kb: kb[n].slider_max=1.5; kb[n].value=v; kb[n].keyframe_insert('value',frame=t+OFF)
    bad=sorted(((v,k) for k,v in A.log.items() if v>.012 and k[0]>=1),reverse=True)
    print('REACH ok') if not bad else print('REACH a leg cannot reach its foot (metres, (frame, side)), lower the hips there:',bad[:8])
    far=sorted(((v,k) for k,(v,g) in A.miss.items() if v>.015 and g>.9),reverse=True)
    if far: print('REACH a hand cannot get to its point (metres short, (frame, side)), step closer or lean:',far[:6])
    return A
