"""EXAMPLE to copy into plan/moodboard/ and change: the beats of one film drawn as SVG. Keep the helpers (bg, stone, limb, tail, line, shadow, frame); redraw the person, the props and the frames for the new story."""
import random, math
W,H=1600,900
DEFS='''<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5F6F98"/><stop offset=".45" stop-color="#9C94AC"/><stop offset=".78" stop-color="#E3B99A"/><stop offset="1" stop-color="#F7DBA0"/></linearGradient>
<radialGradient id="sun"><stop offset="0" stop-color="#FFF3CF"/><stop offset=".12" stop-color="#FFE3A0" stop-opacity=".95"/><stop offset=".45" stop-color="#FBCB86" stop-opacity=".38"/><stop offset="1" stop-color="#FBCB86" stop-opacity="0"/></radialGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9AFA0"/><stop offset=".25" stop-color="#8C8DA3"/><stop offset="1" stop-color="#566584"/></linearGradient>
<linearGradient id="path" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8E8790"/><stop offset="1" stop-color="#535C78"/></linearGradient>
<linearGradient id="wool" gradientUnits="userSpaceOnUse" x1="-62" y1="0" x2="62" y2="0"><stop offset="0" stop-color="#A9A05A"/><stop offset=".35" stop-color="#7C7C48"/><stop offset="1" stop-color="#474F48"/></linearGradient>
<linearGradient id="wool2" gradientUnits="userSpaceOnUse" x1="-62" y1="0" x2="62" y2="0"><stop offset="0" stop-color="#474F48"/><stop offset=".65" stop-color="#7C7C48"/><stop offset="1" stop-color="#A9A05A"/></linearGradient>
<linearGradient id="skin" gradientUnits="userSpaceOnUse" x1="-80" y1="0" x2="30" y2="0"><stop offset="0" stop-color="#F3C39A"/><stop offset=".55" stop-color="#D99C7C"/><stop offset="1" stop-color="#9C7478"/></linearGradient>
<linearGradient id="skin2" gradientUnits="userSpaceOnUse" x1="-80" y1="0" x2="30" y2="0"><stop offset="0" stop-color="#A87A78"/><stop offset=".6" stop-color="#CF9478"/><stop offset="1" stop-color="#EDBC96"/></linearGradient>
<linearGradient id="kite" gradientUnits="userSpaceOnUse" x1="-120" y1="-60" x2="110" y2="70"><stop offset="0" stop-color="#EC5A3C"/><stop offset=".55" stop-color="#D2382C"/><stop offset="1" stop-color="#99263A"/></linearGradient>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter><filter id="soft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  .9 0 0 0 -.28"/></filter>
<pattern id="check" width="13" height="13" patternUnits="userSpaceOnUse"><rect width="13" height="13" fill="#4A5A80"/><rect width="6.5" height="6.5" fill="#7787A8"/><rect x="6.5" y="6.5" width="6.5" height="6.5" fill="#303D60"/></pattern>
</defs>'''
def mix(a,b,t):
    A=[int(a[i:i+2],16) for i in(1,3,5)];B=[int(b[i:i+2],16) for i in(1,3,5)]; return '#%02X%02X%02X'%tuple(round(x+(y-x)*t) for x,y in zip(A,B))
def stone(x,y,w,h,r,seed):
    R=random.Random(seed); j=lambda a:R.uniform(-a,a); c=min(w,h)*.24
    p=[(x+c+j(4),y+j(4)),(x+w-c+j(4),y+j(4)),(x+w+j(3),y+c+j(4)),(x+w+j(3),y+h-c+j(4)),(x+w-c+j(4),y+h+j(2)),(x+c+j(4),y+h+j(2)),(x+j(3),y+h-c+j(4)),(x+j(3),y+c+j(4))]
    d='M'+' L'.join(f'{a:.0f},{b:.0f}' for a,b in p)+'Z'; t=R.uniform(0,1); base=mix('#6F7488','#8D8791',t)
    return f'<path d="{d}" fill="{base}" stroke="{base}" stroke-width="{r}" stroke-linejoin="round"/><path d="M{p[7][0]:.0f},{p[7][1]:.0f} L{p[0][0]:.0f},{p[0][1]:.0f} L{p[1][0]:.0f},{p[1][1]:.0f}" fill="none" stroke="#F3CF9E" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/><path d="M{p[2][0]-4:.0f},{p[2][1]:.0f} L{p[3][0]-4:.0f},{p[3][1]:.0f} L{p[4][0]:.0f},{p[4][1]-3:.0f} L{p[5][0]:.0f},{p[5][1]-3:.0f}" fill="none" stroke="#3E4866" stroke-width="6" stroke-linecap="round" opacity=".45"/>'
