// fal.ai: cloud image and video models on the user's own fal account and key.
import crypto from 'node:crypto';
import { createFalClient } from '@fal-ai/client';
import { getSecret, setSecret, clearSecret } from './secret.js';

export const id = 'fal', name = 'fal.ai';
const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const AR6 = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const VID = { provider: 'fal', aspects: AR6, start: true, end: true, endNotAt: [], refImages: 0, moves: [], sound: 'optional', noMusic: false, negative: false, promptMax: 10000, tier: 'recommended' };

// Inputs checked against each model's published schema on 27 Dec 2026 (fal.ai/api/openapi).
const seedance = (fast) => {
  const at = `bytedance/seedance-2.6${fast ? '/flash' : ''}`;
  const common = (a) => ({ prompt: a.prompt, duration: String(a.duration), resolution: a.resolution, generate_audio: !!a.sound });
  return {
    frames: (a) => [`${at}/image-to-video`, { ...common(a), image_url: a.start, ...(a.end ? { end_image_url: a.end } : {}) }],
    refs: (a) => [`${at}/reference-to-video`, { ...common(a), prompt: a.prompt.replace(/(?<!@)\bimage (\d+)\b/gi, '@Image$1'), aspect_ratio: a.aspect, image_urls: a.refs }],
  };
};
const h3 = (turbo) => {
  const at = `minimax/h3-max${turbo ? '-turbo' : ''}`;
  const common = (a) => ({ prompt: a.prompt, duration: a.duration, resolution: a.resolution, generate_audio: !!a.sound, prompt_expansion_mode: 'disabled' });
  return {
    frames: (a) => [`${at}/image-to-video`, { ...common(a), image_url: a.start, ...(a.end ? { end_image_url: a.end } : {}) }],
    refs: (a) => [`${at}/reference-to-video`, { ...common(a), aspect_ratio: a.aspect, reference_image_urls: a.refs }],
  };
};
const kling = (flash) => ({
  frames: (a) => [`kling/v4/${flash ? 'flash/' : ''}image-to-video`, { prompt: a.prompt, duration: a.duration, resolution: a.resolution, start_image_url: a.start, ...(a.end ? { end_image_url: a.end } : {}) }],
});

export const VIDEO = [
  { ...VID, id: 'fal:h3-max-turbo', name: 'MiniMax H3 Max Turbo', durations: seq(2, 15), resolutions: ['1080P', '768P', '480P'], refImages: 9, promptMax: 50000, note: 'Quick, low-cost drafts. Start and end frames, or up to 9 references.', build: h3(true) },
  { ...VID, id: 'fal:h3-max', name: 'MiniMax H3 Max', durations: seq(2, 15), resolutions: ['1080P', '768P', '480P'], refImages: 9, promptMax: 50000, note: 'Follows the prompt more closely than Turbo.', build: h3(false) },
  { ...VID, id: 'fal:seedance-2.6', name: 'Seedance 2.6', durations: seq(4, 30), resolutions: ['4k', '1080p', '720p'], refImages: 30, note: 'Long takes up to 30 s, 4K, and up to 30 references.', build: seedance(false) },
  { ...VID, id: 'fal:seedance-2.6-flash', name: 'Seedance 2.6 Flash', durations: seq(4, 30), resolutions: ['1080p', '720p'], refImages: 30, note: 'The faster Seedance, with up to 30 references.', build: seedance(true) },
  { ...VID, id: 'fal:kling-4', name: 'Kling 4.0', durations: seq(3, 30), resolutions: ['4k', '1080p', '720p'], sound: 'none', promptMax: 26000, note: 'Start and end frames up to 4K and 30 s.', build: kling(false) },
  { ...VID, id: 'fal:kling-4-flash', name: 'Kling 4.0 Flash', durations: seq(3, 20), resolutions: ['720p'], end: false, sound: 'none', promptMax: 26000, note: 'Animates a start frame at 720p. No end frame.', build: kling(true) },
];

