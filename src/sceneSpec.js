// Scene specs: a compact, human-readable description of a shot that an agent (or any script)
// can write and read. applySceneSpec turns one into a real shot; shotToSpec does the reverse.
// The format is documented in server/sceneDoc.js.
import { useStore, newShot, uid, TAG_COLORS, colorName, getLook, ASPECTS, shotCode } from './store.js';
import { POSE_PRESETS, JOINTS, clonePose } from './rig.js';
import { registry } from './scene/registry.js';
import { frameCamera } from './scene/framing.js';
import * as THREE from 'three';
import { STAGE_MOVES, moveCamera } from './motion.js';
import { actorAt, HOLD, LIGHT, TONES, lightInFrame, lightFromFrame } from './staging.js';
import { REACH_PART } from './scene/reach.js';
import { solvePart, endPosition, eulerOf } from './scene/ik.js';
import { actorSpec, applyCostumes, applyEndPerformance, applyPerformance, colorFrom, performanceSpec, propSpec, reached, shapeOf, sizedCamera } from './performSpec.js';
import { ACTS, ACTING, MOODS } from './animate.js';
import { BACKDROPS, GROUNDS, HORIZONS, SETS } from './look.js';
import { SIZES, keepHeads } from './grammar.js';
import { STYLES, styleName } from './filmstyles.js';

const D = Math.PI / 180;
const norm = (s) => String(s ?? '').trim().toLowerCase();
const byName = (list, name) => (name ? list.find((x) => norm(x.name) === norm(name)) || list.find((x) => norm(x.name).includes(norm(name))) : null);
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ANGLES = { eye: 3, 'eye level': 3, low: -12, 'low angle': -12, high: 28, 'high angle': 28, top: 80, 'top down': 80 };
// spec name → the body part whose far end is that hand/foot
const PLAIN = ['box', 'cylinder', 'sphere', 'cone', 'wall', 'card'];

/** Let React commit without relying on timers or animation frames (both stall in background tabs). */
const tick = () => new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = () => res(); c.port2.postMessage(0); });

const LIGHT_FROM = { front: [15, 35], left: [-85, 35], right: [85, 35], behind: [165, 30], back: [165, 30], overhead: [0, 85], top: [0, 85] };
const lightSpec = (l, cam) => (l ? { angle: lightInFrame(l, cam), height: l.el, shadows: l.hard ? 'hard' : 'soft', tone: l.tone } : null);
function lightFrom(s, cam, old, warnings) {
  if (s === null || norm(s?.from) === 'even') return null;
  const at = LIGHT_FROM[norm(typeof s === 'string' ? s : s.from)], l = { ...(old || LIGHT) };
  if (!at && (typeof s === 'string' || s.from)) warnings.push(`Unknown light "${s.from || s}" (use ${Object.keys(LIGHT_FROM).join(', ')} or even)`);
  if (at) { l.az = lightFromFrame(at[0], cam); l.el = at[1]; }
  if (s.angle != null) l.az = lightFromFrame(num(s.angle), cam);
  if (s.height != null) l.el = Math.min(90, Math.max(-20, num(s.height, 35)));
  if (s.shadows) l.hard = norm(s.shadows) === 'hard';
  if (s.tone) { if (TONES[norm(s.tone)]) l.tone = norm(s.tone); else warnings.push(`Unknown light tone "${s.tone}" (neutral, warm, cool)`); }
  return l;
}
const camSpec = (c) => ({ focal: r2(c.focal), position: c.position.map(r2), target: c.target.map(r2) });

