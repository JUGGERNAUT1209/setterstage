# The Blender film skill

A skill for Claude Code that makes a short, storybook-style character film in Blender: a person with their own face, clothes and way of moving, in a detailed place, with cameras, light and cuts. It works on its own; Setter Stage does not have to be running.

![Four shots of the example film: a postman walks with a letter, a shadow with pointed ears reaches his shoes, he sees it, and he leaps back from a very small dog](blender-film.jpg)

*The postman, 10 seconds, four shots. Its story files are in [`examples/postman`](../skills/blender-film/examples/postman).*

**It is not one click.** The kit holds what is the same in every film: a poseable person, walking, cloth, fur, cameras, rendering and checks. The character, the place and the acting are written by hand for each story, by the agent, and need a few rounds of fixes with you.

## Which skill to use

| | Setter Stage skill | Blender film skill |
|---|---|---|
| You get | A film of 20 to 40 seconds with simple figures, in one of fifteen drawn styles | A film of about 5 to 20 seconds with a finished 3D look |
| Time | Minutes to record | Several rounds of work, then about an hour of rendering per 10 seconds (RTX 2070, 1080p) |
| Needs | Setter Stage open | Blender, and a graphics card for final frames |
| You can take over | In the app, at any point | In Blender, or by asking for changes at each stop |

## What you need

- [Claude Code](https://claude.com/claude-code). Other agents that can read a skill folder and run commands may work, but this has not been tested.
- [Blender](https://www.blender.org/download/). Made and tested with 5.3; the setup accepts any version, and 4.5 or newer should work.
- [MPFB](https://extensions.blender.org/add-ons/mpfb/), the free human generator for Blender. Download its zip. The skill puts it in a Blender profile of its own, so your normal Blender stays as it is.
- [Python](https://www.python.org/downloads/) 3 and [FFmpeg](https://ffmpeg.org/download.html), both available on the command line. Nothing else has to be installed for Python.
- A graphics card. 8 GB of memory is enough. Without one, a final frame takes minutes.
- Edge or Chrome, for the moodboard picture.

It has only been run on one computer: Windows 10 with an RTX 2070.

## Install it

**Only in this folder:** open the Setter Stage source folder in Claude Code. The skill is already there.

**Everywhere:** copy the folder `skills/blender-film` into the `.claude/skills` folder of your user folder, so that you have `.claude/skills/blender-film/SKILL.md`, and start a new session.

The Windows download of version 0.7.0 was made before this skill. Get the skill from the source: **Code → Download ZIP** on the project page.

The first time, tell Claude where Blender and the MPFB zip are, or run it yourself:

```
python skills/blender-film/scripts/film.py setup --blender "PATH TO BLENDER" --mpfb "PATH TO MPFB ZIP"
```

It reports Blender, MPFB, the graphics card, FFmpeg and free disk space, and says what is missing.

## Use it

Type `/blender-film`, or just ask:

- *"Make a 10-second film about a postman who is afraid of a very small dog."*
- *"Here is a clip I like. How is it made, and what would you need from me to make something like it?"*
- *"Grandpa and a kite. Surprise me."*

It works in stages and stops for you, because each stage is cheap to change at that point and expensive later.

| Stage | What you get | It waits for you |
|---|---|---|
| 1. Take the reference apart | What your picture or video is made of: beat, character shape, face, clothes, hair, place, surfaces, light, colour, lens, movement and cutting. What can be measured is measured | |
| 2. What I need from you | A page with that breakdown, what you have to supply, its own picks already chosen, and what each choice does to the quality and the work. Then two to four questions | **Your answers** |
| 3. Moodboard | One drawn picture of the look, the character and every beat | **Your yes to the look** |
| 4. Still | One finished frame, beside your reference | **Your yes to the still** |
| 5. Rough film | The whole film, half size: acting, framing and cuts | **Your yes to the rough** |
| 6. Final | An estimate of the time, then the full render. It can be stopped and continued | |

![An example moodboard: an old man walks his kite along a sea wall, with five drawn beats, a silhouette, paintings and colours](../skills/blender-film/templates/moodboard/example.jpg)

*A moodboard it made for "Grandpa and a kite. Surprise me." It is a flat drawing of the plan, not a preview of the 3D look.*

## What the quality depends on

| Needed | From | If it is missing |
|---|---|---|
| One clear beat: something changes and somebody reacts | You, or choose from its ideas | A picture that moves, and nothing to remember |
| A look: one to five references, or a yes to its moodboard | You | It guesses your taste, and you lose a round |
| Who the character is, with one odd thing about them | You | A default figure |
| A yes at the still and at the rough | You | Faults are found after hours of rendering |
| This character, place and acting, made by hand | The agent | This is most of the work |
| Sound | You, or leave it silent | It plays silent. A `sound.wav` in the film folder is added to the video |

## What it can and cannot do

- **Has been done:** one person walking, stopping, turning, noticing, sighing, leaping and touching a post; jackets, long coats, hats, bags and scarves; hair and short fur; a street by day and by night; lamps that switch; a small animal that reacts.
- **Not tried yet, so expect extra rounds:** objects moved in the hand, tight strings, someone being lifted, rooms, wide landscapes, rain, fog, and upright video for phones.
- **It will say no to:** speech with matching lips, crowds, running animals, long loose hair in wind, two people touching, a real person's face, and copies of a studio's characters. It offers the nearest thing that works.

## The two examples

- **`examples/postman`** is the finished film above: sun, four shots, a dog. To build it again you need the Shiba Inu from [Ultimate Animated Animals](https://quaternius.com/packs/ultimateanimatedanimals.html) by Quaternius, saved as `downloads/dog/shiba.glb` in the film folder.
- **`examples/lamp`** is a 6-second night film: a woman, a street lamp that goes out, and one tap. It was taken as far as the rough film, not the full render.

Start from one of them, or from a small blank story:

```
python skills/blender-film/scripts/film.py new "my film" --like lamp
```

Run `film.py` with nothing after it for the full list of commands. The films you make stay in the folder you name.

## Where things come from

No models or surfaces are included. The skill lists what it wants to download, with sizes, and asks first.

- People and their clothes: [MPFB](https://extensions.blender.org/add-ons/mpfb/). Characters exported from it are CC0.
- Surfaces, plants and lamps: [Poly Haven](https://polyhaven.com), CC0.
- Animals: [Quaternius](https://quaternius.com), CC0.
- Paintings for moodboards: [The Metropolitan Museum of Art](https://www.metmuseum.org) and the [Cleveland Museum of Art](https://www.clevelandart.org), public domain. The four in the example moodboard are by Fitz Henry Lane, Eugène Boudin, Giacomo Ceruti and Domingo y Marqués, from The Met.

The skill has the same licence as the rest of the project, [AGPL-3.0](../LICENSE). The films you make are yours.
