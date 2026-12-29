import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DATA_DIR, DIST_DIR, uid, readJson, writeJson, parseDataUrl, saveBuffer, loadImageRef,
  getSettings, publicSettings, saveSettings, PUBLIC_DIRS, extFor, publicPath,
} from './storage.js';
import { FALLBACK_VIDEO_MODELS, normalizeVideoModel, planVideo } from './videoModels.js';
import { renderCut, encodeFrames, ffmpegPath, samplesOf } from './cut.js';
import { soundInfo, soundJob } from './sound.js';
import * as comfy from './comfy.js';
import * as comfyProc from './comfyProcess.js';
import * as fal from './fal.js';
import * as higgsfield from './higgsfield.js';
import * as blender from './blender.js';
import { TEMPLATES, bindCustom, buildRegionCandidate } from './templates.js';
import { newJob, getJob, runningJobs, addOutput, setResume, finish, fail } from './jobs.js';
import { SCENE_DOC } from './sceneDoc.js';

// Not PORT: dev tools often set PORT for the web server, and the Vite proxy expects 3001.
const PORT = Number(process.env.SETTERSTAGE_PORT || 3001);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Magnific is for this studio's own account: its terms do not allow it inside an app given to
// others, so tools/make_release.mjs leaves the file out and everything below works without it.
const HAS_MAGNIFIC = !process.env.SETTERSTAGE_NO_MAGNIFIC && fs.existsSync(path.join(ROOT, 'server', 'magnificMcp.js'));
const mag = HAS_MAGNIFIC ? await import('./magnificMcp.js') : null;
mag?.setRedirect(`http://127.0.0.1:${PORT}/api/magnific/callback`);

// Cloud engines that run on the user's own key. Each file gives the same functions; add one here to add an engine.
const KEYED = { fal, higgsfield };
const engineOf = (modelId) => KEYED[String(modelId).split(':')[0]];

const app = express();
// Only this computer's own pages may talk to the server: blocks other websites from reaching it
// through the browser (including DNS tricks that point their name at 127.0.0.1).
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
app.use((req, res, next) => {
  const origin = req.headers.origin;
  let okOrigin = true;
  if (origin) { try { okOrigin = LOCAL.test(new URL(origin).host); } catch { okOrigin = false; } }
  if (!LOCAL.test(req.headers.host || '') || !okOrigin) return res.status(403).json({ error: 'Setter Stage only answers pages opened on this computer.' });
  next();
});
app.use(express.json({ limit: '500mb' }));
// Images and clips only. The rest of the data folder holds the sign-in, settings and job files.
for (const d of PUBLIC_DIRS) app.use(`/files/${d}`, express.static(path.join(DATA_DIR, d), { maxAge: '1h' }));
app.use('/files', (req, res) => res.status(404).json({ error: 'Not found' }));

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  console.error(`[${req.method} ${req.path}]`, e.message);
  if (!res.headersSent) res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.message });
});

// ====================================================================== settings, library, projects
app.get('/api/settings', (req, res) => res.json({ ...publicSettings(), comfyDetected: comfyProc.detect(getSettings().comfyPath)?.dir || null }));
app.put('/api/settings', (req, res) => { saveSettings(req.body || {}); res.json({ ...publicSettings(), comfyDetected: comfyProc.detect(getSettings().comfyPath)?.dir || null }); });

app.post('/api/upload', wrap(async (req, res) => {
  const { dataUrl, name } = req.body;
  const { buf, ext } = parseDataUrl(dataUrl);
  const { url } = saveBuffer('uploads', buf, ext, `${(name || 'img').replace(/\.[^.]+$/, '').slice(0, 30)}_${uid()}`);
  res.json({ url });
}));

// Raw file upload (video clips are too big for data URLs)
app.post('/api/upload-raw', express.raw({ type: () => true, limit: '1gb' }), wrap(async (req, res) => {
  const ext = extFor(req.headers['content-type']);
  if (!ext) throw Object.assign(new Error('Use an MP4, MOV or WebM video, a PNG, JPG or WebP image, or an MP3, WAV or M4A sound.'), { status: 400 });
  const base = String(req.query.name || 'clip').replace(/\.[^.]+$/, '').slice(0, 30);
  res.json({ url: saveBuffer('uploads', req.body, ext, `${base}_${uid()}`).url });
}));

// Small copies of pictures for lists. The page makes one the first time it shows a picture; until
// then it gets the picture itself.
const thumbFile = (u) => {
  const full = publicPath(u);
  return { full, file: path.join(DATA_DIR, 'thumbs', `${crypto.createHash('sha1').update(full.slice(DATA_DIR.length)).digest('hex')}.webp`) };
};
app.get('/api/thumb', wrap(async (req, res) => {
  const { full, file } = thumbFile(req.query.u);
  if (fs.existsSync(file)) return res.set('cache-control', 'private, max-age=604800').type('webp').send(fs.readFileSync(file));
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Not found' });
  res.set('cache-control', 'no-store').redirect(302, String(req.query.u));
}));
app.post('/api/thumb', express.raw({ type: 'image/webp', limit: '2mb' }), wrap(async (req, res) => {
  const { full, file } = thumbFile(req.query.u);
  if (!Buffer.isBuffer(req.body) || req.body.subarray(8, 12).toString() !== 'WEBP' || !fs.existsSync(full)) return res.status(400).json({ error: 'Not a WebP picture' });
  fs.writeFileSync(file, req.body);
  res.json({ ok: true });
}));

/** Open a folder in Windows Explorer. Only the data folder and a project's own renders can be asked for. */
app.post('/api/show-folder', wrap(async (req, res) => {
  const id = String(req.body?.project || '').replace(/\W/g, '');
  const dir = id ? path.join(DATA_DIR, 'outputs', id) : DATA_DIR;
  if (id && !fs.existsSync(dir)) throw Object.assign(new Error('This project has no renders on disk yet.'), { status: 404 });
  if (process.platform === 'win32' && !process.env.SETTERSTAGE_TEST) execFile('explorer.exe', [dir], () => {}); // Explorer reports 1 even when it worked
  res.json({ dir });
}));

app.get('/api/library', (req, res) => {
  const lib = readJson('library.json', { characters: [], props: [], environments: [], poses: [] });
  if (!lib.updatedAt) lib.updatedAt = 1; // older files have no revision yet
  res.json(lib);
});
app.put('/api/library', (req, res) => {
  const { baseUpdatedAt, ...body } = req.body || {};
  // A window opened before someone else changed the library would undo their changes; refuse it.
  const cur = readJson('library.json', null);
  if (cur && (cur.updatedAt || 1) !== baseUpdatedAt) {
    return res.status(409).json({ error: 'The library was changed in another Setter Stage window.' });
  }
  const updatedAt = Date.now();
  writeJson('library.json', { ...body, updatedAt });
  res.json({ ok: true, updatedAt });
});

app.get('/api/projects', (req, res) => {
  const dir = path.join(DATA_DIR, 'projects');
  const list = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    const p = readJson(`projects/${f}`, {});
    return { id: p.id, name: p.name, updatedAt: p.updatedAt, shots: p.shots?.length || 0 };
  }).filter((p) => p.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  res.json(list);
});
app.get('/api/projects/:id', (req, res) => {
  const p = readJson(`projects/${req.params.id.replace(/\W/g, '')}.json`, null);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json(p);
});
app.put('/api/projects/:id', (req, res) => {
  const id = req.params.id.replace(/\W/g, '');
  const { baseUpdatedAt, ...body } = req.body;
  // Two windows editing the same project would silently overwrite each other; refuse the stale one.
  if (fs.existsSync(path.join(DATA_DIR, 'trash', `${id}.json`))) return res.status(409).json({ error: 'This project was moved to the trash in another Setter Stage window.' });
  const cur = readJson(`projects/${id}.json`, null);
  if (cur && baseUpdatedAt && cur.updatedAt && cur.updatedAt !== baseUpdatedAt) {
    return res.status(409).json({ error: 'This project was changed in another Setter Stage window.' });
  }
  const updatedAt = Date.now();
  writeJson(`projects/${id}.json`, { ...body, id, updatedAt });
  res.json({ ok: true, updatedAt });
});

