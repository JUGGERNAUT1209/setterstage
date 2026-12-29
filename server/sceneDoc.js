// The scene-spec format, as told to an agent by the MCP connector (and anyone using the HTTP bridge).
export const SCENE_DOC = `
Setter Stage scene spec — a JSON object describing one shot's 3D blocking.

World: metres. The floor is y = 0. A standing adult is about 1.75 tall. With the default
camera, +x is screen-right and +z is TOWARD the camera (so z = -2 is further back, z = 1 is closer).
Keep characters at least 0.6 apart sideways unless they should touch; stagger z for depth.

{
  "name": "Shot name",
  "group": "Scene title",                // optional: the scene this shot belongs to (created if new). Shots are
                                         //   numbered by scene + letter: the 2nd shot of scene 3 is "3B".
                                         //   select_shot accepts that code or the shot name.
  "scene": "What is happening (one or two sentences; becomes the scene prompt)",
  "style": "Art style, optional",
  "aspect": "16:9",                      // 1:1 4:5 3:4 2:3 9:16 16:9 3:2 4:3 21:9 2:1
  "place": "Name of a place in the library, or null",
  "newPlace": { "name": "Library walls", "description": "", "images": ["/files/uploads/..."] },
                                          // optional: adds (or refreshes) a library place from images already uploaded with
                                          //   POST /api/upload { dataUrl, name }; then name it in "place".
                                          //   Add "renameFrom": "Old name" to rename an existing place (images optional).
                                          //   "newPlaces": [ {...}, {...} ] adds several at once.
  "placeUse": "location",                // "location" = the shot happens there; "style" = borrow only its art style
                                          //   (then describe the actual setting in "scene")
  "camera": {                             // optional; the camera always frames everyone automatically
    "angle": "eye" | "low" | "high" | "top",
    "azimuth": 0,                         // degrees; 0 = straight on from the front, 30 = camera moved to screen-right
    "focal": 35                           // mm; 24 wide, 35 normal, 85 portrait
    // or exact: "position": [x,y,z], "target": [x,y,z]
  },
  // Or frame by shot size: "camera": { "size": "Close-up", "on": ["Asha"], "azimuth": 30, "angle": "eye", "focal": 65 }
  //   sizes: Extreme wide, Wide, Full, Medium full, Medium, Medium close, Close-up, Extreme close. Headroom and looking room are set for you.
  "light": { "from": "left",               // optional: front, left, right, behind, overhead, as the camera sees it, or null for even light
    "angle": -85, "height": 35,           // or exact degrees: angle 0 = from behind the camera, 90 = frame right, -90 = frame left
    "shadows": "soft",                    // soft or hard
    "tone": "neutral" },                  // neutral, warm or cool
  "actors": [{
    "character": "Name from the library (required)",
    "look": "Look name from that character's looks, optional",
    "x": 0, "z": 0, "y": 0,
    "facing": 0,                          // degrees: 0 faces the camera, 90 faces screen-right, -90 screen-left, 180 back to camera
    "pose": "Stand",                      // a pose preset or saved pose name; "custom" keeps a hand-made pose when updating
    "lookAt": "Another character's name, or \\"camera\\"",   // turns the head
    "joints": { "r_shoulder": [-90, 0, 0] },   // optional exact joint angles in degrees, applied on top of the pose (see Joints below)
    "reach": { "r_hand": [0.4, 0.78, 0.2] },   // optional: put a hand or foot AT a world position [x, y, z]; the limb bends to
                                          //   reach it. Keys: r_hand, l_hand (wrists), r_foot, l_foot (ankles). Easiest way to
                                          //   say "hands on the table", "hand on her head", "typing". Reach ~0.5 from the shoulder.
    "bodyOffset": [0, -0.45, 0],          // optional: shifts the hips (x, y, z); seated presets already lower them
    "note": "Acting direction for the image model: expression, gesture, what they hold",
    "scale": 1,                           // height multiplier (0.85 = shorter/younger)
    "hidden": false                       // true parks the character: kept in the shot with its pose, but not rendered,
                                          //   referenced or described. Use it to keep alternatives for the same spot.
  }],
  "props": [{
    "label": "wooden school desk",        // what it is (goes into the prompt), or "prop": "Name of a library prop"
    "shape": "box",                       // box cylinder sphere cone wall
    "x": 0, "z": 0.4, "y": 0,             // position of the bottom centre
    "w": 1.2, "h": 0.75, "d": 0.6,        // size in metres
    "rotation": 0,                        // degrees around the vertical axis
    // "shape" can also be a set piece, already built and sized: tree pine bush rock lamp floorlamp bench table chair sofa bed
    //   shelf door window house building fence car train rails sign clock stairs suitcase cup phone umbrella.
    //   Leave out w, h, d for its natural size. Lamps, windows and trains light the scene by themselves after dark.
    "glow": 1,                            // optional: how strongly it shines (0 to 4)
    "heldBy": "Ben", "hand": "right",     // optional: carried in that hand through the whole shot
    "end": { "x": 4, "from": 1, "to": 4, "ease": "out" },   // optional: it travels there; ease in, out, inout or linear
    "color": "brown"                      // red blue green yellow magenta cyan orange purple lime pink teal brown navy olive white grey
  }],
  "end": {                                // optional: how the shot is at its last frame. null removes it
    "move": "Push in",                    // Hold still, Push in, Pull out, Truck left/right, Crane up/down, Orbit left/right
    "camera": { "position": [x,y,z], "target": [x,y,z], "focal": 50 },   // or an exact end camera instead of "move"
    "actors": [{ "character": "Name", "x": 1.5, "z": 0, "facing": 90, "pose": "Walk", "note": "..." }]
                                          // only who changes, and only what changes. The start stays as it is.
  }
}

ACTING. A shot lasts "seconds". Figures move like people by themselves: they shift weight, wind up, overshoot and settle,
walk and run with planted feet, get up over their feet, turn head first, breathe and blink. You decide WHAT and WHEN:
  "seconds": 6,
  "acting": "natural",                    // natural, snappy, cartoon (squash and stretch), plain (straight blend)
  "onTwos": false,                        // true: figures move on every second frame, as in hand-drawn work
  "follow": "Ben", "handheld": 0.5,       // the camera travels with Ben and keeps his framing (with "end": it moves on to that framing); 0 to 3 of hand-held life
  "focus": { "depth": "soft", "on": "Asha" },   // deep, soft or shallow
  "backdrop": { "time": "dusk", "horizon": "hills", "ground": "paving" },   // the world in recordings (get_context lists them)
  "costumes": { "Asha": { "hair": "ponytail", "hairColor": "black", "skin": "#c98a5b", "top": "coat", "topColor": "mustard",
      "bottom": "trousers", "bottomColor": "navy", "shoes": "brown", "scarf": true, "accent": "cream", "hat": "none", "beard": "none", "glasses": false } }
                                          // hair: short bob long ponytail bun curly bald. top: shirt jumper jacket coat dress. bottom: trousers shorts.
                                          //   hat: none beanie cap brim. beard: none short full
  on an actor: "mood": "worried",         // neutral happy sad worried angry surprised determined tired
               "watch": "Ben",            // eyes and head stay on that person, on a prop of this shot by its label, or on "camera"
               "beats": [ { "at": 0.8, "act": "Look around" }, { "at": 2.5, "pose": "Stand", "x": 1, "z": 0.6, "facing": 40, "mood": "happy" } ]
                                          // "at" is when it starts; "seconds" is how long it takes. A beat also takes "joints" and "reach"
                                          //   (a hand to the letterbox, a pat on a head); so do end.actors
                                          // acts: Nod, Shake head, Look around, Shrug, Startle, Laugh, Catch breath, Jump
  in end.actors: "at": 3, "mood": "happy" // when they start toward their end; left out, it is timed for you
  in end.camera: "from": 1, "to": 4       // when the camera starts and settles; "size" works here too
Good acting is one clear idea at a time: a cause, a thought (the eyes move first), then the action, then a held pose so it can be read.
Start and end both on "Run" or "Walk" keeps them moving through the cut. Give about 1.3 m a second for a walk, 3 to 4 for a run.

DIRECTING. Open a scene wide, then go closer as it matters more. Keep the camera on one side of the line between two people, change the
angle by 30 degrees or the size clearly at every cut, keep travel in one screen direction, and vary the lengths.
view_move shows the acting as a sheet of moments: look at it before record_move. review_film checks the whole film and says why;
fix_note carries out a fix; add_coverage makes the shots of a conversation.

Poses: seated presets lower the body by themselves ("Sit (chair)" puts the hips ~0.5 above the
floor, so add a seat prop about 0.45 high under them; "Sit (floor, cross-legged)" sits on the floor).
A desk in front of a seated character: about 0.75 high, 0.35–0.45 in front of them (toward where they face).

Joints (angles are [bend, twist, side] in degrees, in each joint's own frame; the figure faces +z):
hips, spine, chest, neck, head, r_shoulder, r_elbow, r_wrist, l_shoulder, l_elbow, l_wrist,
r_hip, r_knee, r_ankle, l_hip, l_knee, l_ankle. Arms hang down at [0,0,0].
- shoulder bend: -90 raises the arm straight forward, +30 swings it back; side: right arm -90 / left arm +90 = straight out to the side
- elbow bend: -90 folds the forearm forward/up (hand toward the face when the upper arm is forward)
- hip bend: -90 lifts the thigh forward (sitting); knee bend: +90 folds the shin back (sitting)
- spine / chest / head bend: positive leans or nods forward, negative leans back; twist turns left/right
Use presets for the base, "reach" for hands and feet, and joints for the torso and head. A figure's own
right side is screen-left when it faces the camera. set_scene warns when a target is out of reach.
Always render afterwards to check.

Updating a shot (target "active"): send the full spec back. Keep each actor's and prop's "id"
from get_context so hand-made changes survive; an actor with "pose": "custom" keeps its joints.
Leaving out "actors" or "props" keeps the existing ones; leaving out "camera" keeps the camera.
A new "camera" also renews the end: a move such as "Push in" starts again from it. To keep the sun in one place, set "light" in the
first shot and leave it out of the next ones: its angles are as that shot's camera sees them, so repeating the numbers moves the light.

Workflow: call get_context first (library names, looks, places, poses, the active shot).
After set_scene, call render to SEE the blocking and check framing, overlaps and facing; fix and
set again if something is off. The user can change anything by hand at any time, so read the
current state again before you edit something you have not just made.

A WHOLE FILM, free, from the stage: new_film (a project of its own, with the cast), set_scene for each shot, view_move and review_film,
set_style (view_styles shows them side by side), then make_film with start true, and again without it until it is done. make_sound adds music, effects and footsteps to a film that has a draft.

Making pictures: get_models lists what is set up. generate asks for a frame, an end frame or a clip.
Free models on the user's computer start at once. Paid ones wait in Setter Stage until the user has
seen the price and said yes; you cannot approve them, so tell the user and use check_request.
view_frame shows a finished frame beside the set. Compare who stands where, missing or extra people,
swapped sides and cropping, then record what you saw with note_frame. Never generate again unasked.
The cut: get_cut and set_cut. Times are in seconds.
`.trim();
