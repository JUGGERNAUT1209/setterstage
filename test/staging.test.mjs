import test from 'node:test';
import assert from 'node:assert/strict';
import { shotAt, shotBetween, patchActor, keepHold, HOLD, lightWords, lightInFrame, lightFromFrame, lightDir, travelWords } from '../src/staging.js';

const cam = { position: [0, 1.5, 6], target: [0, 1, 0], focal: 35 };
const pose = (x) => ({ joints: { head: [0, x, 0] }, offset: [0, 0, 0] });
const shot = () => ({ camera: cam, camB: { ...cam, position: [0, 1.5, 3] }, actors: [{ id: 'a', position: [0, 0, 0], rotationY: 3, pose: pose(0), poseName: 'Stand', height: 1 }] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('editing the end leaves the start alone, and only what changed is kept', () => {
  const s = shot();
  s.actors[0] = patchActor(s.actors[0], { position: [2, 0, 0], height: 1.2 }, 'camB');
  assert.deepEqual(s.actors[0].position, [0, 0, 0]); assert.equal(s.actors[0].height, 1.2);
  assert.deepEqual(s.actors[0].end, { position: [2, 0, 0] });
  assert.deepEqual(shotAt(s, 'camB').actors[0].position, [2, 0, 0]); assert.deepEqual(shotAt(s, 'camera').actors[0].position, [0, 0, 0]);
});
test('half way is half way, and turns go the short way round', () => {
  const s = { ...shot(), acting: 'plain' }; // the straight blend; the other styles are in directing.test.mjs
  s.actors[0].end = { position: [2, 0, 0], rotationY: -3, pose: pose(1) };
  const m = shotBetween(s, 0.5);
  near(m.actors[0].position[0], 1); near(m.camera.position[2], 4.5); near(m.actors[0].pose.joints.head[1], 0.5);
  assert.ok(Math.abs(m.actors[0].rotationY) > 3, m.actors[0].rotationY); // through 180 degrees, not back through 0
  assert.deepEqual(shotBetween(s, 1).actors[0].position, [2, 0, 0]);
});
test('a held camera follows the start until its end is moved', () => {
  const s = { ...shot(), camB: cam, camMove: { name: HOLD } };
  const next = keepHold(s, { ...structuredClone(s), camera: { ...cam, focal: 85 } });
  assert.equal(next.camB.focal, 85); assert.equal(next.camMove.name, HOLD);
});
test('the light is said the way the camera sees it and stays put in the set', () => {
  const side = { az: lightFromFrame(-85, cam), el: 35, hard: true, tone: 'warm' };
  assert.match(lightWords(side, cam), /left side of frame.*warm.*hard/);
  assert.match(lightWords(side, { ...cam, position: [0, 1.5, -6] }), /right side of frame/); // the reverse angle
  assert.equal(lightInFrame(side, cam), -85); assert.ok(lightDir(side)[0] < -0.7);
  assert.match(lightWords({ ...side, az: 180 }, cam), /backlight/); assert.equal(lightWords(null, cam), '');
});
test('a walk is described in the frame', () => {
  const a = { position: [0, 0, 0], end: { position: [3, 0, 0] } };
  assert.equal(travelWords(a, cam), 'moves about 3 metres toward frame right');
  assert.equal(travelWords({ ...a, end: { position: [0, 0, 1] } }, cam), 'moves about a step toward the camera');
  assert.equal(travelWords({ ...a, end: { pose: {} } }, cam), '');
});
