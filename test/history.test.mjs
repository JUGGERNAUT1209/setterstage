// Undo as people meet it: results are never lost, steps have names, and redo repeats what was undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { removedTakes, restore, describe } from '../src/history.js';

const take = (url, more) => ({ url, createdAt: 1, ...more });
const shot = (id, more) => ({ id, name: id, actors: [], props: [], outputs: [], camera: { focal: 35 }, ...more });
const project = (shots, more) => ({ id: 'p', name: 'P', scenes: [], shots, ...more });

test('undo keeps pictures that arrived after the step', () => {
  const before = project([shot('a', { outputs: [take('1')] })]);
  const now = project([shot('a', { outputs: [take('2'), take('1')], style: 'noir' })]);
  const r = restore(before, now);
  assert.deepEqual(r.shots[0].outputs.map((o) => o.url).sort(), ['1', '2']);
  assert.equal(r.shots[0].style, undefined);
});
test('undo brings a removed take back, and redo removes it again', () => {
  const before = project([shot('a', { outputs: [take('1'), take('2')] })]), after = project([shot('a', { outputs: [take('2')] })]);
  const gone = removedTakes(before, after);
  assert.deepEqual(gone, { a: ['1'] });
  const undone = restore(before, after);
  assert.equal(undone.shots[0].outputs.length, 2);
  assert.deepEqual(restore(after, undone, gone).shots[0].outputs.map((o) => o.url), ['2']);
});
test('undo leaves the project name and the sound switch alone', () => {
  const r = restore(project([shot('a')], { name: 'Old', cutMuted: false }), project([shot('a')], { name: 'New', cutMuted: true }));
  assert.equal(r.name, 'New'); assert.equal(r.cutMuted, true);
});
test('steps are named after what changed', () => {
  const a = project([shot('a', { actors: [{ id: 'x', position: [0, 0, 0], pose: 1 }] }), shot('b')]);
  const w = (f) => { const n = structuredClone(a); f(n); return describe(a, n); };
  assert.equal(w((n) => { n.shots[0].actors[0].position = [1, 0, 0]; }), 'Move character');
  assert.equal(w((n) => { n.shots[0].actors[0].pose = 2; }), 'Pose');
  assert.equal(w((n) => { n.shots[0].camera.focal = 50; }), 'Camera');
  assert.equal(w((n) => { n.shots.pop(); }), 'Delete shot');
  assert.equal(w((n) => { n.shots.reverse(); }), 'Move shot');
  assert.equal(w((n) => { n.cutAudio = { url: 'm' }; }), 'Music');
});
test('a shot with no engine chosen uses the one that is ready', async () => {
  const { readyChoice } = await import('../src/engines.js');
  const fal = [{ id: 'fal:nano-banana-2.1', ready: true }], local = [{ id: 'flux2-klein', ready: true }];
  assert.deepEqual(readyChoice({ comfy: { ok: false }, local: [], fal, falStatus: { connected: true } }), { backend: 'fal', pipeline: 'fal:nano-banana-2.1' });
  assert.deepEqual(readyChoice({ comfy: { ok: true }, local, fal, falStatus: { connected: true } }), { backend: 'comfy', pipeline: 'flux2-klein' });
  assert.equal(readyChoice(null).backend, 'comfy');
});
