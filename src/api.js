async function j(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
  return data;
}

export const api = {
  get: (u) => j('GET', u),
  put: (u, b) => j('PUT', u, b),
  post: (u, b) => j('POST', u, b),
};

export const fileToDataUrl = (file) => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(fr.result);
  fr.onerror = rej;
  fr.readAsDataURL(file);
});

/** Upload an image File, downscaling very large files to keep things snappy. */
export async function uploadImageFile(file, maxEdge = 2048) {
  let dataUrl = await fileToDataUrl(file);
  const img = await loadImage(dataUrl);
  if (Math.max(img.width, img.height) > maxEdge) {
    const s = maxEdge / Math.max(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    dataUrl = c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
  }
  const { url } = await api.post('/api/upload', { dataUrl, name: file.name });
  return url;
}

/** Upload any image or video file as it is. */
export async function uploadRaw(file) {
  const r = await fetch(`/api/upload-raw?name=${encodeURIComponent(file.name || 'clip')}`, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
  const d = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(d.error);
  return d.url;
}

export const loadImage = (src) => new Promise((res, rej) => {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => res(im);
  im.onerror = () => rej(new Error(`Could not load image ${String(src).slice(0, 60)}`));
  im.src = src;
});
