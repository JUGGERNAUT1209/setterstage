// A shot has a start and, when something moves, an end. This file says where everyone is at either
// end and in between, and where the light comes from. Plain functions, no React.
//   shot.camera, shot.camB    the camera at the start and the end (camB null: nothing moves)
//   actor.end                 what is different about a figure at the end: { position, rotationY, pose, poseName, note, mood }
//   actor.beats               what happens on the way: [{ id, at (seconds), act?, secs?, ...any of the above }]; actor.endAt: when the end begins
//   actor.watch               the figure or prop (id) or 'camera' the eyes stay on
//   shot.acting, onTwos       the style of movement (animate.js); shot.follow, handheld, camFrom, camTo: how the camera behaves
//   shot.light                { az, el, hard, tone }: az in degrees around the set, 0 = the front (+z), 90 = +x
import * as THREE from 'three';
import { ACTS, actorNow, applyWatch, performers, propsNow, styleOf } from './animate.js';
import { SETS } from './look.js';

const GRIPS = Object.fromEntries(Object.entries(SETS).filter(([, s]) => s.grip).map(([k, s]) => [k, s.grip]));

export const END_KEYS = ['position', 'rotationY', 'pose', 'poseName', 'note', 'mood'];
/** What a figure has become by the end: everything it did on the way, and its own end on top. */
const doneBy = (a) => [...(a.beats || [])].sort((x, y) => x.at - y.at).reduce((o, b) => { for (const k of END_KEYS) if (b[k] !== undefined && k !== 'note') o[k] = b[k]; if (b.pose) o.poseName = b.poseName; return o; }, {});
export const actorAt = (a, key) => (key === 'camB' && (a.end || a.beats?.length) ? { ...a, ...doneBy(a), ...a.end } : a);
/** The shot as it is at its start ('camera') or its end ('camB'). Whoever is watching someone looks at them. */
export function shotAt(shot, key) {
  const s = key === 'camB' && shot.camB ? { ...shot, camera: shot.camB, actors: shot.actors.map((a) => actorAt(a, 'camB')) } : shot;
  const actors = s.actors.some((a) => a.watch) && styleOf(shot) ? applyWatch(s.actors, s.actors, s.camera, s.actors, s.props) : s.actors, secs = secsOf(shot);
  const props = propsNow(shot, actors, key === 'camB' && shot.camB ? secs : 0, secs, GRIPS);
  return actors === s.actors && props === s.props ? s : { ...s, actors, props };
}
/** How long the shot lasts, in seconds. */
export const secsOf = (shot) => Math.min(30, Math.max(1, +shot.video?.duration || 5));
/** Does anything happen in this shot? A performance can be all in the figures, with the camera still. */
export const hasMove = (shot) => !!shot.camB || shot.actors.some((a) => !a.hidden && a.beats?.length) || !!shot.props?.some((p) => p.end);

