// Higgsfield: cloud image and video models on the user's own Higgsfield account and API key.
// Same shape as fal.js, so the rest of the server treats both alike (see KEYED in index.js).
import crypto from 'node:crypto';
import { getSecret, setSecret, clearSecret } from './secret.js';

export const id = 'higgsfield', name = 'Higgsfield';
const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const VID = { provider: 'higgsfield', aspects: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], start: true, end: true, endNotAt: [], refImages: 0, moves: [], sound: 'none', noMusic: false, negative: false, promptMax: 10000, tier: 'recommended' };

// Inputs read from docs.higgsfield.ai on 27 Dec 2026.
const wan = {
  frames: (a) => ['alibaba/happy-wan/image-to-video', { prompt: a.prompt, image_url: a.start, ...(a.end ? { end_image_url: a.end } : {}), duration: a.duration, resolution: a.resolution, aspect_ratio: 'auto', generate_audio: !!a.sound }],
  refs: (a) => ['alibaba/happy-wan/reference-to-video', { prompt: a.prompt, image_urls: a.refs, duration: a.duration, resolution: a.resolution, aspect_ratio: a.aspect, generate_audio: !!a.sound }],
};
export const VIDEO = [
  { ...VID, id: 'higgsfield:happy-wan', name: 'Happy Wan', durations: seq(2, 45), resolutions: ['1080p', '720p', '480p'], refImages: 50, sound: 'optional', note: 'Long takes up to 45 s, from start and end frames or up to 50 references.', build: wan },
  { ...VID, id: 'higgsfield:kling-4.5-preview', name: 'Kling 4.5 preview', durations: seq(3, 45), resolutions: ['1080p', '480p'], note: 'Start and end frames, up to 45 s. A preview model, so it may change.', build: { frames: (a) => ['kling-video/v4.5-preview/image-to-video', { prompt: a.prompt, image_url: a.start, ...(a.end ? { end_image_url: a.end } : {}), duration: a.duration, resolution: a.resolution }] } },
  { ...VID, id: 'higgsfield:muse-video-2.0', name: 'Muse Video 2.0', durations: seq(4, 30), resolutions: ['720p'], start: false, end: false, refImages: 20, note: 'Works from up to 20 references, at 720p.', build: { refs: (a) => ['meta/muse-video-2.0/reference-to-video', { prompt: a.prompt.replace(/(?<!@)\bimage (\d+)\b/gi, '@Image$1'), image_urls: a.refs, duration: a.duration, resolution: a.resolution, aspect_ratio: a.aspect }] } },
];
export const IMAGE = [
  { id: 'higgsfield:muse-image-2.0', name: 'Muse Image 2.0', maxImages: 10, resolutions: ['1k', '2k'], aspectRatios: ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'], one: true, description: 'Low-cost frames from up to 10 reference images. It has no seed, so the same settings give a new picture each time.', build: (a) => ['meta/muse-image-2.0/edit', { prompt: a.prompt, image_urls: a.images, resolution: a.resolution, aspect_ratio: a.aspect }] },
];
export const imageModel = (mid) => IMAGE.find((m) => m.id === mid);

// ---------------------------------------------------------------- connection
const API = 'https://api.higgsfield.ai';
// Tests point this at a stand-in on this computer; anything but 127.0.0.1 is ignored.
const TEST = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.SETTERSTAGE_HF_TEST || '') ? process.env.SETTERSTAGE_HF_TEST : null;
const go = (url, init) => fetch(TEST ? String(url).replace(/^https:\/\/([^/]+)/, (_, h) => `${TEST}/${h}`) : url, init);
const wait = (ms) => new Promise((r) => setTimeout(r, TEST ? Math.min(ms, 60) : ms));

