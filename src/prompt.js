// Prompt building. Everything the models are told is derived from the library and the 3D layout.
import { colorName, getLook } from './store.js';
import { POSE_PHRASES } from './rig.js';
import { lightWords } from './staging.js';

const clean = (s) => (s || '').trim().replace(/\s+/g, ' ').replace(/[.;,]+$/, '');
const sentence = (s) => { const c = clean(s); return c ? `${c[0].toUpperCase()}${c.slice(1)}.` : ''; };
const join = (parts) => parts.filter(Boolean).join(' ');

/**
 * Which reference sheets go to the model, in priority order, within its image budget:
 * each character (per look) in the shot, then the place, then props.
 */
export function planRefs(shot, library, maxRefs) {
  const out = [];
  const seen = new Set();
  for (const a of shot.actors) {
    if (a.hidden) continue; // hidden characters are parked: not rendered, not referenced, not described
    const c = library.characters.find((x) => x.id === a.characterId);
    const look = getLook(c, a.lookId);
    if (!c || !look?.images?.length) continue;
    const key = `char:${c.id}:${look.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, kind: 'character', name: c.name, label: `${c.name} — character reference`, urls: look.images });
  }
  const env = library.environments?.find((e) => e.id === shot.environmentId);
  if (env?.images?.length) out.push({ key: `env:${env.id}`, kind: 'place', name: env.name, label: `${env.name} — ${shot.placeUse === 'style' ? 'art style' : 'location'} reference`, urls: env.images.slice(0, 2) });
  for (const p of shot.props) {
    const lp = library.props.find((x) => x.id === p.propId);
    const key = `prop:${lp?.id}`;
    if (!lp || seen.has(key) || !lp.images?.length) continue;
    seen.add(key);
    out.push({ key, kind: 'prop', name: lp.name, label: `${lp.name} — prop reference`, urls: lp.images });
  }
  const n = Math.max(0, maxRefs);
  return { refs: out.slice(0, n), dropped: out.slice(n) };
}

/** Who a character is and what they wear, as prompt text. */
export function describeCharacter(char, look) {
  return join([sentence(char?.description), look?.description ? `Wearing: ${sentence(look.description)}` : '']);
}

/** One line per visible character: who, which image, where, facing, acting. No rules here. */
function castLines(shot, library, layout, refIndex, { colours }) {
  const actors = layout.filter((l) => l.kind === 'actor' && !l.offscreen).sort((a, b) => a.cx - b.cx);
  return actors.map((l) => {
    const a = shot.actors.find((x) => x.id === l.id);
    const c = library.characters.find((x) => x.id === l.characterId);
    const look = getLook(c, a?.lookId);
    const idx = refIndex[`char:${c?.id}:${look?.id}`];
    const pose = POSE_PHRASES[a?.poseName];
    const where = [idx ? `image ${idx}` : '', colours && l.color ? `the ${colorName(l.color)} figure` : '', [l.where, l.depth].filter(Boolean).join(' '), l.facing, pose].filter(Boolean).join(', ');
    return join([`- ${c?.name || 'A person'} (${where}).`, describeCharacter(c, look), sentence(a?.note)]);
  });
}

const BLOCK_SHAPES = ['box', 'cylinder', 'sphere', 'cone', 'wall', 'card'];

/** One line per kind of prop: several chairs become "4 × wooden chair (the olive blocks)". */
function propLines(shot, library, layout, refIndex, { colours = true } = {}) {
  const groups = new Map();
  for (const l of layout.filter((x) => x.kind === 'prop')) {
    const inst = shot.props.find((p) => p.id === l.id);
    const lp = library.props.find((x) => x.id === l.propId);
    const name = lp?.name || inst?.label;
    if (!name || BLOCK_SHAPES.includes(name)) continue; // unnamed blocking shapes say nothing
    const key = `${name}|${l.color}`;
    if (!groups.has(key)) groups.set(key, { name, color: l.color, where: [], lp, wall: inst?.shape === 'wall' });
    groups.get(key).where.push(l.where);
  }
  return [...groups.values()].map((g) => {
    const idx = g.lp ? refIndex[`prop:${g.lp.id}`] : null;
    const n = g.where.length;
    const colour = colorName(g.color);
    // walls and floors span the frame, so a left/right position for them would mislead
    const what = colours
      ? (n > 1 ? `${n} × ${g.name} (the ${colour} blocks)` : `${g.name} (the ${colour} ${g.wall ? 'plane' : `block ${g.where[0]}`})`)
      : (n > 1 ? `${n} × ${g.name}` : g.wall ? g.name : `${g.name} (${g.where[0]})`);
    return join([`- ${what[0].toUpperCase()}${what.slice(1)}.`, idx ? `As shown in image ${idx}.` : '', sentence(g.lp?.description)]);
  });
}

/**
 * A place can be used two ways (shot.placeUse):
 *  'location' — the shot happens there: described in the scene, its image kept as a location rule
 *  'style'    — only its look is borrowed: never named as the setting, only an art-style rule
 */
function placeParts(shot, library, refIndex) {
  const env = library.environments?.find((e) => e.id === shot.environmentId);
  if (!env) return { scene: '', rule: '' };
  const idx = refIndex[`env:${env.id}`];
  if (shot.placeUse === 'style') {
    return {
      scene: '',
      rule: idx ? `Art style: image ${idx} is a style reference only, not the location. Use its line quality, shading, rendering, lighting mood and level of background detail, and its colour palette for the background and lighting. Do not copy its room, furniture or layout. Characters keep their own colours.` : '',
    };
  }
  return {
    scene: join([`Setting: ${env.name}.`, sentence(env.description)]),
    rule: idx ? `Location: image ${idx} is the exact location. Keep its architecture, furniture, colours and lighting.` : '',
  };
}

// How closely characters must follow their reference images (stated once, in the rules).
const IDENTITY_DETAIL = 'Match the face (face shape, eyes and eye colour, eyebrows, nose, mouth), skin tone, hairstyle, hair colour, length and accessories, every piece of clothing with its exact design, colours, patterns, trims and fit, shoes, jewellery and accessories, and body proportions. Do not redesign, simplify, recolour or swap anything; only pose and expression change.';

/**
 * The camera in words. Models follow image 1's framing only loosely (they like to pull back and
 * show the whole room), so the shot size, angle and lens are also spelled out.
 */
function cameraLine(shot, layout, frameH) {
  const c = shot.camera;
  if (!c?.position || !c?.target) return '';
  const [px, py, pz] = c.position, [tx, ty, tz] = c.target;
  const flat = Math.hypot(px - tx, pz - tz);
  const elev = (Math.atan2(py - ty, flat) * 180) / Math.PI;
  const angle = elev < -20 ? 'low angle looking up' : elev < -5 ? 'slightly low angle' : elev <= 5 ? 'eye level' : elev <= 20 ? 'slightly high angle looking a little down' : elev <= 50 ? 'high angle looking down' : 'top-down view';
  const actors = layout.filter((l) => l.kind === 'actor' && !l.offscreen);
  // which side the camera sits on, relative to where the people face
  let side = '';
  if (actors.length) {
    const facing = actors.map((l) => shot.actors.find((a) => a.id === l.id)?.rotationY || 0);
    const avg = Math.atan2(facing.reduce((s2, f) => s2 + Math.sin(f), 0), facing.reduce((s2, f) => s2 + Math.cos(f), 0));
    const az = Math.atan2(px - tx, pz - tz);
    const rel = (Math.atan2(Math.sin(az - avg), Math.cos(az - avg)) * 180) / Math.PI;
    const a = Math.abs(rel), dir = rel < 0 ? 'left' : 'right';
    side = a < 10 ? 'straight on' : a < 35 ? `seen slightly from the ${dir}` : a < 70 ? `three-quarter view from the ${dir}` : a < 110 ? `seen from the ${dir} side` : 'seen from behind';
  }
  // shot size from how much of the frame the people fill (clipped to the frame)
  let size;
  if (actors.length && frameH) {
    const fill = Math.max(...actors.map((l) => (Math.min(l.bbox[3], frameH) - Math.max(l.bbox[1], 0)) / frameH));
    size = fill > 0.85 ? 'close' : fill > 0.55 ? 'medium close' : fill > 0.3 ? 'medium' : 'wide';
  } else size = 'wide';
  const n = actors.length;
  const shotName = n === 2 ? `${size} two-shot` : n > 2 ? `${size} group shot of ${n} people` : n === 1 ? (size === 'close' ? 'close-up of one person' : `${size} shot of one person`) : `${size} shot`;
  const lens = c.focal <= 20 ? 'wide-angle lens' : c.focal <= 30 ? 'slightly wide lens' : c.focal <= 60 ? 'natural lens' : 'telephoto lens';
  return `Camera: ${[shotName, side, angle, `${lens} (${Math.round(c.focal)}mm)`].filter(Boolean).join(', ')}.`;
}

/** The likeness rule, stated once for every character, with which image is whose. */
function identityRule(refs, refIndex) {
  const chars = refs.filter((r) => r.kind === 'character');
  if (!chars.length) return '';
  const who = chars.map((r) => `image ${refIndex[r.key]} = ${r.name}`).join(', ');
  return `Characters: ${who}. Each is that character's model sheet; copy it as closely as possible. ${IDENTITY_DETAIL} The model sheets have the highest priority: for faces, hair, clothing and accessories they override the art style and the scene text.`;
}

// What image 1 is, worded for each guide type (Generate → Guide image).
const GUIDE_RULE = {
  'blocking+pose': "Layout: image 1 is a rough 3D blocking of this shot. Match its camera angle, framing and composition, and each figure's exact pose, position and size. Its colour-coded mannequins, pose skeletons and flat blocks are placeholders: draw the real characters and objects, never the mannequins, lines or blocks.",
  blocking: "Layout: image 1 is a rough 3D blocking of this shot. Match its camera angle, framing and composition, and each figure's exact pose, position and size. Its colour-coded mannequins and flat blocks are placeholders: draw the real characters and objects, never the mannequins or blocks.",
  pose: "Layout: image 1 is a pose map. Each coloured stick skeleton marks one person's exact pose, position and size, in the left-to-right order of the cast. Copy them exactly, but never draw the skeleton lines or the black background.",
  depth: "Layout: image 1 is a depth map (lighter is closer). Match its camera angle, composition and the shapes, positions and sizes of the people and objects, in the left-to-right order of the cast. Never reproduce the grey depth look.",
};

// The 3D guide's grey floor, white walls and light background are neutral placeholders; models
// otherwise copy those pale tones straight into the picture.
const PLACEHOLDER_COLOUR_RULE = "Colours: image 1's grey floor, white or grey walls and pale background are neutral placeholders, not colours to copy. Colour the walls, floor and background as described in the scene, with the same saturation as the characters.";
const FRAMING_RULE = 'Framing: keep exactly the framing of image 1. Do not pull the camera back, widen the view or add parts of the room that are not in image 1.';
const OUTPUT_RULE = 'Output: one coherent finished image, full bleed; no text, labels, borders or collage.';

/** The two sections: what to draw (SCENE), then how to treat the images (RULES). */
const sections = (scene, rules) => [
  'SCENE', ...scene.filter(Boolean),
  '', 'RULES', ...rules.filter(Boolean).map((r) => `- ${r}`),
].join('\n');

/**
 * mode:
 *  'guide' — image 1 is the 3D guide, then reference sheets (FLUX.2, Magnific multi-reference)
 *  'text'  — no images at all (pose-lock pass)
 *  'pass2' — image 1 is a rendered base image; swap identities in
 *  'edit'  — image 1 is a previous result; apply an edit instruction
 */
export function buildPrompt({ shot, library, layout, refs, mode, frameH = null }) {
  const refIndex = {};
  if (mode !== 'text') refs.forEach((r, i) => { refIndex[r.key] = i + 2; }); // image 1 is always the guide / base
  const scene = sentence(shot.scenePrompt);
  const style = clean(shot.style);
  // colour tags ("the green figure") only mean something when image 1 shows the coloured mannequins
  const guideKind = shot.guideKind || 'blocking+pose';
  const colours = mode === 'guide' && (guideKind === 'blocking' || guideKind === 'blocking+pose');
  const cast = castLines(shot, library, layout, refIndex, { colours });
  const props = propLines(shot, library, layout, refIndex, { colours });
  const place = placeParts(shot, library, refIndex);
  const identity = mode === 'text' ? '' : identityRule(refs, refIndex);
  const styleLine = style ? `Style: ${style}.` : '';
  const castBlock = cast.length ? ['Cast, left to right:', ...cast] : [];
  const camera = cameraLine(shot, layout, frameH), light = lightWords(shot.light, shot.camera);
  const propBlock = props.length ? ['Props:', ...props] : [];

  if (mode === 'text') {
    const n = cast.length;
    return sections(
      [scene, place.scene, camera, n ? `${n} ${n === 1 ? 'person' : 'people'} in the shot, left to right:` : '', ...cast, ...propBlock, light, styleLine],
      ['Natural anatomy, coherent lighting, high detail.', OUTPUT_RULE],
    );
  }
  if (mode === 'edit') {
    return sections(
      [`Change: ${sentence(shot.editInstruction) || 'Refine the image.'}`, scene ? `Scene: ${scene}` : '', ...castBlock, place.scene, styleLine],
      ["Edit: image 1 is the current version of the shot. Change only what is asked; keep the composition, camera, poses, lighting and every character's identity identical.", identity, place.rule, OUTPUT_RULE],
    );
  }
  if (mode === 'pass2') {
    return sections(
      [scene, place.scene, cast.length ? 'Cast, left to right (replace each person in image 1 with):' : '', ...cast, ...propBlock, styleLine],
      ["Base: image 1 is the base render. Keep its exact composition, camera, framing, background, lighting and every person's pose, position and size.", identity, place.rule, OUTPUT_RULE],
    );
  }
  return sections(
    [scene, place.scene, camera, light, ...castBlock, ...propBlock, styleLine],
    [GUIDE_RULE[guideKind] || GUIDE_RULE['blocking+pose'], FRAMING_RULE, colours ? PLACEHOLDER_COLOUR_RULE : '', identity, place.rule, OUTPUT_RULE],
  );
}

/**
 * Prompt for redrawing ONE character inside a crop. The wording is strict about leaving
 * everything else alone, because the paste-back only trusts pixels the model kept identical.
 */
export function regionPrompt(shot, character, look, actor) {
  const pose = POSE_PHRASES[actor?.poseName];
  return sections(
    [
      `Replace the person in the centre of image 1 with ${character.name}.`,
      join([describeCharacter(character, look), sentence(actor?.note)]),
      shot.style ? `Style: ${clean(shot.style)}.` : '',
    ],
    [
      `Character: image 2 is ${character.name}'s model sheet; copy it as closely as possible. ${IDENTITY_DETAIL}`,
      `Pose: keep the same body pose${pose ? ` (${pose})` : ''}, gesture, position, size and camera angle as the person being replaced.`,
      'Everything else stays: the background, every other person, and any object in front of or behind this person stay exactly as in image 1, pixel for pixel. Same framing, lighting and art style.',
    ],
  );
}

/** The "keep" sentence of the Replace characters edit (the user's wording, which beat long prompts). */
export const REPLACE_KEEP = 'Maintain the art style and other body details, specifically eyes, iris, eyebrows, eyelashes, uniform and skin tone. NO black character line art. No black line art on any other object.';

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** Positional names for n people left to right, the way you'd say them to an editor. */
function positions(n) {
  if (n === 1) return ['the character'];
  if (n === 2) return ['the left character', 'the right character'];
  if (n === 3) return ['the left character', 'the middle character', 'the right character'];
  return Array.from({ length: n }, (_, i) => `the ${ORDINAL[i] || `${i + 1}th`} character from the left`);
}

/**
 * Short positional edit prompt for an already generated image: image 1 is that image, then one
 * character sheet per visible character, left to right as the 3D layout puts them.
 * Returns { prompt, sheets: [{ key, name, lookName, urls, img }] }.
 */
export function replacePrompt(shot, library, layout, keep = REPLACE_KEEP) {
  const people = layout.filter((l) => l.kind === 'actor' && !l.offscreen).sort((a, b) => a.cx - b.cx);
  const sheets = [];
  const parts = [];
  const where = positions(people.length);
  people.forEach((l, i) => {
    const a = shot.actors.find((x) => x.id === l.id);
    if (!a || a.hidden) return;
    const c = library.characters.find((x) => x.id === a.characterId);
    const look = getLook(c, a.lookId);
    if (!c || !look?.images?.length) return;
    const key = `${c.id}:${look.id}`;
    let s = sheets.find((x) => x.key === key);
    if (!s) { s = { key, name: c.name, lookName: look.name, urls: look.images, img: sheets.length + 2 }; sheets.push(s); }
    parts.push(`${where[i]} with @img${s.img}`);
  });
  if (!parts.length) return { prompt: '', sheets };
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return { prompt: join([`Replace ${list}.`, clean(keep) ? `${clean(keep)}.` : '']), sheets };
}