const ease = (t) => t * t * (3 - 2 * t); // ease in and out
const mix = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
const wrapR = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Between two cameras. A move around the subject keeps its distance instead of cutting the corner. */
export const lerpCam = (a, b, t) => {
  const k = ease(t), target = mix(a.target, b.target, k), focal = a.focal + (b.focal - a.focal) * k;
  const da = a.position.map((v, i) => v - a.target[i]), db = b.position.map((v, i) => v - b.target[i]);
  const ra = Math.hypot(da[0], da[2]), rb = Math.hypot(db[0], db[2]), za = Math.atan2(da[0], da[2]), zb = Math.atan2(db[0], db[2]), turnBy = wrapR(zb - za);
  if (Math.abs(turnBy) < 0.09 || Math.min(ra, rb) < 0.1) return { position: mix(a.position, b.position, k), target, focal };
  const r = ra + (rb - ra) * k, z = za + turnBy * k;
  return { position: [target[0] + Math.sin(z) * r, target[1] + da[1] + (db[1] - da[1]) * k, target[2] + Math.cos(z) * r], target, focal };
};
const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0])));
const turn = (a, b, k) => a + wrapR(b - a) * k; // the short way round
function lerpPose(p, q, k) {
  if (p === q) return p;
  const joints = {};
  for (const n of new Set([...Object.keys(p.joints), ...Object.keys(q.joints)])) {
    const e = new THREE.Euler().setFromQuaternion(quat(p.joints[n]).slerp(quat(q.joints[n]), k));
    joints[n] = [e.x, e.y, e.z];
  }
  return { joints, offset: mix(p.offset || [0, 0, 0], q.offset || [0, 0, 0], k) };
}
/** The camera `t` seconds in. It can wait for the action (camFrom), settle early (camTo), keep a figure framed, or be handheld. */
export function cameraNow(shot, t, secs, figures = null) {
  const end = shot.camB || shot.camera, from = Math.min(shot.camFrom || 0, secs - 0.2), to = Math.max(from + 0.2, Math.min(shot.camTo || secs, secs));
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  let cam = lerpCam(shot.camera, end, u);
  const i = shot.follow ? shot.actors.findIndex((a) => a.id === shot.follow) : -1;
  if (i >= 0 && !shot.actors[i].hidden && figures) {
    // hold the framing the start and end give it, and let the figure pull the camera along. A named move (push in, orbit, hold) is
    // made from the start alone, so it goes along with the figure; an end placed by hand or by size is where the figure ends up
    const a = shot.actors[i], A = a.position, mv = shot.camMove, still = !shot.camB || (mv && (mv.name === HOLD || !mv.end || mv.end === JSON.stringify(shot.camB))), B = still ? A : plannedEnd(shot, i, secs), now = figures(Math.max(0, t - 0.1), i).position;
    const off = (p, from2) => p.map((v, j) => v - from2[j] * (j === 1 ? 0 : 1)), k = ease(u);
    const put = (key) => { const o = mix(off(shot.camera[key], A), off(end[key], B), k); return [o[0] + now[0], o[1], o[2] + now[2]]; };
    cam = { ...cam, position: put('position'), target: put('target') };
  }
  if (shot.handheld) {
    const w = shot.handheld * Math.min(1, t / 0.5) * Math.min(1, Math.max(0, (secs - t) / 0.3)), d = Math.hypot(...cam.position.map((v, j) => v - cam.target[j]));
    const n = (f, p) => Math.sin(6.283 * f * t + p) * 0.6 + Math.sin(6.283 * f * 2.3 * t + p * 1.7) * 0.28 + Math.sin(6.283 * f * 4.1 * t + p * 2.9) * 0.12;
    cam = { ...cam, position: [cam.position[0] + 0.016 * w * n(0.31, 1), cam.position[1] + 0.012 * w * n(0.43, 2), cam.position[2]], target: [cam.target[0] + 0.0085 * d * w * n(0.37, 4), cam.target[1] + 0.0065 * d * w * n(0.49, 5), cam.target[2]] };
  }
  return cam;
}
const plannedEnd = (shot, i, secs) => actorNow(shot.actors[i], secs, secs, styleOf(shot)).position;
/** The plain style: a straight, eased blend through everything the figure is told to do, and nothing added. */
function plainActor(a, t, secs) {
  const beats = (a.beats || []).filter((b) => b.at < secs).sort((x, y) => x.at - y.at), keys = beats.filter((b) => END_KEYS.some((k) => b[k] !== undefined && k !== 'note'));
  const steps = keys.map((b, i) => ({ to: b, from: b.at, until: Math.min(b.at + (b.secs || 0.8), keys[i + 1]?.at ?? secs) }));
  if (a.end) { const from = a.endAt ?? steps.at(-1)?.until ?? 0; steps.push({ to: a.end, from: Math.min(from, secs - 0.1), until: secs }); }
  let now = { ...a, rotationY: a.rotationY || 0 };
  for (const { to, from, until } of steps) {
    if (t < from) break;
    const k = ease(Math.min(1, (t - from) / Math.max(0.05, until - from)));
    now = { ...now, ...(to.position && { position: mix(now.position, to.position, k) }), ...(to.rotationY !== undefined && { rotationY: turn(now.rotationY, to.rotationY, k) }), ...(to.pose && { pose: lerpPose(now.pose, to.pose, k), poseName: k === 1 ? to.poseName : now.poseName }), ...(to.mood && k > 0.5 && { mood: to.mood }) };
  }
  for (const b of beats) {
    const act = ACTS[b.act], d = act && Math.min(b.secs || act.secs, secs - b.at); if (!act || t <= b.at || t >= b.at + d) continue;
    const o = act.f((t - b.at) / d), joints = { ...now.pose.joints };
    for (const [j, v] of Object.entries(o)) if (Array.isArray(v)) joints[j] = [0, 1, 2].map((i) => (joints[j]?.[i] || 0) + ((v[i] || 0) * Math.PI) / 180);
    now = { ...now, pose: { ...now.pose, joints }, position: [now.position[0], now.position[1] + (o.air || 0) * (a.height || 1), now.position[2]] };
  }
  return now;
}
/** The shot part-way through, t from 0 to 1. The first and last instant are exactly its start and end. */
export function shotBetween(shot, t, secs = secsOf(shot)) {
  const style = styleOf(shot);
  if (style && hasMove(shot)) {
    const at = t * secs;
    const actors = performers(shot, at, secs, GRIPS);
    return { ...shot, camera: cameraNow(shot, at, secs, (x, i) => actorNow(shot.actors[i], x, secs, style)), actors, props: propsNow(shot, actors, at, secs, GRIPS) };
  }
  if (!hasMove(shot)) return shotAt(shot, 'camera');
  const at = t * secs, actors = shot.actors.map((a) => (a.end || a.beats?.length ? plainActor(a, at, secs) : a));
  return { ...shot, camera: shot.camB ? lerpCam(shot.camera, shot.camB, t) : shot.camera, actors, props: propsNow(shot, actors, at, secs, GRIPS) };
}
/** Write an edit to the end being worked on. What a figure is stays shared; where it is and what it does can differ. */
export function patchActor(a, patch, key) {
  if (key !== 'camB') return { ...a, ...patch };
  const end = {}, both = {};
  for (const [k, v] of Object.entries(patch)) (END_KEYS.includes(k) ? end : both)[k] = v;
  return { ...a, ...both, ...(Object.keys(end).length ? { end: { ...(a.end || {}), ...end } } : {}) };
}
/** "Hold still": the camera stays put while the people move, and follows if the start is reframed. */
export const HOLD = 'Hold still';
export function keepHold(prev, next) {
  if (next.camMove?.name !== HOLD || !next.camB) return next;
  const s = JSON.stringify;
  if (s(next.camera) !== s(prev.camera)) { next.camB = structuredClone(next.camera); next.camMove = { name: HOLD, end: s(next.camB) }; }
  return next;
}

