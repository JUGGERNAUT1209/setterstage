#!/usr/bin/env node
// Setter Stage connector (MCP, stdio). Lets any agent work on the project open in the Setter Stage
// window: block shots, ask for frames and clips, look at results and edit the cut. It only talks to
// the Setter Stage server on this machine (127.0.0.1). Paid work waits for the user's yes in the app.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { soundInfo } from '../server/sound.js';

const BASE = process.env.SETTERSTAGE_URL || 'http://127.0.0.1:3001';

const agentName = () => { const c = server.server.getClientVersion(); return c?.title || c?.name || ''; };
async function call(type, payload = {}) {
  let r;
  try {
    r = await fetch(`${BASE}/api/bridge/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, payload, who: agentName() }) });
  } catch {
    throw new Error(`Setter Stage is not running. Ask the user to start it (SetterStage.bat in the Setter Stage folder), then try again.`);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Setter Stage error (HTTP ${r.status})`);
  return j;
}
const doc = async () => { try { return await (await fetch(`${BASE}/api/bridge/doc`)).text(); } catch { return ''; } };
const text = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });
const failed = (e) => ({ isError: true, content: [{ type: 'text', text: e.message }] });

const server = new McpServer({ name: 'setterstage', version: '2.0.0' }, {
  instructions: 'Setter Stage is the user\'s 3D shot-blocking tool for AI image generation. To set up or change a scene: call get_context (library + active shot + the scene-spec format), then set_scene, then render to check your work. Use only character, look, place and pose names that exist in the library; tell the user if something they asked for is missing. Asked for a whole film? Call film_guide first. The user works on the same project by hand, so re-read before you change something you did not just make. You can request frames and clips, but anything paid waits until the user approves it in the app.',
});

server.registerTool('get_context', {
  title: 'Read the Setter Stage library and current shot',
  description: 'Returns the scene-spec format, the library (characters with their looks, places, props, saved poses, pose presets), the list of shots, and the active shot as a scene spec (including ids to keep when updating). Call this first.',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => {
  try { return text(`${await doc()}\n\n--- CURRENT STATE ---\n${JSON.stringify(await call('get_context'), null, 2)}`); } catch (e) { return failed(e); }
});

server.registerTool('set_scene', {
  title: 'Build or update a shot',
  description: 'Applies a scene spec in the open Setter Stage window. target "new" creates a new shot (default); target "active" updates the active shot in place — send the full spec back and keep the ids from get_context so the user\'s hand-made changes survive. Returns warnings (e.g. unknown names) and the resulting spec. One undo step in the app.',
  inputSchema: {
    spec: z.record(z.string(), z.any()).describe('The scene spec (see get_context for the format)'),
    target: z.enum(['new', 'active']).default('new'),
  },
}, async ({ spec, target }) => {
  try { return text(await call('set_scene', { spec, target })); } catch (e) { return failed(e); }
});

server.registerTool('render', {
  title: 'See the current blocking',
  description: 'Renders the active shot from its camera (colour-coded mannequins) and returns the image plus where each character ended up in frame. Use it after set_scene to check framing, spacing and facing. end: true shows the last frame of a shot that moves.',
  inputSchema: { end: z.boolean().optional() },
  annotations: { readOnlyHint: true },
}, async ({ end }) => {
  try {
    const r = await call('render', { end: !!end });
    const m = /^data:(image\/\w+);base64,(.+)$/s.exec(r.image || '');
    return { content: [...(m ? [{ type: 'image', mimeType: m[1], data: m[2] }] : []), { type: 'text', text: JSON.stringify(r.layout, null, 2) }] };
  } catch (e) { return failed(e); }
});

server.registerTool('select_shot', {
  title: 'Switch to another shot',
  description: 'Makes a shot the active one. Give its name or its scene code such as "3B" (both listed by get_context).',
  inputSchema: { name: z.string() },
}, async ({ name }) => {
  try { return text(await call('select_shot', { name })); } catch (e) { return failed(e); }
});

server.registerTool('add_image', {
  title: 'Add an image to a shot\'s Results',
  description: 'Attaches an image that is already uploaded to Setter Stage (a /files/... URL from POST /api/upload) to a shot\'s Results, '
    + 'e.g. a frame made outside Setter Stage. Shot = name or code like "2A". bookmarked marks it with a star.',
  inputSchema: { shot: z.string(), url: z.string(), label: z.string().optional(), prompt: z.string().optional(), bookmarked: z.boolean().optional() },
}, async (args) => {
  try { return text(await call('add_image', args)); } catch (e) { return failed(e); }
});

server.registerTool('set_scenes', {
  title: 'Rename or reorder the scene groups',
  description: 'Sets the scene titles in order (matched by position; extra existing scenes are kept). Shots join a scene through the "group" field of set_scene.',
  inputSchema: { scenes: z.array(z.string()) },
}, async ({ scenes }) => {
  try { return text(await call('set_scenes', { scenes })); } catch (e) { return failed(e); }
});

const tool = (name, title, description, inputSchema, readOnly, run) => server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: readOnly } }, async (args) => { try { return (await run?.(args)) || text(await call(name, args)); } catch (e) { return failed(e); } });
const shotArg = z.string().optional().describe('Shot name or code such as "2B"; leave out for the active shot');

