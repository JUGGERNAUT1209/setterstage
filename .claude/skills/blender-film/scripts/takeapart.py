"""Measures a reference picture or video, so the breakdown rests on numbers. Also measures our own still the same way, to compare.
  film.py takeapart DIR FILE [FILE..]     -> plan/ref/<name>.png (sheet) and plan/ref/measured.json
  film.py compare DIR OURS REFERENCE      -> how far our light, colour and contrast are from the reference. A moment of a video: clip.mp4@3.2"""
import subprocess, json, os, re, colorsys, random, operator
def raw(f,t=None,w=64,h=36):
    a=['ffmpeg','-v','error']+(['-ss',str(t)] if t else [])+['-i',f,'-frames:v','1','-vf',f'scale={w}:{h}:flags=area,format=rgb24','-f','rawvideo','-']; b=subprocess.run(a,capture_output=True).stdout
    return [tuple(b[i:i+3]) for i in range(0,len(b)-2,3)]
lum=lambda c:.2126*c[0]+.7152*c[1]+.0722*c[2]
mean=lambda L:tuple(sum(c[i] for c in L)/max(1,len(L)) for i in range(3))
hx=lambda c:'#%02X%02X%02X'%tuple(max(0,min(255,round(v))) for v in c)
def tint(c):
    h,s,v=colorsys.rgb_to_hsv(*[x/255 for x in c]); h*=360
    if max(c)<22: return 'near black'
    if s<.08 or max(c)-min(c)<7: return 'neutral'
    return ('pale ' if s<.2 else '')+next(n for a,n in ((18,'red'),(45,'orange'),(70,'yellow'),(165,'green'),(200,'teal'),(255,'blue'),(290,'violet'),(335,'pink'),(361,'red')) if h<a)
def palette(P,k=6):
    r=random.Random(1); C=[P[0]]                                           # start far apart, so a small bright accent is not lost
    while len(C)<k: C.append(max(r.sample(P,min(900,len(P))),key=lambda p:min(sum((a-b)**2 for a,b in zip(p,c)) for c in C)))
    for _ in range(9):
        G=[[] for _ in C]
        for p in P: G[min(range(k),key=lambda i:sum((a-b)**2 for a,b in zip(p,C[i])))].append(p)
        C=[mean(g) if g else c for g,c in zip(G,C)]
    return sorted([(round(100*len(g)/len(P)),hx(c)) for g,c in zip(G,C) if g],reverse=True)