app.post('/api/projects/:id/duplicate', wrap(async (req, res) => {
  const p = readJson(`projects/${req.params.id.replace(/\W/g, '')}.json`, null);
  if (!p) return res.status(404).json({ error: 'Not found' });
  const copy = { ...p, id: uid(), name: `${p.name} copy`, createdAt: Date.now(), updatedAt: Date.now() };
  writeJson(`projects/${copy.id}.json`, copy);
  res.json({ id: copy.id, name: copy.name });
}));
// Deleting a project moves its file aside. Nothing is erased, so it can always be put back.
app.post('/api/projects/:id/trash', wrap(async (req, res) => {
  const f = `${req.params.id.replace(/\W/g, '')}.json`;
  if (!fs.existsSync(path.join(DATA_DIR, 'projects', f))) return res.status(404).json({ error: 'Not found' });
  fs.renameSync(path.join(DATA_DIR, 'projects', f), path.join(DATA_DIR, 'trash', f));
  res.json({ ok: true });
}));
app.get('/api/trash', (req, res) => res.json(fs.readdirSync(path.join(DATA_DIR, 'trash')).filter((f) => f.endsWith('.json')).map((f) => {
  const p = readJson(`trash/${f}`, {});
  return { id: p.id, name: p.name, shots: p.shots?.length || 0 };
}).filter((p) => p.id)));
app.post('/api/trash/:id/restore', wrap(async (req, res) => {
  const f = `${req.params.id.replace(/\W/g, '')}.json`;
  if (!fs.existsSync(path.join(DATA_DIR, 'trash', f))) return res.status(404).json({ error: 'Not found' });
  if (fs.existsSync(path.join(DATA_DIR, 'projects', f))) return res.status(409).json({ error: 'A project with this identity is already there.' });
  fs.renameSync(path.join(DATA_DIR, 'trash', f), path.join(DATA_DIR, 'projects', f));
  res.json({ ok: true });
}));

