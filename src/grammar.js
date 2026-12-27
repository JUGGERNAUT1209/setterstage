// The rules of putting pictures together, as something the app can check, explain and fix.
//   composition   headroom, looking room, not cutting people at a joint, one face not hiding another
//   coverage      shot sizes, and the wide, over-the-shoulder and close shots of a conversation on one side of the line
//   continuity    the 180 degree line, the 30 degree rule, screen direction, eyelines, matching action
//   rhythm        an opening view of the place, changes of size, shots of different lengths
// Plain functions on shots, no React and no 3D view. They are guides: every note says why, so it can be broken on purpose.
import * as THREE from 'three';
import { skeleton } from './animate.js';
import { shotAt, shotBetween, secsOf, hasMove } from './staging.js';

const V3 = THREE.Vector3, D = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ASPECT = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '2:3': 2 / 3, '21:9': 21 / 9, '4:5': 4 / 5, '5:4': 5 / 4 };
const aspectOf = (shot) => ASPECT[shot.aspect] || (([a, b]) => (a / b) || 16 / 9)(String(shot.aspect).split(':').map(Number));
export const vfov = (focal) => 2 * Math.atan(24 / (2 * focal));

/** Shot sizes, wide to tight: where the bottom of the picture falls on the body, and how the size is used. */
export const SIZES = {
  'Extreme wide': { rank: 0, use: 'The place is the subject. People are small in it.' },
  Wide: { rank: 1, use: 'Shows where everyone is. Good for opening a scene.' },
  Full: { rank: 2, use: 'Head to toe. For walks, entrances and body language.' },
  'Medium full': { rank: 3, use: 'Cut above the knee. For people doing things.' },
  Medium: { rank: 4, use: 'Cut at the waist. The everyday size for talking.' },
  'Medium close': { rank: 5, use: 'Cut at the chest. For talk that matters.' },
  'Close-up': { rank: 6, use: 'The face. For what somebody feels.' },
  'Extreme close': { rank: 7, use: 'The eyes. Save it for the most important moment.' },
};

// ---------- reading a picture ----------
function eye(cam, aspect) {
  const p = new V3(...cam.position), f = new V3(...cam.target).sub(p).normalize(), r = new V3().crossVectors(f, new V3(0, 1, 0));
  if (r.lengthSq() < 1e-6) r.set(1, 0, 0); r.normalize();
  const u = new V3().crossVectors(r, f), t = Math.tan(vfov(cam.focal) / 2);
  /** 0..1 across and down the picture; z is the distance along the lens. */
  return { p, f, r, u, see: (v) => { const d = v.clone().sub(p), z = d.dot(f), k = Math.max(0.01, z) * t; return { x: 0.5 + d.dot(r) / (2 * k * aspect), y: 0.5 - d.dot(u) / (2 * k), z }; } };
}
/** Everyone in the picture as the camera sees them. `s` is a shot at one moment. */
export function readFrame(s) {
  const aspect = aspectOf(s), e = eye(s.camera, aspect), people = [];
  for (const a of s.actors) {
    if (a.hidden) continue;
    const k = skeleton(a), at = (v) => e.see(v), h = a.height || 1;
    const top = at(k.headTop), chin = at(k.pos.head.clone().add(new V3(0, 0.0, 0.05 * h).applyQuaternion(k.rot.head))), face = at(k.face), feet = [at(k.pos.r_ankle), at(k.pos.l_ankle)];
    if (face.z < 0.1) continue;
    const look = new V3(0, 0, 1).applyQuaternion(k.rot.head), head = Math.abs(chin.y - top.y);
    const low = Math.max(...feet.map((f) => f.y)), knee = Math.max(at(k.pos.r_knee).y, at(k.pos.l_knee).y), hips = at(k.pos.hips).y, chest = at(k.pos.chest).y, neck = at(k.pos.neck).y;
    const inFrame = face.x > -0.02 && face.x < 1.02 && top.y < 1 && low > 0;
    people.push({ id: a.id, a, k, top, face, chin, head, low, knee, hips, chest, neck, tall: low - top.y, inFrame, dist: face.z, side: look.dot(e.r), away: look.dot(e.f), pos: new V3(...a.position) });
  }
  return { cam: s.camera, eye: e, aspect, people };
}
/** Who the picture is about. */
export function subjectOf(shot, frame) {
  const seen = frame.people.filter((p) => p.inFrame); if (!seen.length) return null;
  const by = (id) => id && seen.find((p) => p.id === id);
  return by(shot.focusOn) || by(shot.follow) || seen.map((p) => [p, p.tall * (p.away > 0.5 ? 0.45 : 1) * (1 - Math.min(0.8, Math.abs(p.face.x - 0.5)))]).sort((a, b) => b[1] - a[1])[0][0];
}
/** The size of the shot, by where it cuts the subject. */
export function sizeOf(p) {
  if (!p) return null;
  if (p.low <= 1.03) return p.tall < 0.24 ? 'Extreme wide' : p.tall < 0.62 ? 'Wide' : 'Full';
  if (p.knee < 1.0) return 'Full';
  if (p.hips + (p.knee - p.hips) * 0.25 < 1) return 'Medium full';
  if (p.chest + (p.hips - p.chest) * 0.35 < 1) return 'Medium';
  if (p.neck + (p.chest - p.neck) * 0.62 < 1) return 'Medium close';
  return p.head > 0.72 ? 'Extreme close' : 'Close-up';
}