def look(P):
    S=sorted(P,key=lum); n=max(1,len(S)//5); d,l=mean(S[:n]),mean(S[-n:]); sat=sum(colorsys.rgb_to_hsv(*[v/255 for v in p])[1] for p in P)/len(P)
    return dict(palette=palette(P),shadows=hx(d),shadow_tint=tint(d),lights=hx(l),light_tint=tint(l),brightness=round(sum(map(lum,P))/len(P)/2.55),contrast=round((lum(l)-lum(d))/2.55),saturation=round(sat*100))
def sound(f): return bool(subprocess.run(['ffprobe','-v','error','-select_streams','a','-show_entries','stream=codec_name','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip())
def info(f):
    j=json.loads(subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,avg_frame_rate,nb_frames:format=duration','-of','json',f],capture_output=True,text=True).stdout); s=j['streams'][0]; return s['width'],s['height'],float(j['format'].get('duration') or 0),s.get('avg_frame_rate')
def shape(f,w,h):
    """outlines only, 12 a second: fine detail with the broad light taken out, so a flicker does not look like movement"""
    from array import array
    a,b=(48,27) if w>=h else (27,48); r=subprocess.run(['ffmpeg','-v','error','-t','180','-i',f,'-filter_complex',f'fps=12,scale={a*4}:{b*4},format=gray,split[x][y];[y]boxblur=10[z];[x][z]blend=all_mode=grainextract,scale={a}:{b}:flags=area','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout; L=[]
    for k in range(0,len(r)-a*b+1,a*b):
        q=r[k:k+a*b]; m=sum(q)/len(q); q=[v-m for v in q]; s=sum(v*v for v in q)**.5 or 1; L.append(array('f',[v/s for v in q]))
    return L
def corr(a,b): return sum(map(operator.mul,a,b))
def say(n,L): print(f"{n}: shadows {L['shadow_tint']} {L['shadows']}, lights {L['light_tint']} {L['lights']}, brightness {L['brightness']}, contrast {L['contrast']}, saturation {L['saturation']} | "+' '.join(f'{p}% {c}' for p,c in L['palette']))
def takeapart(a):
    o=a[0].rstrip('/\\')+'/plan/ref'; os.makedirs(o,exist_ok=True); J=o+'/measured.json'; M=json.load(open(J)) if os.path.exists(J) else {}
    for f in a[1:]:
        n=re.sub(r'\W+','_',os.path.splitext(os.path.basename(f))[0]); w,h,d,fps=info(f); print(f'\n== {n}  {w}x{h}',f'{d:.1f} s, '+('has sound' if sound(f) else 'no sound') if d>.2 else 'picture')
        if d<=.2:
            L=look(raw(f)); say('look',L); subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-vf',"scale='min(1600,iw)':-2",'-frames:v','1',f'{o}/{n}.png']); M[n]=dict(kind='picture',size=[w,h],look=L); print('LOOK AT',f'{o}/{n}.png'); continue
        r=subprocess.run(['ffmpeg','-v','info','-t','180','-i',f,'-vf',"scale=320:-2,select='gt(scene,0.2)',showinfo",'-f','null','-'],capture_output=True,text=True).stderr; d=min(d,180)
        c=[x for x in map(float,re.findall(r'pts_time:([\d.]+)',r)) if x>.15]; c=[x for i,x in enumerate(c) if i==0 or x-c[i-1]>.2]; T=shape(f,w,h); n_=len(T)
        # a cut changes the outlines; a lamp switching on only changes the light. So compare outlines before and after
        same=lambda x:max([corr(T[a],T[b]) for a in range(max(0,int(x*12)-2),max(1,int(x*12))) for b in range(int(x*12)+1,min(n_,int(x*12)+8))] or [0]); light=[x for x in c if same(x)>.55]; c=[x for x in c if x not in light]; E=[0,*c,d]; shots=[]
        if light: print('light changes, not cuts, at',' '.join(f'{x:.2f} s' for x in light))
        V=[100*(1-corr(a,b)) for a,b in zip(T,T[1:])]
        for i,(s,e) in enumerate(zip(E,E[1:])):
            a,b=int(s*12)+1,max(int(s*12)+2,int(e*12)-1); y=V[a:b] or [0]; F=[raw(f,s+(e-s)*q) for q in (.2,.5,.8)]; br=[sum(map(lum,q))/max(1,len(q))/2.55 for q in F]
            by=[round(sum(y[k:k+12])/len(y[k:k+12])) for k in range(0,len(y),12)]; shots.append(dict(start=round(s,2),seconds=round(e-s,2),movement=round(sum(y)/len(y),1),movement_by_second=by,look=look([p for q in F for p in q]))); print(f"shot {i+1}: {s:6.2f} s, lasts {e-s:4.1f} s, movement {shots[-1]['movement']} (second by second: {' '.join(map(str,by[:30]))})"+(f", brightness goes {' '.join(str(round(v)) for v in br)}" if max(br)-min(br)>6 else '')); say('   look',shots[-1]['look'])
            subprocess.run(['ffmpeg','-v','error','-y','-ss',f'{(s+e)/2:.2f}','-i',f,'-frames:v','1','-vf',"scale='min(1280,iw)':-2",f'{o}/{n}_shot{i+1}.png']) if i<16 else None
        pick=shots if len(shots)<=16 else shots[::max(1,len(shots)//16)][:16]; t=o+'/_t'; os.makedirs(t,exist_ok=True); g=[]
        for i,s in enumerate(pick):
            for q in ((.15,.5,.85) if len(pick)<=5 else (.5,)): g.append(s['start']+s['seconds']*q)
        for i,x in enumerate(g): subprocess.run(['ffmpeg','-v','error','-y','-ss',f'{x:.2f}','-i',f,'-frames:v','1','-vf','scale=480:-2',f'{t}/{i:02d}.png'])
        k=3 if len(pick)<=5 else 4; subprocess.run(['ffmpeg','-v','error','-y','-i',t+'/%02d.png','-vf',f'tile={k}x{(len(g)+k-1)//k}:padding=6','-frames:v','1',f'{o}/{n}.png']); [os.remove(f'{t}/{x}') for x in os.listdir(t)]; os.rmdir(t)
        print(f'{len(shots)} shots, average {d/len(shots):.1f} s. LOOK AT {o}/{n}.png  (each row reads left to right in time). One picture per shot is beside it: {n}_shot1.png ...'); M[n]=dict(kind='video',size=[w,h],seconds=d,shots=shots)
    json.dump(M,open(J,'w'),indent=1)
def compare(a):
    at=lambda x:raw(x) if os.path.exists(x) else raw(x.rsplit('@',1)[0],float(x.rsplit('@',1)[1]))
    A,B=look(at(a[1])),look(at(a[2])); say('ours',A); say('reference',B); W=[]
    if A['shadow_tint']!=B['shadow_tint']: W.append(f"shadows are {A['shadow_tint']}, the reference has {B['shadow_tint']}: change the sky or fill colour")
    if A['light_tint']!=B['light_tint']: W.append(f"lights are {A['light_tint']}, the reference has {B['light_tint']}: change the key light")
    for k,t,fix in (('brightness',9,'exposure'),('contrast',12,'key against fill'),('saturation',10,'material colours, then the look')):
        if abs(A[k]-B[k])>t: W.append(f"{k} {A[k]} against {B[k]}: adjust {fix}")
    print('\n'.join('DIFFERENT '+x for x in W) or 'CLOSE in light, colour and contrast. Shape and framing still need eyes.')