def bg(hor=470,sun=(210,430),wall=(560,700),gaps=(),capw=118,caph=60,shift=0,seed=1):
    s=[f'<rect width="{W}" height="{H}" fill="url(#sky)"/>']; s[0]=f'<rect width="{W}" height="{hor}" fill="url(#sky)"/>'
    R=random.Random(seed)
    for i in range(9):
        y=R.uniform(40,hor-90); x=R.uniform(-100,1400); w=R.uniform(260,700); s.append(f'<path d="M{x:.0f},{y:.0f} q{w*.3:.0f},{-R.uniform(8,26):.0f} {w*.55:.0f},-4 t{w*.45:.0f},6 q{-w*.4:.0f},14 {-w:.0f},-2Z" fill="{mix("#F2C6A0","#7F86A8",1-y/hor)}" opacity=".5" filter="url(#soft2)"/>')
    s.append(f'<circle cx="{sun[0]}" cy="{sun[1]}" r="420" fill="url(#sun)"/><rect y="{hor}" width="{W}" height="{H-hor}" fill="url(#sea)"/>')
    for i in range(26):
        y=hor+4+i*i*.32; w=R.uniform(20,90)*(1+i*.05); s.append(f'<rect x="{sun[0]+R.uniform(-30-i*4,30+i*4)-w/2:.0f}" y="{y:.0f}" width="{w:.0f}" height="3" rx="1.5" fill="#FFE0A6" opacity=".7"/>')
    if wall:
        t,b=wall; s.append(f'<rect y="{t+caph-6}" width="{W}" height="{b-t-caph+6}" fill="#4A5270"/>'); y=t+caph; row=0; hh=(b-t-caph)/2
        while y<b-5:
            x=-40-row*50+shift%90; k=0
            while x<W: w=R.uniform(95,170); s.append(stone(x+4,y+4,w-8,hh-8,6,(seed,row,k,1).__hash__())); x+=w; k+=1
            y+=hh; row+=1
        n=-1; x=-capw+shift
        while x<W:
            if n not in gaps: s.append(stone(x+4,t+3,capw-8,caph-7,7,seed*100+n+7))
            n+=1; x+=capw
        s.append(f'<rect y="{b}" width="{W}" height="{H-b}" fill="url(#path)"/>'); y=b+6; h=17; row=0
        while y<H+20:
            x=-R.uniform(0,60); w0=h*2.5
            while x<W:
                w=w0*R.uniform(.8,1.2); c=mix('#A0928F','#5C6584',(y-b)/(H-b)*.75+R.uniform(0,.25)); s.append(f'<rect x="{x:.0f}" y="{y:.0f}" width="{w-5:.0f}" height="{h-4:.0f}" rx="{h*.38:.0f}" fill="{c}"/><path d="M{x+h*.3:.0f},{y+3:.0f} h{w*.55:.0f}" stroke="#F0C99A" stroke-width="{max(2,h*.09):.1f}" stroke-linecap="round" opacity=".5"/>'); x+=w
            y+=h; h*=1.17; row+=1
        for i in range(30):
            x=R.uniform(0,W); k=R.uniform(.7,1.4); s.append(f'<path d="M{x:.0f},{b+8} q{4*k:.0f},{-16*k:.0f} {17*k:.0f},{-23*k:.0f} M{x+5:.0f},{b+8} q{1*k:.0f},{-20*k:.0f} {10*k:.0f},{-30*k:.0f} M{x-5:.0f},{b+8} q{6*k:.0f},{-9*k:.0f} {20*k:.0f},{-11*k:.0f}" stroke="#6E7450" stroke-width="3.5" fill="none" stroke-linecap="round"/>')
    return ''.join(s)
