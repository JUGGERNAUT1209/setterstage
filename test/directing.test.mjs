// The laws of movement and of filmmaking, as checks: what the engine promises and what the film check must catch.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { actorNow, planActor, skeleton, styleOf, ACTS, MOODS } from '../src/animate.js';
import { shotAt, shotBetween, hasMove, secsOf } from '../src/staging.js';
import { checkShot, checkCut, checkScene, frameSize, keepHeads, coverage, applyFix, shotSizeName, SIZES, readFrame } from '../src/grammar.js';
import { POSE_PRESETS, JOINT_NAMES } from '../src/rig.js';
import { moveCamera, STAGE_MOVES } from '../src/staging.js';
import { costumeOf, SETS, SHAPES } from '../src/look.js';
import { reachPose } from '../src/scene/reach.js';
import { beatsFrom } from '../src/performSpec.js';

const P = (n) => structuredClone(POSE_PRESETS[n]);
const who = (id, x, z, deg, pose = 'Stand', more = {}) => ({ id, characterId: id.toUpperCase(), position: [x, 0, z], rotationY: (deg * Math.PI) / 180, pose: P(pose), poseName: pose, height: 1, ...more });
const cam = (position, target, focal = 35) => ({ position, target, focal });
const mk = (actors, camera, more = {}) => ({ id: Math.random().toString(36), aspect: '16:9', camera, camB: actors.some((a) => a.end) ? camera : null, actors, props: [], video: { duration: 4 }, ...more });
const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0])));
const apart = (a, b) => (quat(a).angleTo(quat(b)) * 180) / Math.PI;
const run = (a, secs, fps = 60) => Array.from({ length: Math.round(secs * fps) + 1 }, (_, i) => actorNow(a, i / fps, secs, styleOf({ acting: 'natural' })));
const rules = (n) => n.map((x) => x.rule);

