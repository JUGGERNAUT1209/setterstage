// How a figure gets from one key pose to the next. Everything here follows from the classic animation
// principles, so a shot that only says "sit, then stand and walk over there" already moves like a person:
//   anticipation, follow-through and overshoot    a move winds up first, runs past its end and settles
//   overlapping action                            hips lead, then chest, shoulder, elbow, hand; the eyes go first
//   slow in, slow out and timing                  how long a move takes comes from its size, not from the shot
//   weight                                        planted feet do not slide; the body rises over them, leans to start and stop
//   arcs, secondary action, moving hold           joints turn, never slide; a figure that waits still breathes
//   squash and stretch                            in the Cartoon style, keeping its volume
// Plain functions, no React. The first and last instant of a shot are exactly its start and end.
import * as THREE from 'three';
import { JOINTS } from './rig.js';

const { Vector3: V3, Quaternion: Quat, Euler, Matrix4 } = THREE;
const R = Math.PI / 180, TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const bump = (x, a, b) => (x <= a || x >= b ? 0 : Math.sin(((x - a) / (b - a)) * Math.PI) ** 2);
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const q = (r) => new Quat().setFromEuler(new Euler(...(r || [0, 0, 0])));
const deg = (x, y = 0, z = 0) => q([x * R, y * R, z * R]);
const eul = (k) => { const e = new Euler().setFromQuaternion(k); return [e.x, e.y, e.z]; };
const yawQ = (y) => new Quat().setFromAxisAngle(new V3(0, 1, 0), y);

/** The styles of acting. `null`: the old straight blend from start to end. */
export const ACTING = {
  natural: { label: 'Natural', ant: 0.05, over: 0.035, pace: 1, lag: 1, squash: 0 },
  snappy: { label: 'Snappy', ant: 0.1, over: 0.08, pace: 0.74, lag: 1.2, squash: 0.03 },
  cartoon: { label: 'Cartoon', ant: 0.17, over: 0.15, pace: 0.8, lag: 1.6, squash: 0.13 },
  plain: null,
};
export const styleOf = (shot) => (shot.acting in ACTING ? ACTING[shot.acting] : ACTING.natural);

/** Faces: smile, open mouth, raised brows, tilted brows (+ angry, - worried), closed lids. */
export const MOODS = {
  neutral: [0, 0, 0, 0, 0], happy: [0.9, 0.25, 0.3, 0, 0.12], sad: [-0.75, 0, 0.1, -0.8, 0.3], worried: [-0.4, 0.1, 0.45, -0.75, 0],
  angry: [-0.55, 0.1, -0.6, 0.95, 0.2], surprised: [0.05, 0.9, 1, 0, -0.35], determined: [-0.12, 0, -0.35, 0.6, 0.15], tired: [-0.25, 0, -0.1, -0.3, 0.5],
};

const KEYS = ['position', 'rotationY', 'pose', 'poseName', 'note', 'mood'];
const pick = (o) => Object.fromEntries(KEYS.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const bendOf = (pose, j) => pose.joints[j]?.[0] || 0;
export const isSeated = (pose) => (pose.offset?.[1] || 0) < -0.25 && bendOf(pose, 'r_hip') < -60 * R && bendOf(pose, 'l_hip') < -60 * R && bendOf(pose, 'r_knee') > 50 * R;
const gaitOf = (s) => (s.poseName === 'Run' ? 'run' : s.poseName === 'Walk' ? 'walk' : null);
/** Legs that bend straight ahead can be solved from where the feet are. Crossed legs are left alone. */
const plainLegs = (pose) => ['r_hip', 'l_hip'].every((j) => { const r = pose.joints[j] || [0, 0, 0]; return Math.abs(r[1]) < 0.22 && Math.abs(r[2]) < 0.35; });

// ---------- the skeleton, worked out without the 3D view ----------
/** World position and turn of every joint. Pass the figure as it stands: position, rotationY, height, pose. */
export function skeleton(a) {
  const h = a.height || 1, pos = {}, rot = {}, off = a.pose.offset || [0, 0, 0];
  const root = yawQ(a.rotationY || 0), base = new V3(...a.position);
  for (const [n, [parent, o]] of Object.entries(JOINTS)) {
    const pr = parent ? rot[parent] : root, pp = parent ? pos[parent] : base.clone().add(new V3(...off).multiplyScalar(h).applyQuaternion(root));
    pos[n] = pp.clone().add(new V3(...o).multiplyScalar(h).applyQuaternion(pr));
    rot[n] = pr.clone().multiply(q(a.pose.joints[n]));
  }
  return { pos, rot, headTop: pos.head.clone().add(new V3(0, 0.24 * h, 0).applyQuaternion(rot.head)), face: pos.head.clone().add(new V3(0, 0.11 * h, 0).applyQuaternion(rot.head)) };
}
const THIGH = 0.44, SHIN = 0.43, TOE = [0, -0.05, 0.14];
function feetOf(s, h) {
  const k = skeleton({ ...s, height: h }), out = {};
  for (const f of ['r', 'l']) out[f] = { p: k.pos[`${f}_ankle`], q: k.rot[`${f}_ankle`], pole: k.pos[`${f}_knee`].clone().sub(k.pos[`${f}_hip`].clone().add(k.pos[`${f}_ankle`]).multiplyScalar(0.5)) };
  return out;
}

/** Bend one leg so its ankle is at `foot.p` (world) with the sole turned as `foot.q`. Writes the three leg joints. */
function solveLeg(J, f, a, hipsQ, foot) {
  const h = a.height || 1, root = yawQ(a.rotationY), off = a.pose.offset;
  const inv = root.clone().multiply(hipsQ).invert();
  const hipsW = new V3(0, 0.95, 0).add(new V3(...off)).multiplyScalar(h).applyQuaternion(root).add(new V3(...a.position));
  const at = foot.p.clone().sub(hipsW).applyQuaternion(inv).divideScalar(h).sub(new V3(...JOINTS[`${f}_hip`][1])); // from the hip, in the pelvis' own frame
  const full = THIGH + SHIN, give = 0.05 * (1 - (foot.load ?? 1)); let d = Math.max(0.12, at.length()); // a swinging leg eases toward straight, it does not snap
  if (give > 1e-4 && d > full - give) d = full - give * Math.exp(-(d - full + give) / give);
  d = Math.min(d, full - 1e-6); const dn = at.clone().normalize();
  const pole = foot.pole.clone().applyQuaternion(inv);
  const fwd = new V3(0, 0, 1).applyQuaternion(root).applyQuaternion(inv);
  let side = pole.addScaledVector(dn, -pole.dot(dn));
  if (side.length() < 0.05 * h) side = side.multiplyScalar(4).add(fwd.clone().addScaledVector(dn, -fwd.dot(dn)).multiplyScalar(0.1));
  side.normalize();
  const cosA = clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1);
  const knee = dn.clone().multiplyScalar(THIGH * cosA).addScaledVector(side, THIGH * Math.sqrt(1 - cosA * cosA));
  const y = knee.clone().normalize().negate();
  const z = side.clone().addScaledVector(y, -side.dot(y)).normalize(), x = new V3().crossVectors(y, z);
  const hip = new Quat().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  const shin = dn.clone().multiplyScalar(d).sub(knee).normalize();
  const bend = Math.acos(clamp(shin.dot(y.clone().negate()), -1, 1));
  const kneeQ = new Quat().setFromAxisAngle(new V3(1, 0, 0), bend);
  const world = root.clone().multiply(hipsQ).multiply(hip).multiply(kneeQ);
  J[`${f}_hip`] = hip; J[`${f}_knee`] = kneeQ; J[`${f}_ankle`] = world.invert().multiply(foot.q);
}

