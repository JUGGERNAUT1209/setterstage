"""act + set + cameras -> build/film.blend. One camera per shot; each has one job"""
from common import *; from shots import *
bring('set'); c1=cam('1 Full',40,2.8); put(c1,(-.2,-6.4,1.35),(-.1,-1,.98),1,(0,-1.28,1.1)); cuts((1,c1)); finish()
