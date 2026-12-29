# Setter Stage: a 3D animation studio and Claude animation skill

**Direct a film in 3D, pick how it is drawn, press one button.** Fifteen film styles, three starter films to take apart, and a whole MP4 made on your own computer without credits. When you want AI frames and clips, the same shots drive them.

Use it by hand, or as an **animation skill** for Claude and other AI agents: ask for a film, and the agent stages, directs and cuts 3D animation in the app while you watch. [How to set it up](#work-with-an-agent).

![One shot of a starter film drawn in all fifteen film styles](docs/styles.jpg)

Block a shot with posable figures, props, a camera and a light. Generate frames that follow it, with your own characters, outfits and places. Turn frames into clips, and cut the clips into a film with voice and music.

- **Fifteen film styles.** Noir, watercolour, comic book, cel, pencil storyboard, engraving, screen print, blueprint, neon, pixel and more. You see *your own* shot in all of them at once. Turn the settings and save the result as your own style.
- **Make the film.** One button records every shot, joins them with your music and saves an MP4. The starter films took one to three minutes each in full 1080p on the computer it was built on. Only shots you have changed are recorded again.
- **Starter films.** Three finished little films, 20 to 37 seconds, with their music. Open one, play it, change anything.
- **One sentence to a film.** Connect an agent and say *"Make a watercolour film about a postman who is afraid of a very small dog."* It has a guide for story, blocking, acting and checking, and you can take over at any point.
- **A second skill, for finished 3D.** [Blender film](#the-blender-film-skill) makes a short character film in Blender, with clothes, hair, a detailed place and full light. It takes your reference apart and shows what it needs from you first.
- **By hand or with an agent.** Every step works with the mouse and keyboard. If you like, any AI agent that speaks MCP can work on the same project beside you. It cannot spend money without your yes.
- **Your choice of engine.** Free on your own computer through **ComfyUI** or **Blender**, or in the cloud on your own **fal.ai** or **Higgsfield** account, with the price shown first. Frames and clips made anywhere else can be imported.
- **Nothing is hosted.** Setter Stage runs on your computer. Your projects stay there; only what you send to a cloud engine leaves it.

![Frames from the three starter films](docs/starters.jpg)

The figures are simple and doll-like on purpose: the stage is for staging, acting, framing and rhythm. For finished characters, send the same shots to an AI model, or use the [Blender film skill](#the-blender-film-skill).

![The Stage page: two people in a shot, with the shot list below](docs/stage.jpg)

![The Cut page: four recorded shots, trimmed on the timeline](docs/cut.jpg)


[![Watch the tutorial](docs/tutorial.jpg)](https://github.com/JUGGERNAUT1209/setterstage/releases/latest/download/Setter_Stage_tutorial.mp4)

**[Watch the tutorial](https://github.com/JUGGERNAUT1209/setterstage/releases/latest/download/Setter_Stage_tutorial.mp4)** (MP4, with chapters). It opens a starter film, then builds a small film from an empty stage: characters, set, camera, acting, more angles, style, cut and export.

**[Download for Windows](https://github.com/JUGGERNAUT1209/setterstage/releases/latest)**: get the zip under *Assets*, unzip it and double-click `SetterStage.bat`. Nothing else has to be installed. The program is not signed, so Windows may show a warning first. Tested on Windows 10 only.


## Start

Double-click **`SetterStage.bat`**. A copy made from the source sets itself up the first time, which needs [Node.js](https://nodejs.org) 22 or newer and takes a minute or two. Setter Stage opens in its own window. To stop it, choose **Quit Setter Stage** in the Project menu (top left). New here? Choose **Open a starter film** on the empty stage, or **Starter films** in the Project menu, then press **Make the film** at the top.

- **Local GPU:** open **Engines** at the top of the app and choose **Start ComfyUI**. Setter Stage finds your ComfyUI install and runs it in the background. If the ComfyUI desktop app is already open, it is used as is. The same menu has **Free graphics memory** and **Stop ComfyUI**.
- **Blender:** install it from blender.org. Setter Stage finds it in the usual place; if yours is somewhere else, give its folder in **Settings → Blender**.
- **Higgsfield:** make a key at console.higgsfield.ai and paste the key ID and secret, joined by a colon, in **Settings → Higgsfield**. Higgsfield keeps files for 7 days, and on accounts that are not enterprise its terms let it train on what you send and make.
- **fal.ai:** create an account at fal.ai, add credit and make an API key there. Paste the key in **Settings → fal.ai**. Setter Stage shows the price before each frame or clip. The key is encrypted for your Windows account and stays on this computer. Frames, references and prompts you generate with are sent to fal.ai, and uploaded pictures can be opened by anyone who has their link; Setter Stage asks fal.ai to delete them after one day.

## The four pages

| Page | Key | What it is for |
|---|---|---|
| **Stage** | 1 | Block the shot in 3D: cast, props, camera, light and movement |
| **Frames** | 2 | Generate, compare, star and fix still frames |
| **Motion** | 3 | Turn frames into clips |
| **Cut** | 4 | Edit every shot in order with voice and music, and export one MP4 |

The shot list along the bottom is the same on the first three pages. On Cut, the timeline takes its place.

## How a shot is made

1. **Library** (left). Add what the shot needs:
   - **Characters.** Each character has a description (who they are) and one or more **looks**: outfits or versions, each with its own reference images and description. Example: "Magical outfit" and "School uniform".
   - **Places.** A location reference (a classroom, a street) that keeps the background consistent across shots. Per shot, under **Generate → Place**, choose how its image is used: **Location** (the shot happens in that exact place) or **Art style only** (only its colours, lighting and rendering are borrowed; the place is not mentioned as the setting, so describe the setting in *Scene*).
   - **Props.** Objects with a reference image and a blocking shape.
2. **Block** (centre). Press the **plus** button on a character to place them, then pose and arrange.
3. **Frame.** In the **Camera** tab press **Frame everyone**, pick an angle and a lens, or switch the view to **Camera** and orbit.
4. **Generate** (right). Describe the scene, pick the place and a model, press **Generate frame**.
5. **Frames.** Star the frames you like (**B**), wipe one against another, edit with a prompt, upscale, or redo single characters under **Characters**.
6. **Motion.** Press **Animate this frame**, or go to the Motion page and pick what drives the clip.
7. **Cut.** Every shot is already in order. Trim, split, set speed and colour, add voice and music, and press **Export MP4**.

### Motion: two ways to make a clip

- **Start and end frames.** The clip starts on your frame. Add an end frame to control where it lands. **End on shot …** uses the next shot's first frame, so the two shots join without a cut.
- **References.** The clip is built from your character sheets, the place and any frames you add. Click a reference to leave it out. The prompt says what each picture is.

Describe one action, choose the camera, length and resolution. The button shows the price before you press it. **Continue from last frame** saves the end of a clip and uses it as the next start frame.

### Movement and light

With nothing selected, the Camera tab holds the **Movement** and **Light** of the shot.

- **Start and End.** Choose a move (push in, pull out, truck, crane, orbit) or **Hold still**, then switch to **End** to place the camera, move people or change their poses for the last frame. The start stays as it was. **Play** shows the move, and **Record as a clip** makes a free clip of the stage to stand in until you have a real one.
- Under **Generate**, choose **End of the shot** to make the matching end frame. The start frame is sent with it so the set and cast stay the same.
- **Light.** Drag the dial to say where the light comes from, and choose soft or hard shadows and a neutral, warm or cool tone. The stage shows it and the prompt describes it.

### Directing: acting, framing and the film check

The stage follows the working rules of animators and film crews, so a rough shot already moves and cuts like a film.

- **Acting.** Select a character and give them a **mood**, someone to **watch**, and a list of what they do and when: a gesture (nod, shrug, startle, laugh, jump…), a new pose, or a place to go. People wind up before they move, lean before they stand, plant their feet when they walk, pass the pose a little and settle, and breathe and blink in between. Hair and cloth follow a moment later.
- **Animation** sets the style for the shot: **Natural**, **Snappy**, **Cartoon** (bigger wind-ups, squash and stretch) or **Plain** (straight from pose to pose). It can also move on every second frame, like drawn animation.
- **Framing.** Choose a shot size by name, from *Extreme wide* to *Extreme close*. Headroom and looking room are worked out from where the person stands and faces, and camera moves keep the heads in the picture.
- **Camera feel.** Depth of field, who to focus on, who to follow, and a handheld touch.
- **Backdrop and costume.** Give the shot a time of day, a horizon and a ground, add set pieces (lamps, trees, furniture, a train…), and dress each character in the library. This look is for the stage and recordings. Pictures sent to AI models still use the plain, colour-coded set.
- **Film check** reads each shot and the cut into it: headroom, looking room, cutting at a joint, hidden faces, the 180° line, the 30° rule, screen direction, eyelines, matching action and rhythm. Every note says why, and most have a button that puts it right. They are guides, so ignore one when you break the rule on purpose.
- **Cover this conversation** adds a wide, two over-the-shoulder shots and two close-ups of two people, all from one side of the line between them.

### Film styles and Make the film

- **Film style** is the palette button above the stage. It belongs to the whole film and shows in recordings, and on the stage while you look through the camera with nothing selected and the figures dressed. Select something and the plain stage comes back, so you can see what you are doing. Each style has its own settings, such as line weight, paper colour or texture. **Save as my style** keeps it for all your projects. **Ask AI models for this style too** writes its description into the style text of your unlocked shots.
- The styles are drawn from the set itself. Setter Stage knows where every surface is and which way it faces, so outlines follow the shapes and stay steady when things move.
- **Make the film** (top right) offers a quick draft in 540p or the full 1080p. Finished clips from an AI model or a camera are used where a shot has one, if you want. Setter Stage has to stay open while it works.

### Blender

The Camera tab can also hand the shot to Blender: **Render frame**, **Render move**, or **Open in Blender** to go on by hand. **Save as .glb** writes the set, figures, camera and movement for any 3D program, and does not need Blender. The shot goes over as the stage shows it: with the shirt button on, dressed figures, the ground, the hour of the day and lit lamps; with it off, the plain figures. Film styles, clouds, stars and focus blur stay in Setter Stage, and a mouth keeps its first shape through a move. These are the stage's own doll-like figures, not finished characters.

### Checking a frame against your set

On Frames, **Compare → Your 3D set** lays the set over the picture. **Check** counts the people and compares their places with the stage: someone missing, someone extra, standing elsewhere, or a different crop. It uses a 7.5 MB model from Google that Setter Stage downloads only when you agree, and runs on your computer. Once it is there, new frames are checked by themselves. It cannot tell who is who, and it can be wrong, most often with stylised characters. A connected agent can look at the frame as well and leave its notes.

### The cut

Each shot uses its starred clip, else its newest clip, else its still, so an unfinished film plays as an animatic. Click a take on the left to use that one instead.

- **Trim and order.** Drag a clip to move it and its edges to trim; **Esc** cancels. Edges also move with the arrow keys (one frame, with **Shift** one second). **S** splits at the playhead and **Delete** removes a piece.
- **Each shot** has speed, dissolve, fades, colour and clip volume.
- **Sound.** Music and voice have their own tracks. Drag voice clips to place them; the music drops while the voice speaks. The export can set the loudness for online video, with one steady change that keeps quiet scenes quiet.
- **Sound from an agent.** A connected agent can make a score in nine moods that turns where the picture does, background sounds (wind, rain, city…), effects (doors, a phone, a train…) and footsteps read from the acting. It is calculated on your computer, so it is free and needs no downloads. It is a sketch of a sound track, not recorded instruments, and it cannot make speech. It appears as **Music** and **Effects** on the Cut page, with a volume each, and follows the cut when you change it. An agent can also bring in sound files from your computer. Films up to 5 minutes.
- **Export MP4** uses the FFmpeg in `runtime/ffmpeg`, or one installed on your computer. Earlier exports are listed under the Export button.

### Posing

| You want to | Do this |
|---|---|
| Move or turn a whole character | Click them once, then drag the arrows (**W** move, **E** turn, **R** resize) |
| Move a hand or foot | Click the character again on the forearm or shin, then drag the arrows. The whole limb follows |
| Crouch, sit or lean | Click the pelvis and drag it. The feet stay planted and the knees bend. Untick *Keep feet planted* to lift the whole body |
| Bend the torso or tilt the head | Click the waist, chest, neck or head and drag |
| Rotate one joint exactly | Select the part and press **E** for rotation rings, or use the sliders |
| Start from a preset | Pose chips in the Character tab. **Save pose…** keeps your own poses in the library |

**Cast bar.** Above the 3D view is a chip for every character in the shot. The eye on a chip hides or shows that character (or press **H** with them selected; **Shift+H** shows everyone; **Alt+click** an eye to show only that one). A hidden character keeps its place, pose and notes, but is left out of renders, references, prompts and the character pass. Use it to park alternatives for the same spot and switch between them. **Remove** in the Character tab deletes one for good.

Names float above the figures (toggle them with the tag button in the toolbar). They never appear in renders.

**Closing panels.** The three panel buttons at the top right close and reopen the left panel, the shot list and the right panel. Drag the line beside a side panel to change its width. **P** closes or opens both side panels at once. The app remembers what you closed.

**Locking a shot.** Choose **Lock design** in a shot's menu to lock it. A locked shot keeps its blocking, camera, scene and style text, prompt and place exactly as they are, and an agent can't change it either. You can still generate from it, change the engine or seed, and work with its results. Duplicate it to try variations; the copy starts unlocked.

**Props in the shot.** The Props tab lists library props at the top and, under **In this shot**, every prop placed in the current shot, including plain blocks and ones an agent set up. Click one to select it in the 3D view.

Shortcuts: **1–4** pages · **W / E / R** move, rotate, scale · **C / F** camera, free view · **G** guides · **H** hide · **P** side panels · **B** star · **← →** previous, next take (on Cut: one frame, with Shift one second) · **Space** play · **Ctrl+Z**, **Ctrl+Shift+Z** undo, redo · **Ctrl+D** duplicate · **Del** remove · **Esc** cancel a drag, deselect · **F** on the other pages: full screen. Hold **Ctrl** while dragging to snap (0.25 m, 15°). Undo never deletes a finished render, and a deleted project can be put back from the Project menu.

## Models

| Model | Where | Likeness | Pose accuracy | Notes |
|---|---|---|---|---|
| Exact pose, one character at a time | Local (+ any engine for pass 2) | One sheet per character | Exact | **Best for groups.** Pass 1 locks pose and depth. Then each character is redrawn on its own and only its changed pixels are pasted back |
| Exact pose, everyone at once | Local | Up to 9 sheets | Exact | Faster, but identities can blend with 3 or more characters |
| FLUX.2 [dev] | Local | Up to 9 sheets | Good | Strong likeness, looser poses. Non-commercial licence |
| FLUX.2 [klein] 9B | Local | Up to 3 sheets | Good | Fast drafts |
| Z-Image ControlNet | Local | Text only | Exact | Pose and layout studies |
| Blender render | Local | None: the stage's own figures, dressed or plain | Exact | Clean renders of the stage, for guides and animatics |
| Muse Image 2.0 | Higgsfield | Up to 9 sheets + guide | Not measured | Low cost |
| Nano Banana and others | fal.ai | Up to 11 sheets + guide | Good | Nano Banana 2.1 is the strongest for character consistency |


Every generation renders these from the shot camera: a colour-coded **guide**, an **OpenPose** map, a **depth** map and a **mask**. They are shown at the bottom of the Generate tab and can be downloaded. The exact inputs of every job are kept in `data/renders/<job>/`.

## Changing characters without touching anything else

On Frames, choose **Characters → Redo one at a time…**. Each character gets a card.

1. Press **Generate** on a character (pick the look, the engine and how many takes).
2. Click a take to preview it in the picture. The tick approves it, the cross discards it.
3. **Save as new frame** when you are happy. Characters you did not approve keep their original look.

**Why it does not glitch the background:** a take is a redrawn crop of the image, and Setter Stage only pastes a pixel when both are true:

- it is inside that character's **region** (automatic from the 3D layout, never covering another character or prop), and
- the take **actually changed** it, compared with the exact crop the model was given.

Before comparing, the take is aligned to the original and colour-matched to it. So the background, nearby characters and objects in front stay exactly as they were. The green tint shows what a take will paste.

**When you want full control**, click **Paint region** on a card:

- **Paint** marks where changes are allowed. **Protect** removes an area so it can never change, for example a desk in front of the character.
- Scroll to zoom, hold **Space** or the middle mouse button to pan, **[ ]** changes the brush size, **Ctrl+Z** undoes a stroke.
- Paint the region when the picture does not match the 3D layout, for example on a single-pass image where the model moved people.

If a take redrew its surroundings too, the card says so and pastes the whole region instead. Try another take or paint a tighter region.

**Characters → Redraw all automatically** runs the same thing hands-off for every character.

### Replace characters (one edit of the whole image)

Generate the scene first, then fix likeness with one whole-image edit. Choose **Characters → Replace on the whole image…**. It shows:

- **The upload order.** @img1 is this image, then one sheet per visible character, left to right. **Save sheet** downloads each one.
- **A short positional prompt** built from the 3D layout, for example "Replace the left character with @img2 and the right character with @img3. Maintain the art style… No black line art…". Three people are left/middle/right. More than three are "the second character from the left", and so on. You can edit it.

**Replace characters** sends the edit to the cloud engine you pick, and the result lands with the shot's frames. **Copy prompt** is for running the same edit in another editor: add the images in the order shown and paste the prompt.

Left/right come from the shot's current 3D layout. If you moved the camera or the characters since the image was made, check the order before you run it.

## Work with an agent

Any AI agent or app that supports MCP can work on the project that is open: Claude, or another one. Setter Stage does everything without one, too.

- **As a Claude Code animation skill:** start Setter Stage, then open its folder in Claude Code and allow the `setterstage` server when it asks. The skill and the connection are already in the folder, and so is the [Blender film skill](#the-blender-film-skill).
- **ChatGPT and Codex:** not tested. The ChatGPT website cannot use it, because it only connects to servers on the internet and this one runs on your computer. OpenAI's guide says Codex and the ChatGPT desktop app can start local MCP servers, so the setup below may work there.
- **Connect:** press the sparkles button (top right), copy the setup and add it to your agent's MCP settings. `mcp/setterstage-mcp.js` is the server; it talks only to Setter Stage on this computer.
- **Ask for a film**, with Setter Stage open: *"Make a noir film about a cook who has lost her knife."* The agent reads the guide in `skills/setterstage`, opens a new project, writes and blocks the shots, checks them, picks a style and makes the MP4. Agents that list prompts also show it as **A film from one sentence**. How good the film is depends on the agent, so expect to change things. In our one full test, an agent made a complete 44-second film of twelve shots this way. The story and the shots worked; it had no sound, and a dog built from simple shapes slid instead of walking.
- **Ask for a shot:** *"Set up a new shot: two friends sit at the front desk, a third half asleep behind them. Low angle, light from the window on the left."*
- **While the film records**, the agent has to wait, so that nothing changes in front of the camera.
- **It can** read your library and shots, build and change the blocking, light, movement and end poses, render the stage, record a move, ask for frames and clips, look at results and leave notes on them, and edit the cut.
- **It cannot spend your money.** Work on a cloud engine appears as a card with the price, and nothing is sent until you press **Generate** there. Free work on your own computer starts at once.
- **You stay in charge.** What it changes can be undone, a locked shot cannot be changed, and you can edit by hand at any moment.

## The Blender film skill

![Four shots of a 10-second film made with the skill: a postman, a shadow with pointed ears, his face, and a very small dog](docs/blender-film.jpg)

`skills/blender-film` is a second animation skill for Claude Code. It makes short storybook-style character films in Blender, and does not need Setter Stage to be open.

- **It starts with your reference.** Give it a picture or a clip and it takes it apart: light, colour, character, clothes, movement, lens and cutting, measured where that is possible.
- **Then it shows what it needs from you.** One page lists what you have to supply, what happens without it, and what each choice does to the quality and the work.
- **It stops for your yes** at the moodboard, at one finished still and at the rough film, before the long render.
- **It is not one click.** The character, the place and the acting are made by hand for each story. Expect a few rounds of fixes, and about an hour of rendering for 10 seconds on an RTX 2070.

You need Claude Code, [Blender](https://www.blender.org/download/), the free [MPFB](https://extensions.blender.org/add-ons/mpfb/) add-on, Python 3, FFmpeg and a graphics card. Open this folder in Claude Code, or copy `skills/blender-film` into `.claude/skills` in your user folder, then ask: *"Make a 10-second film about a postman who is afraid of a very small dog."*

**[Full guide](docs/blender-film.md)**: setup, the stages, which skill to use when, what it cannot do, and the two example films.

## Custom ComfyUI workflows

Any ComfyUI graph can become a model:

1. Set node titles so Setter Stage knows where to put its inputs: `sf_prompt`, `sf_negative`, `sf_seed`, `sf_size`, and on **Load Image** nodes `sf_guide`, `sf_pose`, `sf_depth`, `sf_mask`, `sf_blocking`, `sf_base`, `sf_ref1` … `sf_ref16`. A graph with a Load Image node titled `sf_start` (and optionally `sf_end`) becomes a video model on the Motion page. The placeholders `{{prompt}}`, `{{seed}}`, `{{width}}`, `{{height}}` also work in any text field.
2. Use **Workflow → Export (API)**.
3. Import the file in **Settings → Workflows**.

## Reliability

- Projects and the library save automatically.
- Jobs are remembered. If Setter Stage is closed while ComfyUI or the cloud is still working, the result is picked up the next time it starts.
- The app answers only pages opened on this computer, and your settings and sign-in cannot be read through its file links.
- A crash in one panel shows a message with **Try again** instead of blanking the app.

## Data

Everything is in `data/` (change the location with the `SETTERSTAGE_DATA` environment variable):

| Path | Contents |
|---|---|
| `library.json` | Characters, looks, places, props, saved poses |
| `projects/*.json` | Shots, poses, cameras, results |
| `uploads/` | Reference images, painted regions |
| `outputs/<project>/<shot>/` | Generated images and clips (`charpass/` holds character takes; `outputs/<project>/cuts/` holds exports) |
| `renders/<job>/` | The exact images and prompt sent for each job |
| `trash/` | Projects moved to the trash |
| `comfyui.log` | Log of the ComfyUI that Setter Stage started |

To move Setter Stage to another drive, copy the whole folder. To update, unzip the new version beside the old one, quit Setter Stage and copy your old `data` folder into the new one.

## Changing the code

Run `npm install`, then `npm run build`. `npm test` starts the real server on a temporary data folder with stand-ins for ComfyUI and the cloud engines; it needs no keys and costs nothing. `node tools/get_ffmpeg.mjs` fetches the video exporter (Windows).

Setter Stage is made and tested on Windows. On macOS and Linux, `npm install` and `npm start` should run it, but this has not been tested, and cloud keys are kept only until it closes.

## Credits

**Setter Stage is built with** [three.js](https://github.com/mrdoob/three.js), [React Three Fiber](https://github.com/pmndrs/react-three-fiber), [drei](https://github.com/pmndrs/drei), [React](https://github.com/facebook/react), [zustand](https://github.com/pmndrs/zustand), [Express](https://github.com/expressjs/express), [Vite](https://github.com/vitejs/vite) and its [React plugin](https://github.com/vitejs/vite-plugin-react), [concurrently](https://github.com/open-cli-tools/concurrently), the [Model Context Protocol SDK](https://github.com/modelcontextprotocol/typescript-sdk) and the [fal.ai client](https://github.com/fal-ai/fal-js) (all MIT), [Lucide](https://github.com/lucide-icons/lucide) icons (ISC), [MediaPipe](https://github.com/google-ai-edge/mediapipe) for counting people in a frame, with Google's EfficientDet-Lite2 model, downloaded when you ask for that check (both Apache-2.0), and the typefaces [Inter](https://github.com/rsms/inter) and [IBM Plex Mono](https://github.com/IBM/plex) (OFL-1.1) from [Fontsource](https://github.com/fontsource/font-files).

**The Windows package also carries** [Node.js](https://github.com/nodejs/node) (MIT) and [FFmpeg](https://github.com/FFmpeg/FFmpeg) (LGPL v3 build from [FFmpeg-Builds](https://github.com/FFmpeg-Builds/FFmpeg-Builds)), both unmodified. `THIRD_PARTY_LICENSES.txt` in the package holds their licences and those of every library, also the ones these libraries bring along.

**It can work with** [ComfyUI](https://github.com/comfyanonymous/ComfyUI) and [Blender](https://github.com/blender/blender), which you install yourself.

**The Blender film skill uses** [MPFB](https://github.com/makehumancommunity/mpfb2) for people, [Poly Haven](https://polyhaven.com) for surfaces, plants and lamps, and [Quaternius](https://quaternius.com) for the dog in its example. You download these yourself or say yes first; none are included. For moodboards it finds public-domain paintings at [The Met](https://www.metmuseum.org) and the [Cleveland Museum of Art](https://www.clevelandart.org); the four in its example are from The Met, by Fitz Henry Lane, Eugène Boudin, Giacomo Ceruti and Domingo y Marqués. Its list of sources also names [ambientCG](https://ambientcg.com), [Poly Pizza](https://poly.pizza), [Mixamo](https://www.mixamo.com) and [Freesound](https://freesound.org).

**Ideas came from** two projects worth a look. No code or text was taken from either.

- [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) by Lemomo (LemoLab): a toolbox of film styles, each with a finished demo film. It is why Setter Stage has film styles, starter films and films from one sentence.
- [Bloodshot](https://github.com/anomalyco/bloodshot) (MIT): a code-first film studio. Comparing Setter Stage with it led to the hand-and-agent studio and the one-button film.

**The tutorial video** is narrated by [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT). The music of the starter films was written in code for Setter Stage, and so were its sound effects: no recordings or samples are used.

## License

Setter Stage is free software under the [GNU AGPL, version 3 only](LICENSE). You may use, change and share it, also for paid work. If you share a changed copy, or let people use one over a network, you must offer them its source under the same licence. Films and pictures you make with it are yours.
