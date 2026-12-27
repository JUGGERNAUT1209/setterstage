// Rules for video requests and the export command.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_VIDEO_MODELS, normalizeVideoModel, planVideo } from '../server/videoModels.js';
import { cutArgs } from '../server/cut.js';
import { publicPath } from '../server/storage.js';

const model = (id) => FALLBACK_VIDEO_MODELS.find((m) => m.id === id);
const ask = { mode: 'frames', start: 'a.png', duration: 5, resolution: '768p', aspect: '16:9', prompt: 'she looks up' };

test('a frames request becomes Magnific arguments', () => {
  const { mode, args } = planVideo(ask, model('minimax-video-3_0-max'));
  assert.equal(mode, 'frames');
  assert.deepEqual(args, { slug: 'minimax-video-3_0-max', duration: 5, prompt: 'she looks up', aspectRatio: '16:9', resolution: '768p', withSoundEffects: true });
});
test('requests a model cannot do are refused with status 400', () => {
  const bad = (b, id, re) => assert.throws(() => planVideo({ ...ask, ...b }, model(id)), (e) => e.status === 400 && re.test(e.message));
  bad({ start: null }, 'kling-25', /start frame/);
  bad({ end: 'b.png', resolution: '720p' }, 'kling-25', /end frame at 720p/);
  bad({ duration: 7, resolution: '1080p' }, 'kling-25', /7 s/);
  bad({ mode: 'refs', refs: [{ src: 'a' }] }, 'kling-25', /reference images/);
  bad({ mode: 'refs', refs: [] }, 'minimax-video-3_0-max', /at least one/);
  bad({ mode: 'refs', refs: Array(10).fill({ src: 'a' }) }, 'minimax-video-3_0-max', /up to 9/);
  bad({ prompt: ' ' }, 'minimax-video-3_0-max', /Describe/);
  bad({ prompt: 'x'.repeat(2501), resolution: '1080p' }, 'kling-25', /2500/);
  assert.throws(() => planVideo(ask, undefined), /Pick a video model/);
});
test('an unsupported aspect falls to the nearest one, and unknown moves are dropped', () => {
  const { args } = planVideo({ ...ask, aspect: '21:9', resolution: '1080p', move: 'orbitLeft' }, model('kling-25'));
  assert.equal(args.aspectRatio, '16:9');
  assert.equal(args.cameraMotion, undefined);
});
test('catalogue entries the app cannot drive are left out', () => {
  assert.equal(normalizeVideoModel({ slug: 'x', available: false }), null);
  assert.equal(normalizeVideoModel({ slug: 'x', references: [{ type: 'video', required: true }], supportsStartFrame: true }), null);
  assert.equal(normalizeVideoModel({ slug: 'x' }), null);
  assert.equal(normalizeVideoModel({ slug: 'x', supportsStartFrame: true, durations: ['5'] }).durations[0], 5);
});
test('the cut keeps every slot length and adds silence where there is no sound', () => {
  const { args, total } = cutArgs([{ kind: 'still', file: 'a.png', dur: 3 }, { kind: 'clip', file: 'b.mp4', in: 1, dur: 2 }], { width: 1280, height: 720, fps: 24, audio: true }, [false, true], 'o.mp4');
  assert.equal(total, 5);
  const f = args[args.indexOf('-filter_complex') + 1];
  assert.match(f, /anullsrc/); assert.match(f, /\[1:a\]/); assert.match(f, /concat=n=2:v=1:a=1/);
});
test('an audio track plays under the cut, mixed with the clips or alone', () => {
  const items = [{ kind: 'clip', file: 'a.mp4', in: 0, dur: 2 }], size = { width: 640, height: 360, fps: 24, music: { file: 'm.mp3', gain: 0.5 } };
  const f = (audio) => { const { args } = cutArgs(items, { ...size, audio }, [true], 'o.mp4'); return args[args.indexOf('-filter_complex') + 1]; };
  assert.match(f(true), /amix=inputs=2/); assert.match(f(true), /\[1:a\].*volume='?0\.5/);
  assert.doesNotMatch(f(false), /amix/); assert.match(f(false), /\[music\]alimiter.*\[a\]/);
});
test('only the public folders can be reached by address', () => {
  assert.ok(publicPath('/files/uploads/a.png'));
  for (const u of ['/files/settings.json', '/files/uploads/../settings.json', '/files/uploads/..%2fsettings.json', '/files/magnific-oauth.json']) {
    let p = null; try { p = publicPath(u); } catch { /* refused */ }
    assert.ok(!p || !/settings\.json|oauth/.test(p) || /uploads/.test(p), `${u} → ${p}`);
  }
});