// ---------- framing by size ----------
/**
 * A camera that frames `ids` at the given size, from a direction (`az`: degrees round the set, 0 looks at the front) and height.
 * One person gets looking room on the side they face; the top of the head gets a little air.
 */
export function frameSize(shot, { ids = null, size = 'Medium', az = null, el = null, focal = null, key = 'camera', lead = 1 } = {}) {
  const s = shotAt(shot, key), who = s.actors.filter((a) => !a.hidden && (!ids?.length || ids.includes(a.id))); if (!who.length) return null;
  const cam = s.camera, f = focal || (size === 'Close-up' || size === 'Extreme close' ? Math.max(cam.focal, 65) : size === 'Extreme wide' || size === 'Wide' ? Math.min(cam.focal, 32) : cam.focal);
  const cur = [cam.position[0] - cam.target[0], cam.position[2] - cam.target[2]], A = az == null ? Math.atan2(cur[0], cur[1]) : az / D, E = (el ?? 3) / D, aspect = aspectOf(shot);
  const out = new V3(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)), right = new V3(Math.cos(A), 0, -Math.sin(A));
  const parts = who.map((a) => { const k = skeleton(a), h = a.height || 1, y = (j) => k.pos[j].y, thigh = Math.max(y('r_knee'), y('l_knee')); return { a, k, h, top: k.headTop.y + 0.05 * h, feet: Math.min(y('r_ankle'), y('l_ankle')) - 0.06 * h, thigh: Math.min(y('hips') - 0.12 * h, thigh + (y('hips') - thigh) * 0.4), waist: y('hips') + 0.03 * h, chest: y('chest') + 0.03 * h, neck: y('neck') - 0.05 * h, chin: y('head') + 0.0 * h }; });
  const top = Math.max(...parts.map((p) => p.top)), low = (n) => Math.min(...parts.map((p) => p[n])), H = Math.max(0.5, top - low('feet'));
  let hi, lo;
  if (size === 'Extreme wide') { hi = top + H * 2.0; lo = low('feet') - H * 1.35; } else if (size === 'Wide') { hi = top + H * 0.55; lo = low('feet') - H * 0.3; }
  else if (size === 'Full') { hi = top + H * 0.09; lo = low('feet') - H * 0.08; } else if (size === 'Extreme close') { hi = top - 0.1; lo = low('chin') + 0.015; }
  else { lo = low({ 'Medium full': 'thigh', Medium: 'waist', 'Medium close': 'chest', 'Close-up': 'neck' }[size] || 'waist'); hi = top + (top - lo) * (size === 'Close-up' ? 0.03 : 0.1); }
  const t = Math.tan(vfov(f) / 2), across = parts.map((p) => p.k.face.dot(right)), mid = (Math.min(...across) + Math.max(...across)) / 2, wide = Math.max(...across) - Math.min(...across) + (who.length > 1 ? 0.75 : 0);
  let dist = Math.max((hi - lo) / 2 / t, wide / 2 / (t * aspect) * 1.12);
  const centre = new V3(); for (const p of parts) centre.add(p.k.face); centre.multiplyScalar(1 / parts.length);
  let shift = mid - centre.dot(right);
  if (parts.length === 1 && lead) { const look = new V3(0, 0, 1).applyQuaternion(parts[0].k.rot.head), side = look.dot(right); shift += clamp(side * 1.5, -1, 1) * 0.14 * lead * 2 * dist * t * aspect * (size === 'Extreme close' ? 0.3 : 1) * Math.min(1, 1.6 / aspect); }
  const target = centre.clone().addScaledVector(right, shift); target.y = (hi + lo) / 2;
  if (parts.length > 1) dist += Math.max(...parts.map((p) => p.k.face.clone().sub(centre).dot(out)), 0) * 0.6;
  const pos = target.clone().addScaledVector(out, dist); if (pos.y < 0.18) pos.y = 0.18;
  const r = (v) => +v.toFixed(3);
  return { position: pos.toArray().map(r), target: target.toArray().map(r), focal: f };
}

