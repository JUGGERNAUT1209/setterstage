// The acting, camera feel, look and framing parts of a scene spec, both ways. See server/sceneDoc.js.
import { ACTING, ACTS, MOODS } from './animate.js';
import { BACKDROPS, COSTUME, GROUNDS, HORIZONS, SETS } from './look.js';
import { frameSize, SIZES } from './grammar.js';
import { secsOf } from './staging.js';
import { reachPose } from './scene/reach.js';

const D = Math.PI / 180, norm = (s) => String(s ?? '').trim().toLowerCase(), r2 = (v) => Math.round(v * 100) / 100;
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d), lim = (v, a, b) => Math.min(b, Math.max(a, v));
const match = (list, want, what, warnings) => { const k = Object.keys(list).find((x) => norm(x) === norm(want)) || Object.keys(list).find((x) => norm(x).startsWith(norm(want))) || Object.keys(list).find((x) => norm(list[x]?.label) === norm(want)); if (!k && warnings) warnings.push(`Unknown ${what} "${want}" (use ${Object.keys(list).join(', ')})`); return k; };
const who = (shot, library, name) => { if (!norm(name)) return undefined; const c = library.characters.find((x) => norm(x.name) === norm(name)) || library.characters.find((x) => norm(x.name).includes(norm(name))); return shot.actors.find((a) => a.id === name || (c && a.characterId === c.id)); };
const nameOf = (shot, library, id) => library.characters.find((c) => c.id === shot.actors.find((a) => a.id === id)?.characterId)?.name;

export const shapeOf = (s) => (norm(s) in SETS ? norm(s) : Object.keys(SETS).find((k) => norm(SETS[k].label) === norm(s)));

/** Colours by name or #hex. */
const COLORS = { black: '#23252a', white: '#f2efe9', grey: '#8d9299', gray: '#8d9299', red: '#c0453a', blue: '#3f6fb0', green: '#5d8a55', yellow: '#e2b548', orange: '#dd8044', brown: '#7d553b', navy: '#28385c', olive: '#7d7f45', teal: '#2f7d80', pink: '#d98ba0', purple: '#77588f', cream: '#eadfc4', tan: '#c49a6c', blonde: '#d2a457', auburn: '#7a3b24', mustard: '#d49b2f', maroon: '#6f2b32', charcoal: '#3a3d44' };
export const colorFrom = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : COLORS[norm(c)] || null);

/** What characters wear: { "Asha": { top, topColor, ... } }. */
export function applyCostumes(costumes, st, warnings) {
  if (!costumes || typeof costumes !== 'object') return;
  st.setLibrary((l) => {
    for (const [name, c] of Object.entries(costumes)) {
      const ch = l.characters.find((x) => norm(x.name) === norm(name)); if (!ch) { warnings.push(`costumes: "${name}" is not in the library`); continue; }
      if (c === null) { delete ch.costume; continue; }
      const out = { ...(ch.costume || {}) };
      for (const [k, v] of Object.entries(c)) {
        if (/color$/i.test(k) || ['skin', 'shoes', 'accent'].includes(k)) { const x = colorFrom(v); if (x) out[k] = x; else warnings.push(`costumes: unknown colour "${v}" for ${name} (a plain colour name or #rrggbb)`); }
        else if (COSTUME[k]) { if (COSTUME[k].includes(norm(v))) out[k] = norm(v); else warnings.push(`costumes: ${k} is one of ${COSTUME[k].join(', ')}`); }
        else if (k === 'scarf' || k === 'glasses') out[k] = !!v; else warnings.push(`costumes: unknown "${k}"`);
      }
      ch.costume = out;
    }
    return l;
  }, { label: 'Costume' });
}

/** A person or a prop of the shot, by name, label or id. */
const thing = (shot, library, name) => who(shot, library, name) || shot.props.find((p) => p.id === name) || [(a, b) => a === b, (a, b) => a.includes(b)].map((is) => shot.props.find((p) => is(norm(library.props.find((x) => x.id === p.propId)?.name || p.label), norm(name)))).find(Boolean);
const thingName = (shot, library, id) => { const p = shot.props.find((x) => x.id === id); return p ? library.props.find((x) => x.id === p.propId)?.name || p.label || p.shape : nameOf(shot, library, id); };
const plain = (o, known, what, warnings) => { const odd = Object.keys(o || {}).filter((k) => !known.includes(k)); if (odd.length) warnings.push(`${what}: ${odd.map((k) => `"${k}"`).join(', ')} ${odd.length > 1 ? 'are' : 'is'} not used here (use ${known.filter((k) => k !== 'id').join(', ')})`); };
/** Put hands or feet at a point in a pose that comes later in the shot. */
export function reached(a, reach, what, warnings) {
  const { pose, short, unknown } = reachPose(a, reach);
  for (const k of unknown) warnings.push(`${what}: unknown reach "${k}" (use r_hand, l_hand, r_foot, l_foot with [x, y, z])`);
  for (const [k, d] of Object.entries(short)) if (d > 0.05) warnings.push(`${what}: ${k} is ${d.toFixed(2)} m short of its target (out of reach: move the figure closer or the target nearer)`);
  return { pose, poseName: null };
}

