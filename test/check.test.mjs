import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, expected } from '../src/check.js';

const at = (x, w = 0.2, y = 0.2, h = 0.7) => [x - w / 2, y, x + w / 2, y + h];
const want = [{ name: 'Asha', box: at(0.3) }, { name: 'Ben', box: at(0.7) }];
const see = (...b) => b.map((box) => ({ box, score: 0.8 }));

test('a frame that follows the set passes, with small differences allowed', () => {
  assert.deepEqual(compare(want, see(at(0.33), at(0.66, 0.24, 0.22, 0.66))), { ok: true, issues: [] });
});
test('names who is missing, and says when someone may just be hidden', () => {
  assert.deepEqual(compare(want, see(at(0.3))).issues, ['Ben seems to be missing.']);
  const close = [{ name: 'Asha', box: at(0.5, 0.3) }, { name: 'Ben', box: at(0.55, 0.2) }];
  assert.match(compare(close, see(at(0.5, 0.3))).issues[0], /Ben was not found\. They may be hidden/);
});
test('counts people who were not placed, but not doubtful ones', () => {
  assert.match(compare(want, see(at(0.3), at(0.7), at(0.95, 0.08))).issues[0], /one person more/);
  assert.equal(compare(want, [...see(at(0.3), at(0.7)), { box: at(0.95, 0.08), score: 0.36 }]).ok, true);
  assert.match(compare([], see(at(0.3), at(0.7))).issues[0], /2 people more/);
});
test('tells a different crop from people standing elsewhere', () => {
  assert.deepEqual(compare(want, see(at(0.3, 0.3, 0, 1), at(0.7, 0.3, 0, 1))).issues, ['The framing is tighter than your camera.']);
  assert.deepEqual(compare(want, see(at(0.3), at(0.5))).issues, ['Ben stands further left than you placed them.']);
});
test('keeps only people in view, as shares of the frame', () => {
  const layout = [{ kind: 'actor', name: 'Asha', bbox: [-50, 100, 500, 900] }, { kind: 'actor', name: 'Ben', bbox: [2000, 0, 2100, 500], offscreen: true }, { kind: 'prop', name: 'Desk', bbox: [0, 0, 10, 10] }];
  assert.deepEqual(expected({ layout, width: 1000, height: 1000 }), [{ name: 'Asha', box: [0, 0.1, 0.5, 0.9] }]);
});