const AR_NANO = ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'];
const nano = (v) => (a) => [`google/nano-banana-${v}/edit`, { prompt: a.prompt, image_urls: a.images, resolution: a.resolution.toUpperCase(), aspect_ratio: a.aspect, seed: a.seed, num_images: a.count || 1, output_format: 'png' }];
export const IMAGE = [
  { id: 'fal:nano-banana-2.1', name: 'Nano Banana 2.1', maxImages: 12, resolutions: ['1k', '2k', '4k'], aspectRatios: AR_NANO, description: 'Reliable for keeping a character and a set the same from shot to shot.', build: nano('2.1') },
  { id: 'fal:nano-banana-3', name: 'Nano Banana 3', maxImages: 12, resolutions: ['1k', '2k', '4k'], aspectRatios: AR_NANO, description: 'Newer Google model for consistent edits from several reference images.', build: nano('3') },
  { id: 'fal:flux-3.1', name: 'FLUX 3.1', maxImages: 10, resolutions: ['1k', '2k', '4k'], aspectRatios: ['21:9', '2:1', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'], one: true, description: 'Combines up to 10 images and follows layout closely.', build: (a) => ['blackforestlabs/flux-3.1/edit-image', { prompt: a.prompt, image_urls: a.images, resolution: a.resolution, aspect_ratio: a.aspect, output_format: 'png' }] },
];
export const imageModel = (id) => IMAGE.find((m) => m.id === id);

// ---------------------------------------------------------------- connection
// Tests point this at a stand-in on this computer; anything but 127.0.0.1 is ignored.
const TEST = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.SETTERSTAGE_FAL_TEST || '') ? process.env.SETTERSTAGE_FAL_TEST : null;
const go = (url, init) => fetch(TEST ? String(url).replace(/^https:\/\/([^/]+)/, (_, h) => `${TEST}/${h}`) : url, init);

const need = async () => {
  const key = await getSecret('fal');
  if (!key) throw Object.assign(new Error('Add your fal.ai key in Settings first.'), { status: 409 });
  return key;
};
const client = async () => createFalClient({ credentials: await need(), fetch: go });

/** fal's own errors, in words that say what to do next. */
function plain(e) {
  const detail = e?.body?.detail ?? e?.body?.error;
  const said = Array.isArray(detail) ? detail.map((d) => d.msg || d.message).filter(Boolean).join('. ') : typeof detail === 'string' ? detail : detail?.message || e?.message || 'Unknown error';
  let msg = `fal.ai: ${said}`, status = 502;
  if (/exhausted balance|insufficient|top up/i.test(said) || e?.status === 402) { msg = 'Your fal.ai balance is used up. Add credit at fal.ai/dashboard/billing, then try again.'; status = 402; }
  else if (e?.status === 401) { msg = 'fal.ai did not accept this key. Create a new one at fal.ai/dashboard/keys and add it in Settings.'; status = 409; }
  else if (e?.status === 429) { msg = 'fal.ai is limiting requests on this account. Wait a moment, then try again.'; status = 429; }
  else if (e instanceof TypeError || /fetch failed/i.test(said)) msg = 'Could not reach fal.ai. Check your internet connection.';
  return Object.assign(new Error(msg), { status });
}
const guard = async (fn) => { try { return await fn(); } catch (e) { throw e.status === 409 && !e.body ? e : plain(e); } };

async function estimate(key, endpoint, input) {
  const r = await go('https://api.fal.ai/v1/models/pricing/estimate?expand=account_pricing', { method: 'POST', headers: { authorization: `Key ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ endpoint_id: endpoint, input }] }), signal: AbortSignal.timeout(20_000) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status, body });
  return body;
}

export async function status() { return { connected: !!(await getSecret('fal')) }; }
/** Checks the key with a free price request before keeping it. */
export async function connect(raw) {
  const key = String(raw || '').trim();
  if (!/^[\w-]+:[\w-]+$/.test(key)) throw Object.assign(new Error('That does not look like a fal.ai key. It has two parts joined by a colon.'), { status: 400 });
  await guard(() => estimate(key, 'kling/v4/flash/image-to-video', { duration: 3, resolution: '720p', start_image_url: SAMPLE }));
  return { connected: true, saved: await setSecret('fal', key) };
}
export const disconnect = () => clearSecret('fal');

// ---------------------------------------------------------------- requests
// Images do not change the price, so a quote sends fal's own sample picture instead of the user's.
const SAMPLE = 'https://storage.googleapis.com/falserverless/example_inputs/nano-banana-edit-input.png';
const videoInput = (model, mode, a, img) => model.build[mode]({ ...a, ...img });

export async function quoteVideo(model, mode, a, { end, refs }) {
  const [endpoint, input] = videoInput(model, mode, a, { start: SAMPLE, end: end ? SAMPLE : null, refs: Array(refs).fill(SAMPLE) });
  const key = await need();
  const q = await guard(() => estimate(key, endpoint, input));
  const usd = q.status === 'complete' ? Number(q.cost_total) : NaN;
  return Number.isFinite(usd) ? { usd, approximate: q.confidence !== 'exact' } : {};
}

export async function quoteImage(model, a, images) {
  const [endpoint, input] = model.build({ ...a, prompt: 'x', images: Array(Math.max(1, images)).fill(SAMPLE), seed: 1, count: 1 });
  const key = await need();
  const q = await guard(() => estimate(key, endpoint, input));
  const usd = q.status === 'complete' ? Number(q.cost_total) : NaN;
  return Number.isFinite(usd) ? { usd, approximate: q.confidence !== 'exact' } : {};
}

const sent = new Map(); // content hash → { url, at }; the same sheet uploads once per session
async function upload(img) {
  const hash = crypto.createHash('sha1').update(img.buf).digest('hex');
  const hit = sent.get(hash);
  if (hit && Date.now() - hit.at < 20 * 3600_000) return hit.url;
  const url = await (await client()).storage.upload(new Blob([img.buf], { type: img.mime }), { lifecycle: { expiresIn: '1d' } });
  sent.set(hash, { url, at: Date.now() });
  return url;
}
export const uploadImage = (img) => guard(() => upload(img));

export const submit = (endpoint, input) => guard(async () => (await (await client()).queue.submit(endpoint, { input, storageSettings: { expiresIn: '7d' } })).request_id);
export const buildVideo = videoInput;

export async function cancel(endpoint, requestId) {
  try { await (await client()).queue.cancel(endpoint, { requestId }); } catch { /* already finished or already running: fal decides */ }
}

/** Wait for a request and return the addresses of what it made. */
export async function waitForUrls(endpoint, requestId, onProgress, { stopped = () => false } = {}) {
  const fal = await guard(client);
  const t0 = Date.now();
  let misses = 0;
  while (!stopped()) {
    let s;
    try { s = await fal.queue.status(endpoint, { requestId }); misses = 0; } catch (e) {
      if (e.status && e.status < 500 && e.status !== 429) throw plain(e);
      if (++misses > 30) throw plain(e);
      onProgress?.('Waiting for a connection to fal.ai…');
    }
    if (s?.status === 'COMPLETED') break;
    const sec = Math.round((Date.now() - t0) / 1000), clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (s) onProgress?.(s.status === 'IN_QUEUE' ? `Waiting in line${s.queue_position ? `, ${s.queue_position} ahead` : ''} · ${clock}` : `Generating · ${clock}`);
    await new Promise((r) => setTimeout(r, TEST ? 80 : 2000));
  }
  if (stopped()) return [];
  const { data } = await guard(() => fal.queue.result(endpoint, { requestId }));
  const urls = [data?.video, ...(data?.images || [])].map((x) => x?.url).filter(Boolean);
  if (!urls.length) throw new Error('fal.ai finished without a result. Nothing was returned to save.');
  return urls;
}