// ---------- planning: what happens when ----------
/** The states a figure goes through and when each change starts and ends, in seconds. */
export function planActor(a, secs, style) {
  const h = a.height || 1, first = { position: a.position, rotationY: a.rotationY || 0, pose: a.pose, poseName: a.poseName, mood: a.mood || 'neutral' };
  const beats = (a.beats || []).filter((b) => b.at < secs).sort((x, y) => x.at - y.at);
  const acts = beats.filter((b) => ACTS[b.act]).map((b) => ({ name: b.act, at: b.at, d: Math.min((b.secs || ACTS[b.act].secs), secs - b.at) }));
  const wanted = beats.filter((b) => ['position', 'rotationY', 'pose', 'mood'].some((k) => b[k] !== undefined)).map((b) => ({ at: b.at, to: pick(b), secs: b.secs }));
  if (a.end) wanted.push({ at: a.endAt ?? null, to: pick(a.end), last: true });
  const moves = []; let state = first, free = 0;
  wanted.forEach((w, i) => {
    const goal = { ...state, ...w.to }, L = flat(state.position, goal.position), chain = [];
    // sitting and going somewhere are two things: get up over your feet first, walk, then turn round and sit
    let from = state;
    const ahead = (s, k) => [s.position[0] + Math.sin(s.rotationY) * k * h, s.position[1], s.position[2] + Math.cos(s.rotationY) * k * h];
    if (isSeated(from.pose) && L > 0.75 * h) { const up = { ...from, position: ahead(from, 0.44), pose: STAND, poseName: 'Stand', mood: goal.mood }; chain.push([from, up]); from = up; }
    if (isSeated(goal.pose) && L > 0.75 * h) { const near = { ...goal, position: ahead(goal, 0.44), pose: STAND, poseName: 'Stand' }; chain.push([from, near], [near, goal]); } else chain.push([from, goal]);
    const parts = chain.map(([p, g]) => segment(p, g, h, style, w.secs && chain.length === 1 ? w.secs : null));
    const need = parts.reduce((s, p) => s + p.want, 0);
    const next = wanted.slice(i + 1).find((x) => x.at != null)?.at ?? secs;
    const passing = parts.length === 1 && !w.secs && ((parts[0].inFull && w.at == null) || (parts[0].go && gaitOf(goal) && i === wanted.length - 1)); // already moving at the first frame, or still moving at the last
    let t0 = Math.max(free, w.at ?? (passing || gaitOf(state) ? free : free + clamp((next - free - need) * 0.3, 0, 0.9)));
    const room = Math.max(0.2, next - t0), k = passing ? room / need : Math.min(1, room / need);
    for (const p of parts) { p.t0 = t0; p.d = p.want * k; t0 += p.d; finish(p, h); moves.push(p); }
    free = t0; state = goal;
  });
  return { first, last: state, moves, acts, h };
}
const STAND = { joints: { r_shoulder: [0, 0, -8 * R], l_shoulder: [0, 0, 8 * R], r_elbow: [-8 * R, 0, 0], l_elbow: [-8 * R, 0, 0] }, offset: [0, 0, 0] };
const flat = (p, g) => Math.hypot(g[0] - p[0], g[2] - p[2]);

function segment(a, b, h, style, fixed) {
  const L = flat(a.position, b.position), go = L >= 0.6 * h && !isSeated(a.pose) && !isSeated(b.pose);
  const seg = { a, b, L, go, turn: wrap(b.rotationY - a.rotationY), dy: (b.pose.offset?.[1] || 0) - (a.pose.offset?.[1] || 0) };
  const ga = gaitOf(a), gb = gaitOf(b);
  if (go) {
    seg.onA = !!ga; seg.onB = !!gb; seg.inFull = !!(ga && gb);
    const v = (ga === 'run' || gb === 'run' ? 3.3 : 1.3) * Math.sqrt(h) / style.pace;
    seg.want = fixed || L / v + (ga ? 0 : 0.2) + (gb ? 0 : 0.25);
  } else {
    let big = 0;
    for (const j of Object.keys(JOINTS)) big = Math.max(big, q(a.pose.joints[j]).angleTo(q(b.pose.joints[j])) * (/head|neck|wrist|ankle/.test(j) ? 0.6 : 1));
    const pose = big < 0.03 ? 0 : 0.5 + 0.42 * (big / Math.PI) * 2;
    seg.want = fixed || Math.max(0.35, pose, Math.abs(seg.turn) > 0.05 ? 0.45 + 0.7 * Math.abs(seg.turn) / Math.PI : 0, Math.abs(seg.dy) > 0.25 ? 1.15 : 0, L > 0.05 ? 0.5 + 0.7 * L : 0) * (fixed ? 1 : style.pace);
  }
  return seg;
}