app.get('/api/workflows', (req, res) => {
  res.json(fs.readdirSync(path.join(DATA_DIR, 'workflows')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')));
});
app.post('/api/workflows', wrap(async (req, res) => {
  const name = String(req.body.name || 'workflow').replace(/\.json$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 60);
  const wf = typeof req.body.json === 'string' ? JSON.parse(req.body.json) : req.body.json;
  if (Array.isArray(wf?.nodes)) throw new Error('That is a UI-format workflow. In ComfyUI use Workflow → Export (API).');
  writeJson(`workflows/${name}.json`, wf);
  res.json({ name });
}));

// ====================================================================== ComfyUI (local GPU)
/** Current ComfyUI address, auto-detecting the desktop app (8000) or a background instance (8188). */
async function comfyStatus() {
  let s = getSettings();
  let st = await comfy.status(s.comfyUrl);
  if (!st.ok) {
    for (const alt of ['http://127.0.0.1:8188', 'http://127.0.0.1:8000']) {
      if (alt === s.comfyUrl) continue;
      const a = await comfy.status(alt);
      if (a.ok) { saveSettings({ comfyUrl: alt }); s = getSettings(); st = a; break; }
    }
  }
  return { ...st, url: s.comfyUrl, managed: !!comfyProc.managed(), canStart: !!comfyProc.detect(s.comfyPath) };
}
async function comfyReady() {
  const st = await comfyStatus();
  if (!st.ok) throw new Error('ComfyUI is not running. Start it with the button in the panel, wait until it is ready, then try again.');
  return { base: st.url, oi: await comfy.objectInfo(st.url) };
}

app.post('/api/comfy/start', wrap(async (req, res) => {
  const st = await comfyStatus();
  if (st.ok) return res.json({ already: true });
  const r = comfyProc.start(getSettings().comfyPath, 8188);
  saveSettings({ comfyUrl: 'http://127.0.0.1:8188' });
  res.json(r);
}));
app.post('/api/comfy/stop', wrap(async (req, res) => { await comfyProc.stop(); res.json({ ok: true }); }));
app.post('/api/comfy/free', wrap(async (req, res) => {
  const st = await comfyStatus();
  if (!st.ok) throw new Error('ComfyUI is not running');
  await fetch(`${st.url}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) });
  res.json({ ok: true });
}));

// ====================================================================== cloud engines on the user's own key
for (const [k, eng] of Object.entries(KEYED)) {
  app.get(`/api/${k}/status`, wrap(async (req, res) => res.json(await eng.status())));
  app.post(`/api/${k}/connect`, wrap(async (req, res) => res.json(await eng.connect(req.body?.key))));
  app.post(`/api/${k}/disconnect`, (req, res) => { eng.disconnect(); res.json({ connected: false }); });
}

/** Submit, wait, download. `count` repeats the request for models that return one image. */
async function keyedGenerate(eng, job, [endpoint, input], extra, count = 1) {
  if (job.status !== 'running') return;
  job.progress = `Sending to ${eng.name}…`;
  const ids = [];
  for (let i = 0; i < count && job.status === 'running'; i++) {
    ids.push(await eng.submit(endpoint, input));
    if (job.status === 'running') setResume(job, { kind: eng.id, endpoint, ids: [...ids], extra });
  }
  if (job.status !== 'running') { for (const id of ids) await eng.cancel(endpoint, id); return; } // cancelled while it was being sent
  await keyedCollect(eng, job, { endpoint, ids, extra });
  setResume(job, null);
}
async function keyedCollect(eng, job, { endpoint, ids, extra }) {
  const stopped = () => job.status !== 'running';
  for (const id of ids) await downloadInto(job, await eng.waitForUrls(endpoint, id, (m) => { job.progress = m; }, { stopped }), { ...extra, request: id });
}
async function keyedUpload(eng, job, refs) {
  const urls = [];
  for (const [i, src] of refs.entries()) {
    if (job.status !== 'running') throw new Error('Cancelled');
    job.progress = `Uploading image ${i + 1} of ${refs.length}…`;
    urls.push(await eng.uploadImage(loadImageRef(src)));
  }
  return urls;
}
async function runKeyed(eng, job, b) {
  const m = eng.imageModel(b.pipeline);
  if (!m) throw new Error(`Pick a ${eng.name} image model first.`);
  const srcs = [b.images?.base || b.images?.guide, ...(b.refs || []).map((r) => r.src)].filter(Boolean).slice(0, m.maxImages);
  const res = (b.resolution || '2k').toLowerCase();
  await keyedGenerate(eng, job, m.build({
    prompt: b.prompt, images: await keyedUpload(eng, job, srcs), seed: b.seed % 2147483647,
    resolution: m.resolutions.includes(res) ? res : '2k', aspect: nearestAR(b.width, b.height, m.aspectRatios),
  }));
}

// ====================================================================== Magnific (MCP + OAuth sign-in)
const magStatus = async () => (mag ? mag.status() : null); // null: this copy does not include Magnific
app.use('/api/magnific', (req, res, next) => (mag ? next() : res.status(404).json({ error: 'This copy of Setter Stage does not include Magnific.' })));
app.get('/api/magnific/status', wrap(async (req, res) => res.json(await mag.status())));
app.post('/api/magnific/connect', wrap(async (req, res) => res.json(await mag.startAuth())));
app.post('/api/magnific/disconnect', (req, res) => { mag.disconnect(); res.json({ ok: true }); });
app.get('/api/magnific/callback', wrap(async (req, res) => {
  const esc = (s) => String(s).replace(/[<>&"]/g, '');
  const page = (msg, ok) => `<!doctype html><meta charset="utf-8"><title>Setter Stage</title><body style="font:16px system-ui;background:#16181c;color:#e7e9ee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="color:${ok ? '#3ecf8e' : '#ff6b6b'}">${ok ? 'Magnific connected' : 'Magnific sign-in failed'}</h2><p>${esc(msg)}</p></div>`;
  if (req.query.error) return res.status(400).send(page(req.query.error_description || req.query.error, false));
  try {
    await mag.finishAuth(String(req.query.code || ''), String(req.query.state || ''));
    res.send(page('You can close this tab and go back to Setter Stage.', true));
  } catch (e) {
    res.status(400).send(page(e.message, false));
  }
}));

// Magnific creations for local files, cached by content hash so the same sheet uploads once.
async function magnificCreation(img, name) {
  const hash = crypto.createHash('sha1').update(img.buf).digest('hex');
  const cache = readJson('magnific-uploads.json', {});
  const hit = cache[hash];
  if (hit && Date.now() - hit.at < 6 * 24 * 3600_000) return hit.id;
  const id = await mag.uploadImage(img, name);
  cache[hash] = { id, at: Date.now() };
  writeJson('magnific-uploads.json', cache);
  return id;
}

const MAG_AR = ['1:1', '21:9', '16:9', '9:16', '2:3', '3:4', '1:2', '2:1', '5:4', '4:5', '3:2', '4:3'];
function nearestAR(w, h, list = MAG_AR) {
  const r = w / h;
  let best = list[0], d = Infinity;
  for (const s of list) { const [a, b] = s.split(':').map(Number); const dd = Math.abs(Math.log(r / (a / b))); if (dd < d) { d = dd; best = s; } }
  return best;
}
let magModelsCache = { at: 0, list: null };
const magModel = (slug) => magModelsCache.list?.find((m) => m.slug === slug);
const usableARs = (m) => { const a = m?.aspectRatios?.filter((x) => x !== 'auto'); return a?.length ? a : MAG_AR; };

async function downloadInto(job, urls, extra) {
  for (const u of urls) {
    if (job.status !== 'running') return;
    job.progress = 'Downloading result…';
    const r = await fetch(u);
    if (!r.ok) throw new Error(`Download failed: HTTP ${r.status}`);
    const fromUrl = /\.(png|jpe?g|webp|mp4|webm|mov)(?:$|\?)/i.exec(u)?.[1]?.toLowerCase().replace('jpeg', 'jpg');
    const ext = extFor(r.headers.get('content-type')) || fromUrl || (extra?.kind === 'video' ? 'mp4' : 'png');
    addOutput(job, Buffer.from(await r.arrayBuffer()), ext, extra);
  }
}

/** Submit to Magnific, wait, download. `references` are creation ids, in order. */
async function magnificGenerate(job, args, refIds, extra) {
  const gen = await mag.call('images_generate', { ...args, references: refIds.map((identifier) => ({ type: 'image', identifier })) });
  const skip = new Set(refIds);
  const listed = (gen.creations || gen.items || []).map((c) => c.identifier || c.creationIdentifier).filter(Boolean);
  const ids = (listed.length ? listed : mag.findIds(gen)).filter((id) => !skip.has(id)); // ignore echoed reference ids
  if (!ids.length) throw new Error('Magnific did not return a creation: ' + JSON.stringify(gen).slice(0, 300));
  setResume(job, { kind: 'magnific', ids: ids.slice(0, 8), extra });
  const urls = await mag.waitForUrls(ids.slice(0, 8), (m) => { job.progress = m; }, { stopped: () => job.status !== 'running' });
  setResume(job, null);
  await downloadInto(job, urls, extra);
}

// ====================================================================== pipelines
app.get('/api/pipelines', wrap(async (req, res) => {
  const st = await comfyStatus();
  const local = [];
  if (st.ok) {
    let oi = null;
    try { oi = await comfy.objectInfo(st.url, req.query.refresh === '1'); } catch (e) { st.error = e.message; }
    const dummy = { prompt: 'x', seed: 1, width: 1024, height: 1024, images: ['a.png'], controls: [{ kind: 'pose', image: 'a.png' }] };
    for (const [id, t] of Object.entries(TEMPLATES)) {
      let problems = [];
      try { problems = oi ? comfy.validateGraph(oi, t.build(oi, { ...t.defaults, ...dummy })) : ['Could not read ComfyUI node list']; } catch (e) { problems = [e.message]; }
      local.push({ id, name: t.name, short: t.short, description: t.description, maxImages: t.maxImages, licence: t.licence, defaults: t.defaults, ready: !problems.length, problems });
    }
    const z = local.find((x) => x.id === 'zimage-control'), f = local.find((x) => x.id === 'flux2-dev');
    local.unshift({
      id: 'exact-pose', name: 'Exact pose, one character at a time (best for groups)', short: 'Exact pose + identity',
      description: 'Keeps the poses of your set exactly, then redraws each character from their own reference images. Characters do not blend into each other.',
      maxImages: 10, defaults: {}, ready: !!z?.ready, problems: z?.problems || [],
    }, {
      id: 'exact-pose-global', name: 'Exact pose, everyone at once', short: 'Exact pose global',
      description: 'Keeps the poses of your set exactly, then redraws everyone together. Faster, but three or more characters can blend.',
      maxImages: 10, licence: 'FLUX.2 [dev] Non-Commercial', defaults: {},
      ready: !!(z?.ready && f?.ready), problems: [...(z?.problems || []), ...(f?.problems || [])],
    });
    for (const w of fs.readdirSync(path.join(DATA_DIR, 'workflows')).filter((x) => x.endsWith('.json'))) {
      const name = w.replace(/\.json$/, '');
      let problems = [];
      try { problems = oi ? comfy.validateGraph(oi, readJson(`workflows/${w}`, {})) : []; } catch (e) { problems = [e.message]; }
      local.push({ id: `custom:${name}`, name: `${name} (your workflow)`, short: name, description: 'Your own ComfyUI workflow.', maxImages: 16, custom: true, ready: !problems.length, problems, defaults: {} });
    }
  }

  let remote = [];
  const ms = await magStatus();
  if (!ms) remote = [];
  else if (ms.connected) {
    try {
      if (!magModelsCache.list || Date.now() - magModelsCache.at > 10 * 60_000 || req.query.refresh === '1') magModelsCache = { at: Date.now(), list: await mag.models() };
      remote = magModelsCache.list.map((m) => ({
        id: m.slug, name: `${m.name}${m.agentRecommendation?.tier === 'sota' ? ' ★' : ''}`, short: m.name,
        description: m.agentRecommendation?.summary || '', maxImages: 12, resolutions: m.resolutions, ready: true, problems: [],
        aspectRatios: usableARs(m),
      }));
      const rank = (m) => (m.id === 'auto' ? 0 : m.name.endsWith('★') ? 1 : 2);
      remote.sort((a, b) => rank(a) - rank(b) || a.short.localeCompare(b.short));
    } catch (e) { remote = [{ id: 'auto', name: 'Auto', maxImages: 12, ready: false, problems: [e.message] }]; }
  } else {
    remote = [{ id: 'auto', name: 'Magnific (not connected)', maxImages: 12, ready: false, problems: ['Connect your Magnific account in Settings'] }];
  }
  const keyed = {};
  for (const [k, eng] of Object.entries(KEYED)) {
    const s = (keyed[`${k}Status`] = await eng.status());
    keyed[k] = eng.IMAGE.map(({ build, one, ...m }) => ({ ...m, short: m.name, ready: s.connected, problems: s.connected ? [] : [`Add your ${eng.name} key in Settings`] }));
  }
  res.json({ comfy: st, local, ...keyed, magnific: remote, magnificStatus: ms, blender: !!blender.detect(getSettings().blenderPath) });
}));

// ====================================================================== jobs
app.get('/api/jobs/:id', (req, res) => {
  const j = getJob(req.params.id);
  if (!j) return res.status(404).json({ error: 'Unknown job' });
  res.json({ id: j.id, status: j.status, progress: j.progress || '', outputs: j.outputs, error: j.error, createdAt: j.createdAt });
});
app.post('/api/jobs/:id/cancel', wrap(async (req, res) => {
  const j = getJob(req.params.id);
  if (j?.status === 'running') {
    const r = j.resume;
    j.kill?.();
    fail(j, 'Cancelled');
    if (r?.kind === 'comfy' && r.promptId) await comfy.cancelPrompt(r.base, r.promptId);
    if (KEYED[r?.kind]) for (const id of r.ids) await KEYED[r.kind].cancel(r.endpoint, id);
  }
  res.json({ ok: true });
}));

/** Queue a graph, wait, return image buffers. Remembers the ComfyUI prompt id so a restart can pick it up. */
async function comfyRun(job, { base, oi }, graph, label, resumeExtra = {}) {
  const problems = comfy.validateGraph(oi, graph);
  if (problems.length) throw new Error(`Pipeline not ready:\n• ${problems.join('\n• ')}`);
  job.progress = `${label}: queued`;
  const promptId = await comfy.queue(base, graph);
  if (job.status !== 'running') { await comfy.cancelPrompt(base, promptId); throw new Error('Cancelled'); }
  setResume(job, { kind: 'comfy', promptId, base, label, ...resumeExtra });
  const ims = await comfy.waitFor(base, promptId, (m) => { job.progress = `${label}: ${m}`; });
  setResume(job, null);
  if (!ims.length) throw new Error('ComfyUI finished without an image output');
  return Promise.all(ims.map(async (im) => { const buf = await comfy.fetchImage(base, im); buf.ext = (/\.(\w+)$/.exec(im.filename || '')?.[1] || 'png').toLowerCase(); return buf; }));
}

async function runComfy(job, b) {
  const env = await comfyReady();
  const up = async (ref, name) => { const img = loadImageRef(ref); return comfy.uploadImage(env.base, img.buf, img.mime, `${job.id}_${name}`); };
  const common = { prompt: b.prompt, negative: b.negative, seed: b.seed, width: b.width, height: b.height, steps: b.steps, guidance: b.guidance, turbo: b.turbo, strength: b.strength, refMP: b.refMP };
  const defined = Object.fromEntries(Object.entries(common).filter(([, v]) => v !== undefined && v !== null));
  const refs = b.refs || [];
  const controlsFor = async () => {
    const controls = [];
    for (const kind of b.controlKinds?.length ? b.controlKinds : ['pose']) if (b.images?.[kind]) controls.push({ kind, image: await up(b.images[kind], kind) });
    return controls;
  };

  if (b.pipeline === 'exact-pose-global') {
    job.progress = 'Uploading control images…';
    const p1 = TEMPLATES['zimage-control'].build(env.oi, { ...common, steps: 8, controls: await controlsFor() });
    const [base1] = await comfyRun(job, env, p1, 'Pass 1 (pose lock)', { partial: 'Restarted during pass 1 — pass 2 was not run. Use "Fix all automatically" or Character pass on this image.', extra: { label: 'Pass 1 — pose lock' } });
    addOutput(job, base1, 'png', { pass: 1, label: 'Pass 1 — pose lock' });
    job.progress = 'Uploading references…';
    const images = [await comfy.uploadImage(env.base, base1, 'image/png', `${job.id}_pass1`)];
    for (const [i, r] of refs.slice(0, 9).entries()) images.push(await up(r.src, `ref${i + 1}`));
    const p2 = TEMPLATES['flux2-dev'].build(env.oi, { ...TEMPLATES['flux2-dev'].defaults, ...defined, prompt: b.promptPass2 || b.prompt, images });
    for (const buf of await comfyRun(job, env, p2, 'Pass 2 (identity)')) addOutput(job, buf, 'png', { pass: 2 });
    return;
  }

  if (b.pipeline?.startsWith('custom:')) {
    const name = b.pipeline.slice(7).replace(/[^\w.-]/g, '');
    const wf = readJson(`workflows/${name}.json`, null);
    if (!wf) throw new Error(`Workflow ${name} not found`);
    job.progress = 'Uploading images…';
    const uploaded = {};
    for (const [k, v] of Object.entries(b.images || {})) if (v) uploaded[k] = await up(v, k);
    for (const [i, r] of refs.entries()) uploaded[`ref${i + 1}`] = await up(r.src, `ref${i + 1}`);
    const { graph, bound } = bindCustom(wf, common, uploaded);
    job.progress = `Bound: ${bound.join(', ') || 'nothing (add sf_* titles)'}`;
    for (const buf of await comfyRun(job, env, graph, name)) addOutput(job, buf, buf.ext);
    return;
  }

  const t = TEMPLATES[b.pipeline];
  if (!t) throw new Error(`Unknown pipeline ${b.pipeline}`);
  job.progress = 'Uploading images…';
  if (b.pipeline === 'zimage-control') {
    for (const buf of await comfyRun(job, env, t.build(env.oi, { ...defined, steps: 8, controls: await controlsFor() }), t.short)) addOutput(job, buf, 'png');
    return;
  }
  const images = [];
  const guide = b.images?.base || b.images?.guide;
  if (guide) images.push(await up(guide, 'guide'));
  for (const [i, r] of refs.slice(0, t.maxImages - images.length).entries()) images.push(await up(r.src, `ref${i + 1}`));
  for (const buf of await comfyRun(job, env, t.build(env.oi, { ...t.defaults, ...defined, images }), t.short)) addOutput(job, buf, 'png');
}

// Prompt limits confirmed from Magnific's docs (characters). Over the limit = refuse, never cut silently.
const MAGNIFIC_PROMPT_LIMITS = { 'magnific-one': 2000, 'nano-banana-pro-flash': 12000 };
function checkPromptLength(model, prompt) {
  const max = MAGNIFIC_PROMPT_LIMITS[model];
  if (max && (prompt || '').length > max) throw new Error(`The prompt is ${prompt.length} characters, but ${model} accepts at most ${max}. Shorten it and try again.`);
}

const needMag = () => { if (!mag) throw new Error('This copy of Setter Stage does not include Magnific. Pick another engine.'); };
async function runMagnific(job, b) {
  checkPromptLength(b.pipeline, b.prompt);
  const imgs = [];
  const guide = b.images?.base || b.images?.guide;
  if (guide) imgs.push({ ...loadImageRef(guide), name: b.images?.base ? 'base.png' : 'layout-guide.png' });
  for (const [i, r] of (b.refs || []).entries()) imgs.push({ ...loadImageRef(r.src), name: `${(r.label || `ref${i + 1}`).split(' — ')[0].replace(/[^\w-]+/g, '_')}.jpg` });
  const refIds = [];
  for (const [i, im] of imgs.slice(0, 12).entries()) {
    job.progress = `Uploading image ${i + 1}/${Math.min(imgs.length, 12)} to Magnific…`;
    refIds.push(await magnificCreation(im, `SetterStage_${im.name}`));
  }
  job.progress = 'Submitting to Magnific…';
  const model = magModel(b.pipeline);
  const args = { prompt: b.prompt, mode: b.pipeline || 'auto', aspectRatio: nearestAR(b.width, b.height, usableARs(model)), seed: b.seed % 2147483647, count: 1 };
  const res = (b.resolution || '2k').toLowerCase();
  if (!model || model.resolutions?.includes(res)) args.resolution = res;
  else if (model.resolutions?.length) args.resolution = model.resolutions.includes('2k') ? '2k' : model.resolutions[model.resolutions.length - 1];
  await magnificGenerate(job, args, refIds);
}

/** Store inline images from a request on disk (a record of exactly what was sent) and return their URLs. */
function persistInline(recDir, obj, keys, prefix = '') {
  for (const k of keys) {
    if (obj[k]?.startsWith?.('data:')) { const { buf, ext } = parseDataUrl(obj[k]); obj[k] = saveBuffer(recDir, buf, ext, `${prefix}${k}`).url; }
  }
}

app.post('/api/generate/quote', wrap(async (req, res) => {
  const b = req.body, eng = engineOf(b.pipeline), m = eng?.imageModel(b.pipeline);
  if (!m) return res.json({});
  const r = String(b.resolution || '2k').toLowerCase();
  res.json(await eng.quoteImage(m, { resolution: m.resolutions.includes(r) ? r : '2k', aspect: nearestAR(+b.width || 16, +b.height || 9, m.aspectRatios) }, Math.min(+b.images || 1, m.maxImages)));
}));
app.post('/api/generate', wrap(async (req, res) => {
  const b = req.body;
  b.seed = Number.isFinite(+b.seed) && b.seed !== '' && b.seed !== null ? Math.floor(+b.seed) : Math.floor(Math.random() * 2 ** 31);
  const job = newJob({ backend: b.backend, pipeline: b.pipeline, seed: b.seed }, b);
  const recDir = `renders/${job.id}`;
  if (b.images) persistInline(recDir, b.images, Object.keys(b.images));
  for (const [i, r] of (b.refs || []).entries()) { persistInline(recDir, r, ['src'], `ref${i + 1}_`); }
  writeJson(`${recDir}/request.json`, { pipeline: b.pipeline, backend: b.backend, seed: b.seed, prompt: b.prompt, promptPass2: b.promptPass2, images: b.images, refs: b.refs });
  res.json({ jobId: job.id, seed: b.seed });
  try {
    if (KEYED[b.backend]) await runKeyed(KEYED[b.backend], job, b);
    else if (b.backend === 'magnific') { needMag(); await runMagnific(job, b); }
    else await runComfy(job, b);
    finish(job);
  } catch (e) {
    console.error('[job]', job.id, e.message);
    fail(job, e.message);
  }
}));

// Character replacement: takes for ONE character. Body: { projectId, shotId, actorId, backend, model,
// crop (the exact crop the model must edit), ref (character sheet), prompt, seed, count, aspect,
// resolution, turbo, steps, guidance, width, height }. Returns crops only — the browser decides
// what to paste (see src/charpass.js), and nothing reaches Results until the user saves.
app.post('/api/charpass/candidate', wrap(async (req, res) => {
  const b = req.body;
  b.seed = Number.isFinite(+b.seed) ? Math.floor(+b.seed) : Math.floor(Math.random() * 2 ** 31);
  const count = Math.max(1, Math.min(4, Math.floor(+b.count || 1)));
  const job = newJob({ backend: b.backend, pipeline: 'charpass', seed: b.seed, actorId: b.actorId }, { ...b, subDir: 'charpass' });
  persistInline(`renders/${job.id}`, b, ['crop', 'ref']);
  res.json({ jobId: job.id, seed: b.seed, cropUrl: b.crop });
  try {
    if (KEYED[b.backend]) {
      const eng = KEYED[b.backend], m = eng.imageModel(b.model);
      if (!m) throw new Error(`Pick a ${eng.name} image model first.`);
      const resn = (b.resolution || '1k').toLowerCase();
      const images = await keyedUpload(eng, job, [b.crop, b.ref]);
      const aspect = m.aspectRatios.includes(b.aspect) ? b.aspect : nearestAR(b.width, b.height, m.aspectRatios);
      await keyedGenerate(eng, job, m.build({ prompt: b.prompt, images, seed: b.seed % 2147483647, resolution: m.resolutions.includes(resn) ? resn : '1k', aspect, count: m.one ? 1 : count }), { model: m.name }, m.one ? count : 1);
    } else if (b.backend === 'magnific') {
      needMag();
      checkPromptLength(b.model, b.prompt);
      job.progress = 'Uploading crop and sheet to Magnific…';
      const crop = await magnificCreation(loadImageRef(b.crop), 'SetterStage_charpass_crop.png');
      const sheet = await magnificCreation(loadImageRef(b.ref), 'SetterStage_charpass_sheet.jpg');
      const model = magModel(b.model);
      const ars = usableARs(model);
      const args = { prompt: b.prompt, mode: b.model || 'auto', count, seed: b.seed % 2147483647, aspectRatio: b.aspect && ars.includes(b.aspect) ? b.aspect : nearestAR(b.width, b.height, ars) };
      const resn = (b.resolution || '1k').toLowerCase();
      if (!model || model.resolutions?.includes(resn)) args.resolution = resn;
      job.progress = `Generating ${count} take${count > 1 ? 's' : ''} on Magnific…`;
      await magnificGenerate(job, args, [crop, sheet], { model: model?.name || b.model });
    } else {
      const env = await comfyReady();
      job.progress = 'Uploading to ComfyUI…';
      const up = async (ref, name) => { const img = loadImageRef(ref); return comfy.uploadImage(env.base, img.buf, img.mime, `${job.id}_${name}`); };
      const graph = buildRegionCandidate(env.oi, { ...b, count, crop: await up(b.crop, 'crop'), ref: await up(b.ref, 'sheet') });
      const extra = { model: b.turbo ? 'FLUX.2 dev draft' : 'FLUX.2 dev' };
      for (const buf of await comfyRun(job, env, graph, 'Redrawing', { extra })) addOutput(job, buf, 'png', extra);
    }
    finish(job);
  } catch (e) {
    console.error('[charpass]', job.id, e.message);
    fail(job, e.message);
  }
}));

app.post('/api/upscale', wrap(async (req, res) => {
  const b = req.body;
  needMag();
  const job = newJob({ backend: 'magnific', pipeline: `upscale-${b.mode}` }, b);
  res.json({ jobId: job.id });
  try {
    job.progress = 'Uploading image to Magnific…';
    const id = await magnificCreation(loadImageRef(b.imageUrl), 'SetterStage_upscale_source.png');
    const o = b.options || {};
    const args = { creationIdentifier: id, mode: b.mode || 'creative', scale: o.scale || '2x' };
    if (args.mode === 'creative' && o.prompt) args.prompt = String(o.prompt).slice(0, 2000);
    job.progress = 'Upscaling on Magnific…';
    const up = await mag.call('images_upscale', args);
    const ids = mag.findIds(up).filter((x) => x !== id);
    if (!ids.length) throw new Error('Magnific did not return a creation: ' + JSON.stringify(up).slice(0, 300));
    const extra = { upscaledFrom: b.imageUrl, label: `Upscaled ${args.scale}` };
    setResume(job, { kind: 'magnific', ids: ids.slice(0, 1), extra });
    const urls = await mag.waitForUrls(ids.slice(0, 1), (m) => { job.progress = m; });
    await downloadInto(job, urls, extra);
    finish(job);
  } catch (e) {
    fail(job, e.message);
  }
}));

// ====================================================================== video (start/end frames, multi-reference)
let vidCache = { at: 0, list: null };
async function magnificVideo(refresh) {
  const st = await magStatus();
  if (!st) return { absent: true, connected: false, models: [] };
  if (!st.connected) return { connected: false, models: FALLBACK_VIDEO_MODELS };
  if (!vidCache.list || refresh || Date.now() - vidCache.at > 30 * 60_000) {
    try {
      const list = (await mag.videoModels()).map(normalizeVideoModel).filter(Boolean);
      list.sort((a, b) => (b.tier === 'sota') - (a.tier === 'sota') || (b.tier !== '') - (a.tier !== '') || a.rank - b.rank || a.name.localeCompare(b.name));
      vidCache = { at: Date.now(), list };
    } catch (e) { return { connected: true, credits: st.credits ?? null, error: e.message, models: FALLBACK_VIDEO_MODELS }; }
  }
  return { connected: true, credits: st.credits ?? null, models: vidCache.list };
}
/** Every engine's models in one list, each marked with the engine it belongs to. */
async function videoModels(refresh) {
  const m = await magnificVideo(refresh), keyed = {};
  for (const [k, eng] of Object.entries(KEYED)) keyed[k] = await eng.status();
  return {
    engines: { ...keyed, ...(m.absent ? {} : { magnific: { connected: m.connected, credits: m.credits ?? null, error: m.error } }) },
    models: [...m.models.map((x) => ({ ...x, provider: 'magnific' })), ...Object.values(KEYED).flatMap((e) => e.VIDEO)],
  };
}
app.get('/api/video/models', wrap(async (req, res) => {
  const local = fs.readdirSync(path.join(DATA_DIR, 'workflows')).filter((f) => f.endsWith('.json')).filter((f) => {
    const t = JSON.stringify(readJson(`workflows/${f}`, {})).toLowerCase();
    return t.includes('"sf_start"');
  }).map((f) => f.replace(/\.json$/, ''));
  const { engines, models } = await videoModels(req.query.refresh === '1');
  res.json({ engines, models: models.map(({ build, ...m }) => m), local });
}));
const pickVideo = async (b) => { const model = (await videoModels()).models.find((m) => m.id === b.model); return { model, ...planVideo(b, model) }; };
const keyedArgs = (a) => ({ prompt: a.prompt, duration: a.duration, resolution: a.resolution, aspect: a.aspectRatio, sound: a.withSoundEffects });
app.post('/api/video/quote', wrap(async (req, res) => {
  const { model, mode, args } = await pickVideo(req.body); // images do not change these prices, so none are uploaded for a quote
  if (KEYED[model.provider]) return res.json(await KEYED[model.provider].quoteVideo(model, mode, keyedArgs(args), { end: !!req.body.end, refs: (req.body.refs || []).length }));
  res.json(await mag.quote('video_generate', args));
}));

async function runVideo(job, b) {
  const extra = { kind: 'video', duration: +b.duration, mode: b.mode, from: { start: b.start || null, end: b.end || null, refs: (b.refs || []).map((r) => r.src) } };
  if (String(b.model).startsWith('custom:')) {
    const env = await comfyReady();
    const name = b.model.slice(7).replace(/[^\w.-]/g, '');
    const wf = readJson(`workflows/${name}.json`, null);
    if (!wf) throw new Error(`Workflow ${name} not found`);
    job.progress = 'Uploading frames…';
    const uploaded = {};
    const up = async (ref, n) => { const img = loadImageRef(ref); return comfy.uploadImage(env.base, img.buf, img.mime, `${job.id}_${n}`); };
    if (b.start) uploaded.start = await up(b.start, 'start');
    if (b.end) uploaded.end = await up(b.end, 'end');
    for (const [i, r] of (b.refs || []).entries()) uploaded[`ref${i + 1}`] = await up(r.src, `ref${i + 1}`);
    const { graph } = bindCustom(wf, { prompt: b.prompt, negative: b.negative, seed: Math.floor(Math.random() * 2 ** 31), width: b.width, height: b.height }, uploaded);
    for (const buf of await comfyRun(job, env, graph, name, { extra })) addOutput(job, buf, buf.ext, { ...extra, kind: /mp4|webm|mov/.test(buf.ext) ? 'video' : 'image' });
    return;
  }
  const { model, mode, args } = await pickVideo(b);
  const eng = KEYED[model.provider];
  if (eng) {
    const urls = await keyedUpload(eng, job, mode === 'frames' ? [b.start, b.end].filter(Boolean) : b.refs.map((r) => r.src));
    return keyedGenerate(eng, job, eng.buildVideo(model, mode, keyedArgs(args), mode === 'frames' ? { start: urls[0], end: urls[1] || null } : { refs: urls }), extra);
  }
  const send = async (src, name, step) => { job.progress = step; return magnificCreation(loadImageRef(src), name); };
  if (mode === 'frames') {
    args.keyframes = { start: { type: 'image', url: await send(b.start, 'SetterStage_start.png', 'Uploading start frame…') } };
    if (b.end) args.keyframes.end = { type: 'image', url: await send(b.end, 'SetterStage_end.png', 'Uploading end frame…') };
  } else {
    args.references = [];
    for (const [i, r] of b.refs.entries()) args.references.push({ type: 'image', url: await send(r.src, `SetterStage_ref${i + 1}.png`, `Uploading reference ${i + 1}/${b.refs.length}…`) });
  }
  if (job.status !== 'running') return;
  job.progress = 'Submitting to Magnific…';
  const sent = new Set([args.keyframes?.start?.url, args.keyframes?.end?.url, ...(args.references || []).map((r) => r.url)]);
  const gen = await mag.call('video_generate', args);
  const ids = mag.findIds(gen).filter((x) => !sent.has(x)).slice(0, 1);
  if (!ids.length) throw new Error('Magnific did not return a clip: ' + JSON.stringify(gen).slice(0, 300));
  setResume(job, { kind: 'magnific', ids, extra });
  const urls = await mag.waitForUrls(ids, (m) => { job.progress = m; }, { stopped: () => job.status !== 'running' });
  setResume(job, null);
  await downloadInto(job, urls, extra);
}

app.post('/api/video/generate', wrap(async (req, res) => {
  const b = req.body;
  if (!String(b.model).startsWith('custom:')) await pickVideo(b); // refuse a bad request before a job exists
  const job = newJob({ backend: /^custom:/.test(b.model) ? 'comfy' : engineOf(b.model)?.id || 'magnific', pipeline: b.model }, b);
  const dir = `renders/${job.id}`;
  persistInline(dir, b, ['start', 'end']);
  for (const [i, r] of (b.refs || []).entries()) persistInline(dir, r, ['src'], `ref${i + 1}_`);
  writeJson(`${dir}/request.json`, b);
  res.json({ jobId: job.id });
  try { await runVideo(job, b); finish(job); } catch (e) { console.error('[video]', job.id, e.message); fail(job, e.message); }
}));

// ====================================================================== cut (assemble the shots)
app.get('/api/cut/list', wrap(async (req, res) => {
  const id = String(req.query.project || '').replace(/\W/g, ''), dir = path.join(DATA_DIR, 'outputs', id, 'cuts');
  if (!id || !fs.existsSync(dir)) return res.json([]);
  res.json(fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).map((f) => { const s = fs.statSync(path.join(dir, f)); return { url: `/files/outputs/${id}/cuts/${f}`, name: f, at: s.mtimeMs, size: s.size }; }).filter((f) => f.size).sort((a, b) => b.at - a.at).slice(0, 20));
}));
// The stage's own recording of a move: frames from the page, one clip back.
app.post('/api/playblast', wrap(async (req, res) => {
  const frames = Array.isArray(req.body.frames) ? req.body.frames.slice(0, 60 * 30) : [];
  if (frames.length < 2) throw new Error('No frames to record');
  res.json(await encodeFrames(req.body.projectId, frames, req.body.fps));
}));
// ====================================================================== Blender (the user's own copy)
const blenderPath = () => blender.detect(getSettings().blenderPath);
app.get('/api/blender/status', (req, res) => res.json({ found: blenderPath() }));
// Body: { projectId, shotId, mode: 'still' | 'move' | 'open', glb (base64), width, height, fps, frames, lens, light }
app.post('/api/blender', wrap(async (req, res) => {
  const b = req.body, exe = blenderPath();
  if (!exe) throw Object.assign(new Error('Blender was not found. Install it from blender.org, or set its folder in Settings.'), { status: 409 });
  const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || lo));
  const frames = b.mode === 'still' ? 1 : int(b.frames, 1, 1800);
  const job = newJob({ backend: 'blender', pipeline: 'blender' }, { projectId: b.projectId, shotId: b.shotId });
  const dir = path.join(DATA_DIR, 'renders', job.id);
  fs.mkdirSync(dir, { recursive: true });
  const spec = path.join(dir, 'shot.json'), glb = path.join(dir, 'shot.glb');
  fs.writeFileSync(glb, Buffer.from(String(b.glb || ''), 'base64'));
  fs.writeFileSync(spec, JSON.stringify({ glb, out: dir, blend: path.join(dir, 'shot.blend'), width: int(b.width, 64, 4096), height: int(b.height, 64, 4096), fps: int(b.fps, 8, 60), frames, lens: (b.lens || [35]).slice(0, frames).map(Number), light: b.light }));
  if (b.mode === 'open') { blender.open(exe, spec); finish(job); return res.json({ opened: true }); }
  res.json({ jobId: job.id });
  try {
    job.progress = 'Blender: building the set…';
    await blender.render(exe, spec, job, frames);
    if (job.status !== 'running') return;
    const pics = fs.readdirSync(dir).filter((f) => /^frame_\d+\.png$/.test(f)).sort().map((f) => path.join(dir, f));
    if (!pics.length) throw new Error('Blender finished without a picture.');
    if (frames === 1) addOutput(job, fs.readFileSync(pics[0]), 'png');
    else {
      job.progress = 'Making the clip…';
      const { url, duration } = await encodeFrames(b.projectId, pics, b.fps, 'png');
      job.outputs.push({ url, kind: 'video', duration, createdAt: Date.now() });
      for (const f of pics) fs.rmSync(f, { force: true }); // they are in the clip now
    }
    finish(job);
  } catch (e) { fail(job, e.message); }
}));

