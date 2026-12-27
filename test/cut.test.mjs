// Exports real files with the ffmpeg that ships with Setter Stage and measures what comes out.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cutArgs, ENCODERS } from '../server/cut.js';
import { lookMatrices, voiceSpans, duckAt, duckExpr, DUCK } from '../server/cutMath.js';

const FF = path.resolve(import.meta.dirname, '..', 'runtime', 'ffmpeg', 'ffmpeg.exe');
const skip = !fs.existsSync(FF) && 'the bundled ffmpeg is not here';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-cut-'));
const f = (n) => path.join(dir, n);
const ff = (...a) => { const r = spawnSync(FF, ['-hide_banner', ...a], { maxBuffer: 1e8 }); assert.equal(r.status, 0, r.stderr.toString().slice(-1500)); return r; };
const size = { width: 320, height: 180, fps: 24 };
const make = (items, opts, has = []) => { const { args, total } = cutArgs(items, { ...size, ...opts }, has, f('o.mp4'), ENCODERS('6M')[1]); ff(...args); return total; };
/** Middle pixel at a time, as [r, g, b]. */
const pixel = (t) => [...ff('-v', 'error', '-ss', String(t), '-i', f('o.mp4'), '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv,format=rgb24,crop=2:2', '-f', 'rawvideo', '-').stdout.subarray(0, 3)];
const near = (a, b, d = 8) => assert.ok(a.every((x, i) => Math.abs(x - b[i]) <= d), `${a} is not close to ${b}`);
/** Loudness in dB between two moments, of one frequency only. */
const level = (a, b, hz) => +/mean_volume: ([-\d.]+)/.exec(ff('-ss', String(a), '-t', String(b - a), '-i', f('o.mp4'), '-af', `bandpass=f=${hz}:width_type=h:w=40,volumedetect`, '-vn', '-f', 'null', '-').stderr)[1];
const length = () => { const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(spawnSync(FF, ['-i', f('o.mp4')]).stderr); return +m[1] * 3600 + +m[2] * 60 + +m[3]; };