/** Footsteps, once it is known how long there is. */
function finish(s, h) {
  s.fa = feetOf(s.a, h); s.fb = feetOf(s.b, h);
  s.legs = plainLegs(s.a.pose) && plainLegs(s.b.pose);
  if (!s.go) return;
  s.dir = Math.atan2(s.b.position[0] - s.a.position[0], s.b.position[2] - s.a.position[2]);
  const away = (r) => Math.abs(wrap(r - s.dir)) > 1.95;
  s.back = away(s.a.rotationY) && away(s.b.rotationY); // walking backwards on purpose
  s.face = s.back ? s.dir + Math.PI : s.dir;
  s.ta = s.onA ? 0 : Math.min(0.42, s.d * 0.28); s.tb = s.onB ? 0 : Math.min(gaitOf(s.a) === 'run' ? 0.8 : 0.45, s.d * 0.33);
  s.v = s.L / (s.d - s.ta / 2 - s.tb / 2);
  const pace = s.v / Math.sqrt(h);
  s.run = pace > 2.15 || (pace > 1.6 && (gaitOf(s.a) === 'run' || gaitOf(s.b) === 'run'));
  s.fore = s.run ? 0.27 : 0.5; s.aft = s.run ? 0.42 : 0.73; // where a foot lands ahead of the body and lifts behind it, in steps
  const step = s.run ? clamp(0.42 * pace, 0.75, 1.75) * h : clamp(0.62 * Math.sqrt(pace / 1.3), 0.34, 0.8) * h;
  s.n = s.onA && s.onB ? s.L / step : Math.max(1, Math.round(s.L / step)); s.step = s.L / s.n;
  // start on the foot nearest the way the body turns; a figure already moving starts at the phase that looks most like its pose
  s.odd = wrap(s.dir - s.a.rotationY) > 0.3 ? 'l' : 'r'; s.phase = 0; s.steps = schedule(s, h);
  if (s.onA) {
    const n0 = s.L / s.step; let best = Infinity, phase = 0;
    const tryPhase = (ph) => { s.phase = ph; s.n = s.onB ? n0 : Math.max(1, Math.round(n0 + ph)) - ph; s.step = s.L / s.n; s.steps = schedule(s, h); };
    for (let i = 0; i < 40; i++) {
      tryPhase(i / 20 - 1); const g = gait(s, 0, h); let miss = 0;
      for (const f of ['r', 'l']) miss += g.feet[f].p.distanceTo(s.fa[f].p);
      if (miss < best) { best = miss; phase = s.phase; }
    }
    tryPhase(phase);
  }
}
/** Where each foot stands and when it is in the air, counted in steps: [{ from, to, leave, land }]. */
function schedule(s, h) {
  const { fore, aft } = s, end = s.onB ? Infinity : s.n + s.phase, out = {};
  const side = new V3(Math.cos(s.face), 0, -Math.sin(s.face)), along = new V3(Math.sin(s.dir), 0, Math.cos(s.dir)), wide = (s.run ? 0.055 : 0.09) * h;
  for (const f of ['r', 'l']) {
    const spot = (k) => {
      if (!s.onA && k <= 0) return { n: 0, first: true, ...s.fa[f] };
      if (k >= end - 1e-6) return { n: end, last: true, lead: k < end + 0.5, ...s.fb[f] };
      const x = (k - s.phase) * s.step, p = new V3(...s.a.position).addScaledVector(along, x).addScaledVector(side, f === 'l' ? wide : -wide);
      p.y = lerp(s.a.position[1], s.b.position[1], clamp(x / s.L)) + 0.06 * h;
      return { n: k, p, q: yawQ(s.face), pole: new V3(Math.sin(s.face), 0, Math.cos(s.face)).multiplyScalar(0.3 * h) };
    };
    const odd = f === s.odd ? 1 : 0, list = [], stop = (s.onB ? s.n + s.phase + 4 : end + 3);
    for (let k = s.onA ? odd - 4 : (odd ? -1 : 0); k < stop; k += 2) {
      const from = spot(k), to = spot(k + 2); if (from.last) break;
      const leave = from.first ? (odd ? 0.06 : Math.min(aft, 0.55)) : Math.min(from.n + aft, to.last && !to.lead ? end - 0.42 : Infinity), land = to.last ? (to.lead ? Math.max(leave + 0.2, end - fore) : end - 0.015) : to.n - fore;
      list.push({ from, to, leave, land, odd });
    }
    out[f] = list;
  }
  return out;
}
/** How far along the path, and how fast, `t` seconds into the walk. */
function travel(s, t) {
  t = clamp(t, 0, s.d);
  const { ta, tb, v, d } = s;
  if (t < ta) return { x: v * t * t / (2 * ta), v: v * t / ta, acc: 1 };
  if (t > d - tb) { const r = d - t; return { x: s.L - v * r * r / (2 * tb), v: v * r / tb, acc: -1 }; }
  return { x: v * (t - ta / 2), v, acc: 0 };
}

