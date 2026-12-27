import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces, splitPiece, patchPiece, removePiece, swapMedia, layOut } from '../src/cutModel.js';

const clip = (id, srcDur, cut) => ({ shot: { id, cut }, kind: 'clip', srcDur, media: { url: `${id}.mp4` } });
test('a trim saved by an older version still means the same', () => {
  const [p] = pieces({ in: 1, dur: 2 }, 5);
  assert.equal(p.in, 1); assert.equal(p.dur, 2); assert.equal(p.speed, 1);
  assert.equal(pieces(undefined, 5)[0].dur, 5); assert.equal(pieces(undefined, null)[0].dur, 3);
});
test('splitting keeps the picture running, and taking pieces out goes back to one', () => {
  const one = splitPiece({ url: 'u', in: 1, dur: 4, mix: 0.5 }, 8, 0, 1.5);
  assert.deepEqual(one.parts.map((p) => [p.in, p.dur]), [[1, 1.5], [2.5, 2.5]]);
  assert.equal(one.url, 'u'); assert.equal(one.mix, 0.5); assert.equal(one.dur, undefined);
  const two = splitPiece(one, 8, 1, 1); assert.equal(two.parts.length, 3); assert.equal(new Set(two.parts.map((p) => p.id)).size, 3);
  const back = removePiece(removePiece(two, 1), 1);
  assert.equal(back.parts, undefined); assert.equal(back.in, 1); assert.equal(back.dur, 1.5);
  assert.equal(removePiece(back, 0), null); assert.equal(splitPiece({}, 5, 0, 0.1), null);
});
test('a split inside a fast piece lands on the right moment of the clip', () => {
  const c = splitPiece({ in: 0, dur: 2, speed: 2 }, 8, 0, 1);
  assert.deepEqual(c.parts.map((p) => [p.in, p.dur, p.speed]), [[0, 1, 2], [2, 1, 2]]);
  assert.equal(pieces(patchPiece(c, 1, { speed: 4, dur: 9 }), 8)[1].dur, 1.5); // no more than the clip holds
});
test('dissolves stay inside the pictures on both sides, and never on the first shot', () => {
  const [a, b, c] = layOut([clip('a', 1, { mix: 1 }), clip('b', 4, { mix: 5, fadeIn: 1 }), clip('c', 4, { skip: true })]);
  assert.equal(a.mix, 0); assert.equal(b.mix, 1); assert.equal(b.fadeIn, 0); assert.equal(b.start, 1); assert.ok(c.skip); assert.equal(c.start, 5);
});
test('another take keeps the joins and the look, not the trim', () => {
  assert.deepEqual(swapMedia({ url: 'a', in: 1, dur: 2, parts: [{}, {}], mix: 1, look: { warmth: 5 } }, 'b'), { url: 'b', mix: 1, look: { warmth: 5 } });
});
