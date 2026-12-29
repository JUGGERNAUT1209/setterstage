# Building with the kit

## Contents
Folder · The person · The place · Movement · Cloth · Fur and animals · Cameras and light · Rendering · Faults already met

## Folder
`film.py new DIR` makes a small story that already runs (an older woman walks in, stops, looks up). `--like postman` (sunny lane, cap, moustache, bag, dog, a leap) or `--like lamp` (night, long coat, bob, scarf, a switching lamp, a hand on a post) copies a finished film instead. Start from the nearest one, then change the person first: a copied character is not a new story. Change one file at a time and run its stage.

```
DIR/film.json          title, frames, cuts (first frame of shots 2, 3, ...), size, samples
DIR/story/character.py -> build/character.blend      DIR/story/act.py   -> build/act.blend (movement, held things, cloth)
DIR/story/set.py       -> build/set.blend            DIR/story/scene.py -> build/film.blend (set, animals, light, cameras)
DIR/story/perform.py   the acting                    DIR/story/live.py  optional: update(f), run on every rendered frame
DIR/plan  DIR/checks  DIR/logs  DIR/final
```
Film frame 1 is Blender frame 61 (`OFF`=60): the 60 before are run-up for the cloth. Kit functions take film frames; when keying by hand add `OFF`. Everything is at 24 fps. Metres. The person walks along +x on the line y=-1.28, the wall face is y=0, the camera looks from -y. To have them walk left on screen, film from the other side.

## The person (`figure.py`)
`figure.start(...)` first, then `from figure import *`, because the measurements only exist after the body does.
- `macro`: gender 0 woman to 1 man; age 0 baby, .19 child, .5 adult, 1 old; muscle, weight, height, proportions.
- `push` is the style: `eyes .62, nose .42, head .62, neck .03, legs .13, feet .28` is the postman. All 0 is a real person. Push two or three things hard, not everything a little.
- `targets`: any MPFB shape by name. Wrong names print MISSING; list real names in the add-on's `data/targets`.
- Garments: `trousers jacket shirt socks skirt coat shoes(leather,sole)`, trims `collar cuffs belt buttons ribbon loop disc`. `piece()` cuts any garment from the layers `helper-tights` and `helper-skirt`.
- Hair: `hair` (cropped back and sides), `bob`, `combed_hair` + `bun`, `moustache`, `brows`. Call `scalp_tree()` before any of them. Set `scalp` in `start()` close to the hair colour, or skin shows through.
- Outerwear: `jacket` (ends at the hips), `long_coat(m, low, leather)` (returns body and skirt), `front_strip`, `scarf`.
- Hard things (hat, glasses, bag, keys): make with `lathe`, `mesh`, `box`, `tube`, then `hold(obj, bone)`. The bones `cap`, `bag`, `hair`, `moust` have springs, so what hangs on them trails behind.
- `done()` last. It hides covered skin.
Look from the front, the side, three-quarter and behind (`film.py snap DIR character "0,-3,1.5>0,0,1.4@85" ...`). The face decides everything: do not go on with a face you do not like.

## The place (`setkit.py`)
`wall` (with real openings), `window`, `planks`, `box`, `roof`, `house`, `ground(..., disp=.018)` for real bumps, `pbr(asset, name, tint, amount)` for scanned surfaces, `weather` for old plaster, `load_objs` + `place` for models. Depth sells it: something near the camera, the acting line, and at least one lit thing far behind. Empty stretches of wall need one object, not ten.

## Movement (`acting.py`)
Subclass `Act` as `Story`. Set `HEIGHT` to how tall the person should stand in metres; the scale follows. Set `BLINK` to 1.4 or 1.5 when the eyes are enlarged, or they do not close. `stand(t, face=...)` gives a complete pose (walks on `STEPS`, slows, stands, breathes); change only what the beat needs.
- `STEPS=[(frame, x)]` alternating `SIDE` R, L. Start about 24 frames before film frame 1, or the first frames show a person starting from nothing.
- `K(t, (frame, value), (frame, value, ease))`; ease `s` soft, `o` fast then soft, `i` soft then fast, `l` even, `b` past and back. `o` and `b` start at full speed, which is right for a fright and wrong for a calm turn of the head: there, start with a short `i` piece, then `o`.
- `s.arm(D,'r',t,(80,'down'),(94,'chest','o'))`; names in `ARMS`, or three directions of your own.
- `D['grab']={'r':(world point for the wrist, 0..1)}` puts a hand on something real. The hand reaches past the wrist: stop the wrist 9 to 12 cm before the surface and look at it from close by.
- Override `foot(q,t)` for kicks, jumps, turning on the spot: planted feet must return exactly the same point.
- `look(t)` where the eyes aim. It does not turn the head: set `hyaw`, `head` and `neck` as well, a few frames later. `face(t)` face shapes (names in `figure.EXP`, plus `smirk-left`, `smirk-right`), `extra(t)` for `hop` (hat).
- `REACH` warnings name frames where a leg or hand is too short: lower `D['P'].z`, step closer or lean.
Study `examples/postman/perform.py` for a shock, a leap and a wobble.