/** The feet and the swing of the body, `x` metres along the path. Feet stand still in the world until they lift. */
function gait(s, x, h) {
  const n = x / s.step + s.phase, feet = {}, off = s.run ? 50 : 34, heel = s.run ? -6 : -18, roll = s.run ? 0.4 : 0.6;
  const sole = (Q0, p, pitch) => { // tip the foot about its toes (heel up) or its heel (toes up)
    const Q = Q0.clone().multiply(deg(pitch)), piv = (pitch > 0 ? new V3(...TOE) : new V3(0, -0.05, -0.03)).multiplyScalar(h);
    return { q: Q, p: p.clone().add(piv.clone().applyQuaternion(Q0)).sub(piv.applyQuaternion(Q)) };
  };
  for (const f of ['r', 'l']) {
    const list = s.steps[f], i = Math.max(0, list.findIndex((w) => n < w.land)), late = n >= list.at(-1).land, w = late ? list.at(-1) : list[i], before = late ? w : list[i - 1];
    const size = (z) => clamp(z.to.p.distanceTo(z.from.p) / (2 * s.step), 0.25, 1);
    const push = off * size(w) * (w.from.first && w.odd ? 0.35 : 1); // how far the heel is up when the foot leaves
    if (late || n < w.leave) {
      const on = late ? w.to : w.from, since = late ? n - w.land : before ? n - before.land : 9, strike = on.last || !before ? 0 : heel * size(before) * (1 - smooth(since / 0.2));
      const over = w.from.first ? Math.min(roll, w.leave) : roll, up = late ? 0 : push * smooth((n - (w.leave - over)) / over);
      feet[f] = { ...sole(on.q, on.p, strike + up), pole: on.pole.clone(), load: 1 };
    } else {
      const g = (n - w.leave) / (w.land - w.leave), a = sole(w.from.q, w.from.p, push), b = sole(w.to.q, w.to.p, w.to.last ? 0 : heel * size(w)), e = 0.5 * g + 0.5 * smooth(g);
      const p = a.p.clone().lerp(b.p, e), z = size(w), high = (s.run ? 0.27 : 0.06) * h * z;
      p.y += high * Math.sin(Math.PI * g ** 0.8) ** 1.3;
      const mid = w.from.q.clone().slerp(w.to.q, 0.5).multiply(deg((s.run ? 62 : 18) * z));
      const Q = g < 0.4 ? a.q.clone().slerp(mid, smooth(g / 0.4)) : mid.slerp(b.q, smooth((g - 0.4) / 0.6));
      feet[f] = { p, q: Q, pole: w.from.pole.clone().lerp(w.to.pole, e), load: Math.max(1 - smooth(g / 0.3), smooth((g - 0.55) / 0.45)) };
    }
  }
  const kr = s.odd === 'r' ? 1 : 0;
  return { n, feet, fr: Math.sin(Math.PI * (kr - n)) * (s.back ? -1 : 1), over: Math.cos(Math.PI * (n - kr)), wave: Math.cos(TAU * n) };
}

/** Let the hips down just enough that no leg carrying weight has to be longer than it is. `soft` 0: legs may lock straight. */
function carry(a, feet, soft) {
  const h = a.height || 1, k = 0.0015 + 0.009 * soft, reach = lerp(THIGH + SHIN, 0.856, soft), y0 = a.pose.offset[1]; let sum = 1;
  for (const f of ['r', 'l']) {
    const sx = f === 'r' ? -0.095 : 0.095, ox = (a.pose.offset[0] + sx) * h, oz = a.pose.offset[2] * h, c = Math.cos(a.rotationY), s = Math.sin(a.rotationY), p = feet[f].p;
    const dx = Math.hypot(p.x - a.position[0] - ox * c - oz * s, p.z - a.position[2] + ox * s - oz * c) / h;
    const most = (p.y - a.position[1]) / h - 0.93 + Math.sqrt(Math.max(0.09, reach * reach - dx * dx)) + (1 - (feet[f].load ?? 1)) * 0.6;
    sum += Math.exp(Math.min(60, (y0 - most) / k)) - (soft ? 0 : Math.exp(-60));
  }
  a.pose.offset[1] = y0 - k * Math.log(sum) + k * Math.log(3) * (1 - soft);
}

// ---------- the curve of a move ----------
/** 0 to 1 with a wind-up below 0 and a run past 1 that settles. Speed is zero at both ends. */
export function curve(u, ant, over) {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const a = ant > 0 ? 0.2 : 0, b = over > 0 ? 0.68 : 1, c = 0.86;
  if (u < a) return -ant * smooth(u / a);
  if (u < b) return lerp(-ant, 1 + over, smooth(((u - a) / (b - a)) ** 0.92));
  if (u < c) return lerp(1 + over, 1 - over * 0.25, smooth((u - b) / (c - b)));
  return lerp(1 - over * 0.25, 1, smooth((u - c) / (1 - c)));
}
const LAG = { hips: 0.03, spine: 0.05, chest: 0.08, neck: 0.03, head: 0, r_shoulder: 0.08, l_shoulder: 0.1, r_elbow: 0.14, l_elbow: 0.16, r_wrist: 0.21, l_wrist: 0.23, r_hip: 0, l_hip: 0, r_knee: 0, l_knee: 0, r_ankle: 0.02, l_ankle: 0.02 };
const MAXLAG = 0.24;
/** The turn from one joint angle to another, taken `k` of the way. k may be below 0 or above 1. */
function turnBy(a, b, k, most = 24 * R) {
  const d = a.clone().invert().multiply(b); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const th = 2 * Math.acos(clamp(d.w, -1, 1)), s = Math.sqrt(Math.max(0, 1 - d.w * d.w));
  if (th < 1e-4 || s < 1e-6) return a.clone().slerp(b, clamp(k));
  const past = k < 0 ? -Math.min(-k * th, most) : k > 1 ? th + Math.min((k - 1) * th, most) : k * th;
  return a.clone().multiply(new Quat().setFromAxisAngle(new V3(d.x / s, d.y / s, d.z / s), past));
}