/**
 * Tilt a camera so the heads keep a little air above them. A push in would otherwise end on two headless bodies.
 * `room`: the least and the most of the picture's height that may be above the highest head. `ids`: whose heads count.
 */
export function keepHeads(shot, camera, { ids = null, key = 'camera', room = [0.06, 1] } = {}) {
  const s = shotAt(shot, key), c = structuredClone(camera), r = (v) => +v.toFixed(3), fov = Math.tan(vfov(c.focal) / 2);
  for (let i = 0; i < 6; i++) {
    const seen = readFrame({ ...s, camera: c }).people.filter((p) => (ids ? ids.includes(p.id) : p.face.x > -0.02 && p.face.x < 1.02)); if (!seen.length) return camera;
    const p = seen.reduce((a, b) => (b.top.y < a.top.y ? b : a)), want = clamp(p.top.y, room[0], room[1]), off = want - p.top.y; if (Math.abs(off) < 0.003) break;
    c.target[1] += off * 2 * fov * Math.hypot(...c.position.map((v, n) => v - c.target[n]));
  }
  c.target = c.target.map(r); return c;
}

/** Which side of the line between two people the camera is on: 1, -1, or 0 when it stands almost on the line. */
export function sideOf(cam, p, q) {
  const lx = q.x - p.x, lz = q.z - p.z, mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, cx = cam.position[0] - mx, cz = cam.position[2] - mz;
  const s = (lx * cz - lz * cx) / ((Math.hypot(lx, lz) || 1) * (Math.hypot(cx, cz) || 1));
  return Math.abs(s) < 0.14 ? 0 : Math.sign(s);
}
/** The standard shots of two people, all from the side of the line the camera is on now. */
export function coverage(shot0, idA, idB) {
  // someone who walks in, sits or stands up is covered where they end up, because that is where the two of them talk
  const end = shotAt({ ...shot0, camB: shot0.camB || shot0.camera }, 'camB'), place = (x) => skeleton(x).face, moved = [idA, idB].some((id) => { const p = shot0.actors.find((x) => x.id === id), q = end.actors.find((x) => x.id === id); return p && q && place(p).distanceTo(place(q)) > 0.35; });
  const shot = moved ? { ...end, camera: shot0.camera, camB: null, actors: end.actors.map(({ end: _e, beats: _b, ...x }) => x) } : shot0;
  const s = shotAt(shot, 'camera'), a = s.actors.find((x) => x.id === idA), b = s.actors.find((x) => x.id === idB); if (!a || !b) return [];
  const P = new V3(...a.position), Q = new V3(...b.position), side = sideOf(s.camera, P, Q) || 1, line = Q.clone().sub(P).setY(0).normalize(), n = new V3(-line.z, 0, line.x).multiplyScalar(side); // n points at the camera's side
  if (n.dot(new V3(s.camera.position[0], 0, s.camera.position[2]).sub(P.clone().add(Q).multiplyScalar(0.5))) < 0) n.negate();
  const az = (v) => Math.atan2(v.x, v.z) * D, r = (v) => +v.toFixed(3);
  const over = (from, to, toward) => { // past one shoulder, onto the other's face
    const F = skeleton(from), T = skeleton(to), p = F.face.clone().addScaledVector(toward, -1.05).addScaledVector(n, 0.62); p.y = F.face.y + 0.06;
    const t = T.face.clone().addScaledVector(n, -0.16); t.y -= 0.13; return keepHeads(shot, { position: p.toArray().map(r), target: t.toArray().map(r), focal: 45 }, { ids: [to.id], room: [0.08, 0.17] });
  };
  const close = (id, toward) => frameSize(shot, { ids: [id], size: 'Close-up', az: az(toward.clone().multiplyScalar(0.8).add(n.clone().multiplyScalar(0.6))), el: 2, focal: 75 });
  const back = line.clone().negate();
  return [
    { name: 'Wide of both', size: 'Wide', camera: frameSize(shot, { ids: [idA, idB], size: 'Wide', az: az(n), el: 5, focal: 32 }), focusOn: null },
    { name: 'Over the shoulder, on B', on: idB, camera: over(a, b, line), focusOn: idB }, { name: 'Over the shoulder, on A', on: idA, camera: over(b, a, back), focusOn: idA },
    { name: 'Close on A', on: idA, camera: close(idA, line), focusOn: idA }, { name: 'Close on B', on: idB, camera: close(idB, back), focusOn: idB },
  ];
}

