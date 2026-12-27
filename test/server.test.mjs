// The real server on a temporary data folder, with a stand-in ComfyUI. Costs nothing.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { freePort } from './port.mjs';

const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-test-'));
const PORT = await freePort(), B = `http://127.0.0.1:${PORT}`;
const FF = path.join(root, 'runtime', 'ffmpeg', 'ffmpeg.exe'), ffmpeg = fs.existsSync(FF);
/** What a finished film is made of, read with the ffmpeg that ships with the app. */
const about = (file) => {
  const t = spawnSync(FF, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr, d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t);
  return { duration: +d[1] * 3600 + +d[2] * 60 + +d[3], video: /Video:.* (\d+)x(\d+)/.exec(t)?.slice(1).map(Number), audio: /Audio:/.test(t) };
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let server, comfy, comfyUrl, clip = Buffer.from('not really a clip');
const seen = { uploads: 0, graph: null, interrupts: 0, deleted: [], hold: false };

before(async () => {
  if (ffmpeg) {
    const f = path.join(data, 'clip.mp4');
    execFileSync(FF, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=duration=2', '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', f]);
    clip = fs.readFileSync(f);
  }
  comfy = http.createServer((req, res) => {
    const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    const u = new URL(req.url, 'http://x');
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (u.pathname === '/system_stats') return json({ system: { comfyui_version: 'test' }, devices: [] });
      if (u.pathname === '/object_info') return json(Object.fromEntries(['LoadImage', 'CLIPTextEncode', 'SaveVideo'].map((k) => [k, { input: { required: {} } }])));
      if (u.pathname === '/upload/image') return json({ name: `up${++seen.uploads}.png`, subfolder: 'setterstage' });
      if (u.pathname === '/prompt') { seen.graph = JSON.parse(body).prompt; return json({ prompt_id: 'p1' }); }
      if (u.pathname === '/history/p1') return json(seen.hold ? {} : { p1: { status: { completed: true }, outputs: { 3: { gifs: [{ filename: 'out.mp4', type: 'output' }] } } } });
      if (u.pathname === '/queue' && req.method === 'POST') { seen.deleted.push(...JSON.parse(body).delete); return json({}); }
      if (u.pathname === '/queue') return json({ queue_running: [[0, 'someone-else']], queue_pending: [[1, 'p1']] });
      if (u.pathname === '/interrupt') { seen.interrupts++; return json({}); }
      if (u.pathname === '/view') return res.end(clip);
      res.statusCode = 404; res.end();
    });
  });
  await new Promise((r) => comfy.listen(0, '127.0.0.1', r));
  comfyUrl = `http://127.0.0.1:${comfy.address().port}`;
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, SETTERSTAGE_PORT: PORT, SETTERSTAGE_DATA: data, SETTERSTAGE_OPEN: '', SETTERSTAGE_TEST: '1' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(`${B}/api/settings`); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  await put('/api/settings', { comfyUrl });
  fs.mkdirSync(path.join(data, 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(data, 'workflows', 'wan.json'), JSON.stringify({
    1: { class_type: 'LoadImage', _meta: { title: 'sf_start' }, inputs: { image: 'x' } },
    2: { class_type: 'CLIPTextEncode', _meta: { title: 'sf_prompt' }, inputs: { text: '' } },
    3: { class_type: 'SaveVideo', inputs: {} },
  }));
});
after(async () => {
  server?.kill(); comfy?.close(); comfy?.closeAllConnections?.();
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(data, { recursive: true, force: true });
});

const send = (method) => async (p, body) => { const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const post = send('POST'), put = send('PUT');
const settle = async (id) => { for (let i = 0; i < 150; i++) { const j = await (await fetch(`${B}/api/jobs/${id}`)).json(); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 200)); } throw new Error('job never settled'); };
const raw = (headers, p) => new Promise((r) => http.get({ host: '127.0.0.1', port: PORT, path: p, headers }, (x) => { x.resume(); r(x.statusCode); }));
let still, video;