export function shotToSpec(shot, library) {
  const env = library.environments.find((e) => e.id === shot.environmentId);
  const project = useStore.getState().project;
  const grp = (project?.scenes || []).find((x) => x.id === shot.sceneId);
  return {
    name: shot.name,
    group: grp?.title || null,
    code: shotCode(project, shot.id),
    scene: shot.scenePrompt || '',
    style: shot.style || '',
    aspect: shot.aspect,
    place: env?.name || null,
    placeUse: shot.placeUse === 'style' ? 'style' : 'location',
    camera: camSpec(shot.camera),
    light: lightSpec(shot.light, shot.camera),
    ...performanceSpec(shot, library),
    end: shot.camB ? {
      move: shot.camMove?.name || 'Custom', camera: { ...camSpec(shot.camB), ...(shot.camFrom ? { from: shot.camFrom } : {}), ...(shot.camTo ? { to: shot.camTo } : {}) },
      actors: shot.actors.filter((a) => a.end).map((a) => { const e = actorAt(a, 'camB'); return { id: a.id, character: library.characters.find((x) => x.id === a.characterId)?.name, x: r2(e.position[0]), y: r2(e.position[1]), z: r2(e.position[2]), facing: Math.round(wrap(e.rotationY || 0) / D), pose: e.poseName || 'custom', note: e.note || '', ...(a.endAt != null ? { at: a.endAt } : {}), ...(a.end.mood ? { mood: a.end.mood } : {}) }; }),
    } : null,
    actors: shot.actors.map((a) => {
      const c = library.characters.find((x) => x.id === a.characterId);
      const look = getLook(c, a.lookId);
      return {
        id: a.id, character: c?.name || '(missing)', look: look?.name || null,
        x: r2(a.position[0]), y: r2(a.position[1]), z: r2(a.position[2]),
        facing: Math.round(wrap(a.rotationY || 0) / D), scale: r2(a.height || 1),
        pose: a.poseName || 'custom', note: a.note || '', ...(a.hidden ? { hidden: true } : {}), ...actorSpec(shot, library, a),
      };
    }),
    props: shot.props.map((p) => {
      const lp = library.props.find((x) => x.id === p.propId);
      return {
        id: p.id, ...(lp ? { prop: lp.name } : { label: p.label || p.shape, color: colorName(p.color) }), shape: p.shape,
        x: r2(p.position[0]), y: r2(p.position[1]), z: r2(p.position[2]),
        w: r2(p.scale[0]), h: r2(p.scale[1]), d: r2(p.scale[2]), rotation: Math.round((p.rotation?.[1] || 0) / D), ...propSpec(shot, library, p),
      };
    }),
  };
}

/** Everything an agent needs to know before writing a spec. */
export function sceneContext() {
  const st = useStore.getState();
  const { library, project } = st;
  return {
    project: project.name, filmStyle: styleName(project.filmStyle), filmStyles: [...(library.styles || []).map((s) => s.name), ...Object.values(STYLES).map((s) => s.label)],
    scenes: (project.scenes || []).map((x, i) => `Scene ${i + 1}: ${x.title}`),
    shots: project.shots.map((s) => ({ code: shotCode(project, s.id), group: (project.scenes || []).find((x) => x.id === s.sceneId)?.title || null, name: s.name, active: s.id === project.activeShotId, characters: s.actors.length, images: s.outputs?.length || 0, bookmarked: (s.outputs || []).filter((o) => o.bookmarked).length })),
    activeShot: shotToSpec(st.shot(), library),
    library: {
      characters: library.characters.map((c) => ({ name: c.name, tagColour: colorName(c.color), about: c.description || '', looks: c.looks.map((l) => ({ name: l.name, wearing: l.description || '', images: l.images?.length || 0 })) })),
      places: library.environments.map((e) => ({ name: e.name, description: e.description || '', images: e.images?.length || 0 })),
      props: library.props.map((p) => ({ name: p.name, description: p.description || '', shape: p.shape, size: p.size })),
      savedPoses: library.poses.map((p) => p.name),
    },
    posePresets: Object.keys(POSE_PRESETS), actions: Object.keys(ACTS), moods: Object.keys(MOODS), acting: Object.keys(ACTING), shotSizes: Object.keys(SIZES),
    backdrops: Object.keys(BACKDROPS), grounds: Object.keys(GROUNDS), horizons: Object.keys(HORIZONS), setPieces: Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, s.size])),
  };
}

