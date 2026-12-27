import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.resolve(process.env.SETTERSTAGE_DATA || path.join(ROOT, 'data'));
export const DIST_DIR = process.env.SETTERSTAGE_DIST ? path.resolve(process.env.SETTERSTAGE_DIST) : path.join(ROOT, 'dist');

for (const d of ['uploads', 'outputs', 'projects', 'workflows', 'renders', 'thumbs', 'trash']) {
  fs.mkdirSync(path.join(DATA_DIR, d), { recursive: true });
}

export const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

export function readJson(rel, fallback) {
  const p = path.join(DATA_DIR, rel);
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

export function writeJson(rel, value) {
  const p = path.join(DATA_DIR, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const data = JSON.stringify(value, null, 2);
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  // Windows: rename can fail with EPERM/EBUSY while antivirus or another reader holds the
  // target for a moment. Retry briefly, then fall back to a direct write.
  for (let i = 0; i < 8; i++) {
    try { fs.renameSync(tmp, p); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      const until = Date.now() + 25 * (i + 1);
      while (Date.now() < until) { /* short sync backoff */ }
    }
  }
  fs.writeFileSync(p, data);
  try { fs.unlinkSync(tmp); } catch {}
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-m4v': 'mp4',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/flac': 'flac' };
export const extFor = (mime) => EXT[String(mime || '').split(';')[0].trim().toLowerCase()] || null;
const MIME = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]).concat([['jpeg', 'image/jpeg'], ['mp4', 'video/mp4']]));

/** The only data folders the browser may read. Sign-in, settings and job files live beside them. */
export const PUBLIC_DIRS = ['uploads', 'outputs', 'renders'];
/** /files/... URL → absolute path, refusing anything outside the public folders. */
export function publicPath(url) {
  const rel = decodeURIComponent(String(url || '').split('?')[0].replace(/^\/files\//, ''));
  const full = path.resolve(DATA_DIR, rel);
  const inside = PUBLIC_DIRS.some((d) => full.startsWith(path.join(DATA_DIR, d) + path.sep));
  if (!String(url).startsWith('/files/') || !inside) throw new Error('Bad path');
  return full;
}

export function parseDataUrl(dataUrl) {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new Error('Expected a data: URL');
  const mime = m[1];
  const buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]));
  return { mime, buf, ext: EXT[mime] || 'bin' };
}

/** Save bytes under data/<dir>/ and return its public /files URL */
export function saveBuffer(dir, buf, ext, name) {
  const safe = (name || uid()).replace(/[^\w.-]+/g, '_').slice(0, 60);
  const file = `${safe}.${ext}`;
  const full = path.join(DATA_DIR, dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buf);
  return { file: full, url: `/files/${dir.replace(/\\/g, '/')}/${file}` };
}

/** Resolve a /files/... URL (or data: URL) back to bytes */
export function loadImageRef(ref) {
  if (!ref) throw new Error('Empty image reference');
  if (ref.startsWith('data:')) {
    const { mime, buf } = parseDataUrl(ref);
    return { mime, buf };
  }
  if (ref.startsWith('/files/')) {
    const full = publicPath(ref);
    const mime = MIME[path.extname(full).slice(1).toLowerCase()] || 'image/png';
    return { mime, buf: fs.readFileSync(full) };
  }
  throw new Error(`Unsupported image reference: ${ref.slice(0, 40)}`);
}

const DEFAULT_SETTINGS = {
  comfyUrl: 'http://127.0.0.1:8188',
};

export function getSettings() {
  const s = { ...DEFAULT_SETTINGS, ...readJson('settings.json', {}) };
  if (process.env.COMFY_URL) s.comfyUrl = process.env.COMFY_URL;
  return s;
}

export function publicSettings() {
  const s = getSettings();
  return { comfyUrl: s.comfyUrl, comfyPath: s.comfyPath || '', blenderPath: s.blenderPath || '', dataDir: DATA_DIR };
}

export function saveSettings(patch) {
  const cur = readJson('settings.json', {});
  const next = { ...cur };
  if (typeof patch.comfyUrl === 'string' && patch.comfyUrl.trim()) next.comfyUrl = patch.comfyUrl.trim().replace(/\/+$/, '');
  if (typeof patch.comfyPath === 'string') next.comfyPath = patch.comfyPath.trim().replace(/^"|"$/g, '');
  if (typeof patch.blenderPath === 'string') next.blenderPath = patch.blenderPath.trim().replace(/^"|"$/g, '');
  writeJson('settings.json', next);
}