// ---------- checking ----------
const pct = (v) => `${Math.round(v * 100)}%`;
const LR = (v) => (v > 0 ? 'right' : 'left');
/** Notes about one shot. `name(id)` gives a character's name. */
export function checkShot(shot, name = () => 'the subject') {
  const notes = [], secs = secsOf(shot), moves = hasMove(shot);
  const add = (rule, level, text, why, fix) => { if (!notes.some((n) => n.rule === rule)) notes.push({ rule, level, text, why, ...(fix ? { fix } : {}) }); };
  const moments = moves ? [['camera', shotBetween(shot, 0, secs), 'At the start'], ['camB', shotBetween(shot, 1, secs), 'At the end']] : [['camera', shotAt(shot, 'camera'), 'Here']];
  let faces = 0, seen = 0;
  for (const [key, s, when] of moments) {
    const fr = readFrame(s), p = subjectOf(shot, fr), size = sizeOf(p), many = fr.people.filter((x) => x.inFrame); if (!p) continue;
    seen++; if (many.some((x) => x.away < 0.35)) faces++;
    const rank = SIZES[size].rank, who = name(p.id), w = p.head * 0.8 / fr.aspect, reframe = { do: 'reframe', key: shot.camB ? key : 'camera', size, ids: [p.id] };
    if (rank < 6 && p.top.y < 0.005 && p.top.y > -0.4) add('Headroom', 'fix', `${when}, the top of ${who}'s head is cut off.`, 'Below a close-up, leave a little air above the head or the picture feels like a mistake.', many.length === 1 ? reframe : null);
    else if (rank >= 3 && rank < 6 && p.top.y > 0.24) add('Headroom', 'look', `${when}, there is a lot of empty space above ${who} (${pct(p.top.y)} of the picture).`, 'With too much air above, the person seems to sink. Eyes usually sit on the upper third.', many.length === 1 ? reframe : null);
    if (many.length === 1 && Math.abs(p.side) > 0.45 && rank < 7) { const room = p.side > 0 ? 1 - p.face.x : p.face.x; if (room < 0.42) add('Looking room', 'fix', `${when}, ${who} looks ${LR(p.side)} with the edge of the picture close in front of them.`, 'Leave more space in front of a face than behind it, or they seem to stare at a wall.', reframe); }
    if (rank < 7) for (const [j, label] of [[p.low - 0.015, 'ankles'], [p.knee, 'knees'], [p.neck + p.head * 0.06, 'neck']]) if (Math.abs(j - 1) < 0.022 && (label !== 'neck' || rank >= 5) && !(label === 'ankles' && p.low < 1)) add('Cut at a joint', 'look', `${when}, the edge of the picture cuts ${who} at the ${label}.`, 'Cutting a body at a joint looks like it ends there. Cut between joints instead.', many.length === 1 ? { ...reframe, size: label === 'neck' ? 'Medium close' : label === 'knees' ? 'Medium full' : 'Full' } : null);
    for (const f of many) for (const n of many) if (f !== n && n.dist < f.dist - 0.15 && f.away < 0.4) { const r = n.head * 0.62; if (Math.abs(f.face.x - n.face.x) * fr.aspect < r * 0.75 && Math.abs(f.face.y - n.face.y) < r) add('Hidden face', 'fix', `${when}, ${name(n.id)} covers ${name(f.id)}'s face.`, 'Move one of them or the camera a step, so both can be read.'); }
    if (p.dist < 0.45) add('Too close', 'fix', `${when}, the camera is almost inside ${who}.`, 'Step back and use a longer lens for a tight picture.', reframe);
    else if (s.camera.focal < 26 && p.dist < 1.3 && rank >= 5) add('Wide lens up close', 'look', `${when}, a ${Math.round(s.camera.focal)} mm lens is only ${p.dist.toFixed(1)} m from ${who}.`, 'It makes noses big and heads narrow. For a flattering face use 50 mm or longer, further back.', { ...reframe, focal: 65 });
    if (rank === 0 && many.every((x) => x.tall < 0.09)) add('Too small to read', 'look', `${when}, the people are only ${pct(p.tall)} of the picture's height.`, 'Nobody can follow the acting at this size. Fine for a view of the place, not for a story point.');
  }
  if (seen && !faces && secs > 1) add('No face', 'look', 'Nobody\'s face can be seen in this shot.', 'An audience looks for eyes first. Keep it if hiding the face is the point.');
  if (moves) {
    for (const a of shot.actors) {
      if (a.hidden) continue; let go = 0, fast = 0, was = null;
      for (let i = 0; i <= 24; i++) { const n = shotBetween(shot, i / 24, secs).actors.find((x) => x.id === a.id).position; if (was) { const v = Math.hypot(n[0] - was[0], n[2] - was[2]); go += v; fast = Math.max(fast, v / (secs / 24)); } was = n; }
      if (fast > 7.5 * Math.sqrt(a.height || 1)) add('Too far, too fast', 'fix', `${name(a.id)} covers ${go.toFixed(1)} m at up to ${fast.toFixed(0)} m/s.`, 'A person walks at about 1.3 and runs at 3 to 6 metres a second. Give the move more time or less ground.', { do: 'time', secs: Math.min(15, Math.ceil(go / 3.6 + 0.6)) });
    }
    const A = shotBetween(shot, 0.45, secs).camera, B = shotBetween(shot, 0.55, secs).camera, da = Math.atan2(A.target[0] - A.position[0], A.target[2] - A.position[2]), db = Math.atan2(B.target[0] - B.position[0], B.target[2] - B.position[2]);
    if (!shot.follow && Math.abs(wrap(db - da)) * D / (0.1 * secs) > 45) add('Camera too fast', 'look', 'The camera turns so fast that the picture will smear.', 'Unless it is a whip pan on purpose, give the move more time.', { do: 'time', secs: Math.min(15, Math.ceil(secs * 1.7)) });
  } else if (shot.actors.some((a) => !a.hidden) && secs >= 5) add('Nothing happens', 'look', `${secs} seconds and nobody moves.`, 'Give somebody something to do, or cut it shorter. A look or a turn of the head is enough.');
  return notes;
}
const bearing = (cam, p) => Math.atan2(cam.position[0] - p.x, cam.position[2] - p.z);
const goes = (shot, id) => { const secs = secsOf(shot), a = shotBetween(shot, 0.35, secs), b = shotBetween(shot, 0.7, secs), p = a.actors.find((x) => x.id === id), q = b.actors.find((x) => x.id === id); if (!p || !q) return 0; const d = new V3(q.position[0] - p.position[0], 0, q.position[2] - p.position[2]); return d.length() < 0.3 ? 0 : d.normalize().dot(eye(b.camera, 1).r); };
/** The same person in two shots. Copies of a shot keep the figure's id; a shot made fresh is matched by character. */
const twin = (p, list) => list.find((x) => x.id === p.id) || (p.a.characterId && list.find((x) => x.a.characterId === p.a.characterId)) || null;
/** Notes about the cut from `a` to `b`. */
export function checkCut(a, b, name = () => 'they') {
  const notes = [], add = (rule, level, text, why, fix) => notes.push({ rule, level, text, why, ...(fix ? { fix } : {}) });
  const A = readFrame(shotBetween(a, 1)), B = readFrame(shotBetween(b, 0)), pa = subjectOf(a, A), pb = subjectOf(b, B); if (!pa || !pb) return notes;
  const pairs = A.people.map((p) => [p, twin(p, B.people)]).filter(([, q]) => q), far = (p, q) => p.pos.distanceTo(q.pos);
  // people who changed place between the shots belong to different moments
  const same = pairs.filter(([p, q]) => far(p, q) < 1.2);
  const other = same.length === pairs.length && pairs.length > 1 ? pairs.filter(([p]) => p.id !== pa.id)[0] : null, main = pairs.find(([p]) => p.id === pa.id);
  let crossed = false;
  if (main && other) {
    const s1 = sideOf(a.camB || a.camera, main[0].pos, other[0].pos), s2 = sideOf(b.camera, main[1].pos, other[1].pos);
    if (s1 && s2 && s1 !== s2) { crossed = true; add('180° line', 'fix', `This cut jumps to the other side of ${name(main[0].id)} and ${name(other[0].id)}.`, 'Keep the camera on one side of the line between two people. Cross it and they swap places on screen, as if they had turned round.', { do: 'flip', ids: [main[1].id, other[1].id] }); }
  }
  const t = twin(pa, B.people);
  if (t && t.id === pb.id) {
    const turn = Math.abs(wrap(bearing(A.cam, pa.pos) - bearing(B.cam, t.pos))) * D, grow = Math.max(pa.head, t.head) / Math.max(1e-4, Math.min(pa.head, t.head));
    if (turn < 28 && grow < 1.45 && Math.abs(pa.top.y - t.top.y) < 0.35) add('30° rule', 'fix', `Both shots show ${name(pa.id)} from nearly the same place (${Math.round(turn)}° apart, about the same size).`, 'Move at least 30° round the subject, or change the size clearly. Otherwise the cut looks like a skip in the film.', { do: 'size', ids: [t.id], size: SIZES[sizeOf(t)].rank < 5 ? 'Close-up' : 'Full' });
  }
  for (const [p, q] of pairs) {
    const g1 = goes(a, p.id), g2 = goes(b, q.id);
    if (!crossed && Math.abs(g1) > 0.35 && Math.abs(g2) > 0.35 && Math.sign(g1) !== Math.sign(g2)) add('Screen direction', 'fix', `${name(p.id)} goes ${LR(g1)} in one shot and ${LR(g2)} in the next.`, 'Somebody on their way should keep moving the same way across the screen, or they seem to have turned back.', { do: 'flipTravel', ids: [q.id] });
  }
  const single = (f, p) => f.people.filter((x) => x.inFrame).length === 1 && Math.abs(p.side) > 0.3;
  if (pa.a.characterId !== pb.a.characterId && single(A, pa) && single(B, pb) && Math.sign(pa.side) === Math.sign(pb.side) && (pa.a.watch || pb.a.watch) && ![[a, pa], [b, pb]].some(([s, p]) => p.a.watch === 'camera' || s.props?.some((x) => x.id === p.a.watch))) add('Eyeline', 'fix', `${name(pa.id)} and ${name(pb.id)} both look ${LR(pa.side)}.`, 'Two people looking at each other must look opposite ways across the cut, one left and one right.', { do: 'flipOne', ids: [pb.id] });
  for (const [p, q] of pairs) {
    const seat = (x) => (x.a.pose.offset?.[1] || 0) < -0.25, gap = far(p, q);
    if (gap < 4 && (seat(p) !== seat(q)) && gap < 1.2) add('Matching action', 'look', `${name(p.id)} is ${seat(p) ? 'sitting' : 'standing'} at the end of one shot and ${seat(q) ? 'sitting' : 'standing'} at the start of the next.`, 'Cut in the middle of the move, or start the next shot where the last one stopped.', { do: 'match', ids: [q.id], from: p.id });
    else if (p.inFrame && q.inFrame && gap > 0.55 && gap < 4 && !goes(a, p.id)) add('Matching action', 'look', `${name(p.id)} jumps ${gap.toFixed(1)} m between the shots.`, 'Start the next shot where the last one stopped, unless time has passed.', { do: 'match', ids: [q.id], from: p.id });
  }
  return notes;
}
/** Notes about a run of shots as a whole. */
export function checkScene(shots) {
  const notes = [], add = (rule, level, text, why) => notes.push({ rule, level, text, why });
  const sizes = shots.map((s) => sizeOf(subjectOf(s, readFrame(shotAt(s, 'camera'))))), len = shots.map(secsOf), rank = (z) => (z ? SIZES[z].rank : 0);
  if (shots.length > 2 && !sizes.slice(0, 3).some((z) => rank(z) <= 1)) add('Opening view', 'look', 'None of the first three shots is wide.', 'Show the place early, so people know where they are when you go closer.');
  for (let i = 2; i < shots.length; i++) if (sizes[i] && sizes[i] === sizes[i - 1] && sizes[i] === sizes[i - 2]) { add('Change the size', 'look', `Shots ${i - 1} to ${i + 1} are all the same size (${sizes[i].toLowerCase()}).`, 'Going closer or wider tells people what matters. Three alike in a row feels flat.'); break; }
  if (shots.length > 3 && Math.max(...len) - Math.min(...len) < 0.12 * Math.max(...len)) add('Rhythm', 'look', `Every shot lasts about ${len[0]} seconds.`, 'Let quiet moments run and cut faster as things speed up. Even lengths feel mechanical.');
  return { notes, sizes, lengths: len };
}
/** Everything: each shot, each cut inside a scene, and each scene. */
/** The size of a shot by name, or null when nobody is in it. */
export const shotSizeName = (s) => { try { const n = sizeOf(subjectOf(s, readFrame(shotAt(s, 'camera')))); return typeof n === 'string' ? n : null; } catch { return null; } };
export function checkFilm(project, name) {
  const groups = []; for (const s of project.shots) { const g = groups.find((x) => x.id === (s.sceneId ?? null)); if (g) g.shots.push(s); else groups.push({ id: s.sceneId ?? null, shots: [s] }); }
  const out = {};
  const safe = (f) => { try { return f(); } catch { return []; } };
  const scenes = groups.map((g) => {
    const nm = (s) => (id) => name(s, id);
    g.shots.forEach((s, i) => { out[s.id] = { shot: safe(() => checkShot(s, nm(s))), cut: i ? safe(() => checkCut(g.shots[i - 1], s, (id) => name(g.shots[i - 1], id) || name(s, id))) : [], size: shotSizeName(s), before: g.shots[i - 1]?.id || null }; });
    return { id: g.id, ids: g.shots.map((s) => s.id), ...(safe(() => checkScene(g.shots))) };
  });
  return { shots: out, scenes };
}

