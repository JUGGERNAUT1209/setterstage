---
name: setterstage
description: Animation skill. Make a short 3D animated film in Setter Stage from one sentence, or block, direct, restyle and cut shots in it. Use when the user asks for a film, an animation, an animatic, a previz, a storyboard or a scene and Setter Stage is connected. Everything here is drawn by the 3D stage on the user's computer and costs nothing.
---

# A film from one sentence

The user says something like *"Make a noir film about a cook who has lost her knife."* You write it, block it, direct it, look at it, fix it and hand over one MP4. The user can take over by hand at any point.

Setter Stage must be open. If a call says its window is not open, ask the user to start it. If a call says the window has not answered, it is busy: wait a minute and call again, and do not start the film a second time.

## Before you start

1. Call `get_context`. It gives the library, the open project, the film styles and **the scene format**. Read the ACTING and DIRECTING parts.
2. Settle the story in your head. Ask the user only if the sentence cannot be filmed without an answer. Otherwise choose, and say what you chose.

## Story

- One want, one obstacle, one turn, one last picture. Twenty to forty seconds, five to ten shots.
- Two people at most in a first film. Tell it with looks, distance and objects. Everybody in it, animals too, has to be a person or something you can build from set pieces and plain shapes; built things slide, they do not walk, so keep them still or hide their feet. There is no dialogue unless the user brings voice recordings.
- Give one object a job: a suitcase, a phone, an umbrella. Let the ending use it.
- Before you build, write one line per shot: size, who, what changes, seconds. If nothing changes in a shot, cut it.

## Build

1. `new_film` with a title and the cast. Give each person a costume whose colours differ from the other's and from the set.
2. Write **one** set as a list of props and use the same list in every shot, so nothing jumps between cuts. Put a backdrop on every shot.
3. `set_scene` for each shot: target `active` for the first, `new` for the rest. Always give `seconds`, `camera`, `focus`, and for each person `mood`, `watch` and `beats`.
4. For somebody who touches something, give the beat a `reach` to that point. For somebody who looks at a thing, `watch` its label. Forgot a person? `add_cast`, not a second `new_film`.
5. Vary the size at every cut. Open wide, go close when someone decides or finds out, and end wide or on the object. Stay on one side of the line between two people.
6. Someone who is still at the end of one shot starts the next in the same place and pose.

Good acting: cause, thought (eyes first), action, held pose. One idea at a time. Leave half a second of stillness before a cut.

## Look, every time

- `view_move` for every shot. Check that faces can be seen, heads are in the picture, nobody walks through furniture, hands reach what they should, and the action reads without the title.
- `review_film` for the whole. Fix what is wrong with `fix_note` or `set_scene`. Keep a broken rule only on purpose, and say so.
- Be hard on it. If a stranger could not say what happened in a shot, block it again.

## Style

`view_styles` shows a shot in every film style. Pick the one that suits the story, or the one the user named, with `set_style`. Its settings can be turned, and `saveAs` keeps the result as a style of the user's own.

## Make it

1. `make_film` with `start: true, quality: "draft"`. Call it again without `start` every 20 to 30 seconds until it is done.
2. Check the timing with `get_cut`. Then `make_film` with `quality: "full"`. Shots that have not changed are not recorded again.
3. Tell the user where the film is, that it is silent unless they add music or voice on the Cut page, what you chose for them, and one thing you would try next.

## Do not

- Do not change a project the user already has when they asked for a new film. `new_film` opens its own.
- Do not unlock a locked shot, and do not call `generate` with a paid model unless the user asked for AI frames. Paid requests wait for the user's yes in Setter Stage.
- Do not say it is finished before you have looked at it.
