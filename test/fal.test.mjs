// The fal.ai engine against a stand-in on this computer. No internet, no real key, no cost.
// Runs without Magnific, the way the copy for sale does.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { freePort } from './port.mjs';

const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-fal-'));
const PORT = await freePort(), B = `http://127.0.0.1:${PORT}`, KEY = 'test-id:test-secret';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let server, fal, F;
const seen = { submits: [], uploads: 0, estimates: [], cancels: [], life: [], hold: false, broke: false };

const boot = async () => {
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, SETTERSTAGE_PORT: PORT, SETTERSTAGE_DATA: data, SETTERSTAGE_OPEN: '', SETTERSTAGE_FAL_TEST: F, SETTERSTAGE_NO_MAGNIFIC: '1' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await fetch(`${B}/api/settings`); return; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  throw new Error('server did not start');
};
before(async () => {
  fal = http.createServer((req, res) => {
    const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      const [, host, ...rest] = new URL(req.url, 'http://x').pathname.split('/');
      const p = rest.join('/'), body = Buffer.concat(chunks);
      if (host === 'file') { res.writeHead(200, { 'content-type': p.endsWith('mp4') ? 'video/mp4' : 'image/png' }); return res.end(p); }
      if (host === 'put') { seen.uploads++; return json({}); }
      if (req.headers.authorization !== `Key ${KEY}`) return json({ error: { type: 'authorization_error', message: 'Invalid API key' } }, 401);
      if (p.endsWith('pricing/estimate')) { const it = JSON.parse(body).items[0]; seen.estimates.push(it); return json({ cost_total: '0.4200', status: 'complete', confidence: 'exact' }); }
      if (p.startsWith('storage/upload/initiate')) { seen.life.push(req.headers['x-fal-object-lifecycle-preference'] || req.headers['x-fal-object-lifecycle']); return json({ upload_url: 'https://put/x', file_url: `https://cdn/${seen.life.length}.png` }); }
      const m = /^(.*)\/requests\/([^/]+)(?:\/(\w+))?$/.exec(p);
      if (req.method === 'PUT' && m) { seen.cancels.push(m[2]); return json({ status: 'CANCELLATION_REQUESTED' }, 202); }
      if (m?.[3] === 'status') return json(seen.hold ? { status: 'IN_QUEUE', queue_position: 2, request_id: m[2] } : { status: 'COMPLETED', request_id: m[2] });
      if (m) return json(/video/.test(m[1]) || m[2].startsWith('v') ? { video: { url: `${F}/file/clip.mp4` } } : { images: [{ url: `${F}/file/${m[2]}.png` }] });
      if (req.method === 'POST') {
        if (seen.broke) return json({ detail: 'User is locked. Reason: Exhausted balance.' }, 403);
        const input = JSON.parse(body); const id = `${/video/.test(p) ? 'v' : 'i'}${seen.submits.length + 1}`;
        seen.submits.push({ endpoint: p, input }); return json({ request_id: id, status: 'IN_QUEUE' });
      }
      json({ detail: `unexpected ${req.method} ${p}` }, 404);
    });
  });
  await new Promise((r) => fal.listen(0, '127.0.0.1', r));
  F = `http://127.0.0.1:${fal.address().port}`;
  await boot();
});
after(async () => {
  server?.kill(); fal?.close(); fal?.closeAllConnections?.();
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(data, { recursive: true, force: true });
});

const post = async (p, body) => { const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); return { status: r.status, body: await r.json() }; };
const get = async (p) => (await fetch(B + p)).json();
const settle = async (id) => { for (let i = 0; i < 100; i++) { const j = await get(`/api/jobs/${id}`); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 100)); } throw new Error('job never settled'); };
const clip = { projectId: 'p', shotId: 's', model: 'fal:seedance-2.6', mode: 'frames', prompt: 'She looks up', duration: 6, resolution: '1080p', aspect: '16:9', move: 'static', sound: false, start: png, end: png, refs: [] };