test('private files and outside pages are refused', async () => {
  assert.equal(await raw({}, '/files/settings.json'), 404);
  assert.equal(await raw({}, '/files/uploads/..%2fsettings.json'), 404);
  assert.equal(await raw({ host: 'evil.example' }, '/api/projects'), 403);
  assert.equal(await raw({ origin: 'http://evil.example' }, '/api/projects'), 403);
  assert.equal(await raw({}, '/api/nope'), 404);
});
test('images and clips upload with their own type', async () => {
  still = (await post('/api/upload', { dataUrl: `data:image/png;base64,${png.toString('base64')}`, name: 's' })).body.url;
  assert.match(still, /\.png$/);
  const r = await fetch(`${B}/api/upload-raw?name=c.mp4`, { method: 'POST', headers: { 'content-type': 'video/mp4' }, body: clip });
  assert.match((await r.json()).url, /\.mp4$/);
});
test('a stale project save is refused instead of overwriting newer work', async () => {
  const id = 'testproject1';
  const a = await put(`/api/projects/${id}`, { id, name: 'A', scenes: [], shots: [] });
  assert.equal(a.status, 200);
  const cur = await (await fetch(`${B}/api/projects/${id}`)).json();
  await new Promise((r) => setTimeout(r, 5)); // revisions are timestamps
  const mine = { ...cur, baseUpdatedAt: cur.updatedAt };
  assert.equal((await put(`/api/projects/${id}`, { ...mine, name: 'B' })).status, 200);
  assert.equal((await put(`/api/projects/${id}`, { ...mine, name: 'stale' })).status, 409);
});
test('without a Magnific sign-in, prices and clips are refused clearly', { skip: !fs.existsSync(path.join(root, 'server', 'magnificMcp.js')) && 'this copy has no Magnific' }, async () => {
  const b = { model: 'minimax-video-3_0-max', mode: 'frames', start: still, duration: 5, resolution: '768p', aspect: '16:9', prompt: 'x' };
  const q = await post('/api/video/quote', b);
  assert.equal(q.status, 409); assert.match(q.body.error, /not connected/);
  assert.equal((await post('/api/video/generate', { ...b, start: null })).status, 400);
});
test('a ComfyUI video workflow is listed, runs, and returns a clip', async () => {
  assert.deepEqual((await (await fetch(`${B}/api/video/models`)).json()).local, ['wan']);
  const { body } = await post('/api/video/generate', { model: 'custom:wan', mode: 'frames', start: still, prompt: 'she looks up', duration: 5, projectId: 'testproject1', shotId: 's1' });
  const j = await settle(body.jobId);
  assert.equal(j.status, 'done', j.error);
  assert.equal(j.outputs[0].kind, 'video'); assert.match(j.outputs[0].url, /\.mp4$/);
  assert.equal(seen.graph[1].inputs.image, 'setterstage/up1.png');
  assert.equal(seen.graph[2].inputs.text, 'she looks up');
  video = j.outputs[0].url;
});
test('cancel drops only our own prompt and leaves other ComfyUI work running', async () => {
  seen.hold = true;
  const { body } = await post('/api/video/generate', { model: 'custom:wan', mode: 'frames', start: still, prompt: 'x', duration: 5, projectId: 'testproject1', shotId: 's1' });
  await new Promise((r) => setTimeout(r, 1200));
  await post(`/api/jobs/${body.jobId}/cancel`, {});
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(seen.deleted, ['p1']); assert.equal(seen.interrupts, 0);
  seen.hold = false;
  await new Promise((r) => setTimeout(r, 1500));
  const j = await (await fetch(`${B}/api/jobs/${body.jobId}`)).json();
  assert.notEqual(j.status, 'done'); assert.equal(j.outputs.length, 0);
});
test('the cut exports at the right size, length and sound', { skip: !ffmpeg && 'the bundled ffmpeg is not here' }, async () => {
  const { body } = await post('/api/cut/render', { projectId: 'testproject1', name: 'My cut', width: 640, height: 360, fps: 24, audio: true, items: [{ url: still, kind: 'still', in: 0, dur: 1 }, { url: video, kind: 'clip', in: 0.5, dur: 1 }] });
  const j = await settle(body.jobId);
  assert.equal(j.status, 'done', j.error);
  const f = path.join(data, j.outputs[0].url.replace('/files/', ''));
  const o = about(f);
  assert.ok(Math.abs(o.duration - 2) < 0.15, o.duration);
  assert.deepEqual(o.video, [640, 360]); assert.ok(o.audio);
});
test('music is mixed into the export, and past exports are listed', { skip: !ffmpeg && 'the bundled ffmpeg is not here' }, async () => {
  const wav = path.join(data, 'm.wav');
  execFileSync(FF, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=5', wav]);
  const up = await (await fetch(`${B}/api/upload-raw?name=m.wav`, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: fs.readFileSync(wav) })).json();
  assert.match(up.url, /\.wav$/);
  const { body } = await post('/api/cut/render', { projectId: 'testproject1', name: 'Scored', width: 320, height: 180, fps: 24, audio: false, music: { url: up.url, gain: 0.5 }, voice: [{ url: up.url, at: 0.5, duration: 5 }], level: true, items: [{ url: still, kind: 'still', in: 0, dur: 1.5 }] });
  const j = await settle(body.jobId);
  assert.equal(j.status, 'done', j.error);
  const o = about(path.join(data, j.outputs[0].url.replace('/files/', '')));
  assert.ok(o.audio); assert.ok(Math.abs(o.duration - 1.5) < 0.15, o.duration);
  const list = await (await fetch(`${B}/api/cut/list?project=testproject1`)).json();
  assert.ok(list.some((x) => x.url === j.outputs[0].url));
});
test('a deleted project goes to the trash and comes back whole', async () => {
  const get = async (p) => (await fetch(B + p)).json(), names = async () => (await get('/api/projects')).map((p) => p.name);
  await put('/api/projects/trashme', { id: 'trashme', name: 'Trash me', scenes: [], shots: [{ id: 's', name: 'S' }] });
  const copy = (await post('/api/projects/trashme/duplicate', {})).body;
  assert.equal(copy.name, 'Trash me copy');
  assert.equal((await post('/api/projects/trashme/trash', {})).status, 200);
  assert.ok(!(await names()).includes('Trash me'));
  assert.equal((await put('/api/projects/trashme', { id: 'trashme', name: 'Zombie', shots: [] })).status, 409);
  assert.equal((await get('/api/trash'))[0].name, 'Trash me');
  assert.equal((await post('/api/trash/trashme/restore', {})).status, 200);
  assert.equal((await get('/api/projects/trashme')).shots.length, 1);
});
test('small pictures: the original first, then the kept copy, and nothing outside the public folders', async () => {
  const u = `${B}/api/thumb?u=${encodeURIComponent(still)}`;
  const first = await fetch(u, { redirect: 'manual' });
  assert.equal(first.status, 302); assert.equal(first.headers.get('location'), still);
  assert.equal((await fetch(u, { method: 'POST', headers: { 'content-type': 'image/webp' }, body: 'not a picture' })).status, 400);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
  assert.equal((await fetch(u, { method: 'POST', headers: { 'content-type': 'image/webp' }, body: webp })).status, 200);
  const kept = await fetch(u);
  assert.equal(kept.headers.get('content-type'), 'image/webp');
  assert.notEqual((await fetch(`${B}/api/thumb?u=${encodeURIComponent('/files/settings.json')}`, { redirect: 'manual' })).status, 302);
});
test('quit is refused unless SetterStage.bat started the server', async () => {
  assert.equal((await post('/api/quit', {})).status, 403);
});
test('with two windows open, Claude always drives the one used last', async () => {
  const stop = new AbortController(), got = [];
  const win = async (w) => { while (!stop.signal.aborted) { try {
    const cmd = await (await fetch(`${B}/api/bridge/next?w=${w}`, { signal: stop.signal })).json();
    if (!cmd.id) continue;
    got.push(w); await post('/api/bridge/ack', { id: cmd.id }); await post('/api/bridge/result', { id: cmd.id, ok: true, data: { w } });
  } catch { /* stopped */ } } };
  const pause = () => new Promise((r) => setTimeout(r, 60));
  win('one'); await pause(); win('two'); await pause();
  const ask = async () => (await post('/api/bridge/call', { type: 'x' })).body.w;
  assert.deepEqual([await ask(), await ask(), await ask()], ['two', 'two', 'two']);
  await post('/api/bridge/focus', { w: 'one' });
  assert.deepEqual([await ask(), await ask()], ['one', 'one']);
  stop.abort();
});
test('a window that is busy is not called closed, and a closed one is', async () => {
  const stop = new AbortController(), poll = (signal) => fetch(`${B}/api/bridge/next?w=busy`, { signal });
  poll(stop.signal).catch(() => {}); await new Promise((r) => setTimeout(r, 200)); stop.abort(); await new Promise((r) => setTimeout(r, 200));
  const closed = await post('/api/bridge/call', { type: 'x' });
  assert.equal(closed.status, 409); assert.match(closed.body.error, /not open/);
  const next = poll(); // the window is back, takes a film and goes quiet over it
  post('/api/bridge/call', { type: 'film' }).catch(() => {});
  const cmd = await (await next).json(); await post('/api/bridge/ack', { id: cmd.id });
  const busy = await post('/api/bridge/call', { type: 'x' });
  assert.equal(busy.status, 503); assert.match(busy.body.error, /has not answered for \d+ seconds/);
  await post('/api/bridge/result', { id: cmd.id, ok: true, data: {} });
});