/** The pose a spec asks for, on top of what the figure had. */
function poseFrom(s, old, who, library, warnings) {
  let pose = old?.pose, poseName = old?.poseName ?? null;
  if (s.pose && norm(s.pose) !== 'custom') {
    const preset = Object.keys(POSE_PRESETS).find((k) => norm(k) === norm(s.pose)) || Object.keys(POSE_PRESETS).find((k) => norm(k).startsWith(norm(s.pose)));
    const saved = byName(library.poses, s.pose);
    if (preset) { pose = clonePose(POSE_PRESETS[preset]); poseName = preset; }
    else if (saved) { pose = clonePose(saved.pose); poseName = null; }
    else warnings.push(`Unknown pose "${s.pose}" for ${who} — kept ${old ? 'their current pose' : 'standing'}`);
  }
  if (!pose) { pose = clonePose(POSE_PRESETS.Stand); poseName = 'Stand'; }
  if (s.joints && typeof s.joints === 'object') {
    // explicit joint angles (degrees) on top of the pose — the preset name no longer describes it
    pose = clonePose(pose);
    for (const [name, r] of Object.entries(s.joints)) {
      if (!JOINTS[name]) { warnings.push(`Unknown joint "${name}" for ${who} (use ${Object.keys(JOINTS).join(', ')})`); continue; }
      if (Array.isArray(r) && r.length === 3) pose.joints[name] = r.map((v) => num(v) * D);
    }
    poseName = null;
  }
  if (Array.isArray(s.bodyOffset) && s.bodyOffset.length === 3) { pose = clonePose(pose); pose.offset = s.bodyOffset.map((v) => num(v)); }
  return { pose, poseName };
}

/** The start camera was changed and nothing was said about the end: repeat its move from the new start. An end placed by hand stays, and says so. */
function renewEnd(shot, before, warnings) {
  if (!shot.camB || JSON.stringify(before) === JSON.stringify(shot.camera)) return;
  const mv = STAGE_MOVES.find(([n]) => n === shot.camMove?.name);
  if (mv) { shot.camB = keepHeads(shot, moveCamera(shot.camera, mv[1])); shot.camMove = { name: mv[0], end: JSON.stringify(shot.camB) }; }
  else if (shot.camMove?.name === HOLD) { shot.camB = structuredClone(shot.camera); shot.camMove = { name: HOLD, end: JSON.stringify(shot.camB) }; }
  else warnings.push('The camera has a new start but still travels to its earlier end. Send end.move "Hold still" to keep it in place, or give end.camera.');
}

