"""WHO. Shape first: say what the silhouette is (tall and thin? round? stooped?) and push that, then dress it."""
import figure
figure.start(seed=4,macro=dict(gender=0.0,age=.62,muscle=.45,weight=.55,height=.45,proportions=.6),   # an older woman
  push=dict(eyes=.62,nose=.30,head=.55,neck=.015,legs=.05,feet=.22),
  targets={**{f'{x}-eye-height{i}-incr':.9 for x in 'lr' for i in (1,2,3)},**{f'{x}-eye-scale-incr':.6 for x in 'lr'},'l-eye-bag-incr':.4,'r-eye-bag-incr':.4,'nose-scale-horiz-incr':.4,'nose-point-up':.4,'l-cheek-volume-incr':.6,'r-cheek-volume-incr':.6},skin='D9A07C',blush='C9583F',scalp='8E8A84')
from figure import *
COAT=cloth('Coat',lin('8E3B3A')); LEG=cloth('Trousers',lin('3A3F4C')); LEATHER=mat('Leather',lin('4A2A1A'),.35); SOLE=mat('Sole',lin('1E1512'),.8); WOOL=mat('Hair',lin('A9A39A'),.5); BONE=mat('Button',lin('E8DCC0'),.35); SHIRT=cloth('Shirt',lin('E9E2D2'))
trousers(LEG); c=jacket(COAT); shirt(SHIRT); belt(LEATHER,c); collar(COAT,c); cuffs(COAT,c); buttons(BONE,c,J['neck_01'][2]-.06,waist+.04,4); shoes(LEATHER,SOLE)
eyes_in(iris=(.10,.16,.20)); scalp_tree(); brows(WOOL,thick=.8); bun(WOOL,combed_hair(WOOL)); done()