// ====================================================================== frame check (finds people in a frame, on this computer)
// The finder is a small free model by Google. It is fetched only when the user asks for it, and checked before it is kept.
const FINDER = { url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/latest/efficientdet_lite2.tflite', file: path.join(DATA_DIR, 'models', 'people-finder.tflite') };
app.get('/api/finder', (req, res) => res.json({ installed: fs.existsSync(FINDER.file) }));
app.get('/api/finder/model', (req, res) => (fs.existsSync(FINDER.file) ? res.type('application/octet-stream').send(fs.readFileSync(FINDER.file)) : res.status(404).json({ error: 'Not installed' })));
app.post('/api/finder/install', wrap(async (req, res) => {
  const r = await fetch(FINDER.url, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
  const buf = r?.ok ? Buffer.from(await r.arrayBuffer()) : null;
  if (!buf || buf.length < 1e6 || buf.length > 3e7 || buf.subarray(4, 8).toString() !== 'TFL3') throw new Error('The people finder could not be downloaded. Check your internet connection and try again.');
  fs.mkdirSync(path.dirname(FINDER.file), { recursive: true });
  fs.writeFileSync(FINDER.file, buf);
  res.json({ installed: true });
}));

app.get('/api/cut/info', wrap(async (req, res) => res.json({ ffmpeg: !!(await ffmpegPath()) })));
// Music, effects and footsteps, made here from a recipe laid out in seconds. See sound.js.
app.get('/api/sound/info', (req, res) => res.json(soundInfo()));
app.post('/api/sound', wrap(async (req, res) => {
  const { seconds, music, effects = [], steps = [], marks = [0] } = req.body, bad = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
  if (!(seconds > 0.2)) bad('The film has no length yet.');
  if (seconds > 300) bad('Sound can be made for films of up to 5 minutes.');
  if (![effects, steps, marks].every(Array.isArray) || effects.length > 200 || steps.length > 5000 || marks.length > 500) bad('That is too much for one sound track.');
  if (!marks.length || !marks.every(Number.isFinite) || [...effects.map((e) => e?.at), ...steps.flatMap((s) => [s?.t, s?.g, s?.pan])].some((x) => !Number.isFinite(x))) bad('Every sound needs a time in seconds.');
  const ready = [];
  for (const e of effects) ready.push(e.file ? { ...e, pcm: await samplesOf(publicPath(e.file)) } : e);
  const made = await soundJob({ seconds, music, effects: ready, steps, marks }), id = uid(), keep = (buf, name) => (buf ? saveBuffer('uploads', buf, 'wav', `${name}_${id}`).url : null);
  res.json({ music: keep(made.music, 'score'), effects: keep(made.effects, 'effects'), levels: made.levels });
}));

app.post('/api/cut/render', wrap(async (req, res) => {
  const job = newJob({ backend: 'ffmpeg', pipeline: 'cut' }, { projectId: req.body.projectId, shotId: 'cuts' });
  res.json({ jobId: job.id });
  try {
    const url = await renderCut(job, req.body);
    if (job.status === 'running') { job.outputs.push({ url, kind: 'video', createdAt: Date.now() }); finish(job); }
  } catch (e) { fail(job, e.message); }
}));

/** After a restart: pick up jobs that were waiting on an engine; flag the rest. */
function recoverJobs() {
  for (const job of runningJobs()) {
    const r = job.resume;
    if (!r) { fail(job, 'Interrupted: Setter Stage was restarted while this was running.'); continue; }
    job.progress = 'Reconnecting after a restart…';
    (async () => {
      try {
        if (r.kind === 'comfy') {
          const ims = await comfy.waitFor(r.base, r.promptId, (m) => { job.progress = `${r.label}: ${m}`; });
          for (const im of ims) addOutput(job, await comfy.fetchImage(r.base, im), 'png', r.extra || {});
          if (r.partial) return fail(job, r.partial);
        } else if (KEYED[r.kind]) {
          await keyedCollect(KEYED[r.kind], job, { ...r, ids: r.ids.filter((id) => !job.outputs.some((o) => o.request === id)) }); // saved takes are not fetched twice
        } else if (r.kind === 'magnific') {
          needMag();
          await downloadInto(job, await mag.waitForUrls(r.ids, (m) => { job.progress = m; }), r.extra);
        }
        finish(job);
      } catch (e) { fail(job, `Could not pick this job up after a restart: ${e.message}`); }
    })();
  }
}

// ====================================================================== bridge (any agent over MCP → the open app)
// Several windows may be open. Every command goes to the one used last, so "select a shot" and
// "render" never land in different windows.
const bridge = { queue: [], waiters: [], pending: new Map(), unacked: new Map(), windows: new Map(), heard: 0, gone: true };
const windowOf = (id) => { if (!bridge.windows.has(id)) bridge.windows.set(id, { focus: 0, seen: 0, busy: null }); return bridge.windows.get(id); };
function currentWindow() {
  let best = null;
  for (const [id, w] of bridge.windows) {
    const alive = bridge.waiters.some((x) => x.win === id) || (w.busy && bridge.pending.has(w.busy)) || Date.now() - w.seen < 5000;
    if (!alive) { if (Date.now() - w.seen > 120_000) bridge.windows.delete(id); continue; }
    if (!best || w.focus > best.focus) best = { id, focus: w.focus };
  }
  return best?.id;
}
function dispatch() {
  if (!bridge.queue.length) return;
  const i = bridge.waiters.findIndex((x) => x.win === currentWindow());
  if (i < 0) return;
  const [w] = bridge.waiters.splice(i, 1);
  clearTimeout(w.timer);
  deliver(w, bridge.queue.shift());
}
/** Hand a command to a window. If it does not confirm receipt (dead connection), queue it again. */
function deliver(w, cmd) {
  const win = windowOf(w.win);
  win.seen = Date.now(); win.busy = cmd.id;
  w.res.json(cmd);
  bridge.unacked.set(cmd.id, setTimeout(() => {
    bridge.unacked.delete(cmd.id);
    win.busy = null; win.seen = 0;
    if (!bridge.pending.has(cmd.id)) return; // already answered or timed out
    bridge.queue.unshift(cmd); dispatch();
  }, 2500));
}
app.post('/api/bridge/ack', (req, res) => {
  clearTimeout(bridge.unacked.get(req.body.id));
  bridge.unacked.delete(req.body.id);
  res.json({ ok: true });
});
app.post('/api/bridge/focus', (req, res) => { windowOf(String(req.body.w)).focus = Date.now(); res.json({ ok: true }); });
app.get('/api/bridge/next', (req, res) => {
  const id = String(req.query.w || 'window'), win = windowOf(id);
  win.seen = bridge.heard = Date.now(); win.busy = null; bridge.gone = false;
  if (!win.focus) win.focus = Date.now(); // a window that was just opened
  const w = { res, win: id };
  const leave = () => { clearTimeout(w.timer); if (bridge.waiters.includes(w)) { bridge.waiters = bridge.waiters.filter((x) => x !== w); win.seen = Date.now(); } };
  w.timer = setTimeout(() => { leave(); res.json({}); }, 25_000);
  bridge.waiters.push(w);
  // Hanging up while it waits means the window was closed. Going quiet any other way means it is busy or frozen.
  res.on('close', () => { if (bridge.waiters.includes(w)) bridge.gone = bridge.waiters.length === 1; leave(); });
  dispatch();
});
app.post('/api/bridge/result', (req, res) => {
  const p = bridge.pending.get(req.body.id);
  if (p) {
    bridge.pending.delete(req.body.id);
    clearTimeout(p.timer);
    if (req.body.ok) p.resolve(req.body.data); else p.reject(new Error(req.body.error || 'Setter Stage reported an error'));
  }
  res.json({ ok: true });
});
function bridgeCall(type, payload, who, timeoutMs = 90_000) {
  return new Promise((resolve, reject) => {
    const cmd = { id: uid(), type, payload, who };
    const notOpen = () => Object.assign(new Error(`The Setter Stage window is not open. Open http://127.0.0.1:${PORT} in a browser (or run SetterStage.bat) and try again.`), { status: 409 });
    const quiet = () => Math.round((Date.now() - bridge.heard) / 1000);
    const noAnswer = () => (bridge.gone || quiet() > 900 ? notOpen() : Object.assign(new Error(`The Setter Stage window has not answered for ${quiet()} seconds. It is probably still open but busy, for example recording a film while another program uses the graphics card. Wait a minute and call again. Do not reload it or start the film again: that loses the recording. Only if it has been closed, open http://127.0.0.1:${PORT}.`), { status: 503 }));
    const drop = (err) => { bridge.pending.delete(cmd.id); bridge.queue = bridge.queue.filter((c) => c !== cmd); reject(err); };
    const timer = setTimeout(() => drop(new Error('Setter Stage did not answer in time')), timeoutMs);
    bridge.pending.set(cmd.id, { resolve, reject, timer });
    bridge.queue.push(cmd);
    dispatch();
    // The app asks again within moments of finishing a command. If the last-used window has gone
    // away, the next one takes over; give up only if nothing picks the command up.
    setTimeout(dispatch, 5500);
    setTimeout(() => { if (bridge.queue.includes(cmd)) { clearTimeout(timer); drop(noAnswer()); } }, 12_000);
  });
}
app.post('/api/bridge/call', wrap(async (req, res) => res.json(await bridgeCall(String(req.body.type), req.body.payload || {}, String(req.body.who || '')))));
app.get('/api/bridge/doc', (req, res) => res.type('text/plain').send(SCENE_DOC));
app.get('/api/bridge/info', (req, res) => {
  const script = path.join(ROOT, 'mcp', 'setterstage-mcp.js');
  res.json({
    script,
    desktopConfig: JSON.stringify({ mcpServers: { setterstage: { command: process.execPath, args: [script] } } }, null, 2),
  });
});

// Closing the window leaves the server running; this ends it. Offered only when SetterStage.bat started it.
const CAN_QUIT = process.env.SETTERSTAGE_OPEN === '1';
app.get('/api/app', (req, res) => res.json({ canQuit: CAN_QUIT, dataDir: DATA_DIR }));
app.post('/api/quit', (req, res) => {
  if (!CAN_QUIT) return res.status(403).json({ error: 'Setter Stage was started by another program. Stop it there.' });
  res.json({ ok: true });
  setTimeout(() => process.exit(0), 200);
});

app.use('/api', (req, res) => res.status(404).json({ error: `No such address: ${req.method} ${req.originalUrl}` }));

// ====================================================================== static UI + start
// Checked per request, so a build made after the server started is still served.
const serveDist = express.static(DIST_DIR);
const hasDist = () => fs.existsSync(path.join(DIST_DIR, 'index.html'));
app.use((req, res, next) => (hasDist() ? serveDist(req, res, next) : next()));
app.get(/^\/(?!api|files).*/, (req, res) => {
  if (hasDist()) return res.sendFile(path.join(DIST_DIR, 'index.html'));
  res.status(503).type('text/plain').send('Setter Stage has not been built yet. Start it with SetterStage.bat.');
});

/** Setter Stage in a window of its own (Edge's app mode, on every Windows 10 and 11), else the usual browser. */
function openWindow(url, then = () => {}) {
  if (process.env.SETTERSTAGE_OPEN !== '1' || process.platform !== 'win32') return then();
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((f) => fs.existsSync(f));
  if (edge && process.env.SETTERSTAGE_BROWSER !== '1') { spawn(edge, [`--app=${url}`, '--window-size=1600,960'], { detached: true, stdio: 'ignore' }).unref(); setTimeout(then, 500); } else execFile('cmd', ['/c', 'start', '', url], () => then());
}

app.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`Setter Stage server on ${url}  (data: ${DATA_DIR})`);
  recoverJobs(); ffmpegPath().catch(() => {}); // Windows looks a new program over the first time it runs, which can take a while, so start early
  openWindow(url);
}).on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Setter Stage is already running on port ${PORT}.`);
    openWindow(`http://127.0.0.1:${PORT}`, () => process.exit(process.env.SETTERSTAGE_OPEN === '1' ? 0 : 1));
  } else throw e;
});