test('without a key nothing is sent and the message says what to do', async () => {
  const p = await get('/api/pipelines');
  assert.equal(p.falStatus.connected, false);
  assert.equal(p.magnificStatus, null);
  assert.deepEqual(p.magnific, []);
  assert.ok(p.fal.length && p.fal.every((m) => !m.ready));
  const q = await post('/api/video/quote', clip);
  assert.equal(q.status, 409); assert.match(q.body.error, /key in Settings/);
  assert.equal((await fetch(`${B}/api/magnific/status`)).status, 404);
});
test('a wrong key is refused and not kept', async () => {
  assert.equal((await post('/api/fal/connect', { key: 'hello' })).status, 400);
  const r = await post('/api/fal/connect', { key: 'bad:key' });
  assert.equal(r.status, 409); assert.match(r.body.error, /did not accept this key/);
  assert.equal((await get('/api/fal/status')).connected, false);
});
test('a good key is kept, but never in readable form and never sent to the page', async () => {
  const r = await post('/api/fal/connect', { key: ` ${KEY} ` });
  assert.equal(r.body.connected, true);
  assert.equal(r.body.saved, process.platform === 'win32');
  for (const f of fs.readdirSync(data).filter((x) => x.endsWith('.json'))) assert.ok(!fs.readFileSync(path.join(data, f), 'utf8').includes('test-secret'), f);
  for (const p of ['/api/settings', '/api/fal/status', '/api/pipelines', '/api/video/models']) assert.ok(!JSON.stringify(await get(p)).includes('test-secret'), p);
  assert.equal((await fetch(`${B}/files/fal-key.json`)).status, 404);
});
test('the price is asked for without sending the user’s pictures', async () => {
  const before = seen.uploads;
  const q = await post('/api/video/quote', clip);
  assert.deepEqual(q.body, { usd: 0.42, approximate: false });
  assert.equal(seen.uploads, before);
  assert.ok(!JSON.stringify(seen.estimates.at(-1)).includes('base64'));
  assert.equal(seen.estimates.at(-1).endpoint_id, 'bytedance/seedance-2.6/image-to-video');
});
test('start and end frames become a saved clip', async () => {
  const j = await settle((await post('/api/video/generate', clip)).body.jobId);
  assert.equal(j.status, 'done', j.error);
  assert.match(j.outputs[0].url, /\.mp4$/); assert.equal(j.outputs[0].kind, 'video');
  const { endpoint, input } = seen.submits.at(-1);
  assert.equal(endpoint, 'bytedance/seedance-2.6/image-to-video');
  assert.equal(input.duration, '6'); assert.equal(input.generate_audio, false); assert.ok(input.image_url && input.end_image_url);
  assert.match(String(seen.life.at(-1)), /86400/); // uploads are asked to expire after a day
});
test('references become a clip and the prompt names them the way the model reads', async () => {
  const refs = [{ src: png, label: 'a' }, { src: png, label: 'b' }];
  const j = await settle((await post('/api/video/generate', { ...clip, mode: 'refs', start: null, end: null, refs, prompt: 'Image 1 is Ana. She walks to Image 2.' })).body.jobId);
  assert.equal(j.status, 'done', j.error);
  assert.equal(seen.submits.at(-1).endpoint, 'bytedance/seedance-2.6/reference-to-video');
  assert.equal(seen.submits.at(-1).input.prompt, '@Image1 is Ana. She walks to @Image2.');
  assert.equal(seen.submits.at(-1).input.image_urls.length, 2);
  await settle((await post('/api/video/generate', { ...clip, model: 'fal:h3-max', resolution: '768P', mode: 'refs', start: null, end: null, refs })).body.jobId);
  assert.equal(seen.submits.at(-1).input.reference_image_urls.length, 2);
});
test('what a model cannot do is refused before anything is sent', async () => {
  const n = seen.submits.length;
  assert.equal((await post('/api/video/generate', { ...clip, model: 'fal:kling-4-flash', resolution: '720p' })).status, 400);
  assert.equal((await post('/api/video/generate', { ...clip, model: 'fal:kling-4', mode: 'refs', refs: [{ src: png }] })).status, 400);
  assert.equal(seen.submits.length, n);
});
test('frames and character takes come from the image models', async () => {
  const g = await settle((await post('/api/generate', { projectId: 'p', shotId: 's', backend: 'fal', pipeline: 'fal:nano-banana-2.1', prompt: 'x', width: 1600, height: 900, resolution: '2k', images: { guide: png }, refs: [{ src: png, label: 'Ana' }] })).body.jobId);
  assert.equal(g.status, 'done', g.error);
  assert.deepEqual([seen.submits.at(-1).input.aspect_ratio, seen.submits.at(-1).input.resolution, seen.submits.at(-1).input.image_urls.length], ['16:9', '2K', 2]);
  const c = await settle((await post('/api/charpass/candidate', { projectId: 'p', shotId: 's', actorId: 'a', backend: 'fal', model: 'fal:flux-3.1', crop: png, ref: png, prompt: 'x', count: 3, width: 800, height: 800 })).body.jobId);
  assert.equal(c.outputs.length, 3, c.error);
});
test('an empty balance is explained', async () => {
  seen.broke = true;
  const j = await settle((await post('/api/video/generate', clip)).body.jobId);
  seen.broke = false;
  assert.equal(j.status, 'error'); assert.match(j.error, /balance is used up/);
});
test('cancel reaches fal', async () => {
  seen.hold = true;
  const { jobId } = (await post('/api/video/generate', clip)).body;
  for (let i = 0; i < 50 && !/line/.test((await get(`/api/jobs/${jobId}`)).progress); i++) await new Promise((r) => setTimeout(r, 60));
  await post(`/api/jobs/${jobId}/cancel`);
  assert.equal((await get(`/api/jobs/${jobId}`)).error, 'Cancelled');
  assert.equal(seen.cancels.length, 1);
});
test('a clip that was running is collected after a restart, with the key still there', { skip: process.platform !== 'win32' }, async () => {
  const { jobId } = (await post('/api/video/generate', clip)).body;
  const n = () => seen.submits.length;
  for (let i = 0; i < 50 && !/line/.test((await get(`/api/jobs/${jobId}`)).progress); i++) await new Promise((r) => setTimeout(r, 60));
  await new Promise((r) => setTimeout(r, 400));
  const sent = n();
  server.kill(); await new Promise((r) => setTimeout(r, 300));
  seen.hold = false;
  await boot();
  const j = await settle(jobId);
  assert.equal(j.status, 'done', j.error);
  assert.equal(n(), sent); // not paid for twice
  assert.equal((await get('/api/fal/status')).connected, true);
});
test('removing the key deletes it', async () => {
  await post('/api/fal/disconnect');
  assert.equal((await get('/api/fal/status')).connected, false);
  assert.ok(!fs.existsSync(path.join(data, 'fal-key.json')));
});
