#!/usr/bin/env python3
"""One command for every stage. Runs in ordinary Python; it starts Blender itself.

  film.py setup --blender PATH [--profile DIR] [--mpfb ZIP]   check this computer and remember where Blender is
  film.py new DIR [--like postman|lamp]                       make a film folder (story files to fill in)
  film.py takeapart DIR FILE [FILE..]                         measure references: cuts, shot lengths, colour, light
  film.py compare DIR OURS REFERENCE                          our still against the reference, in numbers
  film.py find WORD [WORD..]                                  search Poly Haven (free, CC0) for surfaces, models, skies
  film.py look DIR ID [ID..]                                  preview pictures and sizes of what find listed
  film.py art DIR "WORDS" ["WORDS"..]                         public-domain paintings for a moodboard
  film.py picture PAGE.html OUT.png [WIDTH HEIGHT]            an HTML page as a picture (uses Edge or Chrome)
  film.py sheet DIR                                           plan/brief.json -> plan/What_I_need.html
  film.py assets DIR [--yes]                                  list sizes, then download what story/assets.json names
  film.py character|set|act|scene DIR                         run that story file (act = movement + cloth)
  film.py strip DIR FRAMES [bare|dressed]                     quick strip of the acting -> checks/strip_*.png
  film.py snap DIR BLEND "x,y,z>tx,ty,tz@lens" ...            look at build/BLEND.blend from anywhere
  film.py still DIR FRAME [--draft]                           one full-quality frame -> Still_fN.png
  film.py keys DIR FRAMES [--pct 40]                          chosen frames on one sheet -> checks/keys.png
  film.py rough DIR                                           every frame, half size, fast -> Rough.mp4
  film.py estimate DIR                                        time real frames, say how long the film will take
  film.py full DIR                                            every frame, full quality -> Film.mp4 (stop and rerun to resume)
  film.py check DIR                                           feet, snaps, flicker, missing frames
FRAMES look like 1,20,33 or 1-240 or 1-240/12"""
import sys, os, json, subprocess, shutil, re, time, glob
for s_ in (sys.stdout,sys.stderr): s_.reconfigure(encoding='utf-8',errors='replace')      # titles in any language
HERE=os.path.dirname(os.path.abspath(__file__)).replace('\\','/'); CONF=os.path.join(os.path.expanduser('~'),'.blender-film.json')
KEEP=re.compile(r'Error|Traceback|line \d|MISSING|NOEXP|HEIGHT|SAVED|REACH|CLOTH|WARNING|FEET|SNAP|MOTION|RENDERING|SystemExit|^SAY|not installed')
def conf():
    if not os.path.exists(CONF): sys.exit('Not set up yet: run film.py setup --blender PATH')
    return json.load(open(CONF))
def opt(a,k,d=None):
    if k in a: i=a.index(k); v=a[i+1]; del a[i:i+2]; return v
    return d
def flag(a,k):
    if k in a: a.remove(k); return True
    return False
def env(film=None):
    e=dict(os.environ); c=conf()
    if c.get('profile'): e['BLENDER_USER_RESOURCES']=c['profile']
    if film: e['FILM_DIR']=os.path.abspath(film).replace('\\','/')
    return e
def blender(film,blend,script,*args,show=True,wait=True,threads=None):
    """script is a kit file name or a full path. Prints only the lines that matter; the whole log is in logs/"""
    f=os.path.abspath(film).replace('\\','/'); os.makedirs(f+'/logs',exist_ok=True); s=script if '/' in script else f'{HERE}/{script}'; log=f'{f}/logs/{os.path.basename(s)[:-3]}_{int(time.time()*1000)%10**9}.log'
    cmd=[conf()['blender'],'-b']+(['-t',str(threads)] if threads else [])+([f'{f}/build/{blend}.blend'] if blend else [])+['--python-exit-code','3','--python-expr',f"import sys,runpy; sys.path.insert(0,{HERE!r}); runpy.run_path({s!r},run_name='__main__')",'--']+[str(x) for x in args]
    p=subprocess.Popen(cmd,stdout=open(log,'w',encoding='utf-8',errors='replace'),stderr=subprocess.STDOUT,env=env(film))
    if not wait: return p,log
    p.wait(); t=open(log,encoding='utf-8',errors='replace').read()
    if show:
        for l in t.splitlines():
            if KEEP.search(l) and 'HIPEW' not in l: print(l[:900])
    if p.returncode: sys.exit(f'{os.path.basename(s)} failed, full log: {log}')
    return t