const BEAT = ['id', 'at', 'act', 'seconds', 'x', 'y', 'z', 'facing', 'pose', 'joints', 'bodyOffset', 'reach', 'mood'];
/** One moment on the way: { at, act | pose, x, z, facing, reach, mood, seconds }. */
export function beatsFrom(list, a, name, library, warnings, poseFrom) {
  if (!Array.isArray(list)) return undefined;
  let was = { position: a.position, rotationY: a.rotationY, pose: a.pose, poseName: a.poseName };
  return list.slice(0, 12).sort((p, q) => num(p.at) - num(q.at)).map((b, i) => {
    const what = `${name}, beat at ${num(b.at)} s`; plain(b, BEAT, what, warnings);
    const o = { id: `b${i}${Math.random().toString(36).slice(2, 6)}`, at: Math.max(0, num(b.at)) };
    if (b.act) { const k = match(ACTS, b.act, 'action', warnings); if (k) o.act = k; }
    if (b.seconds) o.secs = lim(num(b.seconds, 1), 0.2, 20);
    if (b.x != null || b.z != null || b.y != null) o.position = [num(b.x, was.position[0]), num(b.y, was.position[1]), num(b.z, was.position[2])];
    if (b.facing != null) o.rotationY = num(b.facing) * D;
    if ((b.pose && norm(b.pose) !== 'custom') || b.joints || b.bodyOffset) Object.assign(o, poseFrom(b, was, name, library, warnings));
    if (b.reach) Object.assign(o, reached({ height: a.height, ...was, ...o }, b.reach, what, warnings));
    if (b.mood) { const m = match(MOODS, b.mood, 'mood', warnings); if (m) o.mood = m; }
    was = { ...was, ...o }; return o;
  }).filter((o) => Object.keys(o).length > 2);
}
export const beatsSpec = (a) => (a.beats || []).map((b) => ({ at: r2(b.at), ...(b.act ? { act: b.act } : {}), ...(b.secs ? { seconds: b.secs } : {}), ...(b.position ? { x: r2(b.position[0]), z: r2(b.position[2]) } : {}), ...(b.rotationY != null ? { facing: Math.round(b.rotationY / D) } : {}), ...(b.pose ? { pose: b.poseName || 'custom' } : {}), ...(b.mood ? { mood: b.mood } : {}) }));

