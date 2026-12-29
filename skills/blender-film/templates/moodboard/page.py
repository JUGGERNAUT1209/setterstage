"""EXAMPLE: the board around the drawn frames -> moodboard.html. The painting files come from film.py art; put your own names in."""
import sys,os; sys.dont_write_bytecode=True; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from draw import *
A='../art/'; B='../art/'
beats=[(wait,'1','The kite stops to sniff. He waits.','3.25 s, both of them, full figure'),(gust,'2','The wind arrives. The kite looks up.','1.5 s, close on the kite'),(lift,'3','His slippers leave the ground.','1.25 s, close and low'),(land,'5','Down again, one stone heavier.','the end of shot 4, he walks on')]
cols=[('#5F6F98','Sky and shadow',30),('#83808F','Stone',22),('#F3CF9E','Last sun',20),('#7C7C48','His cardigan',14),('#D2382C','Only the kite',14)]
html=f'''<!doctype html><html lang=en><meta charset=utf-8><title>The evening walk: moodboard</title><style>
*{{box-sizing:border-box;margin:0}}body{{background:#E8E7E3;color:#20242C;font:22px/1.4 "Segoe UI",system-ui,sans-serif;width:1800px;padding:50px 54px 54px}}svg{{display:block;width:100%;height:auto}}
h1{{font-size:62px;letter-spacing:-.025em;line-height:1;font-weight:650}}.top{{display:grid;grid-template-columns:560px 1fr;gap:44px;align-items:end;margin-bottom:30px}}.top p{{font-size:25px;line-height:1.35;max-width:1000px}}
.a{{display:grid;grid-template-columns:1214px 1fr;gap:26px}}.b{{display:grid;grid-template-columns:repeat(4,1fr);gap:22px;margin-top:26px}}b{{font-weight:650}}small{{font-size:19px;color:#555B67;display:block}}.c{{margin-top:9px;line-height:1.3}}
.who{{background:#F6EBD6;padding:22px 24px 20px;display:flex;flex-direction:column}}.pair{{display:grid;grid-template-columns:1fr 1fr;margin:14px 0 16px;gap:18px}}.who li{{margin:7px 0}}.who ul{{padding-left:22px;font-size:21px;line-height:1.3}}
h2{{font-size:27px;font-weight:650;margin:38px 0 12px}}.d{{display:grid;grid-template-columns:1.67fr 1.61fr 1.02fr .74fr;gap:22px}}.d div div{{height:290px;overflow:hidden}}.d img{{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.07)}}
.e{{display:grid;grid-template-columns:1080px 1fr;gap:50px}}.sw{{display:flex;height:104px}}.lab{{display:flex}}.lab div{{padding:8px 10px 0 0;font-size:20px;line-height:1.25}}
</style><div class=top><h1>The evening walk</h1><p>An old man walks his kite along the sea wall, on a short string, like an old dog. When it lifts him off the ground, he takes one more stone.</p></div>
<div class=a><div>{hero()}<p class=c><b>4 &nbsp;He sighs and takes the next stone from the wall.</b> The gaps say he does this every evening.<small>4 s, the longest shot. This is the picture I would finish first.</small></p></div>
<div class=who><b style="font-size:27px">The old man</b><div class=pair>{sil()}{colour()}</div><ul><li>Heavy below, light above: a round back on short legs</li><li>Pockets already full of stones when we meet him</li><li>Slippers outdoors, because this is only the usual walk</li><li>The patch on the kite is his cardigan wool</li></ul></div></div>
<div class=b>{''.join(f'<div>{f()}<p class=c><b>{n} &nbsp;{t}</b><small>{u}</small></p></div>' for f,n,t,u in beats)}</div>
<h2>Where the light and the feeling come from</h2><div class=d>
<div><div><img src="{B}m11396.jpg"></div><p class=c>One low sun, a big empty sky. Our shadows go bluer.<small>Fitz Henry Lane, 1862</small></p></div>
<div><div><img src="{A}m438551.jpg"></div><p class=c>Small dark figures, pale sky, a few dots of red<small>Eugène Boudin, 1865</small></p></div>
<div><div><img src="{A}m828497.jpg" style="object-position:50% 22%"></div><p class=c>How he is with the kite<small>Giacomo Ceruti, 1740s</small></p></div>
<div><div><img src="{A}m436206.jpg" style="object-position:42% 30%"></div><p class=c>His nose and profile<small>Domingo y Marqués, 1882</small></p></div></div>
<div class=e><div><h2>Colours</h2><div class=sw>{''.join(f'<div style="background:{c};width:{w}%"></div>' for c,_,w in cols)}</div><div class=lab>{''.join(f'<div style="width:{w}%"><b>{n}</b><small>{c}</small></div>' for c,n,w in cols)}</div></div>
<div><h2>Real material, after your yes</h2><p>Cobbles, a stone wall, a lamp post and grass from Poly Haven: 53 MB, free. The man starts as a free 3D human. His shape, his clothes, the kite and the sea are made by hand.</p><p style="margin-top:12px"><small>Paintings: The Metropolitan Museum of Art, public domain.</small></p></div></div></html>'''
open(os.path.dirname(os.path.abspath(__file__))+'/moodboard.html','w',encoding='utf-8').write(html)