before(() => {
  if (skip) return;
  for (const [n, c] of [['red', '0xd02020'], ['blue', '0x2040c0'], ['grey', '0x808080']]) ff('-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${c}:s=320x180,format=rgb24`, '-frames:v', '1', f(`${n}.png`));
  // a clip whose brightness says what time it is: 0 to 200 over 4 s, with a 1 kHz tone
  ff('-v', 'error', '-y', '-f', 'lavfi', '-i', "color=black:s=320x180:r=24:d=4,format=gray,geq=lum='50*T',format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", '-f', 'lavfi', '-i', 'sine=f=1000:d=4', '-c:v', 'libopenh264', '-b:v', '4M', '-colorspace', 'bt709', '-c:a', 'aac', f('ramp.mp4'));
  ff('-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=10', f('music.wav'));
  ff('-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=2500:d=2', f('voice.wav'));
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const still = (n, dur, x = {}) => ({ kind: 'still', file: f(`${n}.png`), dur, ...x });
const clip = (inn, dur, x = {}) => ({ kind: 'clip', file: f('ramp.mp4'), in: inn, dur, ...x });

test('colours come out as they went in, and cuts land on time', { skip }, () => {
  assert.equal(make([still('red', 1), still('blue', 1)], {}), 2);
  assert.ok(Math.abs(length() - 2) < 0.1, length());
  near(pixel(0.5), [0xd0, 0x20, 0x20]); near(pixel(0.9), [0xd0, 0x20, 0x20]); near(pixel(1.1), [0x20, 0x40, 0xc0]);
});
test('a dissolve mixes both shots and changes no timing', { skip }, () => {
  assert.equal(make([still('red', 2), still('blue', 2, { mix: 1 }), still('grey', 1)], {}), 5);
  assert.ok(Math.abs(length() - 5) < 0.1, length());
  near(pixel(1.9), [0xd0, 0x20, 0x20]); near(pixel(2.5), [0x78, 0x30, 0x70], 14); near(pixel(3.2), [0x20, 0x40, 0xc0]); near(pixel(4.5), [0x80, 0x80, 0x80]);
});
test('speed plays the right part of the clip', { skip }, () => {
  make([clip(1, 1), clip(0, 1, { speed: 2 }), clip(2, 2, { speed: 0.5 })], { audio: true }, [true, true, true]);
  assert.ok(Math.abs(length() - 4) < 0.1, length());
  near(pixel(0.5), [75, 75, 75], 10); near(pixel(1.5), [50, 50, 50], 10); near(pixel(3), [125, 125, 125], 10);
  assert.ok(level(3, 4, 1000) > -30, 'slowed sound is still there'); // and at its own pitch
});
test('fades go to black, and a look changes the picture as the preview says', { skip }, () => {
  const look = { exposure: 40, contrast: 20, saturation: -30, warmth: 50 };
  make([still('red', 2, { fadeIn: 1, look }), still('grey', 2, { fadeOut: 1 })], {});
  let want = [0xd0, 0x20, 0x20].map((x) => x / 255);
  for (const m of lookMatrices(look)) want = m.map(([r, g, b, o]) => Math.min(1, Math.max(0, r * want[0] + g * want[1] + b * want[2] + o)));
  near(pixel(1.5), want.map((x) => x * 255), 9);
  near(pixel(0), [0, 0, 0], 12); near(pixel(3.9), [0, 0, 0], 26);
  assert.equal(lookMatrices({ exposure: 0 }), null);
  for (const v of [-100, 100]) for (const m of lookMatrices({ exposure: v, contrast: v, saturation: v, warmth: v })) for (const x of m.flat()) assert.ok(Math.abs(x) <= 2, x);
});
test('a clip with no colour label looks as it does in the preview', { skip }, () => {
  ff('-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=0xd02020:s=320x180:r=24:d=1,format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libopenh264', '-b:v', '4M', f('plain.mp4'));
  make([{ kind: 'clip', file: f('plain.mp4'), in: 0, dur: 1, untagged: true }], {});
  near(pixel(0.5), [0xd0, 0x20, 0x20]);
});
test('music drops under the voice and comes back', { skip }, () => {
  make([still('grey', 8)], { music: { file: f('music.wav'), gain: 1 }, voice: [{ file: f('voice.wav'), at: 3, duration: 2, gain: 1 }] });
  const before = level(0.5, 2, 300), under = level(3.3, 4.7, 300), back = level(5.8, 6.8, 300);
  assert.ok(Math.abs(before - under - 12) < 1.5, `${before} → ${under}`); assert.ok(Math.abs(before - back) < 1, `${before} → ${back}`);
  assert.ok(level(3.3, 4.7, 2500) > -35); assert.ok(level(0.5, 2, 2500) < -60);
});
test('every way of joining at once, with levelled sound', { skip }, () => {
  const items = [clip(0, 1.5, { fadeIn: 0.5 }), still('red', 1, { mix: 0.5 }), clip(1, 1, { speed: 1.5, vol: 0 }), clip(0, 1, { mix: 0.3, look: { warmth: 40 } }), still('blue', 1.5, { mix: 0.5, fadeOut: 0.5 })];
  const total = make(items, { audio: true, level: true, music: { file: f('music.wav'), gain: 0.5 }, voice: [{ file: f('voice.wav'), at: 1, duration: 2 }] }, [true, false, true, true, false]);
  assert.equal(total, 6); assert.ok(Math.abs(length() - 6) < 0.1, length());
});
test('the drop under speech is the same curve in the preview and the export', () => {
  const spans = voiceSpans([{ at: 5, duration: 2 }, { at: 7.5, duration: 1 }, { at: 20, duration: 3 }], 22);
  assert.deepEqual(spans, [[5, 8.5], [20, 22]]); // a short pause does not bring the music back
  assert.equal(duckAt(6, spans), DUCK.low); assert.equal(duckAt(12, spans), 1); assert.ok(Math.abs(duckAt(4.8, spans) - 0.625) < 1e-9);
  assert.equal(duckExpr(0.5, []), '0.5');
});