// ---------- small performances laid over whatever the figure is doing ----------
const wob = (u, n) => Math.sin(u * TAU * n);
/** Each gives extra joint turns (degrees), a dip of the hips (m) and a leap off the ground (m), for u from 0 to 1. */
export const ACTS = {
  Nod: { secs: 1, f: (u) => { const e = bump(u, 0, 1); return { head: [16 * wob(u, 2) * e + 4 * e], neck: [5 * wob(u, 2) * e] }; } },
  'Shake head': { secs: 1.2, f: (u) => { const e = bump(u, 0, 1); return { head: [0, 26 * wob(u, 2) * e], neck: [0, 9 * wob(u - 0.03, 2) * e] }; } },
  'Look around': { secs: 2.6, f: (u) => { const l = smooth(u / 0.16) - 2 * smooth((u - 0.42) / 0.2) + smooth((u - 0.86) / 0.14), c = smooth((u - 0.05) / 0.16) - 2 * smooth((u - 0.47) / 0.2) + smooth((u - 0.88) / 0.12); return { head: [6 * bump(u, 0.35, 0.65), 48 * l], neck: [0, 14 * l], chest: [0, 14 * c], spine: [0, 6 * c] }; } },
  Shrug: { secs: 1.3, f: (u) => { const e = smooth(u / 0.25) * smooth((1 - u) / 0.35); return { r_shoulder: [-14 * e, 0, -20 * e], l_shoulder: [-14 * e, 0, 20 * e], r_elbow: [-62 * e, 0, 0], l_elbow: [-62 * e, 0, 0], r_wrist: [0, 0, -30 * e], l_wrist: [0, 0, 30 * e], head: [0, 0, 11 * e], dip: -0.012 * e }; } },
  Startle: { secs: 1.1, f: (u) => { const down = bump(u, 0, 0.24), up = smooth((u - 0.13) / 0.12) * smooth((1 - u) / 0.62); return { head: [16 * down - 13 * up], chest: [9 * down - 13 * up], spine: [7 * down - 9 * up], r_shoulder: [-22 * up, 0, -30 * up], l_shoulder: [-22 * up, 0, 30 * up], r_elbow: [-55 * up, 0, 0], l_elbow: [-55 * up, 0, 0], dip: 0.07 * down }; } },
  Laugh: { secs: 1.8, f: (u) => { const e = smooth(u / 0.18) * smooth((1 - u) / 0.3), s = Math.abs(wob(u, 4)); return { head: [(-13 + 7 * s) * e], chest: [(-7 + 8 * s) * e], spine: [-4 * e], r_shoulder: [0, 0, -5 * s * e], l_shoulder: [0, 0, 5 * s * e], dip: 0.012 * s * e }; } },
  'Catch breath': { secs: 2.4, f: (u) => { const e = smooth(u / 0.15) * smooth((1 - u) / 0.3), s = wob(u, 3.5); return { spine: [(15 + 2 * s) * e], chest: [(9 + 7 * s) * e], head: [(-9 - 5 * s) * e], r_shoulder: [(-9 + 3 * s) * e, 0, -5 * s * e], l_shoulder: [(-9 + 3 * s) * e, 0, 5 * s * e], dip: 0.03 * e }; } },
  Jump: { secs: 1.25, f: (u) => {
    const crouch = bump(u, 0, 0.42), land = bump(u, 0.62, 0.96), a = clamp((u - 0.3) / 0.36), air = u > 0.3 && u < 0.66 ? 4 * a * (1 - a) : 0, reach = smooth((u - 0.2) / 0.16) * smooth((0.92 - u) / 0.24);
    return { spine: [24 * crouch + 15 * land - 6 * air], head: [-14 * crouch - 6 * land], r_shoulder: [42 * crouch * (1 - reach), 0, -128 * reach], l_shoulder: [42 * crouch * (1 - reach), 0, 128 * reach], r_elbow: [-18 * crouch], l_elbow: [-18 * crouch], dip: 0.2 * crouch + 0.13 * land, air: 0.38 * air, squash: -0.6 * land - 0.35 * crouch + 0.8 * bump(u, 0.26, 0.44) };
  } },
};
/** What some poses keep doing while they are held. */
const LOOPS = {
  Wave: (t) => ({ r_elbow: [0, 0, 23 * Math.sin(TAU * 1.9 * t)], r_wrist: [0, 0, 15 * Math.sin(TAU * 1.9 * t - 0.9)], r_shoulder: [0, 0, 4 * Math.sin(TAU * 1.9 * t + 0.5)], chest: [0, 0, 1.5 * Math.sin(TAU * 0.95 * t)] }),
  'Arms up (cheer)': (t) => { const s = Math.sin(TAU * 1.7 * t); return { r_elbow: [0, 0, 13 * s], l_elbow: [0, 0, -13 * Math.sin(TAU * 1.7 * t + 0.5)], chest: [-3 * s], dip: 0.028 * (1 - s) / 2 * 2 }; },
  Thinking: (t) => ({ head: [3 * Math.sin(TAU * 0.35 * t), 0, 4 * Math.sin(TAU * 0.21 * t)] }),
};