tool('get_models', 'List the models that are set up', 'Frame and clip models the user has ready, with their engine, lengths and resolutions. Free ones run on the user\'s computer.', {}, true);
tool('generate', 'Ask for a frame or a clip', 'Prepares a frame, an end frame or a clip for a shot. Free local models start at once. Paid models do NOT start: a card with the price appears in Setter Stage and the user decides. Returns a request id for check_request.', {
  shot: shotArg, kind: z.enum(['frame', 'clip']), end: z.boolean().optional().describe('frame only: make the last frame of a shot that has an "end"'),
  model: z.string().optional().describe('From get_models; leave out to use the shot\'s own'), resolution: z.string().optional(), seconds: z.number().optional().describe('clip only'),
  action: z.string().optional().describe('clip only: one clear action'), startFrame: z.string().optional().describe('clip only: a /files/ address from get_results'), endFrame: z.string().optional(),
}, false);
tool('check_request', 'See how a request is going', 'Status of something asked for with generate: waiting for the user, declined, running, done or failed. Do not call it in a tight loop.', { id: z.string() }, true);
tool('get_results', 'List a shot\'s frames and clips', 'Every take of a shot, newest first, with addresses, stars and check notes.', { shot: shotArg }, true);
tool('view_frame', 'Look at a finished frame', 'Returns a finished frame and the 3D set it was made from, to compare: missing or extra people, swapped sides, cropping, facing.', { shot: shotArg, n: z.number().int().min(1).default(1).describe('Which frame, 1 is the newest') }, true, async (args) => {
  const { frame, set, ...rest } = await call('view_frame', args);
  const pic = (u) => { const m = /^data:(image\/\w+);base64,(.+)$/s.exec(u); return { type: 'image', mimeType: m[1], data: m[2] }; };
  return { content: [{ type: 'text', text: 'The finished frame:' }, pic(frame), { type: 'text', text: 'The set it was made from:' }, pic(set), { type: 'text', text: JSON.stringify(rest, null, 2) }] };
});
tool('note_frame', 'Record what you saw in a frame', 'Shows your findings on the frame in Setter Stage. Give short plain sentences, or an empty list when it matches the set.', { shot: shotArg, url: z.string(), issues: z.array(z.string()) }, false);
tool('record_move', 'Record the stage as a clip', 'Free: records a shot\'s movement from the 3D stage as a clip and adds it to the shot, as a stand-in until there is a real one.', { shot: shotArg }, false);
tool('view_move', 'Watch the acting', 'Free: returns a sheet of moments from the shot in order, dressed and lit as it will be recorded, so you can judge timing, poses, framing and overlaps. Give "at" (seconds) for one large picture. Always look before you record.', { shot: shotArg, at: z.number().optional(), count: z.number().int().optional().describe('How many moments, 12 if left out') }, true, async (args) => {
  const { image, ...rest } = await call('view_move', args), m = /^data:(image\/\w+);base64,(.+)$/s.exec(image);
  return { content: [{ type: 'image', mimeType: m[1], data: m[2] }, { type: 'text', text: JSON.stringify(rest) }] };
});
tool('review_film', 'Check the film against the rules of filmmaking', 'Notes on headroom, looking room, cropping, the 180 degree line, the 30 degree rule, screen direction, eyelines, matching action, shot sizes and rhythm. Leave out "shot" for the whole film.', { shot: shotArg }, true);
tool('fix_note', 'Fix one note', 'Carries out the fix of a review_film note marked canFix. One undo step.', { shot: shotArg, rule: z.string().describe('The rule as named in the note') }, false);
tool('add_coverage', 'Cover a conversation', 'Adds the standard shots of two people after this one (wide, over each shoulder, close on each), all from the same side of the line.', { shot: shotArg, a: z.string().optional(), b: z.string().optional(), only: z.array(z.string()).optional().describe('Part of the names to keep, such as ["Close", "Over"]') }, false);
const GUIDE = fileURLToPath(new URL('../skills/setterstage/SKILL.md', import.meta.url)), guide = () => fs.readFileSync(GUIDE, 'utf8').replace(/^---[\s\S]*?---\s*/, '');
server.registerPrompt('film_from_a_sentence', { title: 'A film from one sentence', description: 'Write, block, direct, check and make a whole short film in Setter Stage.', argsSchema: { idea: z.string().describe('What the film is about, and the style if you have one in mind') } }, ({ idea }) => ({ messages: [{ role: 'user', content: { type: 'text', text: `${guide()}\n\n---\n\nMake this film in Setter Stage: ${idea}` } }] }));
tool('film_guide', 'How to make a whole film', 'Read this before you make a film from the user\'s idea: story, blocking, acting, checking and export, step by step.', {}, true, async () => text(guide()));
tool('new_film', 'Start a new film', 'Opens a new project for a film, so the user\'s other work is not touched, and adds the people who are not in the library yet. Use it when asked for a whole film rather than a change to the open project.', {
  title: z.string(), aspect: z.string().optional().describe('16:9 if left out, 9:16 for phones'),
  cast: z.array(z.object({ name: z.string(), description: z.string().optional(), costume: z.record(z.string(), z.any()).optional().describe('As in the scene format: hair, hairColor, skin, top, topColor, ...') })).optional(),
}, false);
tool('add_cast', 'Add people to the open film', 'Adds characters who are not in the library yet, without starting another project.', { cast: z.array(z.object({ name: z.string(), description: z.string().optional(), costume: z.record(z.string(), z.any()).optional() })) }, false);
const picture = (u) => { const m = /^data:(image\/\w+);base64,(.+)$/s.exec(u); return { type: 'image', mimeType: m[1], data: m[2] }; };
tool('view_styles', 'See a shot in the film styles', 'Free: the same moment drawn in every film style, or in the ones you name, side by side.', { shot: shotArg, at: z.number().optional(), styles: z.array(z.string()).optional() }, true, async (args) => { const { image, ...rest } = await call('view_styles', args); return { content: [picture(image), { type: 'text', text: JSON.stringify(rest) }] }; });
tool('set_style', 'Choose how the film is drawn', 'Sets the film style of the whole project (get_context lists them), turns its settings, and can save the result as a style of the user\'s own. One undo step.', {
  style: z.string().optional(), adjust: z.record(z.string(), z.union([z.number(), z.string()])).optional().describe('line, texture, grain, colour, contrast as numbers; ink, paper, accent as #rrggbb. The answer says which ones this style has.'), saveAs: z.string().optional(),
}, false);
tool('make_film', 'Make the whole film', 'Free: records every shot that changed from the 3D stage, joins them with the sound and exports one MP4 on the user\'s computer. It takes minutes and answers at once: call it with start true, then again without it every 20 to 30 seconds until the status is done.', { start: z.boolean().optional(), quality: z.enum(['draft', 'full']).optional().describe('draft is quick, to check timing'), useFinishedClips: z.boolean().optional().describe('Keep clips made elsewhere where a shot has one. True if left out') }, false);
tool('get_cut', 'Read the edit', 'The timeline: which take each shot shows, its pieces, speed, dissolves, fades, colour and volume, plus music and voice.', {}, true);
tool('set_cut', 'Change the edit', 'Changes only what you give; one undo step. To split a shot, give several pieces. Music and voice need uploaded /files/ addresses.', {
  shots: z.array(z.object({
    shot: z.string(), use: z.boolean().optional(), show: z.string().optional().describe('Address of the take to use'), pieces: z.array(z.object({ in: z.number().optional(), seconds: z.number(), speed: z.number().optional() })).optional(),
    dissolve: z.number().optional().describe('Seconds, from the shot before'), fadeIn: z.number().optional(), fadeOut: z.number().optional(), volume: z.number().optional().describe('0 to 1'),
    look: z.object({ exposure: z.number().optional(), contrast: z.number().optional(), saturation: z.number().optional(), warmth: z.number().optional() }).nullable().optional().describe('-100 to 100 each'),
  })).optional(),
  music: z.object({ url: z.string().optional(), name: z.string().optional(), volume: z.number().optional(), dropUnderVoice: z.boolean().optional() }).nullable().optional(),
  voice: z.array(z.object({ url: z.string(), name: z.string().optional(), at: z.number(), volume: z.number().optional() })).optional().describe('Replaces the whole voice track'),
  effectsVolume: z.number().optional().describe('0 to 1.5, for the whole effects track made by make_sound'),
  evenLoudness: z.boolean().optional(),
}, false);
const S = soundInfo(), inShot = { shot: z.string().optional().describe('Shot code or name. "at" then counts from the start of that shot, and the sound follows it when the cut changes'), at: z.number().optional().describe('Seconds') };
tool('make_sound', 'Make music, effects and footsteps', `Free, made on the user's computer: a score that turns where the picture does, sounds of the place, single effects, and footsteps taken from the acting. Needs a draft of the film first (make_film). Parts you leave out stay as they were, so call it again to change one thing; the "effects" list replaces the one before. It cannot make speech. Read the answer: it says what is heard in each shot and how loud.`, {
  music: z.object({
    mood: z.enum(S.moods), tempo: z.number().optional().describe('Beats a minute; each mood has its own'), key: z.string().optional().describe('Home note such as "D4"'), lead: z.enum(S.instruments).optional().describe('Who plays the tune'), variation: z.number().int().optional().describe('Another number gives another tune'),
    sections: z.array(z.object({ ...inShot, feel: z.enum(S.feels).optional().describe('How strongly it plays from here on'), mood: z.enum(S.moods).optional(), tempo: z.number().optional(), lead: z.enum(S.instruments).optional() })).optional().describe('Where the music changes. Put them on the turns of the story, and use silence'),
    notes: z.array(z.object({ ...inShot, note: z.string().describe('Such as "F#4"'), seconds: z.number().optional(), instrument: z.enum(S.instruments).optional(), volume: z.number().optional() })).optional().describe('Notes of your own on top, for a theme or an accent'),
  }).nullable().optional().describe('null takes the music out'),
  effects: z.array(z.object({ ...inShot, sound: z.enum(S.effects).optional(), file: z.string().optional().describe('A /files/ address from upload_sound, in place of "sound"'), seconds: z.number().optional().describe('How long. Left out, a background sound lasts to the end of its shot, or of the film when no shot is given'), volume: z.number().optional().describe('1 is normal, 2 the most'), pan: z.number().optional().describe('-1 left to 1 right') })).optional().describe(`Background sounds: ${S.beds.join(', ')}. The others happen once.`),
  footsteps: z.union([z.boolean(), z.enum(S.surfaces)]).optional().describe('true takes the floor from the backdrop'), footstepVolume: z.number().optional(),
  replaceMusic: z.boolean().optional().describe('Only when the user agreed to lose music they chose themselves'),
}, false);
tool('upload_sound', 'Bring in a sound file', 'Copies an MP3, WAV or M4A from the user\'s computer into the project folder and returns its address. Use it for a voice, a song or an effect made elsewhere: put the address in set_cut (voice, music) or in make_sound (effects, "file").', { path: z.string().describe('Full path of the file') }, false, async ({ path: file }) => {
  const type = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4' }[path.extname(file).toLowerCase()]; if (!type) throw new Error('Only MP3, WAV and M4A files can be brought in.');
  if (!fs.existsSync(file)) throw new Error(`There is no file at ${file}`); if (fs.statSync(file).size > 2e8) throw new Error('That file is over 200 MB.');
  const r = await fetch(`${BASE}/api/upload-raw?name=${encodeURIComponent(path.basename(file))}`, { method: 'POST', headers: { 'content-type': type }, body: fs.readFileSync(file) }).catch(() => { throw new Error('Setter Stage is not running. Ask the user to start it, then try again.'); }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Setter Stage error (HTTP ${r.status})`); return text(j);
});

await server.connect(new StdioServerTransport());
