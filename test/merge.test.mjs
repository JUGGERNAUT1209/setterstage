import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeOutputs } from '../src/merge.js';
const l = (s) => [...s].map((url) => ({ url }));
const s = (a) => a.map((o) => o.url).join('');
test('undoing a removal puts the take back in its place', () => {
  assert.equal(s(mergeOutputs(l('abcd'), l('bcd'))), 'abcd');
  assert.equal(s(mergeOutputs(l('abcd'), l('acd'))), 'abcd');
  assert.equal(s(mergeOutputs(l('abcd'), l('abc'))), 'abcd');
  assert.equal(s(mergeOutputs(l('ab'), [])), 'ab');
});
test('renders made since then stay, newest first', () => {
  assert.equal(s(mergeOutputs(l('ab'), l('xab'))), 'xab');
  assert.equal(s(mergeOutputs(l('ab'), l('xb'))), 'xab');
  assert.equal(s(mergeOutputs(undefined, l('x'))), 'x');
});