// ---------- the figure at one moment ----------
const plans = new WeakMap();
const planned = (a, secs, style) => { let m = plans.get(a); if (!m) plans.set(a, (m = new Map())); const k = `${secs}|${style.label}`; if (!m.has(k)) m.set(k, planActor(a, secs, style)); return m.get(k); };
const seed = (id) => [...String(id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 7) / 997;

/** Where the figure is and what it does `t` seconds into a shot of `secs` seconds. */
export function actorNow(a, t, secs, style) {
  const plan = planned(a, secs, style), h = plan.h, s0 = seed(a.id);
  const seg = plan.moves.find((m) => t >= m.t0 && t < m.t0 + m.d);
  const done = plan.moves.filter((m) => t >= m.t0 + m.d).at(-1), rest = done ? done.b : plan.first;
  const out = { ...a, end: undefined }, J = {};
  let feet = null, legs = true, since = t - (done ? done.t0 + done.d : 0), squash = 0, moodK = 1, moodA = rest.mood, moodB = rest.mood;

  if (!seg) {
    Object.assign(out, { position: [...rest.position], rotationY: rest.rotationY, poseName: rest.poseName });
    for (const j of Object.keys(JOINTS)) J[j] = q(rest.pose.joints[j]);
    out.pose = { offset: [...(rest.pose.offset || [0, 0, 0])] };
    legs = plainLegs(rest.pose); feet = legs ? (rest.feet ||= feetOf(rest, h)) : null;
  } else {
    const { a: A, b: B } = seg, tau = t - seg.t0, u = tau / seg.d;
    out.poseName = null; moodA = A.mood; moodB = B.mood; moodK = smooth(tau / Math.min(0.45, seg.d));
    if (seg.go) {
      const m = travel(seg, tau), power = clamp(0.35 + 0.65 * (m.v / seg.v)), g = gait(seg, m.x, h);
      const inA = seg.onA ? 1 : smooth(tau / Math.min(0.34, seg.d * 0.3)), inB = seg.onB ? 1 : smooth((seg.d - tau) / Math.min(0.42, seg.d * 0.35)), w = inA * inB * power;
      const wB = smooth((u - 0.7) / 0.3), run = seg.run, fast = clamp(seg.v / Math.sqrt(h) / (run ? 3.3 : 1.3), 0.6, 1.4);
      const p0 = mix(A.position, B.position, m.x / seg.L); out.position = p0;
      const tA = seg.onA ? 0 : Math.min(0.5, seg.d * 0.35), tB = seg.onB ? 0 : Math.min(0.55, seg.d * 0.35);
      const faceA = A.rotationY + wrap(seg.face - A.rotationY) * (tA ? smooth(tau / tA) : smooth(tau / 0.3));
      out.rotationY = faceA + wrap(B.rotationY - faceA) * (tB ? smooth((tau - (seg.d - tB)) / tB) : smooth((tau - seg.d + 0.3) / 0.3));
      const lean = (run ? 11 * fast : 2.5) + (m.acc > 0 ? 9 * (1 - m.v / seg.v) + 3 : 0) - (m.acc < 0 ? (run ? 17 : 8) * (1 - m.v / seg.v) * inB : 0), f = g.fr, sw = (run ? 48 : 24) * fast, el = run ? 82 : 14;
      const G = {
        hips: deg(0, f * (run ? 9 : 6), g.over * (run ? 2 : 3.2)), spine: deg(lean * 0.6, -f * 4, -g.over * 2), chest: deg(lean * 0.4, -f * (run ? 14 : 8), -g.over * 1.5), neck: deg(-lean * 0.3, f * 3), head: deg(-lean * 0.55 + (run ? 0 : 1.5 * g.wave), f * 4, 0),
        r_shoulder: deg(sw * f + (run ? 6 : 0), 0, run ? -9 : -6), l_shoulder: deg(-sw * f + (run ? 6 : 0), 0, run ? 9 : 6),
        r_elbow: deg(-el - (run ? 14 : 16) * Math.max(0, -f)), l_elbow: deg(-el - (run ? 14 : 16) * Math.max(0, f)), r_wrist: deg(-6 * f), l_wrist: deg(6 * f),
      };
      for (const j of Object.keys(JOINTS)) {
        const base = q(A.pose.joints[j]).slerp(q(B.pose.joints[j]), wB);
        J[j] = G[j] ? base.slerp(G[j], w) : base;
      }
      const bob = run ? -0.055 - 0.042 * g.wave : -0.03 + 0.02 * g.wave;
      const oA = A.pose.offset || [0, 0, 0], oB = B.pose.offset || [0, 0, 0], o = mix(oA, oB, wB);
      out.pose = { offset: [lerp(o[0], -g.over * (run ? 0.012 : 0.022), w), lerp(o[1], bob, w), lerp(o[2], 0, w)] };
      feet = g.feet; legs = seg.legs || w > 0.5;
      // never over-stretch the leg that carries the weight
      carry(out, feet, w);
      squash = style.squash * (run ? -0.5 * g.wave : -0.2 * g.wave) * w;
      // already moving on the first frame, still moving on the last: leave from and arrive at the exact pose
      const own = Math.max(seg.onA ? 1 - smooth(tau / 0.22) : 0, seg.onB ? 1 - smooth((seg.d - tau) / 0.22) : 0);
      if (own > 0) {
        const P = seg.onA && tau < 0.23 ? A : B;
        out.pose.offset = mix(out.pose.offset, P.pose.offset || [0, 0, 0], own);
        solveBoth(J, out, feet); legs = false;
        for (const j of Object.keys(JOINTS)) J[j].slerp(q(P.pose.joints[j]), own);
      }
      since = 0;
    } else {
      const rise = seg.dy > 0.25 ? 1 : 0, sink = seg.dy < -0.25 ? 1 : 0, much = clamp(Math.abs(seg.turn) / 1.5 + seg.L * 1.4);
      const k = (lag) => curve(clamp(u * (1 + MAXLAG * style.lag) - lag * style.lag), style.ant, style.over), body = curve(clamp(u * 1.08 - 0.02), rise || sink ? 0 : style.ant * 0.4, 0);
      for (const j of Object.keys(JOINTS)) J[j] = turnBy(q(A.pose.joints[j]), q(B.pose.joints[j]), k(LAG[j]));
      const fwd = rise ? smooth(u / 0.72) : sink ? smooth((u - 0.12) / 0.8) : body, high = rise ? smooth((u - 0.26) / 0.62) : sink ? smooth((u - 0.06) / 0.78) : k(0.02);
      out.position = mix(A.position, B.position, fwd);
      out.rotationY = A.rotationY + seg.turn * body;
      const oA = A.pose.offset || [0, 0, 0], oB = B.pose.offset || [0, 0, 0];
      out.pose = { offset: [lerp(oA[0], oB[0], body), lerp(oA[1], oB[1], high), lerp(oA[2], oB[2], fwd)] };
      // getting up and sitting down go through a lean that brings the weight over the feet
      const l = rise ? 34 * bump(u, 0, 0.74) : sink ? 30 * bump(u, 0.1, 0.98) : 0;
      if (l) { J.spine.multiply(deg(l * 0.6)); J.chest.multiply(deg(l * 0.4)); J.head.multiply(deg(-l * 0.55)); J.r_shoulder.multiply(deg(-l * 0.5)); J.l_shoulder.multiply(deg(-l * 0.5)); }
      else out.pose.offset[1] -= (0.035 * clamp(seg.want) * style.ant / 0.05 * 0.6 + 0.02 * much) * bump(u, 0, 0.45);
      // the head leads a turn, and dips on the way round
      const ahead = clamp(wrap(seg.turn * (curve(clamp(u * 1.9), 0, 0) - body)), -50 * R, 50 * R);
      if (Math.abs(seg.turn) > 0.2) { J.head = yawQ(ahead * 0.65).multiply(J.head).multiply(deg(9 * Math.abs(seg.turn) / Math.PI * bump(u, 0.02, 0.7))); J.neck = yawQ(ahead * 0.35).multiply(J.neck); }
      // feet stay where they are, or take a step each when they have to be somewhere else
      if (seg.legs) {
        feet = {};
        const firstFoot = seg.turn > 0 || (seg.b.position[0] - seg.a.position[0]) * Math.cos(A.rotationY) > 0.05 ? 'l' : 'r';
        for (const f of ['r', 'l']) {
          const fa = seg.fa[f], fb = seg.fb[f], far = fa.p.distanceTo(fb.p) + 0.12 * h * fa.q.angleTo(fb.q), w = far < 0.03 ? smooth(u) : smooth(f === firstFoot ? (u - 0.1) / 0.42 : (u - 0.42) / 0.42);
          const p = fa.p.clone().lerp(fb.p, w); if (far >= 0.03) p.y += Math.min(0.11, 0.03 + 0.16 * far) * h * Math.sin(Math.PI * w);
          feet[f] = { p, q: fa.q.clone().slerp(fb.q, w), pole: fa.pole.clone().lerp(fb.pole, w), load: w <= 0 || w >= 1 ? 1 : Math.max(1 - smooth(w / 0.25), smooth((w - 0.75) / 0.25)) };
        }
        carry(out, feet, smooth(u / 0.2) * smooth((1 - u) / 0.2));
      } else legs = false;
      squash = style.squash * (bump(u, 0.22, 0.5) - 0.7 * bump(u, 0, 0.3) - 0.3 * bump(u, 0.6, 0.85)) * clamp(seg.want);
      since = 0;
    }
  }

  // moving hold: breath, a slow shift of weight, and what the pose keeps doing
  const edge = smooth(t / 0.4) * smooth((secs - t) / 0.4), still = seg ? 0.35 : 1, tt = t + s0 * 9;
  const add = (o, w) => { for (const [j, v] of Object.entries(o)) { if (J[j]) J[j].multiply(deg((v[0] || 0) * w, (v[1] || 0) * w, (v[2] || 0) * w)); } if (o.dip) out.pose.offset[1] -= o.dip * w; if (o.squash) squash += style.squash * o.squash * w; };
  const br = Math.sin(TAU * 0.27 * tt), sway = Math.sin(TAU * 0.11 * tt + 1);
  if (!seg?.go) {
    add({ chest: [-1.5 * br, 0.8 * sway, 0], spine: [0.5 * br, 0, 0.7 * sway], head: [1.1 * br + 1.2 * Math.sin(TAU * 0.17 * tt), 2 * Math.sin(TAU * 0.09 * tt + s0 * 5), 0.8 * sway], r_shoulder: [0, 0, -0.9 * br], l_shoulder: [0, 0, 0.9 * br], r_elbow: [-1.5 * br], l_elbow: [-1.5 * br] }, edge * still);
    if (legs && !isSeated(rest.pose)) out.pose.offset[0] += 0.011 * sway * edge * still;
  }
  if (!seg && LOOPS[rest.poseName]) add(LOOPS[rest.poseName](since), edge * smooth(since / 0.25));
  let air = 0;
  for (const act of plan.acts) if (t > act.at && t < act.at + act.d) {
    const o = ACTS[act.name].f((t - act.at) / act.d);
    for (const j of ['r_shoulder', 'l_shoulder']) if (o[j]) { const up = clamp(1 - J[j].angleTo(q([0, 0, 0])) / (100 * R)); o[j] = o[j].map((v) => v * up); } // arms that are up already stay up
    add(o, 1); air += o.air || 0;
  }
  if (legs && feet) solveBoth(J, out, feet);
  if (air) out.position[1] += air * h;
  if (seg && !seg.go && seg.legs) for (const f of ['hip', 'knee', 'ankle']) for (const s of ['r', 'l']) { // meet the exact key poses at both ends
    const u = (t - seg.t0) / seg.d, j = `${s}_${f}`, wa = 1 - smooth(u / 0.1), wb = smooth((u - 0.9) / 0.1);
    if (wa > 0) J[j].slerp(q(seg.a.pose.joints[j]), wa); if (wb > 0) J[j].slerp(q(seg.b.pose.joints[j]), wb);
  }
  out.pose.joints = Object.fromEntries(Object.entries(J).map(([j, k]) => [j, eul(k)]));
  out.squash = squash;
  const ma = MOODS[moodA] || MOODS.neutral, mb = MOODS[moodB] || MOODS.neutral;
  out.face = { mood: mix(ma, mb, moodK), blink: blinkAt(t, s0, seg) };
  return out;
}
const solveBoth = (J, a, feet) => { for (const f of ['r', 'l']) solveLeg(J, f, a, J.hips, feet[f]); };
/** People blink every few seconds, and nearly always when the head turns. */
function blinkAt(t, s0, seg) {
  const every = 2.7 + s0 * 1.6, near = (x) => bump(x, 0, 0.2);
  const turning = seg && Math.abs(seg.turn) > 0.6 ? near(t - seg.t0 - 0.08) : 0;
  return Math.max(turning, near((t + s0 * every) % every - every * 0.6));
}

/** Every foot that comes down in a shot: { t, p: where, run, g: how hard }. Walks and runs, and the landing of a jump. */
export function footfalls(shot, secs) {
  if (shot.acting === 'plain') return []; // plain figures slide
  const out = [], style = styleOf(shot);
  for (const a of shot.actors) {
    if (a.hidden) continue;
    const plan = planned(a, secs, style);
    for (const s of plan.moves) if (s.go) for (const f of ['r', 'l']) for (const w of s.steps[f]) {
      const far = (w.land - s.phase) * s.step; if (far <= 0 || far > s.L + 1e-3) continue; // landed before the first frame, or after the last
      let lo = 0, hi = s.d; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (travel(s, m).x < far) lo = m; else hi = m; }
      out.push({ t: s.t0 + hi, p: w.to.p.toArray(), run: s.run, g: s.run ? 1.25 : w.to.last ? 0.75 : 1 });
    }
    for (const x of plan.acts) if (x.name === 'Jump') for (const d of [0, 0.02]) out.push({ t: x.at + 0.66 * x.d + d, p: actorNow(a, Math.min(secs, x.at + x.d), secs, style).position, run: true, g: 1.4 });
  }
  return out.filter((x) => x.t < secs).sort((x, y) => x.t - y.t);
}