// ---------- fixing ----------
const mirror = (cam, p, n) => { // the camera's reflection in an upright plane through p with normal n
  const f = (v) => { const k = 2 * ((v[0] - p.x) * n.x + (v[2] - p.z) * n.z); return [+(v[0] - k * n.x).toFixed(3), v[1], +(v[2] - k * n.z).toFixed(3)]; };
  return { ...cam, position: f(cam.position), target: f(cam.target) };
};
/** Carry out a note's fix on the shot (changes `s`). `prev`: the shot before it. */
export function applyFix(s, fix, prev) {
  const at = (id) => new V3(...shotAt(s, 'camera').actors.find((a) => a.id === id).position), both = (f) => { s.camera = f(s.camera); if (s.camB) { s.camB = f(s.camB); s.camMove = s.camMove && { ...s.camMove, end: JSON.stringify(s.camB) }; } };
  if (fix.do === 'reframe' || fix.do === 'size') {
    const key = fix.key || 'camera', c = s[key], old = s.camera, f = frameSize(s, { ids: fix.ids, size: fix.size, key, focal: fix.focal, el: Math.asin(clamp((c.position[1] - c.target[1]) / (Math.hypot(...c.position.map((v, i) => v - c.target[i])) || 1), -1, 1)) * D });
    if (f && key === 'camera' && s.camB && fix.do === 'size') s.camB = { ...s.camB, position: s.camB.position.map((v, i) => v + f.position[i] - old.position[i]), target: s.camB.target.map((v, i) => v + f.target[i] - old.target[i]) };
    if (f) s[key] = f;
  } else if (fix.do === 'flip') { const p = at(fix.ids[0]), q = at(fix.ids[1]), l = q.clone().sub(p).setY(0).normalize(), n = new V3(-l.z, 0, l.x); both((c) => mirror(c, p, n)); }
  else if (fix.do === 'flipOne') { const a = shotAt(s, 'camera').actors.find((x) => x.id === fix.ids[0]), k = skeleton(a), l = new V3(0, 0, 1).applyQuaternion(k.rot.head).setY(0).normalize(); both((c) => mirror(c, k.face, new V3(-l.z, 0, l.x))); }
  else if (fix.do === 'flipTravel') { const secs = secsOf(s), g = (t) => new V3(...shotBetween(s, t, secs).actors.find((a) => a.id === fix.ids[0]).position), p = g(0.2), l = g(0.8).sub(p).setY(0).normalize(); both((c) => mirror(c, p, new V3(-l.z, 0, l.x))); }
  else if (fix.do === 'time') s.video = { ...(s.video || {}), duration: fix.secs };
  else if (fix.do === 'match' && prev) { const p = shotBetween(prev, 1).actors.find((a) => a.id === fix.from), a = s.actors.find((x) => x.id === fix.ids[0]); if (p && a) { const src = prev.actors.find((x) => x.id === fix.from), e = { ...src, ...(src.end || {}) }; Object.assign(a, { position: [...p.position], rotationY: p.rotationY, pose: structuredClone(p.pose || e.pose), poseName: p.poseName ?? e.poseName, ...(p.mood || e.mood ? { mood: p.mood || e.mood } : {}) }); } }
  return s;
}
export const FIX_LABEL = { reframe: 'Reframe', size: 'Change the size', flip: 'Move to the other side', flipOne: 'Turn the camera round', flipTravel: 'Move to the other side', time: 'Give it time', match: 'Match the last shot' };
