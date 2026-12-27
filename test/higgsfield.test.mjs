// The Higgsfield engine against a stand-in on this computer. No internet, no real key, no cost.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { freePort } from './port.mjs';

const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'setterstage-hf-'));
const PORT = await freePort(), B = `http://127.0.0.1:${PORT}`, KEY = 'test-id:test-secret';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let server, hf, F;
const seen = { submits: [], estimates: [], uploads: [], cancels: [], status: 'completed', poor: false };

before(async () => {
  hf = http.createServer((req, res) => {
    const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      const [, host, ...rest] = new URL(req.url, 'http://x').pathname.split('/'), p = rest.join('/'), raw = Buffer.concat(chunks);
      if (host === 'file') { res.writeHead(200, { 'content-type': p.endsWith('mp4') ? 'video/mp4' : 'image/png' }); return res.end(p); }
      if (host === 'store') { seen.uploads.push({ auth: req.headers.authorization, type: req.headers['content-type'] }); return json({}); }
      if (req.headers.authorization !== `Key ${KEY}`) return json({ detail: 'bad key' }, 401);
      const body = raw.length ? JSON.parse(raw) : null;
      if (p.startsWith('estimate/')) { seen.estimates.push({ endpoint: p.slice(9), body }); return json({ usd: '0.094' }); }
      if (p === 'files/generate-upload-url') return json({ public_url: `https://cdn/${seen.uploads.length}.png`, upload_url: 'https://store/x', upload_headers: { 'content-type': body.content_type } });
      const m = /^requests\/([^/]+)\/(status|cancel)$/.exec(p);
      if (m?.[2] === 'cancel') { seen.cancels.push(m[1]); return json({}); }
      if (m) return json(seen.status !== 'completed' ? { status: seen.status, error: 'too dark' } : m[1][0] === 'v' ? { status: 'completed', video: { url: `${F}/file/clip.mp4` } } : { status: 'completed', images: [{ url: `${F}/file/a.png` }] });
      if (seen.poor) return json({ detail: 'Not enough credits' }, 403);
      const id = `${/video/.test(p) ? 'v' : 'i'}${seen.submits.length + 1}`;
      seen.submits.push({ endpoint: p, body, once: req.headers['idempotency-key'] }); json({ request_id: id, status: 'queued' });
    });
  });
  await new Promise((r) => hf.listen(0, '127.0.0.1', r));
  F = `http://127.0.0.1:${hf.address().port}`;
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, SETTERSTAGE_PORT: PORT, SETTERSTAGE_DATA: data, SETTERSTAGE_OPEN: '', SETTERSTAGE_HF_TEST: F, SETTERSTAGE_NO_MAGNIFIC: '1' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await fetch(`${B}/api/settings`); return; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  throw new Error('server did not start');
});
after(async () => { server?.kill(); hf?.close(); hf?.closeAllConnections?.(); await new Promise((r) => setTimeout(r, 300)); fs.rmSync(data, { recursive: true, force: true }); });

const post = async (p, body) => { const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); return { status: r.status, body: await r.json() }; };
const get = async (p) => (await fetch(B + p)).json();
const settle = async (id) => { for (let i = 0; i < 100; i++) { const j = await get(`/api/jobs/${id}`); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 100)); } throw new Error('job never settled'); };
const clip = { projectId: 'p', shotId: 's', model: 'higgsfield:happy-wan', mode: 'frames', prompt: 'She looks up', duration: 6, resolution: '720p', aspect: '16:9', move: 'static', sound: false, start: png, end: png, refs: [] };
const frame = { projectId: 'p', shotId: 's', backend: 'higgsfield', pipeline: 'higgsfield:muse-image-2.0', prompt: 'A room', resolution: '1k', width: 1536, height: 864, images: { guide: png }, refs: [{ src: png, label: 'Asha' }] };

test('without a key nothing is sent', async () => {
  const q = await post('/api/video/quote', clip);
  assert.equal(q.status, 409); assert.match(q.body.error, /Higgsfield key in Settings/);
  assert.equal(seen.estimates.length + seen.submits.length, 0);
});
test('a wrong key is refused and not kept', async () => {
  assert.equal((await post('/api/higgsfield/connect', { key: 'nonsense' })).status, 400);
  assert.equal((await post('/api/higgsfield/connect', { key: 'wrong:key' })).status, 409);
  assert.equal((await get('/api/higgsfield/status')).connected, false);
});
test('the key is kept but never shown or written in the clear', async () => {
  const r = await post('/api/higgsfield/connect', { key: KEY });
  assert.equal(r.status, 200); assert.ok(!JSON.stringify(r.body).includes('test-secret'));
  const files = fs.readdirSync(data, { recursive: true }).filter((f) => fs.statSync(path.join(data, f)).isFile());
  for (const f of files) assert.ok(!fs.readFileSync(path.join(data, f)).includes('test-secret'), f);
  const p = await get('/api/pipelines');
  assert.equal(p.higgsfieldStatus.connected, true); assert.ok(p.higgsfield.every((m) => m.ready)); assert.equal(p.falStatus.connected, false);
});
test('a price sends no picture of the user', async () => {
  const n = seen.uploads.length, q = await post('/api/video/quote', clip);
  assert.equal(q.body.usd, 0.094); assert.equal(seen.uploads.length, n);
  assert.match(seen.estimates.at(-1).body.image_url, /example\.com/);
});
test('start and end frames make a clip, sent once', async () => {
  const r = await post('/api/video/generate', clip);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const j = await settle(r.body.jobId);
  assert.equal(j.status, 'done', j.error); assert.match(j.outputs[0].url, /\.mp4$/);
  const s = seen.submits.at(-1);
  assert.equal(s.endpoint, 'alibaba/happy-wan/image-to-video'); assert.ok(s.once);
  assert.ok(s.body.image_url.startsWith('https://cdn/') && s.body.end_image_url); assert.equal(s.body.duration, 6);
  assert.ok(seen.uploads.length && seen.uploads.every((u) => !u.auth), 'the key must not go to the storage address');
});
test('a frame sends the guide first, then the references', async () => {
  const r = await post('/api/generate', frame);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await settle(r.body.jobId)).status, 'done');
  const s = seen.submits.at(-1);
  assert.equal(s.endpoint, 'meta/muse-image-2.0/edit'); assert.equal(s.body.image_urls.length, 2); assert.equal(s.body.aspect_ratio, '16:9');
});
test('a stopped or failed request says it was not charged, and low balance says what to do', async () => {
  seen.status = 'nsfw';
  assert.match((await settle((await post('/api/video/generate', clip)).body.jobId)).error, /content check.*not charged/);
  seen.status = 'failed';
  assert.match((await settle((await post('/api/video/generate', clip)).body.jobId)).error, /too dark.*not charged/);
  seen.status = 'completed'; seen.poor = true;
  const r = await post('/api/video/generate', clip), j = r.body.jobId ? await settle(r.body.jobId) : r.body;
  assert.match(j.error, /balance is too low/); seen.poor = false;
});