def limb(p,w,col,hl=None):
    d=f'M{p[0][0]},{p[0][1]} Q{p[1][0]},{p[1][1]} {p[2][0]},{p[2][1]}'
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'+(f'<path d="{d}" fill="none" stroke="{hl}" stroke-width="{w*.22}" stroke-linecap="round" opacity=".55" transform="translate({-w*.28:.1f},{-w*.1:.1f})"/>' if hl else '')
def slipper(x,y,rot,back=False):
    return f'<g transform="translate({x},{y}) rotate({rot})"><path d="M14,-15 C16,-4 15,0 10,0 L-38,0 C-48,0 -47,-14 -34,-18 C-22,-21 -16,-24 -10,-22Z" fill="url(#check)"/><path d="M14,-3 L-43,-3" stroke="#D8C7A4" stroke-width="5" stroke-linecap="round"/><path d="M-9,-23 L14,-16" stroke="#E7DCC4" stroke-width="7" stroke-linecap="round"/></g>'
def man(x,y,s=1.75,rot=0,head=0,near=((14,-178),(40,-140),(20,-104)),far=((-14,-178),(-50,-150),(-60,-110)),feet=((18,0,0),(-14,0,0)),knees=(0,0),hold=None,flip=False,lid=.5,sag=0,hands=(True,True)):
    """faces left. near arm = toward us"""
    wool='url(#wool2)' if flip else 'url(#wool)'; skin='url(#skin2)' if flip else 'url(#skin)'; o=[]
    a=o.append; f0,f1=feet
    a(limb(far,29,'#5A6046')); a(f'<circle cx="{far[2][0]}" cy="{far[2][1]}" r="14" fill="#C98F78"/>' if hands[1] else '')
    for (fx,fy,fr),c,hx,kn in((f1,'#4C516B',-14,knees[1]),(f0,'#5E6078',16,knees[0])):
        a(f'<path d="M{hx-21},-88 C{hx-25+kn},-55 {fx-21+kn*.4},-35 {fx-15},{fy-17} L{fx+17},{fy-17} C{fx+25+kn*.4},-35 {hx+25+kn},-55 {hx+21},-88Z" fill="{c}"/>'); a(slipper(fx,fy,fr))
    a(f'<path d="M-24,-203 C-52,-180 -72,-140 -64,-98 C-62,-80 -58,-68 -54,-62 C-20,-52 28,-52 58,-64 C68,-90 76,-140 56,-176 C44,-196 28,-206 8,-208Z" fill="{wool}"/>')
    for i in range(9): a(f'<path d="M{-52+i*12.5:.0f},-62 l0,-9" stroke="#3D4334" stroke-width="3" opacity=".5"/>')
    a(f'<path d="M-30,-200 C-56,-160 -60,-110 -50,-66" stroke="#D9CFA0" stroke-width="4" fill="none" opacity=".55"/>')
    for yy in(-150,-122,-94): a(f'<circle cx="{-57+(yy+150)*.02:.0f}" cy="{yy}" r="4.5" fill="#3A2C2A"/>')
    # pocket, heavy with stones
    a(f'<path d="M-22,-104 L34,-102 C44,-78 {44+sag*.3},{-50+sag} 28,{-36+sag} C12,{-28+sag} -14,{-30+sag} -26,{-42+sag} C-38,{-58+sag} -30,-84 -22,-104Z" fill="{wool}" stroke="#3B4136" stroke-width="3.5"/><path d="M-22,-104 C-6,-97 18,-97 34,-102" stroke="#CFC68F" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M-24,{-62+sag} q12,-14 24,-2 M2,{-50+sag} q14,-16 30,-2" stroke="#3B4136" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".7"/>')
    # head
    hl='#F6EBD8'
    a(f'<g transform="rotate({head},4,-200)"><path d="M-30,-196 C-14,-184 24,-184 36,-200 L30,-216 L-24,-214Z" fill="#E9DDC8"/>'
      f'<path d="M-34,-268 C-44,-240 -44,-216 -30,-202 C-10,-190 28,-194 38,-218 C46,-246 40,-270 20,-280Z" fill="{skin}"/>'
      f'<path d="M14,-262 C36,-262 48,-240 42,-218 C36,-206 24,-206 20,-214 C26,-226 24,-240 14,-246Z" fill="#E9E6EA"/>'
      f'<ellipse cx="13" cy="-234" rx="10" ry="15" fill="{skin}" stroke="#A46E62" stroke-width="3"/>'
      f'<ellipse cx="-24" cy="-240" rx="8.5" ry="9" fill="#FBF6EC"/><circle cx="-26" cy="-238" r="4.6" fill="#2B2430"/><path d="M-34,-240 C-32,-{250+0} -17,-251 -14,-241 L-15,{-240+0-(1-lid)*6:.1f} C-20,{-243+lid*6:.1f} -28,{-243+lid*6:.1f} -34,{-240-(1-lid)*4:.1f}Z" fill="#C98C70"/>'
      f'<path d="M-43,-262 C-34,-268 -18,-262 -8,-250" stroke="{hl}" stroke-width="10" fill="none" stroke-linecap="round"/>'
      f'<path d="M-34,-240 C-52,-240 -72,-232 -70,-217 C-67,-205 -46,-206 -36,-214Z" fill="{skin}"/>'
      f'<path d="M-52,-210 C-40,-218 -20,-216 -8,-204 C-4,-196 -4,-186 -8,-178 C-16,-190 -28,-194 -38,-192 C-48,-190 -56,-186 -62,-178 C-66,-192 -62,-204 -52,-210Z" fill="{hl}"/>'
      f'<path d="M44,-262 C46,-288 20,-304 -12,-300 C-34,-297 -46,-284 -48,-272 L-70,-264 C-76,-261 -72,-254 -64,-255 L-20,-262Z" fill="#58607C"/><path d="M-70,-263 C-50,-272 -10,-272 44,-262" stroke="#39415C" stroke-width="5" fill="none"/><path d="M-46,-280 C-38,-294 -18,-299 4,-298" stroke="#F1CDA0" stroke-width="4.5" fill="none" stroke-linecap="round" opacity=".7"/></g>')
    a(limb(near,31,'#74764A','#C4B878')); a(f'<circle cx="{near[2][0]}" cy="{near[2][1]}" r="15" fill="{skin}"/>' if hands[0] else '')
    if hold: a(f'<g transform="translate({hold[0]},{hold[1]}) scale(.62)">{stone(-46,-6,92,56,7,5)}<path d="M-20,-10 q3,16 1,20 M0,-12 q3,18 1,22 M20,-10 q1,14 0,18" stroke="#E0A583" stroke-width="13" stroke-linecap="round" fill="none"/></g>')
    return f'<g transform="translate({x},{y}) scale({-s if flip else s},{s}) rotate({rot},0,-190)">{"".join(o)}</g>'
