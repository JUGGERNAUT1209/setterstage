// Makes real sound and measures it: that it lands where it was put, stays clean and never clips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderSound, soundJob, compose, midiOf, EFFECTS, MOODS, RATE } from '../server/sound.js';
import { evenLoudness } from '../server/cut.js';
import { footfalls, actorNow, styleOf } from '../src/animate.js';
import { footIn } from './soundShot.mjs';
import { freePort } from './port.mjs';

const samples = (b) => new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
/** Loudness between two moments, in dB. side: 0 left, 1 right, or both. */
const db = (b, from, to, side = null) => { const x = samples(b); let s = 0, n = 0; for (let i = Math.round(from * RATE); i < Math.round(to * RATE) && 2 * i + 1 < x.length; i++) for (const c of side === null ? [0, 1] : [side]) { s += (x[2 * i + c] / 32768) ** 2; n++; } return 10 * Math.log10(s / n + 1e-10); };
const peak = (b) => samples(b).reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32768;

test('every effect makes a sound, and none of them clips', () => {
  for (const [name, e] of Object.entries(EFFECTS)) {
    const d = e.bed ? 3 : e.secs, r = renderSound({ seconds: d, effects: [{ sound: name, at: 0 }] });
    assert.ok(db(r.effects, 0, d) > -60, `${name} cannot be heard: ${db(r.effects, 0, d)}`); assert.ok(peak(r.effects) < 0.97, `${name} clips`);
    assert.ok(samples(r.effects).every(Number.isFinite));
  }
});
test('an effect lands where it is put, on the side it is put', () => {
  const r = renderSound({ seconds: 4, effects: [{ sound: 'knock', at: 2, pan: -0.8 }] });
  assert.ok(db(r.effects, 0, 1.95) < -85); assert.ok(db(r.effects, 2, 2.1) > -45); assert.ok(db(r.effects, 2, 2.5, 0) > db(r.effects, 2, 2.5, 1) + 8);
});
test('music fills the film, follows its sections and is silent where it should be', () => {
  const r = renderSound({ seconds: 16, music: { mood: 'hopeful', sections: [{ at: 0, feel: 'quiet' }, { at: 5, feel: 'silence' }, { at: 9, feel: 'full' }] }, marks: [0, 5, 9] });
  assert.equal(samples(r.music).length, 16 * RATE * 2); assert.ok(peak(r.music) < 0.97);
  assert.ok(db(r.music, 7.8, 8.8) < -45, `silence is ${db(r.music, 7.8, 8.8)}`); assert.ok(db(r.music, 9.2, 13) > db(r.music, 1, 4) + 3); assert.ok(db(r.music, 15.9, 16) < -35, 'it ends');
  assert.equal(r.levels.music.length, 3); assert.equal(r.effects, null);
});
test('every section begins with a note on its first beat, in every mood, and the same recipe gives the same tune', () => {
  for (const mood of Object.keys(MOODS)) {
    const p = { seconds: 21.3, mood, sections: [{ at: 0, feel: 'normal' }, { at: 6.37, feel: 'full' }, { at: 14.91, feel: 'building' }] }, n = compose(p);
    for (const at of [0, 6.37, 14.91]) assert.ok(n.some((x) => Math.abs(x.t - at) < 1e-6), `${mood} at ${at}`);
    assert.ok(n.every((x) => x.drum || (x.m >= 28 && x.m <= 108 && x.d > 0)), mood); assert.deepEqual(compose(p), n);
    assert.notDeepEqual(compose({ ...p, variation: 2 }), n);
  }
});
test('note names are read, and nonsense is not', () => { assert.equal(midiOf('A4'), 69); assert.equal(midiOf('Bb3'), 58); assert.equal(midiOf('F#4'), 66); assert.equal(midiOf('H2'), null); assert.equal(midiOf(''), null); });
test('a sound brought from elsewhere keeps its length and place', async () => {
  const pcm = new Float32Array(RATE * 2).map((_, i) => 0.3 * Math.sin((i >> 1) * 0.1)), r = await soundJob({ seconds: 3, effects: [{ pcm, at: 1 }] });
  assert.ok(db(r.effects, 0, 0.95) < -85); assert.ok(Math.abs(db(r.effects, 1.1, 1.9) - 20 * Math.log10(0.3 / Math.SQRT2)) < 1); assert.ok(db(r.effects, 2.1, 3) < -85);
});
test('footsteps are where the feet come down', () => {
  const { shot, secs } = footIn, steps = footfalls(shot, secs); assert.ok(steps.length >= 5, `${steps.length} steps`);
  assert.deepEqual(footfalls({ ...shot, acting: 'plain' }, secs), []); assert.deepEqual(footfalls({ ...shot, actors: [{ ...shot.actors[0], hidden: true }] }, secs), []);
  const d = steps.map((s, i) => s.t - (steps[i - 1]?.t ?? s.t)).slice(1); assert.ok(d.every((x) => x > 0.1 && x < 1.2), d.join(' '));
  const at = (t) => actorNow(shot.actors[0], t, secs, styleOf(shot)).position; // the body is near the foot that lands
  for (const s of steps) assert.ok(Math.hypot(at(s.t)[0] - s.p[0], at(s.t)[2] - s.p[2]) < 0.6, `step at ${s.t}`);
});
test('the server makes both tracks, reads a file, and refuses nonsense', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-sound-')), port = await freePort(), base = `http://127.0.0.1:${port}`;
  const p = spawn(process.execPath, [path.resolve(import.meta.dirname, '..', 'server', 'index.js')], { env: { ...process.env, SETTERSTAGE_DATA: data, SETTERSTAGE_PORT: String(port) }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { if (await fetch(`${base}/api/sound/info`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 150)); }
    const post = (b) => fetch(`${base}/api/sound`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const r = await post({ seconds: 3, music: { mood: 'calm' }, steps: [{ t: 1, g: 1, pan: 0, on: 'wood' }], marks: [0] }), j = await r.json(); assert.equal(r.status, 200, j.error);
    for (const u of [j.music, j.effects]) { const f = await fetch(base + u); assert.equal(f.status, 200); assert.equal((await f.arrayBuffer()).byteLength, 44 + 3 * RATE * 4); }
    const again = await post({ seconds: 2, effects: [{ file: j.effects, at: 0 }], marks: [0] }); assert.equal(again.status, 200);
    assert.equal((await post({ seconds: 0 })).status, 400); assert.equal((await post({ seconds: 900 })).status, 400); assert.equal((await post({ seconds: 3, effects: [{ sound: 'wind', at: 'x' }] })).status, 400);
    assert.ok((await post({ seconds: 3, effects: [{ file: '/files/../settings.json', at: 0 }] })).status >= 400);
  } finally { p.kill(); await new Promise((r) => p.once('exit', r)); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
const FF = path.resolve(import.meta.dirname, '..', 'runtime', 'ffmpeg', 'ffmpeg.exe');
test('the loudness is set without flattening quiet and loud', { skip: !fs.existsSync(FF) && 'the bundled ffmpeg is not here' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-loud-')), f = (n) => path.join(dir, n), ff = (...a) => spawnSync(FF, ['-hide_banner', ...a], { encoding: 'utf8' });
  try {
    ff('-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:r=12:d=8', '-f', 'lavfi', '-i', "sine=f=440:d=8,volume='if(lt(t,4),0.05,0.25)':eval=frame", '-c:v', 'mjpeg', '-c:a', 'pcm_s16le', f('a.mkv'));
    await evenLoudness(FF, f('a.mkv'), f('b.mp4').replace('.mp4', '.mkv'));
    const vol = (from, n) => +/mean_volume: ([-\d.]+)/.exec(ff('-ss', String(from), '-t', '2', '-i', f(n), '-af', 'volumedetect', '-vn', '-f', 'null', '-').stderr)[1], I = +/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(ff('-nostats', '-i', f('b.mkv'), '-af', 'ebur128', '-vn', '-f', 'null', '-').stderr)[1];
    assert.ok(Math.abs(I + 14) < 1, `loudness ${I}`); assert.ok(Math.abs((vol(5, 'b.mkv') - vol(1, 'b.mkv')) - (vol(5, 'a.mkv') - vol(1, 'a.mkv'))) < 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