test('a move starts and ends exactly on the poses that were set', () => {
  for (const [from, to] of [['Stand', 'Walk'], ['Sit (chair)', 'Stand'], ['Stand', 'Hands on hips'], ['Run', 'Run'], ['Arms crossed', 'Arms up (cheer)']]) {
    const a = who('a', 0, 0, 90, from, { end: { position: [/Run|Walk/.test(to) ? 4 : 0.2, 0, 0], pose: P(to), poseName: to } });
    const s = mk([a], cam([0, 1.4, 6], [0, 1, 0])), first = shotBetween(s, 0).actors[0], last = shotBetween(s, 1).actors[0];
    for (const j of JOINT_NAMES) { assert.ok(apart(first.pose.joints[j], a.pose.joints[j]) < 0.5, `${from} start ${j}`); assert.ok(apart(last.pose.joints[j], a.end.pose.joints[j]) < 0.5, `${to} end ${j}`); }
    assert.ok(Math.abs(last.position[0] - a.end.position[0]) < 1e-6);
  }
});
test('walking feet stay where they are put, and no joint jumps', () => {
  for (const [gait, L] of [['Walk', 4], ['Run', 9]]) {
    const f = run(who('a', 0, 0, 90, gait, { end: { position: [L, 0, 0], rotationY: Math.PI / 2, pose: P(gait), poseName: gait } }), 3), still = { r: 0, l: 0 };
    let fastest = 0;
    for (let i = 1; i < f.length; i++) {
      const a = skeleton(f[i - 1]).pos, b = skeleton(f[i]).pos;
      for (const s of ['r', 'l']) if (a[`${s}_ankle`].distanceTo(b[`${s}_ankle`]) * 60 < 0.45) still[s]++;
      for (const j of JOINT_NAMES) fastest = Math.max(fastest, apart(f[i - 1].pose.joints[j], f[i].pose.joints[j]));
    }
    for (const s of ['r', 'l']) assert.ok(still[s] / f.length > (gait === 'Walk' ? 0.4 : 0.12), `${gait}: ${s} foot rests ${Math.round((100 * still[s]) / f.length)}% of the time`);
    assert.ok(fastest < 24, `${gait}: a joint turns ${fastest.toFixed(0)} degrees in a 60th of a second`);
  }
});
test('a pose is wound up, passed and settled into, unless the style is plain', () => {
  const a = who('a', 0, 0, 0, 'Stand', { end: { pose: P('Arms up (cheer)'), poseName: 'Arms up (cheer)' }, endAt: 0.5 }), s = mk([a], cam([0, 1.4, 6], [0, 1, 0]));
  const path = (x) => Array.from({ length: 121 }, (_, i) => shotBetween(x, i / 120).actors[0]).map((n) => skeleton(n).pos.r_wrist.y);
  const real = path(s), plain = path({ ...s, acting: 'plain' });
  assert.ok(Math.min(...real) < real[0] - 0.004, 'dips before it rises'); assert.ok(Math.max(...real) > real.at(-1) + 0.002, 'goes past the end');
  assert.ok(Math.min(...plain) >= plain[0] - 1e-3); assert.ok(Math.max(...plain) <= plain.at(-1) + 0.02);
});
test('getting up is led by the body leaning over the feet', () => {
  const f = run(who('a', 0, 0, 0, 'Sit (chair)', { end: { pose: P('Stand'), poseName: 'Stand' }, endAt: 0.3 }), 3), hips = f.map((x) => skeleton(x).pos.hips.y), head = f.map((x) => skeleton(x).headTop.z);
  const lift = hips.findIndex((y) => y > hips[0] + 0.08); assert.ok(Math.max(...head.slice(0, lift + 1)) > head[0] + 0.12, 'the head goes forward before the hips rise');
});
test('somebody who ends on a run is still running at the cut', () => {
  const p = planActor(who('a', 0, 0, 90, 'Stand', { end: { position: [5, 0, 0], pose: P('Run'), poseName: 'Run' }, endAt: 0.2 }), 3, styleOf({}));
  assert.ok(Math.abs(p.moves.at(-1).t0 + p.moves.at(-1).d - 3) < 1e-6);
});
test('the end of a shot is where its actions have led', () => {
  const s = mk([who('a', 0, 0, 0, 'Stand', { beats: [{ id: 'y', at: 2, position: [1, 0, 0], mood: 'happy' }, { id: 'x', at: 1, pose: P('Hands on hips'), poseName: 'Hands on hips' }] })], cam([0, 1.4, 6], [0, 1, 0]), { camB: cam([0, 1.4, 5], [0, 1, 0]) }), a = shotAt(s, 'camB').actors[0];
  assert.deepEqual(a.position, [1, 0, 0]); assert.equal(a.poseName, 'Hands on hips'); assert.equal(a.mood, 'happy'); assert.deepEqual(shotAt(s, 'camera').actors[0].position, [0, 0, 0]);
});
test('actions, moods, breath and a held gaze', () => {
  for (const act of Object.keys(ACTS)) { const f = run(who('a', 0, 0, 0, 'Stand', { beats: [{ id: 'x', at: 0.5, act }] }), 3, 24), top = Math.max(...f.flatMap((x) => JOINT_NAMES.map((j) => apart(x.pose.joints[j], f[0].pose.joints[j])))); assert.ok(top > 4, `${act} can be seen`); }
  const f = run(who('a', 0, 0, 0, 'Stand', { mood: 'sad', beats: [{ id: 'x', at: 1, mood: 'happy' }] }), 3); assert.ok(f[0].face.mood[0] < 0 && f.at(-1).face.mood[0] > 0.5 && Object.keys(MOODS).length === 8);
  const s = mk([who('a', -1, 0, 0, 'Stand', { watch: 'b' }), who('b', 1, 0, 0)], cam([0, 1.4, 6], [0, 1, 0])); const k = skeleton(shotBetween(s, 0.5).actors[0]);
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(k.rot.head).x > 0.6, 'the head turns to the other person');
});
test('the plain style still does everything it is told', () => {
  const s = mk([who('a', 0, 0, 0, 'Stand', { beats: [{ id: 'x', at: 0.5, position: [1, 0, 0], pose: P('Hands on hips'), poseName: 'Hands on hips' }, { id: 'y', at: 2, act: 'Nod' }], end: { position: [3, 0, 0] }, endAt: 3 })], cam([0, 1.4, 6], [0, 1, 0]), { acting: 'plain' });
  assert.equal(shotBetween(s, 0.1).actors[0].position[0], 0); const m = shotBetween(s, 0.45).actors[0]; assert.equal(m.position[0], 1); assert.equal(m.poseName, 'Hands on hips');
  assert.notDeepEqual(shotBetween(s, 0.56).actors[0].pose.joints.head, m.pose.joints.head); assert.deepEqual(shotBetween(s, 1).actors[0].position, [3, 0, 0]);
});
test('props travel or stay in the hand', () => {
  const s = mk([who('a', 0, 0, 0)], cam([0, 1.4, 6], [0, 1, 0]), { props: [{ id: 'p', shape: 'car', position: [0, 0, -2], rotation: [0, 0, 0], scale: [1, 1, 1], end: { position: [4, 0, -2] }, move: { from: 1, to: 3 } }, { id: 'c', shape: 'cup', position: [0, 0, 0], rotation: [0, 0, 0], scale: [0.09, 0.11, 0.09], heldBy: { actor: 'a', hand: 'r' } }] });
  assert.equal(hasMove(s), true); assert.equal(secsOf(s), 4);
  assert.equal(shotBetween(s, 0.2).props[0].position[0], 0); assert.equal(shotBetween(s, 0.8).props[0].position[0], 4);
  const m = shotBetween(s, 0.5), hand = skeleton(m.actors[0]).pos.r_wrist; assert.ok(new THREE.Vector3(...m.props[1].position).distanceTo(hand) < 0.25);
});
test('every named size frames that size, with a head in the picture', () => {
  const s = mk([who('a', 0, 0, 20)], cam([0, 1.4, 6], [0, 1, 0]));
  for (const size of Object.keys(SIZES)) { const c = frameSize(s, { size }), n = checkShot({ ...s, camera: c }); assert.equal(shotSizeName({ ...s, camera: c }), size); assert.ok(!rules(n).some((r) => ['Headroom', 'Looking room', 'Cut at a joint', 'Too close'].includes(r)), `${size}: ${n.map((x) => x.text)}`); }
});
test('the film check catches the classic mistakes and offers a fix that works', () => {
  const two = () => [who('a', -0.6, 0, 80, 'Stand', { watch: 'b' }), who('b', 0.6, 0, -80, 'Stand', { watch: 'a' })];
  const low = mk([who('a', 0, 0, 0)], cam([0, 1.1, 2.2], [0, 0.95, 0], 50)); assert.ok(rules(checkShot(low)).includes('Headroom'));
  const over = mk(two(), cam([-2, 1.5, 3], [0, 1.2, 0], 40)), cross = mk(two(), cam([2, 1.5, -3], [0, 1.2, 0], 40)), n = checkCut(over, cross); assert.ok(rules(n).includes('180° line'));
  assert.ok(!rules(checkCut(over, applyFix(structuredClone(cross), n.find((x) => x.rule === '180° line').fix, over))).includes('180° line'));
  const one = mk([who('a', 0, 0, 10)], cam([0, 1.4, 4], [0, 1, 0])), again = mk([who('a', 0, 0, 10)], cam([0.4, 1.4, 4], [0, 1, 0])), j = checkCut(one, again); assert.ok(rules(j).includes('30° rule'));
  assert.ok(!rules(checkCut(one, applyFix(structuredClone(again), j[0].fix, one))).includes('30° rule'));
  const go = (x) => mk([who('a', -x, 0, x > 0 ? 90 : -90, 'Walk', { end: { position: [x, 0, 0], pose: P('Walk'), poseName: 'Walk' } })], cam([0, 1.4, 7], [0, 1, 0]), { camB: cam([0, 1.4, 7], [0, 1, 0]) }); assert.ok(rules(checkCut(go(2), go(-2))).includes('Screen direction'));
  const far = mk([who('a', -20, 0, 90, 'Run', { end: { position: [20, 0, 0], pose: P('Run'), poseName: 'Run' } })], cam([0, 2, 30], [0, 1, 0]), { video: { duration: 2 } }); assert.ok(rules(checkShot(far)).includes('Too far, too fast'));
  const flat = [0, 1, 2, 3].map(() => low); assert.deepEqual(rules(checkScene(flat).notes), ['Opening view', 'Change the size', 'Rhythm']);
});
test('coverage of a conversation cuts together, whichever way round the people stand', () => {
  for (const turn of [0, 70, 200]) {
    const r = (turn * Math.PI) / 180, p = (x) => [x * Math.cos(r), 0, x * Math.sin(r)], A = { ...who('a', 0, 0, 90 - turn), position: p(-0.6), watch: 'b' }, B = { ...who('b', 0, 0, -90 - turn), position: p(0.6), watch: 'a' };
    const s = mk([A, B], cam([0, 1.5, 5], [0, 1.2, 0])), list = coverage(s, 'a', 'b').map((c) => ({ ...structuredClone(s), camera: c.camera })); assert.equal(list.length, 5);
    for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) if (i !== k) { const bad = rules(checkCut(list[i], list[k])).filter((x) => ['180° line', 'Eyeline'].includes(x)); assert.deepEqual(bad, [], `turn ${turn}, ${i} to ${k}`); }
  }
});
test('coverage frames people where they end up, not where they walk in from', () => {
  const c = cam([0, 1.5, 6], [0, 1, 0], 32), b = who('b', 4.4, 0, -90, 'Walk', { end: { position: [0.9, 0, 0], pose: P('Stand'), poseName: 'Stand' } });
  const a = who('a', -0.8, 0, 0, 'Sit (chair)', { beats: [{ id: 'x', at: 3, pose: P('Stand'), poseName: 'Stand', rotationY: 1.2 }] });
  for (const s of [mk([a, b], c, { camB: structuredClone(c) }), mk([a, who('b', 0.9, 0, -90)], c)]) for (const k of coverage(s, 'a', 'b')) {
    const end = shotBetween({ ...s, camera: k.camera, camB: structuredClone(k.camera) }, 1, 5), seen = readFrame(end).people.filter((p) => p.inFrame).map((p) => p.id);
    for (const id of k.on ? [k.on] : ['a', 'b']) assert.ok(seen.includes(id), `${k.name} shows ${id}`);
  }
});
test('camera moves and over-the-shoulder shots keep the heads in the picture', () => {
  const s = mk([who('a', -0.62, 0, 78, 'Stand', { watch: 'b' }), who('b', 0.62, 0, -78, 'Stand', { watch: 'a' })], cam([-1.1, 1.35, 4.3], [0, 1.1, 0], 38));
  for (const [name, fn] of STAGE_MOVES) { const n = checkShot({ ...s, camB: keepHeads(s, moveCamera(s.camera, fn)) }); assert.ok(!n.some((x) => x.rule === 'Headroom' && x.level === 'fix'), `${name}: ${n.map((x) => x.text)}`); }
  for (const c of coverage(s, 'a', 'b')) { const n = checkShot({ ...s, camera: c.camera, focusOn: c.focusOn }); assert.ok(!rules(n).includes('Headroom'), `${c.name}: ${n.map((x) => x.text)}`); }
});
test('costumes and set pieces are complete', () => {
  assert.notDeepEqual(costumeOf({ id: 'one', color: '#111111' }), costumeOf({ id: 'two', color: '#222222' })); assert.equal(costumeOf({ id: 'one', costume: { hat: 'cap' } }).hat, 'cap');
  for (const [k, s] of Object.entries(SETS)) { assert.ok(SHAPES.includes(k) && s.label && s.size.length === 3 && s.parts.length, k); for (const p of s.parts) assert.ok(typeof p[0] === 'string' && p[1].length === 3 && p[2].length === 3, k); }
});
test('the camera that follows somebody keeps them in the picture, with no end camera or a held one', () => {
  for (const held of [null, { name: 'Hold still' }]) {
    const c = cam([0, 1.5, 4], [0, 1.2, 0]), s = { ...mk([who('a', 0, 0, 90, 'Stand', { beats: [{ id: 'x', at: 0.5, position: [2, 0, 0], secs: 2 }] })], c), camB: held && c, camMove: held, follow: 'a' };
    const last = shotBetween(s, 1); assert.ok(Math.abs(last.camera.position[0] - last.actors[0].position[0]) < 0.1, `off by ${last.camera.position[0] - last.actors[0].position[0]}`);
  }
  const c = cam([0, 1.5, 4], [0, 1.2, 0]), end = moveCamera(c, STAGE_MOVES.find(([n]) => n === 'Push in')[1]), s = { ...mk([who('a', 0, 0, 90, 'Stand', { beats: [{ id: 'x', at: 0.5, position: [2, 0, 0], secs: 2 }] })], c), camB: end, camMove: { name: 'Push in', end: JSON.stringify(end) }, follow: 'a' };
  const last = shotBetween(s, 1); assert.ok(Math.abs(last.camera.target[0] - 2) < 0.1); assert.ok(last.camera.position[2] < 3.5, 'and still pushes in');
});
test('a hand reaches a point in the middle of a shot, and says when it cannot', () => {
  const a = who('a', 0, 0, 90), at = [0.4, 1.2, 0.15], { pose, short, unknown } = reachPose(a, { r_hand: at, tail: at });
  const w = skeleton({ ...a, pose }).pos.r_wrist; assert.ok(w.distanceTo(new THREE.Vector3(...at)) < 0.02, `${w.toArray()}`); assert.ok(short.r_hand < 0.02); assert.deepEqual(unknown, ['tail']);
  assert.ok(reachPose(a, { r_hand: [3, 1, 0] }).short.r_hand > 1);
  const warnings = [], lib = { characters: [], props: [], poses: [] }, from = (b, was) => ({ pose: b.pose ? P(b.pose) : was.pose, poseName: b.pose });
  const [b] = beatsFrom([{ at: 1, x: 1, z: 0, reach: { r_hand: [1.4, 1.2, 0.15] }, wave: true }], a, 'Ben', lib, warnings, from);
  assert.ok(skeleton({ ...a, position: b.position, pose: b.pose }).pos.r_wrist.distanceTo(new THREE.Vector3(1.4, 1.2, 0.15)) < 0.02); assert.match(warnings.join(), /"wave" is not used here/);
});
test('eyes stay on a thing as well as on a person, also while it moves', () => {
  const yaw = (s, t) => { const k = skeleton(shotBetween(s, t).actors[0]), f = new THREE.Vector3(0, 0, 1).applyQuaternion(k.rot.head); return Math.atan2(f.x, f.z); };
  const s = { ...mk([who('a', 0, 0, 0, 'Stand', { watch: 'ball', beats: [{ id: 'x', at: 3.9, mood: 'happy' }] })], cam([0, 1.5, 4], [0, 1.2, 0])), props: [{ id: 'ball', shape: 'sphere', position: [-2, 1.4, 2], scale: [0.2, 0.2, 0.2], end: { position: [2, 1.4, 2] } }] };
  assert.ok(yaw(s, 0.02) < -0.5, yaw(s, 0.02)); assert.ok(yaw(s, 0.98) > 0.5, yaw(s, 0.98));
});

test('a figure nobody has dressed always gets a skin, hair and clothes', () => {
  for (let i = 0; i < 500; i++) for (const [k, v] of Object.entries(costumeOf({ id: `c${i * 7919}x` }))) assert.notEqual(v, undefined, `${k} is missing for number ${i}`);
});