def cfg(film): return json.load(open(film+'/film.json'))
def frames(s):
    F=[]
    for p in s.split(','): st=int(p.split('/')[1]) if '/' in p else 1; x=p.split('/')[0].split('-'); F+=range(int(x[0]),int(x[-1])+1,st)
    return F
def need(film,*names):
    for n in names:
        if not os.path.exists(f'{film}/build/{n}.blend'): sys.exit(f'build/{n}.blend is not there yet: run that stage first')
        for m,why in old(film,n): print(f'WARNING build/{m}.blend is older than {why}: rerun from {STAGE[m]}, or this shows the old version')
STAGE=dict(character='character',set='set',act='act',film='scene')
def old(film,n):
    """which build files on the way to this one are out of date, first one first"""
    on=dict(character=(['story/character.py'],[]),set=(['story/set.py'],[]),act=(['story/act.py','story/perform.py'],['character']),film=(['story/scene.py'],['act','set']))[n]; r=[]
    for x in on[1]: r+=old(film,x)
    T=lambda p:os.path.getmtime(f'{film}/{p}') if os.path.exists(f'{film}/{p}') else 0
    late=[p for p in on[0]+[f'build/{x}.blend' for x in on[1]] if T(p)>T(f'build/{n}.blend')+1]
    return r+([(n,late[0])] if late and T(f'build/{n}.blend') else [])
def ff(*a): r=subprocess.run(['ffmpeg','-v','error','-y',*map(str,a)],capture_output=True,text=True); r.returncode and sys.exit('ffmpeg: '+r.stderr[-600:])
def sheet(files,out,cols=4):
    t=out+'_tmp'; shutil.rmtree(t,ignore_errors=True); os.makedirs(t)
    for i,f in enumerate(files): shutil.copy(f,f'{t}/{i:03d}.png')
    ff('-i',f'{t}/%03d.png','-vf',f'tile={min(cols,len(files))}x{(len(files)+cols-1)//cols}','-frames:v',1,out); shutil.rmtree(t); print('LOOK AT',out)