// ---------- light ----------
const D = Math.PI / 180;
const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
export const TONES = { neutral: '#ffffff', warm: '#ffe2c4', cool: '#d3e2ff' };
export const LIGHT = { az: 39, el: 51, hard: false, tone: 'neutral' };
export const camAzimuth = (cam) => Math.atan2(cam.position[0] - cam.target[0], cam.position[2] - cam.target[2]) / D;
/** Direction from the set toward the light. */
export const lightDir = ({ az, el }) => [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
/** The light as the camera sees it: 0 = from behind the camera, 90 = from frame right, 180 = from behind the subject. */
export const lightInFrame = (light, cam) => Math.round(wrap(light.az - camAzimuth(cam)));
export const lightFromFrame = (rel, cam) => Math.round(wrap(rel + camAzimuth(cam)));
export function lightWords(light, cam) {
  if (!light) return '';
  const rel = lightInFrame(light, cam), a = Math.abs(rel), side = rel > 0 ? 'right' : 'left';
  const from = light.el > 70 ? 'from directly overhead'
    : a < 25 ? 'from the front, behind the camera' : a < 70 ? `from the front, on the ${side} of frame` : a < 115 ? `from the ${side} side of frame`
      : a < 155 ? `from behind the subjects on the ${side} of frame, edging them with light` : 'from behind the subjects, as a backlight';
  const height = light.el > 70 ? '' : light.el < 0 ? 'from below' : light.el < 25 ? 'low' : light.el > 55 ? 'high' : '';
  return `Light: one main light ${[from, height, light.tone === 'warm' ? 'warm in colour' : light.tone === 'cool' ? 'cool in colour' : '', light.hard ? 'hard, with crisp shadows' : 'soft, with gentle shadows'].filter(Boolean).join(', ')}. Shadows fall away from it.`;
}
/** How a figure travels between start and end, as the camera sees it. '' when it stays where it is. */
export function travelWords(a, cam) {
  if (!a.end?.position) return '';
  const dx = a.end.position[0] - a.position[0], dz = a.end.position[2] - a.position[2], far = Math.hypot(dx, dz);
  if (far < 0.35) return '';
  const rel = wrap(Math.atan2(dx, dz) / D - camAzimuth(cam)), s = Math.abs(rel);
  const way = s < 35 ? 'toward the camera' : s > 145 ? 'away from the camera' : `toward frame ${rel > 0 ? 'right' : 'left'}`;
  return `moves about ${far < 1.5 ? 'a step' : `${Math.round(far)} metres`} ${way}`;
}

/** End cameras for the usual moves, worked out from the start camera. */
export const STAGE_MOVES = [
  ['Push in', (v) => v.dolly(0.62)], ['Pull out', (v) => v.dolly(1.6)],
  ['Truck left', (v) => v.truck(-0.22)], ['Truck right', (v) => v.truck(0.22)],
  ['Crane up', (v) => v.crane(0.35)], ['Crane down', (v) => v.crane(-0.25)],
  ['Orbit left', (v) => v.orbit(-35)], ['Orbit right', (v) => v.orbit(35)],
];
export function moveCamera(cam, fn) {
  const [tx, ty, tz] = cam.target;
  const d = cam.position.map((v, i) => v - cam.target[i]);
  const len = Math.hypot(...d);
  const flat = Math.hypot(d[0], d[2]) || 1;
  const right = [d[2] / flat, 0, -d[0] / flat];
  const r = (p) => p.map((v) => +v.toFixed(4));
  const out = (position, target = cam.target) => ({ position: r([position[0], Math.max(0.12, position[1]), position[2]]), target: r(target), focal: cam.focal });
  return fn({
    dolly: (k) => out([tx + d[0] * k, ty + d[1] * k, tz + d[2] * k]),
    truck: (k) => { const s = right.map((v) => v * k * len); return out(cam.position.map((v, i) => v + s[i]), cam.target.map((v, i) => v + s[i])); },
    crane: (k) => out([cam.position[0], cam.position[1] + k * len, cam.position[2]]),
    orbit: (deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return out([tx + d[0] * c + d[2] * s, cam.position[1], tz - d[0] * s + d[2] * c]); },
  });
}