/** The parts that belong to the shot and to figures already placed in it. Changes `shot`. */
export function applyPerformance(shot, spec, library, warnings, poseFrom) {
  if (spec.seconds != null) shot.video = { ...(shot.video || {}), duration: lim(num(spec.seconds, 5), 1, 30) };
  if (spec.acting) { const k = match(ACTING, spec.acting, 'style of acting', warnings); if (k) shot.acting = k; }
  if (spec.onTwos != null) shot.onTwos = !!spec.onTwos;
  if (spec.handheld != null) shot.handheld = spec.handheld === true ? 1 : lim(num(spec.handheld), 0, 3);
  if (spec.follow !== undefined) { const a = spec.follow && who(shot, library, spec.follow); if (spec.follow && !a) warnings.push(`follow: "${spec.follow}" is not in this shot`); shot.follow = a?.id || null; }
  if (spec.focus !== undefined) {
    const f = typeof spec.focus === 'string' ? { depth: spec.focus } : spec.focus || {};
    if (f.depth) { if (['deep', 'soft', 'shallow'].includes(norm(f.depth))) shot.focus = norm(f.depth); else warnings.push('focus: use deep, soft or shallow'); }
    if (f.on !== undefined) shot.focusOn = (f.on && who(shot, library, f.on)?.id) || null;
  }
  if (spec.backdrop !== undefined) {
    if (!spec.backdrop) shot.backdrop = null; else {
      const b = typeof spec.backdrop === 'string' ? { time: spec.backdrop } : spec.backdrop, out = { ...(shot.backdrop || {}) };
      if (b.time) { const k = match(BACKDROPS, b.time, 'backdrop', warnings); if (k) out.time = k; }
      if (b.horizon) { const k = match(HORIZONS, b.horizon, 'horizon', warnings); if (k) out.horizon = k; }
      if (b.ground) { const k = match(GROUNDS, b.ground, 'ground', warnings); if (k) out.ground = k; }
      shot.backdrop = out;
    }
  }
  for (const s of Array.isArray(spec.actors) ? spec.actors : []) {
    const a = who(shot, library, s.id) || who(shot, library, s.character); if (!a) continue;
    if (s.mood) { const m = match(MOODS, s.mood, 'mood', warnings); if (m) a.mood = m; }
    if (s.watch !== undefined) { const w = s.watch && (norm(s.watch) === 'camera' ? 'camera' : thing(shot, library, s.watch)?.id); if (s.watch && !w) warnings.push(`watch: "${s.watch}" is not in this shot`); if (w) a.watch = w; else delete a.watch; }
    if (s.beats !== undefined) { const b = beatsFrom(s.beats || [], a, s.character || 'figure', library, warnings, poseFrom); if (b?.length) a.beats = b; else delete a.beats; }
  }
  (Array.isArray(spec.props) ? spec.props : []).forEach((s, i) => {
    const p = shot.props[i]; if (!p) return;
    if (s.glow != null) p.glow = lim(num(s.glow), 0, 4);
    if (s.heldBy !== undefined) { const a = s.heldBy && who(shot, library, s.heldBy); if (s.heldBy && !a) warnings.push(`heldBy: "${s.heldBy}" is not in this shot`); if (a) p.heldBy = { actor: a.id, hand: norm(s.hand).startsWith('l') ? 'l' : 'r' }; else delete p.heldBy; }
    if (s.end !== undefined) {
      if (!s.end) { delete p.end; delete p.move; } else {
        p.end = { position: [num(s.end.x, p.position[0]), num(s.end.y, p.position[1]), num(s.end.z, p.position[2])], ...(s.end.rotation != null ? { rotation: [0, num(s.end.rotation) * D, 0] } : {}) };
        p.move = { from: num(s.end.from, 0), to: num(s.end.to, 0) || null, ease: ['in', 'out', 'linear', 'inout'].includes(norm(s.end.ease)) ? norm(s.end.ease) : 'inout' };
      }
    }
  });
}
/** Extra parts of "end": when figures start their last move, how they feel, when the camera moves. */
export function applyEndPerformance(shot, end, library, warnings) {
  if (!end) return;
  if (end.camera) { if (end.camera.from != null) shot.camFrom = Math.max(0, num(end.camera.from)); if (end.camera.to != null) shot.camTo = Math.max(0, num(end.camera.to)); }
  for (const s of end.actors || []) {
    const a = who(shot, library, s.id) || who(shot, library, s.character); if (!a) continue;
    if (s.at != null) a.endAt = Math.max(0, num(s.at));
    if (s.mood) { const m = match(MOODS, s.mood, 'mood', warnings); if (m) a.end = { ...(a.end || {}), mood: m }; }
  }
}
/** "camera": { size, on, azimuth, height } as a camera. null when no size was asked for. */
export function sizedCamera(shot, cam, library, warnings, key = 'camera') {
  if (!cam?.size) return null;
  const size = match(SIZES, cam.size, 'shot size', warnings); if (!size) return null;
  const on = (Array.isArray(cam.on) ? cam.on : cam.on ? [cam.on] : []).map((n) => who(shot, library, n)?.id).filter(Boolean);
  const el = { eye: 3, low: -10, high: 24, top: 75 }[norm(cam.angle)] ?? (cam.elevation != null ? num(cam.elevation) : null);
  return frameSize(shot, { ids: on, size, az: cam.azimuth != null ? num(cam.azimuth) : null, el, focal: cam.focal ? num(cam.focal, 35) : null, key });
}
/** The same things, read back from a shot. */
export function performanceSpec(shot, library) {
  const n = (id) => nameOf(shot, library, id);
  return {
    seconds: secsOf(shot), acting: shot.acting || 'natural', ...(shot.onTwos ? { onTwos: true } : {}), ...(shot.handheld ? { handheld: shot.handheld } : {}), ...(shot.follow ? { follow: n(shot.follow) } : {}),
    focus: { depth: shot.focus || 'soft', ...(shot.focusOn ? { on: n(shot.focusOn) } : {}) }, backdrop: shot.backdrop || null,
  };
}
export const actorSpec = (shot, library, a) => ({ ...(a.mood ? { mood: a.mood } : {}), ...(a.watch ? { watch: a.watch === 'camera' ? 'camera' : thingName(shot, library, a.watch) } : {}), ...(a.beats?.length ? { beats: beatsSpec(a) } : {}) });
export const propSpec = (shot, library, p) => ({ ...(p.glow != null ? { glow: p.glow } : {}), ...(p.heldBy ? { heldBy: nameOf(shot, library, p.heldBy.actor), hand: p.heldBy.hand === 'l' ? 'left' : 'right' } : {}), ...(p.end ? { end: { x: r2((p.end.position || p.position)[0]), y: r2((p.end.position || p.position)[1]), z: r2((p.end.position || p.position)[2]), ...(p.end.rotation ? { rotation: Math.round(p.end.rotation[1] / D) } : {}), ...(p.move || {}) } } : {}) });