/** Higgsfield's own errors, in words that say what to do next. */
function plain(status, body) {
  const d = body?.detail ?? body?.error;
  const said = Array.isArray(d) ? d.map((x) => x.msg || x.message).filter(Boolean).join('. ') : typeof d === 'string' ? d : d?.message || `HTTP ${status}`;
  const [msg, code] = status === 401 ? ['Higgsfield did not accept this key. Create a new one at console.higgsfield.ai and add it in Settings.', 409]
    : status === 402 || status === 403 ? [`Your Higgsfield balance is too low for this. Add credit at console.higgsfield.ai, then try again. (${said})`, 402]
      : status === 404 ? ['This model is not available to your Higgsfield account.', 502]
        : status === 429 ? ['Higgsfield is busy with your other requests. Wait a moment, then try again.', 429]
          : [`Higgsfield: ${said}`, 502];
  return Object.assign(new Error(msg), { status: code });
}
/** One request. Repeats only what is safe to repeat: reads, prices, and sends that carry an idempotency key. */
async function ask(key, method, path, { body, headers, tries = 3 } = {}) {
  for (let n = 1; ; n++) {
    let r, out;
    try {
      r = await go(path.startsWith('https://') ? path : `${API}/${path}`, { method, headers: { authorization: `Key ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
      out = await r.json().catch(() => ({}));
    } catch { r = null; }
    if (r?.ok) return out;
    if (n < tries && (!r || r.status >= 500 || r.status === 429)) { await wait(Math.min(30, +r?.headers.get('retry-after') || n * 2) * 1000); continue; }
    if (!r) throw Object.assign(new Error('Could not reach Higgsfield. Check your internet connection.'), { status: 502 });
    throw plain(r.status, out);
  }
}
const need = async () => {
  const key = await getSecret(id);
  if (!key) throw Object.assign(new Error('Add your Higgsfield key in Settings first.'), { status: 409 });
  return key;
};

// Images do not change the price, so a quote sends a placeholder address instead of the user's.
const SAMPLE = 'https://example.com/frame.png';
const usd = (q) => { const v = Number(q?.usd); return Number.isFinite(v) ? { usd: v, approximate: false } : {}; };
const estimate = (key, [endpoint, input]) => ask(key, 'POST', `estimate/${endpoint}`, { body: input });

export async function status() { return { connected: !!(await getSecret(id)) }; }
/** Checks the key with a free price request before keeping it. */
export async function connect(raw) {
  const key = String(raw || '').trim();
  if (!/^[\w-]+:[\w-]+$/.test(key)) throw Object.assign(new Error('That does not look like a Higgsfield key. Paste the key ID and the secret joined by a colon, like id:secret.'), { status: 400 });
  await estimate(key, IMAGE[0].build({ prompt: 'x', images: [SAMPLE], resolution: '1k', aspect: '16:9' }));
  return { connected: true, saved: await setSecret(id, key) };
}
export const disconnect = () => clearSecret(id);

// ---------------------------------------------------------------- requests
export const buildVideo = (model, mode, a, img) => model.build[mode]({ ...a, ...img });
export const quoteVideo = async (model, mode, a, { end, refs }) => usd(await estimate(await need(), buildVideo(model, mode, a, { start: SAMPLE, end: end ? SAMPLE : null, refs: Array(refs).fill(SAMPLE) })));
export const quoteImage = async (model, a, images) => usd(await estimate(await need(), model.build({ ...a, prompt: 'x', images: Array(Math.max(1, images)).fill(SAMPLE) })));

const sent = new Map(); // content hash → { url, at }; the same sheet uploads once per session
export async function uploadImage(img) {
  const hash = crypto.createHash('sha1').update(img.buf).digest('hex'), hit = sent.get(hash);
  if (hit && Date.now() - hit.at < 20 * 3600_000) return hit.url;
  const u = await ask(await need(), 'POST', 'files/generate-upload-url', { body: { content_type: img.mime } });
  // the storage address is signed by itself, so the account key is not sent there
  const r = await go(u.upload_url, { method: 'PUT', headers: u.upload_headers || { 'content-type': img.mime }, body: img.buf }).catch(() => null);
  if (!r?.ok) throw new Error('An image could not be uploaded to Higgsfield. Nothing was generated or charged.');
  sent.set(hash, { url: u.public_url, at: Date.now() });
  return u.public_url;
}
export const submit = async (endpoint, input) => (await ask(await need(), 'POST', endpoint, { body: input, headers: { 'Idempotency-Key': crypto.randomUUID() } })).request_id;
export async function cancel(_endpoint, requestId) {
  try { await ask(await need(), 'POST', `requests/${requestId}/cancel`, { tries: 1 }); } catch { /* already running or finished: Higgsfield decides */ }
}
/** Wait for a request and return the addresses of what it made. */
export async function waitForUrls(_endpoint, requestId, onProgress, { stopped = () => false } = {}) {
  const key = await need(), t0 = Date.now();
  let misses = 0;
  while (!stopped()) {
    let s;
    try { s = await ask(key, 'GET', `requests/${requestId}/status`, { tries: 1 }); misses = 0; } catch (e) {
      if ([402, 409].includes(e.status) || ++misses > 30) throw e;
      onProgress?.('Waiting for a connection to Higgsfield…');
    }
    if (s?.status === 'completed') {
      const urls = [s.video, ...(s.images || [])].map((x) => x?.url).filter(Boolean);
      if (!urls.length) throw new Error('Higgsfield finished without a result. Nothing was returned to save.');
      return urls;
    }
    if (s?.status === 'nsfw') throw new Error('Higgsfield’s content check stopped this one. It is not charged. Change the prompt or the images and try again.');
    if (s?.status === 'failed') throw new Error(`Higgsfield could not make this${s.error ? `: ${typeof s.error === 'string' ? s.error : s.error.message || 'unknown reason'}` : ''}. It is not charged.`);
    if (s?.status === 'canceled') throw new Error('This was cancelled at Higgsfield.');
    const sec = Math.round((Date.now() - t0) / 1000), clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (s) onProgress?.(`${s.status === 'queued' ? 'Waiting in line' : 'Generating'} · ${clock}`);
    await wait(3000);
  }
  return [];
}