// ---------- who looks at whom ----------
/** Turn head, neck and, when that is not enough, the chest toward a point in the world. */
export function lookAtPoint(a, point, w = 1) {
  if (w <= 0) return a;
  const k = skeleton(a), d = point.clone().sub(k.face), body = (a.rotationY || 0), chest = new Euler().setFromQuaternion(k.rot.chest, 'YXZ');
  const yaw = wrap(Math.atan2(d.x, d.z) - chest.y), pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
  const max = 74 * R, y = clamp(yaw, -max, max), extra = clamp(yaw - y, -22 * R, 22 * R), p = clamp(pitch - chest.x * 0.8, -38 * R, 34 * R);
  if (Math.abs(yaw) > 150 * R) return a; // behind them: they do not know it is there
  const J = { ...a.pose.joints }, to = (j, e) => { J[j] = eul(q(J[j]).slerp(q(e), w)); };
  if (extra) J.chest = eul(yawQ(extra * w).multiply(q(J.chest)));
  to('neck', [p * 0.3, y * 0.32, 0]); to('head', [p * 0.7, y * 0.68, 0]);
  return { ...a, rotationY: body, pose: { ...a.pose, joints: J } };
}
/** The middle of a prop. Its position is the middle of its base. */
const middle = (p) => new V3(p.position[0], p.position[1] + p.scale[1] / 2, p.position[2]);
export function applyWatch(actors, raw, camera, before = actors, props = []) {
  return actors.map((a, i) => {
    const w = raw[i].watch; if (!w) return a;
    const p = props?.find((x) => x.id === w); if (p) return lookAtPoint(a, middle(p));
    const o = w === 'camera' ? null : before.find((x) => x.id === w); if (w !== 'camera' && (!o || o.hidden || o.id === a.id)) return a;
    return lookAtPoint(a, w === 'camera' ? new V3(...camera.position) : skeleton(o).face);
  });
}