/** Give the shot an end: how the camera moves, and what each figure does. null takes it away. */
function applyEnd(shot, end, library, warnings) {
  if (end === null) { shot.camB = null; shot.camMove = null; for (const a of shot.actors) { delete a.end; delete a.endAt; } for (const p of shot.props) delete p.end; return shot; }
  const c = end.camera || {}, mv = STAGE_MOVES.find(([n]) => norm(n) === norm(end.move));
  if (end.move && !mv && !['custom', norm(HOLD)].includes(norm(end.move))) warnings.push(`Unknown move "${end.move}" (use ${[HOLD, ...STAGE_MOVES.map(([n]) => n)].join(', ')}). The camera was left as it was.`);
  const sized = c.size;
  if (sized) shot.camB = structuredClone(shot.camera);
  else if (Array.isArray(c.position) && Array.isArray(c.target)) {
    shot.camB = { position: c.position.slice(0, 3).map((v) => num(v)), target: c.target.slice(0, 3).map((v) => num(v)), focal: Math.min(400, Math.max(8, num(c.focal, shot.camera.focal))) };
    shot.camMove = null;
  } else if (mv) { shot.camB = keepHeads(shot, moveCamera(shot.camera, mv[1])); shot.camMove = { name: mv[0], end: JSON.stringify(shot.camB) }; }
  else if (!shot.camB || norm(end.move) === norm(HOLD)) {
    shot.camB = structuredClone(shot.camera); shot.camMove = { name: HOLD, end: JSON.stringify(shot.camB) };
  }
  if (c.focal && !c.position) shot.camB.focal = Math.min(400, Math.max(8, num(c.focal, 35)));
  for (const s of end.actors || []) {
    const ch = byName(library.characters, s.character), a = shot.actors.find((x) => x.id === s.id) || shot.actors.find((x) => ch && x.characterId === ch.id);
    if (!a) { warnings.push(`end: "${s.character || s.id}" is not in this shot`); continue; }
    const was = actorAt(a, 'camB'), e = { ...(a.end || {}) };
    if (['x', 'y', 'z'].some((k) => s[k] != null)) e.position = [num(s.x, was.position[0]), num(s.y, was.position[1]), num(s.z, was.position[2])];
    if (s.facing != null) e.rotationY = num(s.facing) * D;
    if ((s.pose && norm(s.pose) !== 'custom') || s.joints || s.bodyOffset) Object.assign(e, poseFrom(s, was, ch?.name || 'figure', library, warnings));
    if (s.note != null) e.note = String(s.note);
    if (s.reach) Object.assign(e, reached({ ...was, ...e }, s.reach, `end, ${ch?.name || 'figure'}`, warnings));
    if (s.lookAt) warnings.push('end: "lookAt" works at the start only. Use "joints" for the end pose, or "watch" to keep looking at someone or something.');
    if (Object.keys(e).length) a.end = e;
  }
  applyEndPerformance(shot, end, library, warnings);
  if (sized) { const f = sizedCamera(shot, c, library, warnings, 'camB'); if (f) shot.camB = f; shot.camMove = null; }
  return shot;
}

/**
 * Build (target 'new') or update (target 'active') a shot from a spec.
 * Updating keeps hand-made poses: an actor whose `id` matches and whose pose is "custom"
 * (or omitted) keeps its current joints.
 */