def tail(pts,n=5,w=5,col='#C9B38E'):
    """ribbon through pts with bows"""
    P=[]; m=len(pts)-1
    for k in range(61):
        t=k/60*m; i=min(int(t),m-1); u=t-i; p=[pts[max(i-1,0)],pts[i],pts[i+1],pts[min(i+2,m)]]
        P.append(tuple(.5*((2*p[1][q])+(-p[0][q]+p[2][q])*u+(2*p[0][q]-5*p[1][q]+4*p[2][q]-p[3][q])*u*u+(-p[0][q]+3*p[1][q]-3*p[2][q]+p[3][q])*u**3) for q in(0,1)))
    s='<path d="M'+' L'.join(f'{a:.1f},{b:.1f}' for a,b in P)+f'" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'
    for k in range(1,n+1):
        i=int(60*k/n)-2; a,b=P[i],P[i+1]; g=math.degrees(math.atan2(b[1]-a[1],b[0]-a[0])); z=w/5; s+=f'<g transform="translate({a[0]:.1f},{a[1]:.1f}) rotate({g+90:.0f}) scale({z})"><path d="M0,0 L-24,-11 L-22,12Z" fill="#DC4A36"/><path d="M0,0 L24,-12 L23,11Z" fill="#A92E38"/><circle r="5" fill="#E9DDC8"/></g>'
    return s