/** Every figure of the shot at `t` seconds. */
export function performers(shot, t, secs, grips = {}) {
  const style = styleOf(shot), tt = shot.onTwos ? Math.floor(t * 12 + 1e-6) / 12 : t, at = (x) => (a) => actorNow(a, clamp(x, 0, secs), secs, style);
  const now = shot.actors.map(at(tt)), dt = 0.12;
  // how fast each one was going a moment ago: hair and cloth drag behind it
  shot.actors.map(at(Math.max(0, tt - dt))).forEach((b, i) => {
    const a = now[i], c = Math.cos(a.rotationY || 0), s = Math.sin(a.rotationY || 0), vx = (a.position[0] - b.position[0]) / dt, vz = (a.position[2] - b.position[2]) / dt;
    a.trail = [vx * s + vz * c, vx * c - vz * s, wrap((a.rotationY || 0) - (b.rotationY || 0)) / dt];
  });
  if (!shot.actors.some((a) => a.watch)) return now;
  const late = shot.actors.map(at(tt - Math.min(0.14, tt))); // the eyes follow a moment later
  const things = shot.actors.some((a) => shot.props?.some((p) => p.id === a.watch)) ? propsNow(shot, late, Math.max(0, tt - 0.14), secs, grips) : [];
  return applyWatch(now, shot.actors, shot.camera, late, things);
}

const GRIP = { r: 'r_wrist', l: 'l_wrist' };
const EASE = { inout: smooth, out: (u) => 1 - (1 - u) ** 2.4, in: (u) => u ** 2.4, linear: (u) => u };
/** The props at `t`: some travel, some are in somebody's hand. `grips`: where a piece is held, in its own box. */
export function propsNow(shot, actors, t, secs, grips = {}) {
  if (!shot.props?.some((p) => p.end || p.heldBy)) return shot.props;
  return shot.props.map((p) => {
    const a = p.heldBy && actors.find((x) => x.id === p.heldBy.actor);
    if (a && !a.hidden) {
      const k = skeleton(a), w = GRIP[p.heldBy.hand] || GRIP.r, h = a.height || 1, at = k.pos[w].clone().add(new V3(0, -0.075 * h, 0.01 * h).applyQuaternion(k.rot[w]));
      const g = grips[p.shape] || [0, 0.5, 0], up = p.heldBy.swing ? yawQ(a.rotationY || 0) : yawQ((a.rotationY || 0) + (p.rotation?.[1] || 0));
      at.sub(new V3(g[0] * p.scale[0], g[1] * p.scale[1], g[2] * p.scale[2]).applyQuaternion(up));
      return { ...p, position: at.toArray(), rotation: eul(up) };
    }
    if (!p.end) return p;
    const m = p.move || {}, from = Math.min(m.from || 0, secs - 0.05), to = Math.max(from + 0.05, Math.min(m.to || secs, secs)), u = (EASE[m.ease] || EASE.inout)(clamp((t - from) / (to - from)));
    const R0 = p.rotation || [0, 0, 0], R1 = p.end.rotation || R0;
    return { ...p, position: p.end.position ? mix(p.position, p.end.position, u) : p.position, rotation: R0.map((v, i) => v + wrap(R1[i] - v) * u), scale: p.end.scale ? mix(p.scale, p.end.scale, u) : p.scale };
  });
}