def render(film,out,eng,pct,samples,fr,workers,mb=False):
    """splits the frames over workers. 2 is right for an 8 GB card with the fast engine; 3 overfilled it and crawled"""
    out=os.path.abspath(out).replace('\\','/'); os.makedirs(out,exist_ok=True); todo=[f for f in fr if not os.path.exists(f'{out}/f{f:04d}.png')]; t=time.time(); jobs=[]
    for w in range(min(workers,max(1,len(todo)))):
        part=todo[w::workers]
        if part: jobs.append(blender(film,'film','shoot.py',out,eng,pct,samples,','.join(map(str,part)),*(['mb'] if mb else []),wait=False,threads=max(2,(os.cpu_count() or 8)//2) if workers>1 else None))
    for p,_ in jobs: p.wait()
    miss=[f for f in fr if not os.path.exists(f'{out}/f{f:04d}.png')]
    for _,l in jobs:
        s=open(l,encoding='utf-8',errors='replace').read()
        for x in s.splitlines():
            if re.search(r'Error|line \d|RENDERING',x) and 'HIPEW' not in x: print(x[:400])
    if miss: sys.exit(f'{len(miss)} frames missing, first {miss[:5]}; run the same command again to continue')
    if todo: print(f'{len(todo)} frames in {time.time()-t:.0f} s, {(time.time()-t)/len(todo):.1f} s each')
    return [f'{out}/f{f:04d}.png' for f in fr]
def fresh(film,d):
    """a changed scene makes old frames wrong: throw this kit's own frames away when build/film.blend is newer"""
    b=f'{film}/build/film.blend'; o=glob.glob(f'{d}/f*.png')
    if o and os.path.getmtime(b)>min(map(os.path.getmtime,o)): [os.remove(x) for x in o]; print('scene changed, frames start again')
def movie(film,src,out,crf=16):
    c=cfg(film); snd=film+'/sound.wav'; a=['-framerate',24,'-start_number',1,'-i',f'{src}/f%04d.png']
    if os.path.exists(snd): a+=['-i',snd,'-c:a','aac','-b:a','192k','-shortest']
    ff(*a,'-c:v','libx264','-crf',crf,'-preset','slow','-pix_fmt','yuv420p','-movflags','+faststart',out); print('SAVED',out,f"{c['frames']/24:.1f} s")
def setup(a):
    b=opt(a,'--blender'); prof=opt(a,'--profile'); z=opt(a,'--mpfb'); old=json.load(open(CONF)) if os.path.exists(CONF) else {}
    b=b or old.get('blender') or shutil.which('blender'); prof=prof or old.get('profile') or os.path.join(os.path.expanduser('~'),'.blender-film-profile')
    if not b or not os.path.exists(b): sys.exit('Blender not found. Get it free from blender.org (4.5 or newer), then: film.py setup --blender PATH')
    os.makedirs(prof,exist_ok=True); json.dump(dict(blender=os.path.abspath(b).replace('\\','/'),profile=os.path.abspath(prof).replace('\\','/')),open(CONF,'w'),indent=1)
    v=subprocess.run([b,'--version'],capture_output=True,text=True,env=env()).stdout.split('\n')[0]; print('Blender   ',v)
    if z: print(subprocess.run([b,'--command','extension','install-file','-r','user_default','--enable',z],capture_output=True,text=True,env=env()).stdout[-300:])
    q="import bpy\np=bpy.context.preferences\nprint('MP',[k for k in p.addons.keys() if 'mpfb' in k])\nc=p.addons['cycles'].preferences\nfor k in ('OPTIX','CUDA','HIP','METAL','ONEAPI'):\n try:\n  c.compute_device_type=k;c.get_devices();d=[x.name for x in c.devices if x.type==k]\n  if d: print('GP',k,d); break\n except Exception: pass"
    r=subprocess.run([b,'-b','--python-expr',q],capture_output=True,text=True,env=env()).stdout
    m=re.search(r"MP \[(.*)\]",r); print('MPFB      ','ok' if m and m[1] else 'MISSING. Free humans for Blender: download the zip from extensions.blender.org/add-ons/mpfb, then film.py setup --mpfb ZIP')
    g=re.search(r'GP (.*)',r); print('Graphics  ',g[1] if g else 'no usable card: final frames will take minutes each on the processor')
    if shutil.which('nvidia-smi'): print('Card memory',subprocess.run(['nvidia-smi','--query-gpu=memory.used,memory.total,utilization.gpu','--format=csv,noheader'],capture_output=True,text=True).stdout.strip(),'(used, total, busy). Wait if something else is rendering')
    print('ffmpeg    ','ok' if shutil.which('ffmpeg') else 'MISSING: needed to make the video file'); print('Free disk ',shutil.disk_usage(prof).free//10**9,'GB'); print('Remembered in',CONF)
def main():
    a=sys.argv[1:]
    if not a: print(__doc__); return
    c=a.pop(0)
    if c=='setup': return setup(a)
    if c in('takeapart','compare'): import takeapart as ta; return getattr(ta,c)(a)
    if c in('find','art','look','picture','assets','sheet'):
        import web; return getattr(web,c)(a)
    film=a.pop(0).replace('\\','/').rstrip('/')
    if c=='new':
        like=opt(a,'--like'); src=f'{HERE}/../examples/{like}' if like else f'{HERE}/../templates/story'
        if os.path.exists(film+'/story'): sys.exit(film+' already has a story; not touching it')
        for d in('plan','build','downloads','checks','logs'): os.makedirs(f'{film}/{d}',exist_ok=True)
        shutil.copytree(src,film+'/story',ignore=shutil.ignore_patterns('film.json','__pycache__')); shutil.copy(src+'/film.json',film+'/film.json'); print('MADE',film,os.listdir(film+'/story')); return
    film=os.path.abspath(film).replace('\\','/'); C=cfg(film); allf=list(range(1,C['frames']+1)); os.makedirs(film+'/checks',exist_ok=True); os.makedirs(film+'/build',exist_ok=True)
    if c in('character','set'): blender(film,None,f'{film}/story/{c}.py')
    elif c=='act': need(film,'character'); blender(film,'character',f'{film}/story/act.py')
    elif c=='scene': need(film,'act','set'); blender(film,'act',f'{film}/story/scene.py')
    elif c=='strip':
        k=a[1] if len(a)>1 else 'bare'; need(film,'character' if k=='bare' else 'act'); d=film+'/checks/strip'; shutil.rmtree(d,ignore_errors=True); blender(film,'character' if k=='bare' else 'act','strip.py',d,','.join(map(str,frames(a[0]))),k); sheet(sorted(glob.glob(d+'/a*.png')),f'{film}/checks/strip_{k}.png',6)
    elif c=='snap': d=film+'/checks/snap'; shutil.rmtree(d,ignore_errors=True); os.makedirs(d); blender(film,a[0],'snap.py',d+'/s.png',*a[1:]); sheet(sorted(glob.glob(d+'/s*.png')),f'{film}/checks/snap_{a[0]}.png',4)
    elif c=='still':
        need(film,'film'); dr=flag(a,'--draft'); f=int(a[0]); d=film+'/checks/still'; shutil.rmtree(d,ignore_errors=True); x=render(film,d,'C',50 if dr else 100,32 if dr else 96,[f],1); out=f"{film}/{'checks/' if dr else ''}Still_f{f}.png"; shutil.copy(x[0],out); print('LOOK AT',out)
    elif c=='keys': need(film,'film'); p=opt(a,'--pct','40'); d=film+'/checks/keys'; shutil.rmtree(d,ignore_errors=True); sheet(render(film,d,'E',p,16,frames(a[0]),2),film+'/checks/keys.png',4)
    elif c=='rough': need(film,'film'); w=int(opt(a,'--workers','2')); d=film+'/checks/rough'; fresh(film,d); render(film,d,'E',50,16,allf,w); movie(film,d,film+'/Rough.mp4',18)
    elif c=='estimate':
        need(film,'film'); d=film+'/checks/estimate'; shutil.rmtree(d,ignore_errors=True); n=C['frames']; t=blender(film,'film','shoot.py',d,'C',100,C.get('samples',48),','.join(str(max(1,round(n*x))) for x in(.1,.35,.6,.9)),'mb',show=False); s=[float(x) for x in re.findall(r'^FRAME \d+ ([\d.]+)',t,re.M)]; m=sum(s[1:])/max(1,len(s)-1)
        print(f"ESTIMATE {m:.0f} s a frame here, {n} frames: about {m*n/3600:.1f} h for {n/24:.0f} s of film ({m*240/3600:.1f} h per 10 s)")
    elif c=='full': need(film,'film'); d=film+'/final'; fresh(film,d); render(film,d,'C',100,C.get('samples',48),allf,1,True); movie(film,d,film+'/Film.mp4')
    elif c=='check':
        need(film,'film'); blender(film,'film','motion_check.py')
        for d in('final','checks/rough'):
            p=f'{film}/{d}'; miss=[f for f in allf if not os.path.exists(f'{p}/f{f:04d}.png')]
            if len(miss)==len(allf): continue
            if miss: print(d,'MISSING frames',miss[:10]); continue
            r=subprocess.run(['ffmpeg','-v','info','-framerate','24','-start_number','1','-i',f'{p}/f%04d.png','-vf','scale=480:-2,format=yuv420p,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG','-f','null','-'],capture_output=True,text=True).stderr
            y=[float(v) for v in re.findall(r'YAVG=([\d.]+)',r)][-(len(allf)-1):]; j={}      # y[i] = change from film frame i+1 to i+2
            for i,v in enumerate(y):
                near=sorted(y[max(0,i-4):i]+y[i+1:i+5]); base=near[len(near)//2]
                if v>max(3*base,base+1.2): j[i+2]=round(v,1)
            ok=[x+d for x in C.get('light_changes',[]) for d in(-1,0,1)]; odd={k:v for k,v in j.items() if k not in C['cuts'] and k not in ok}; soft=[k for k in C['cuts'] if k not in j]
            print(d,'jumps only at the cuts and the planned light changes',sorted(j)) if not odd else print(d,'NEEDS A LOOK jumps away from cuts (frame: size)',odd,'| fine if something really bursts or pops there; list lamps that switch in film.json as light_changes')
            if soft: print(d,'cuts that barely change the picture (may look like a mistake):',soft)
            break
    else: print(__doc__)
if __name__=='__main__': main()