def kite(x,y,s,rot,flip=1):
    """nose at the left, tail joint at the right (118,0)"""
    return f'<g transform="translate({x},{y}) rotate({rot}) scale({s},{s*flip})"><path d="M-120,0 L-28,-78 L118,0 L-28,78Z" fill="url(#kite)" stroke="#7E2233" stroke-width="4" stroke-linejoin="round"/><path d="M-120,0 L-28,-78 L-28,0Z" fill="#FF8A5C" opacity=".35"/><path d="M-28,0 L118,0 L-28,78Z" fill="#6B1C38" opacity=".28"/><path d="M-120,0 H118 M-28,-78 V78" stroke="#E7CFA2" stroke-width="6" stroke-linecap="round"/><g transform="translate(26,22) rotate(12)"><rect x="-19" y="-15" width="38" height="30" rx="3" fill="#8B8850"/><path d="M-19,-15 h38 v30 h-38z" fill="none" stroke="#F0E3C4" stroke-width="3" stroke-dasharray="6 5"/></g><path d="M-116,-4 L-28,-78" stroke="#FFD9A8" stroke-width="4" opacity=".8"/></g>'
def at(x,y,s,rot,px,py,flip=1): r=math.radians(rot); px*=s; py*=s*flip; return x+px*math.cos(r)-py*math.sin(r),y+px*math.sin(r)+py*math.cos(r)
def line(p,q,sag=0,w=3): return f'<path d="M{p[0]:.0f},{p[1]:.0f} Q{(p[0]+q[0])/2:.0f},{(p[1]+q[1])/2+sag:.0f} {q[0]:.0f},{q[1]:.0f}" fill="none" stroke="#F4E7C8" stroke-width="{w}"/>'
def post(x,b,w=26,top=-40): return f'<rect x="{x-w/2}" y="{top}" width="{w}" height="{b-top}" fill="#3C4663"/><rect x="{x-w/2}" y="{top}" width="{w*.28}" height="{b-top}" fill="#E8BE90" opacity=".75"/><path d="M{x-w*1.1},{b} L{x-w*.9},{b-w*3} H{x+w*.9} L{x+w*1.1},{b}Z" fill="#3C4663"/><path d="M{x-w*1.05},{b-3} L{x-w*.85},{b-w*3}" stroke="#E8BE90" stroke-width="6" opacity=".8"/><rect x="{x-w*1.05}" y="{b-w*3.3}" width="{w*2.1}" height="{w*.5}" rx="4" fill="#505B7C"/>'
def shadow(x,y,l,h,op=.42): return f'<path d="M{x-60},{y} C{x-40},{y-h} {x+l*.5},{y-h*.6} {x+l},{y+h*.5} C{x+l*.6},{y+h*1.6} {x},{y+h} {x-60},{y}Z" fill="#27325A" opacity="{op}" filter="url(#soft)"/>'
def frame(body): return f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">{DEFS}{body}<rect width="{W}" height="{H}" filter="url(#grain)" opacity=".16"/></svg>'

def hero():
    s=1.5; x,y=650,742; near=((-10,-176),(-52,-172),(-92,-146)); far=((20,-184),(46,-236),(52,-300)); k=(965,178,1.12,122); tp=at(*k,118,0); st0=at(*k,-10,0)
    b=bg(wall=(560,712),gaps=(2,3,4,5),capw=95,caph=60,shift=-5,sun=(255,425),hor=455,seed=3)+post(70,745,30)+shadow(140,760,300,14)
    b+=shadow(x+30,822,420,20,.5); h=(x+far[2][0]*s,y+far[2][1]*s)
    b+=line(h,st0,0,4)+tail([tp,(tp[0]+45,tp[1]+75),(tp[0]+150,tp[1]+80),(tp[0]+205,tp[1]+165),(tp[0]+330,tp[1]+150)],5,6)+kite(*k)
    b+=man(x,y,s,head=-10,near=near,far=far,feet=((26,6,-38),(-4,-4,-30)),knees=(-6,-10),lid=.75,hold=(-94,-132))
    return frame(b)
def wait():
    s=1.75; x,y=1170,812; b=bg(wall=(515,690),gaps=(4,5,6),capw=130,caph=66,shift=20,sun=(110,410),hor=430,seed=5)
    k=(500,655,1.3,-32); tp=at(*k,118,0); st0=at(*k,-10,-10); near=((-6,-176),(-34,-140),(-66,-128)); h=(x+near[2][0]*s,y+near[2][1]*s)
    b+=shadow(300,795,260,16)+shadow(560,825,300,16,.35)+shadow(x+20,y+10,400,22)+post(275,790,40)
    b+=tail([tp,(tp[0]+60,tp[1]-65),(tp[0]+25,tp[1]-160),(tp[0]+95,tp[1]-225)],4,6)+kite(*k)+line(h,st0,70,4)
    return frame(b+man(x,y,s,head=-4,near=near,far=((20,-180),(48,-150),(40,-112)),feet=((16,0,0),(-18,0,0)),lid=.6,hands=(True,False)))
def gust():
    b=bg(wall=(735,870),capw=230,caph=100,sun=(120,560),hor=640,seed=8); k=(740,420,2.55,28); tp=at(*k,118,0); st0=at(*k,-10,0)
    b+=post(150,1300,84)+line(st0,(1650,770),20,6)+tail([tp,(tp[0]+130,tp[1]-40),(tp[0]+260,tp[1]+30),(tp[0]+400,tp[1]-50),(tp[0]+560,tp[1]-10)],5,9)+kite(*k)
    for yy,xx,l in((150,900,420),(250,1130,380)): b+=f'<path d="M{xx},{yy} c{l*.3:.0f},-26 {l*.6:.0f},22 {l},-6" stroke="#FFF1D2" stroke-width="7" fill="none" stroke-linecap="round" opacity=".55"/>'
    return frame(b)
def lift():
    b=bg(wall=(-330,470),capw=330,caph=170,sun=(80,100),hor=-400,seed=11); s=4.6
    b+=shadow(720,800,640,34,.62)
    for hx,fx,fy,fr,c in((980,960,694,-30,'#4C516B'),(700,690,722,-34,'#5E6078')):
        b+=f'<g><path d="M{hx-125},-20 C{hx-130},250 {fx-95},420 {fx-60},{fy-85} L{fx+85},{fy-60} C{fx+130},420 {hx+130},250 {hx+130},-20Z" fill="{c}"/><path d="M{hx-118},-20 C{hx-122},250 {fx-88},420 {fx-54},{fy-90}" stroke="#F1CDA0" stroke-width="12" fill="none" opacity=".7"/><g transform="translate({fx},{fy}) scale({s})">{slipper(0,0,fr)}</g></g>'
    return frame(b)
def land():
    s=1.75; x,y=690,812; b=bg(wall=(515,690),gaps=(0,1,2,3),capw=130,caph=66,shift=0,sun=(110,410),hor=430,seed=13)
    far=((-18,-180),(-50,-168),(-76,-152)); k=(1290,560,1.3,172); st0=at(*k,-10,0); tp=at(*k,118,0); h=(x-far[2][0]*s,y+far[2][1]*s)
    b+=shadow(x+20,y+10,400,22)+shadow(1290,835,280,16,.35)+line(h,st0,18,4)+tail([tp,(tp[0]-30,tp[1]-75),(tp[0]-90,tp[1]-110),(tp[0]-95,tp[1]-190)],4,6)+kite(*k)
    return frame(b+man(x,y,s,rot=3,head=2,near=((8,-178),(30,-140),(12,-122)),far=far,feet=((30,0,14),(-26,0,-8)),knees=(6,-6),flip=True,lid=.55,sag=14))
def fig(st=''): return f'<svg viewBox="150 42 280 535" xmlns="http://www.w3.org/2000/svg">{DEFS}<g style="{st}">'+man(300,560,1.7,head=-2,near=((14,-178),(44,-142),(26,-108)),far=((-14,-178),(-46,-140),(-74,-132)),lid=.6)+'</g></svg>'
def sil(): return fig('filter:brightness(0)')
def colour(): return fig()