## Cloth (`cloth.py`)
`skin_collider`, then `garment(...)` for each loose piece, then `bake()` (1 to 3 minutes). `hold` .3 jacket, .4 trousers, .1 a cape or a short skirt on someone standing. A long skirt or coat on someone who walks: `long_skirt()` with `skin_collider(thick=.012)`, then `ride()` for buttons and strips on it, and `trim_above('Trousers', z)`. Trims must be named in `pins`, or they float off the cloth. Nothing warns you when a leg comes through: always look at `strip dressed` before going on.

## Fur and animals
Import the model, smooth it, set its colours, scale it on an empty, then `fur.plant(name, {material: hex}, facing)`. Fur has to be rebuilt per frame: put `fur.update(name)` in `story/live.py`. `examples/postman/scene.py` poses a dog bone by bone. Standing, turning the head, ears and tail work well; running does not.

## Cameras and light (`shots.py`)
`bring('set')`, `cam(name, lens, fstop)`, `put(camera, position, target, frame, focus)`, `cuts((1,c1),(85,c2))`, `visible(object,(frame,bool)...)`, `finish()`. Two `put` calls give a move. Keep `cuts` equal to film.json.
Light linking (see the example) lets a second sun touch only the ground, or gives a character a bigger shadow than they have.

### Night, and lamps that switch
Start from `night()`, `finish(exposure=.35)` and one warm `lamp_light` of about 190 W. `glow(name, colour, mixed=True)` for lantern glass, `halo()` for the glow in the air. Give the glass its own object without a shadow, or the fast engine gets grainy.
A face in the dark needs help that is not really there: a weak blue area light above the camera, and a soft warm one that switches with the lamp. Put dark hair against a pale wall, never against a dark window.
`cue(name, full, (frame, level), ...)` switches lights and glows on the beat. A lamp dies with a stutter (1, .45, .95, .1, 0) and comes back brighter than before for 3 frames. List those frames in film.json as `"light_changes"`, so the flicker check ignores them. Keep the dark part short: under about 3 seconds, or a phone screen shows nothing.

## Rendering
How long the stages take on the example computer: character and set under a minute each, `act` 1 to 2.5 minutes (run it in the background), `keys` and `rough` 1 to 2 seconds a frame (a 6-second rough took under 3 minutes), one full-quality `still` about half a minute. A stage that is older than the file it is made from prints a WARNING: rerun from there.
- `keys` and `rough` use the fast engine: paler, thinner shadows, no motion blur. Judge acting and framing there. Judge light and colour only on a `still`.
- Two workers fit an 8 GB card for the fast engine; three overfilled it and crawled. The full render uses one.
- `full` resumes. If `film.blend` is newer than the frames it starts again, so do not touch the scene during a render.
- Put `sound.wav` in the film folder and it is added to the video.

## Faults already met
| You see | Cause | Do |
|---|---|---|
| Garment turns into webs, only when rendered | subdivision before the cloth has different render and view levels | the kit sets both to 1; keep it when adding garments |
| Cloth explodes or slides off | no light hold; body jumps on the first frames | `hold` at least .1; make the run-up reachable |
| Pose changes ignored | bones not in quaternion mode | the kit sets it; also for imported animals |
| Knee snaps straight | hips too high for the stride | lower hips, shorter step |
| Feet slide | foot position depends on the body | plan feet in the world, solve the legs |
| Skin pokes through clothes | covered skin still visible | `done()`; for a new neckline adjust the `show` group |
| Surprise spoiled early | its shadow or reflection is in an earlier shot | `visible(..., shadow=True)` |
| Tree or post on the head | camera and set agree by accident | move the camera, or hide it from that shot |
| Brown, dull shadows | warm key and weak sky | stronger, bluer `sky()` |
| Frames flicker | something random per frame | fix the seed; never use random in `live.py` |
| Face angry instead of afraid | inner brow ends down | raise `eyebrows-*-inner-up` |
| Legs through a long coat | hold too light for a walk | `long_skirt()` |
| A pale patch on a wall | two walls almost level with each other | keep 8 cm between them |
| New script changes ignored | a later stage used the old file | rerun from the changed stage: character → act → scene |
