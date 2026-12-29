"""Free material from the web: Poly Haven (CC0) and public-domain paintings. Nothing here needs an account, and no personal detail is sent."""
import json, urllib.request, urllib.parse, os, sys, re, concurrent.futures as cf
UA={'User-Agent':'blender-film-kit/1.0'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()
def js(u): return json.loads(get(u))
def find(words):
    for t in('textures','models','hdris'):
        d=js('https://api.polyhaven.com/assets?t='+t); hit=[]
        for k,v in d.items():
            s=' '.join([k,v['name'],*v.get('tags',[]),*v.get('categories',[])]).lower(); n=sum(w.lower() in s for w in words)
            if n: hit.append((-n,-v.get('download_count',0),k,v['name']))
        print('\n'+t.upper()); [print('  ',k,'|',n) for _,_,k,n in sorted(hit)[:12]]
def board(files,out,cols=4,size=360):
    """contact sheet, in the order the lines were printed"""
    import film,tempfile
    with tempfile.TemporaryDirectory() as t:
        for i,f in enumerate(files): film.ff('-i',f,'-vf',f'format=rgba,split[a][b];[a]drawbox=c=0x808080:t=fill:replace=1[g];[g][b]overlay,scale={size}:{size}:force_original_aspect_ratio=decrease,pad={size}:{size}:(ow-iw)/2:(oh-ih)/2:color=0x808080,format=rgb24','-frames:v',1,f'{t}/{i:03d}.png')
        film.sheet(sorted(os.path.join(t,x) for x in os.listdir(t)),out,cols)
def look(a):
    """preview pictures and download sizes of Poly Haven assets, for the moodboard. Downloads nothing but small previews -> plan/assets/"""
    film_,ids=a[0].rstrip('/\\'),a[1:]; o=film_+'/plan/assets'; os.makedirs(o,exist_ok=True); got=[]; tot=0
    for i in ids:
        try:
            j=js('https://api.polyhaven.com/files/'+i); open(f'{o}/{i}.png','wb').write(get(f'https://cdn.polyhaven.com/asset_img/thumbs/{i}.png?width=512&height=512'))
        except Exception as e: print(i,'| not found',type(e).__name__); continue
        if 'hdri' in j: s={r:v['hdr']['size'] for r,v in j['hdri'].items() if 'hdr' in v}
        else: s={r:v['blend']['size']+sum(x['size'] for x in v['blend'].get('include',{}).values()) for r,v in j['blend'].items()}
        got.append(f'{o}/{i}.png'); tot+=s.get('1k',0); print(len(got),i,'|',', '.join(f'{r} {s[r]/1e6:.0f} MB' for r in('1k','2k') if r in s),'| https://polyhaven.com/a/'+i)
    print(f'all at 1k: {tot/1e6:.0f} MB'); got and board(got,o+'/_sheet.png')
def picture(a):
    """an HTML page -> PNG, with the Edge or Chrome that is already on the computer"""
    import shutil,subprocess,tempfile
    page,out,w,h=os.path.abspath(a[0]),os.path.abspath(a[1]),a[2] if len(a)>2 else '1800',a[3] if len(a)>3 else '1950'
    P=[shutil.which(x) for x in('msedge','google-chrome','chromium','chromium-browser','chrome')]+[os.environ.get(v,'')+s for v in('ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA') for s in('/Microsoft/Edge/Application/msedge.exe','/Google/Chrome/Application/chrome.exe')]+['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
    b=next((p for p in P if p and os.path.exists(p)),None)
    if not b: sys.exit('No Edge or Chrome found: open the page in any browser and take the picture there')
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t: subprocess.run([b,'--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run',f'--user-data-dir={t}',f'--window-size={w},{h}','--virtual-time-budget=4000',f'--screenshot={out}','file:///'+urllib.parse.quote(page.replace('\\','/').lstrip('/'),safe=':/')],capture_output=True,timeout=80,stdin=subprocess.DEVNULL)
    print('LOOK AT' if os.path.exists(out) else 'NO PICTURE',out)
def assets(a):
    """story/assets.json: {"textures":{"id":"2k"},"models":{"id":"1k"},"hdris":{"id":"2k"}}  -> downloads/polyhaven/<id>/"""
    yes='--yes' in a; film=a[0].rstrip('/\\'); W=json.load(open(film+'/story/assets.json')); out=film+'/downloads/polyhaven'; jobs=[]
    for kind,L in W.items():
        for i,r in L.items():
            j=js('https://api.polyhaven.com/files/'+i); d=os.path.join(out,i)
            if kind=='hdris': h=j['hdri'][r]['hdr']; jobs.append((h['url'],os.path.join(d,os.path.basename(h['url'])),h['size'])); continue
            b=j['blend'].get(r) or j['blend'][sorted(j['blend'])[0]]; b=b['blend']; jobs.append((b['url'],os.path.join(d,os.path.basename(b['url'])),b['size']))
            for k,v in b.get('include',{}).items():
                p=os.path.normpath(os.path.join(d,k)); assert p.startswith(os.path.normpath(d)),p
                jobs.append((v['url'],p,v['size']))
    todo=[x for x in jobs if not(os.path.exists(x[1]) and os.path.getsize(x[1])==x[2])]
    print(len(todo),'files to get,',round(sum(x[2] for x in todo)/1e6),'MB from polyhaven.com (CC0):',', '.join(i for L in W.values() for i in L))
    if not todo: return
    if not yes: print('Nothing downloaded. Once the person agrees, run again with --yes'); return
    def dl(x):
        u,p,s=x; os.makedirs(os.path.dirname(p),exist_ok=True)
        for _ in range(4):
            try:
                b=get(u)
                if len(b)==s: open(p,'wb').write(b); return
            except Exception as e: print('retry',os.path.basename(p),type(e).__name__)
        raise SystemExit('failed '+u)
    with cf.ThreadPoolExecutor(8) as e: list(e.map(dl,todo))
    print('DOWNLOADED')
def art(a):
    """public-domain paintings (Cleveland Museum of Art, The Met) -> plan/art/*.jpg + credits.json"""
    film,words=a[0].rstrip('/\\'),a[1:]; o=film+'/plan/art'; os.makedirs(o,exist_ok=True); seen={}
    def cma(q):
        u='https://openaccess-api.clevelandart.org/api/artworks/?'+urllib.parse.urlencode(dict(q=q,cc0=1,has_image=1,type='Painting',limit=8,fields='id,title,creation_date,creators,images,url'))
        return [dict(id='c%s'%x['id'],title=x['title'],by=((x['creators'] or [{}])[0].get('description') or '')[:60],date=x['creation_date'],where='Cleveland Museum of Art',licence='CC0',page=x['url'],img=x['images']['web']['url']) for x in js(u)['data']]
    def met(q):
        r=[]
        for i in (js('https://collectionapi.metmuseum.org/public/collection/v1.1/search?'+urllib.parse.urlencode(dict(hasImages='true',medium='Paintings',q=q,limit=12)))['objectIDs'] or [])[:8]:
            x=js(f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{i}')
            if x.get('isPublicDomain') and x.get('primaryImageSmall'): r.append(dict(id='m%s'%i,title=x['title'],by=x['artistDisplayName'],date=x['objectDate'],where='The Met',licence='CC0',page=x['objectURL'],img=x['primaryImageSmall']))
        return r
    for q in words:
        for f in(cma,met):
            try: [seen.setdefault(x['id'],x) for x in f(q)]
            except Exception as e: print(dict(cma='Cleveland Museum of Art',met='The Met')[f.__name__],'search did not work for',q,'('+type(e).__name__+' '+str(getattr(e,'code',''))+'), carrying on without it')
    def dl(x):
        try: x['file']=x['id']+'.jpg'; open(f"{o}/{x['file']}",'wb').write(get(x['img']))
        except Exception as e: x['file']=None
    with cf.ThreadPoolExecutor(6) as e: list(e.map(dl,seen.values()))
    L=[x for x in seen.values() if x['file']]; c=o+'/credits.json'; before=json.load(open(c,encoding='utf-8')) if os.path.exists(c) else []
    json.dump([x for x in before if x['id'] not in seen]+L,open(c,'w',encoding='utf-8'),indent=1); [print(n,x['file'],'|',x['title'][:50],'|',x['by'][:34],'|',x['date']) for n,x in enumerate(L,1)]
    L and board([f"{o}/{x['file']}" for x in L],o+'/_sheet.png')
def sheet(a): import needs; needs.make(a[0])