export async function applySceneSpec(spec, { target = 'new' } = {}) {
  if (!spec || typeof spec !== 'object') throw new Error('Scene spec must be an object');
  if (target === 'active' && useStore.getState().shot()?.locked) {
    throw new Error(`Shot "${useStore.getState().shot().name}" is locked by the user. Create a new shot (target "new") instead, or ask them to unlock it.`);
  }
  const warnings = [];
  // A new (or refreshed) place from already-uploaded images, added through the app so it is saved
  // with the library: { name, description?, images: ["/files/uploads/..."], renameFrom? }.
  // "renameFrom" renames an existing place (images optional then). "newPlaces" takes a list.
  const placeSpecs = [spec.newPlace, ...(Array.isArray(spec.newPlaces) ? spec.newPlaces : [])].filter((p) => p?.name);
  for (const np of placeSpecs) {
    const imgs = (Array.isArray(np.images) ? np.images : []).filter((u) => typeof u === 'string' && u.startsWith('/files/'));
    const lib0 = useStore.getState().library;
    const ex = byName(lib0.environments, np.name);
    const from = np.renameFrom ? byName(lib0.environments, np.renameFrom) : null;
    if (np.renameFrom && !from && !ex) { warnings.push(`renameFrom "${np.renameFrom}" is not a place in the library`); continue; }
    const target = ex || from;
    if (!target && !imgs.length) { warnings.push(`newPlace "${np.name}" has no usable images (upload them first; URLs start with /files/)`); continue; }
    useStore.getState().setLibrary((l) => {
      const e = target && l.environments.find((x) => x.id === target.id);
      if (e) {
        e.name = String(np.name).slice(0, 60);
        if (imgs.length) e.images = imgs;
        if (np.description != null) e.description = String(np.description);
      } else l.environments.push({ id: uid(), name: String(np.name).slice(0, 60), description: String(np.description || ''), images: imgs });
      return l;
    });
  }
  applyCostumes(spec.costumes, useStore.getState(), warnings);
  const st = useStore.getState();
  const { library, project } = st;
  const cur = st.shot();
  const updating = target === 'active';
  const shot = updating ? structuredClone(cur) : { ...newShot(project.shots.length + 1), backend: cur.backend, pipeline: cur.pipeline, style: cur.style, light: structuredClone(cur.light ?? null), aspect: cur.aspect, longEdge: cur.longEdge, resolution: cur.resolution, acting: cur.acting, backdrop: structuredClone(cur.backdrop ?? null), focus: cur.focus };

  if (spec.name) shot.name = String(spec.name).slice(0, 60);
  if (spec.scene != null) shot.scenePrompt = String(spec.scene);
  if (spec.style != null) shot.style = String(spec.style);
  if (spec.aspect) { if (ASPECTS[spec.aspect]) shot.aspect = spec.aspect; else warnings.push(`Unknown aspect "${spec.aspect}" (use one of ${Object.keys(ASPECTS).join(', ')})`); }
  if (spec.place !== undefined) {
    const env = byName(library.environments, spec.place);
    if (spec.place && !env) warnings.push(`Place "${spec.place}" is not in the library — left unset`);
    shot.environmentId = env?.id || null;
  }
  if (spec.placeUse) shot.placeUse = norm(spec.placeUse) === 'style' ? 'style' : 'location';

  if (Array.isArray(spec.actors)) {
    const prev = new Map(shot.actors.map((a) => [a.id, a]));
    shot.actors = [];
    for (const s of spec.actors) {
      const char = byName(library.characters, s.character);
      if (!char) { warnings.push(`Character "${s.character}" is not in the library — skipped`); continue; }
      // without an id, the same character already in the shot is the same figure
      const old = prev.get(s.id) || [...prev.values()].find((a) => a.characterId === char.id && !spec.actors.some((x) => x.id === a.id)) || null;
      if (old) prev.delete(old.id);
      const look = s.look ? char.looks.find((l) => norm(l.name) === norm(s.look)) || char.looks.find((l) => norm(l.name).includes(norm(s.look))) : null;
      if (s.look && !look) warnings.push(`${char.name} has no look "${s.look}" — using "${char.looks[0]?.name}"`);
      const { pose, poseName } = poseFrom(s, old, char.name, library, warnings);
      shot.actors.push({
        id: old?.id || uid(), characterId: char.id, lookId: look?.id ?? (old?.characterId === char.id ? old.lookId : null) ?? null,
        position: [num(s.x), num(s.y), num(s.z)], rotationY: num(s.facing) * D,
        height: Math.min(3, Math.max(0.3, num(s.scale, old?.height || 1))), build: s.build || old?.build || 'average',
        pose, poseName, note: s.note != null ? String(s.note) : old?.note || '', _lookAt: s.lookAt || null,
        _reach: s.reach && typeof s.reach === 'object' ? s.reach : null,
        hidden: s.hidden != null ? !!s.hidden : !!old?.hidden, ...(old?.end ? { end: old.end } : {}), ...Object.fromEntries(['endAt', 'mood', 'watch', 'beats'].filter((k) => old?.[k] != null).map((k) => [k, old[k]])),
      });
    }
    // lookAt: turn the head (and a little of the neck) toward another character or the camera
    for (const a of shot.actors) {
      const want = a._lookAt;
      delete a._lookAt;
      if (!want) continue;
      let tx, tz;
      if (norm(want) === 'camera') { tx = shot.camera.position[0]; tz = shot.camera.position[2]; } else {
        const tc = byName(library.characters, want);
        const t = tc && shot.actors.find((o) => o.characterId === tc.id && o !== a);
        if (!t) { warnings.push(`lookAt "${want}" — no such character in this shot`); continue; }
        [tx, , tz] = t.position;
      }
      const yaw = Math.max(-75 * D, Math.min(75 * D, wrap(Math.atan2(tx - a.position[0], tz - a.position[2]) - a.rotationY)));
      const j = a.pose.joints;
      const add = (name, dy) => { const r = j[name] || [0, 0, 0]; j[name] = [r[0], dy, r[2]]; };
      add('head', yaw * 0.65);
      add('neck', yaw * 0.35);
    }
  }

  if (Array.isArray(spec.props)) {
    const prev = new Map(shot.props.map((p) => [p.id, p]));
    shot.props = spec.props.map((s) => {
      const lp = byName(library.props, s.prop);
      if (s.prop && !lp) warnings.push(`Prop "${s.prop}" is not in the library — added as a plain block`);
      const hex = TAG_COLORS.find((c) => c.name === norm(s.color))?.hex || colorFrom(s.color);
      const piece = shapeOf(s.shape || s.set), kit = SETS[piece], shape = piece || (PLAIN.includes(norm(s.shape)) ? norm(s.shape) : lp?.shape || 'box'), size = lp?.size || kit?.size || [0.5, 0.5, 0.5], old = prev.get(s.id);
      if (s.shape && !piece && !PLAIN.includes(norm(s.shape))) warnings.push(`Unknown shape "${s.shape}" — used ${shape}`);
      return {
        id: (s.id && prev.has(s.id) && s.id) || uid(), propId: lp?.id || null, shape,
        position: [num(s.x), num(s.y), num(s.z)], rotation: [0, num(s.rotation) * D, 0],
        scale: [Math.max(0.01, num(s.w, size[0])), Math.max(0.01, num(s.h, size[1])), Math.max(0.01, num(s.d, size[2]))],
        color: lp?.color || hex || old?.color || kit?.color || '#9aa0a6', label: lp ? '' : String(s.label || s.prop || kit?.label || shape),
        ...Object.fromEntries(['end', 'move', 'heldBy', 'glow'].filter((k) => old?.[k] != null).map((k) => [k, old[k]])),
      };
    });
  }

  const cam = spec.camera || {};
  if (cam.focal) shot.camera.focal = Math.min(400, Math.max(8, num(cam.focal, 35)));
  const explicit = Array.isArray(cam.position) && Array.isArray(cam.target);
  if (explicit) { shot.camera.position = cam.position.slice(0, 3).map((v) => num(v)); shot.camera.target = cam.target.slice(0, 3).map((v) => num(v)); }
  const autoFrame = !explicit && (!updating || spec.camera);
  if (autoFrame && cam.azimuth != null) {
    const az = num(cam.azimuth) * D; // 0 = straight on from the front, positive = camera moves to screen-right
    shot.camera.position = [shot.camera.target[0] + Math.sin(az) * 6, shot.camera.position[1], shot.camera.target[2] + Math.cos(az) * 6];
  }

  applyPerformance(shot, spec, library, warnings, poseFrom);

  // hand / foot targets are solved with IK once the figures exist in the 3D view
  const reaches = [];
  for (const a of shot.actors) { if (a._reach) reaches.push({ id: a.id, name: library.characters.find((c) => c.id === a.characterId)?.name, reach: a._reach }); delete a._reach; }

  // scene group: { group: "Worries & Leadership" } puts the shot in that scene (created if new)
  let scenes = project.scenes || [];
  if (spec.group !== undefined) {
    if (spec.group) {
      let sc = scenes.find((x) => norm(x.title) === norm(spec.group));
      if (!sc) { sc = { id: uid(), title: String(spec.group).slice(0, 80) }; scenes = [...scenes, sc]; }
      shot.sceneId = sc.id;
    } else shot.sceneId = null;
  } else if (!updating) shot.sceneId = cur?.sceneId ?? null;

  // one undo step; a new shot goes after the last shot of its scene
  let shots;
  if (updating) {
    shots = project.shots.filter((s) => s.id !== shot.id);
    const was = project.shots.findIndex((s) => s.id === shot.id);
    const sameScene = (project.shots[was]?.sceneId ?? null) === (shot.sceneId ?? null);
    let at = sameScene ? was : shots.length;
    if (!sameScene) for (let i = shots.length - 1; i >= 0; i--) if ((shots[i].sceneId ?? null) === (shot.sceneId ?? null)) { at = i + 1; break; }
    shots = [...shots.slice(0, at), shot, ...shots.slice(at)];
  } else {
    let at = project.shots.length;
    for (let i = project.shots.length - 1; i >= 0; i--) if ((project.shots[i].sceneId ?? null) === (shot.sceneId ?? null)) { at = i + 1; break; }
    shots = [...project.shots.slice(0, at), shot, ...project.shots.slice(at)];
  }
  st._commit({ ...project, scenes, shots, activeShotId: shot.id });
  st.select(null);

  const wantFrame = autoFrame && !cam.size && (shot.actors.length || shot.props.length);
  if (wantFrame || reaches.length) {
    // wait until the 3D view has mounted the new figures
    for (let i = 0; i < 60; i++) {
      await tick();
      if (shot.actors.every((a) => a.hidden || registry.actors[a.id]?.joints?.head) && shot.props.every((p) => registry.props[p.id])) break;
    }
  }
  if (reaches.length) {
    const solved = {};
    for (const r of reaches) {
      const e = registry.actors[r.id];
      if (shot.actors.find((a) => a.id === r.id)?.hidden) { warnings.push(`${r.name} is hidden, so hand/foot targets were not applied — show them first`); continue; }
      if (!e?.root) { warnings.push(`${r.name}: could not place hands/feet (figure not ready)`); continue; }
      solved[r.id] = {};
      for (const [limb, target] of Object.entries(r.reach)) {
        const part = REACH_PART[limb];
        if (!part || !Array.isArray(target) || target.length !== 3) { warnings.push(`${r.name}: unknown reach "${limb}" (use r_hand, l_hand, r_foot, l_foot with [x, y, z])`); continue; }
        const goal = new THREE.Vector3(num(target[0]), num(target[1]), num(target[2]));
        for (const j of solvePart(e, part, goal)) solved[r.id][j] = eulerOf(e.joints[j]);
        const miss = endPosition(e, part).distanceTo(goal);
        if (miss > 0.05) warnings.push(`${r.name}: ${limb} is ${miss.toFixed(2)} m short of its target (out of reach — move the character closer or the target nearer)`);
      }
    }
    useStore.getState().updateShotById(shot.id, (s) => {
      for (const a of s.actors) if (solved[a.id]) { Object.assign(a.pose.joints, solved[a.id]); a.poseName = null; }
      return s;
    }, { history: false });
    await tick();
  }
  if (wantFrame) {
    const elevation = ANGLES[norm(cam.angle)] ?? (updating ? null : 3);
    const framed = frameCamera(shot, { elevation });
    if (framed) useStore.getState().updateShotById(shot.id, (s) => { Object.assign(s.camera, framed); return s; }, { history: false });
  }
  if (cam.size) useStore.getState().updateShotById(shot.id, (s) => { const f = sizedCamera(s, cam, library, warnings); if (f) s.camera = f; return s; }, { history: false });
  // light and the end come last: both are read through the camera as it ended up
  if (spec.light !== undefined || spec.end !== undefined || (updating && spec.camera)) {
    useStore.getState().updateShotById(shot.id, (s) => {
      if (spec.light !== undefined) s.light = lightFrom(spec.light, s.camera, s.light, warnings);
      if (updating && spec.camera && spec.end !== null && !spec.end?.move && !spec.end?.camera) renewEnd(s, cur.camera, warnings);
      if (spec.end !== undefined) applyEnd(s, spec.end, library, warnings);
      return s;
    }, { history: false });
  }
  useStore.getState().setView('shot');
  return {
    shot: shot.name, code: shotCode(useStore.getState().project, shot.id), target: updating ? 'updated the active shot' : 'created a new shot',
    actors: shot.actors.length, props: shot.props.length, warnings,
  };
}
