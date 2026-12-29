---
name: blender-film
description: Make a short, cinematic, storybook-style character film in Blender from an idea or a look reference, using free humans, clothes, sets and hand-timed acting. Starts by taking the reference apart (reverse engineering), then shows the person exactly what it needs from them and what each choice costs in quality and time, before building anything. Use this whenever someone wants an animated short, an animation skill, a 3D character scene, a Pixar-like or storybook shot, a character that walks, reacts or acts, "make this look like this reference", "how would I make something like this", "break this video down", or a moodboard-to-film workflow in Blender, even if they never say Blender. Not for charts, motion graphics, product spins or AI video generators. If the setterstage skill is also here, use that one for a quick film with simple figures or one of its drawn styles, and this one for a finished 3D look.
---

# Blender film

An idea becomes a film in stages, with the person deciding at each stop. The kit in `scripts/` holds what is the same in every film: a poseable person, walking, cloth, fur, cameras, rendering, checks. What is never the same is **this** character, **this** place and **this** acting. Those are written by hand for each story, and that is where the quality comes from. So a film is not one click: plan a few rounds of fixes, and say so at the start.

Two worked examples: `examples/postman/` is a finished 10-second film (sun, four shots, a dog), the standard to aim for. `examples/lamp/` is a 6-second night film taken as far as the rough. Read the nearer one when unsure how far to push something.

Everything runs through one command: `python <skill>/scripts/film.py` (run it bare for the full list). Pass paths in quotes.

## The stages

Do not skip a stop. Each one is cheap to change at that point and expensive afterwards.

| Stage | You make | Stop? |
|---|---|---|
| 1 Take apart | what the reference is really made of | |
| 2 Ask | `What_I_need.html` + the few questions that matter | **Yes: their answers** |
| 3 Moodboard | one picture: look, colours, place, people, the beats | **Yes: approve the look** |
| 4 Still | one full-quality frame, side by side with the reference | **Yes: approve the still** |
| 5 Movement | acting strips, then the rough film | **Yes: approve the rough** |
| 6 Final | full render, checked | deliver |

If the person says "just do it", make the choices yourself, state them in a few lines, and still show the still and the rough: those two catch what words cannot.

### 0. Check the computer (needed before stage 4; questions and moodboard work without it)
`film.py setup --blender PATH`. It reports Blender, MPFB (the free human generator), graphics card, ffmpeg and disk space. Missing pieces are free; say what each is and its size, and get a yes before downloading. If another program is using the graphics card, wait for it.

### 1. Take the reference apart
Read `references/breakdown.md`. Run `film.py takeapart DIR FILES` on every picture or video they gave, **look at the sheets it makes**, then describe the twelve parts: beat, character shape, face, clothes, hair or fur, place, surfaces, light, colour, lens and framing, movement, cutting. Say what each part is *made of* and how it will be built here. Measured facts beat adjectives: "average shot 2.4 s, shadows blue, contrast 38" rather than "cinematic".

No reference? Then there is nothing to take apart: invent the film first, fill the twelve parts with what *you* are after, and leave `references` empty (the page changes its wording). "Surprise me" means you choose the beat, the person and the place; offer it as one story told in four sentences, two other stories in one line each, and ask at most two things.

### 2. Ask, and show what the quality depends on
Read `references/questions.md`. Write `plan/brief.json`, run `film.py sheet DIR`, open the page for them. It shows the reference taken apart, what you need from them, your picks already chosen, what each choice does to quality and time, and what the kit will not do. Then ask the two to four questions that change the film most, in chat or with a question tool, and say in the same message what they must supply, what happens if they skip it, and that the character, place and acting are made by hand with a few rounds of fixes. Do not ask what you can sensibly decide; a person who has to answer fifteen questions stops answering.

Wait for the answers before building.

### 3. Moodboard
Read `references/moodboard.md`. One picture, not a list: every beat as a drawn frame, the character as a silhouette, light and colour, the real materials. Look at it before sending it, fix it, and say in words that it is a drawing of the plan, not of the finished 3D look.

### 4. Still
`film.py new DIR`, then write `story/character.py`, `story/set.py`, `story/scene.py`, and in `story/perform.py` the walk plus the one pose this frame needs. Read `references/building.md` first. Run `character`, `set`, `act`, `scene`, then `still DIR FRAME --draft` until it is right, then without `--draft`. Check the figure from several sides with `film.py snap` before dressing the set.

Build the **hardest storytelling frame**, not the easiest. Compare with `film.py compare DIR still reference` *and* with your eyes, fix, then show it beside the reference and name what is still weaker.

### 5. Movement
Read `references/craft.md` again. Write the beats with frame numbers in words at the top of `story/perform.py`, then the numbers. Work cheapest first:
`strip bare` (seconds) → `act` and `strip dressed` (cloth) → `scene` and `keys` (every shot, both sides of every cut) → `check` → `rough`.
Watch the rough yourself as pictures: is each beat readable with no explanation? Fix that before showing it.

### 6. Final
`film.py estimate DIR` first and tell them the time. After their yes, run `film.py full DIR` in the background; it resumes if stopped. Render the frames around each cut first when unsure. Then `film.py check DIR`, look at a sheet of the finished frames, and deliver `Film.mp4`.

## Being straight with the person
- Tell them what is weaker than the reference, every time. They will see it anyway.
- Never call it finished on the strength of a check passing. Look at the frames.
- Say clearly what was tested and what was not.
- Take a reference's craft (light, shape, rhythm), not its characters, story or trademarks. If they want a known character, offer an original one that has the same feeling.
- Record where every asset came from and its licence (`references/sources.md`).

## Read when
| File | When |
|---|---|
| `references/breakdown.md` | stage 1, any "how is this made" question |
| `references/questions.md` | stage 2; the format of brief.json |
| `references/moodboard.md` | stage 3 |
| `references/building.md` | before writing any file in `story/` |
| `references/craft.md` | before drawing the beats, and before timing, posing, framing or cutting |
| `references/sources.md` | before downloading or crediting anything |
