// Character replacement, done robustly.
//
// A "take" is a re-generated crop of the image with one character redrawn. Pasting the whole
// crop (or a loose mask of it) is what causes background glitches, so a take is only allowed
// to change a pixel when BOTH are true:
//   1. the pixel is inside that character's LIMIT region (auto from the 3D layout, or painted), and
//   2. the model actually CHANGED it (take vs. the exact crop it was given).
// Before comparing, the take is aligned to the crop (models drift by a few pixels) and its
// colour is matched to the crop, using the area outside the limit as the reference.
// Everything here runs in the browser on canvases.
import { captureActorMasks } from './capture.js';
import { loadImage } from './api.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctxOf = (c) => c.getContext('2d', { willReadFrequently: true });
const dims = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];
const parseAR = (s) => { const [a, b] = String(s).split(':').map(Number); return a / b; };

export const AUTO_SPREAD = 0.22; // auto limit reaches this far (× figure height) beyond the mannequin

// ---------- boxes ----------

/** Grow a box to exactly one of the allowed aspect ratios (closest), staying inside the image. */
export function fitBox([x, y, w, h], W, H, aspects) {
  if (!aspects?.length) return { box: [x, y, w, h].map(Math.round), aspect: null };
  const r = w / h;
  let best = aspects[0], d = Infinity;
  for (const a of aspects) { const dd = Math.abs(Math.log(r / parseAR(a))); if (dd < d) { d = dd; best = a; } }
  const ar = parseAR(best);
  let nw = w, nh = h;
  if (r < ar) { nw = h * ar; if (nw > W) { nw = W; nh = W / ar; } } else { nh = w / ar; if (nh > H) { nh = H; nw = H * ar; } }
  const cx = x + w / 2, cy = y + h / 2;
  const nx = Math.min(Math.max(0, cx - nw / 2), W - nw), ny = Math.min(Math.max(0, cy - nh / 2), H - nh);
  return { box: [Math.round(nx), Math.round(ny), Math.round(nw), Math.round(nh)], aspect: best };
}

/** Context box around mask content: margin for the model to see surroundings, min 256 px. */
export function contextBox([x, y, w, h], W, H) {
  const pad = Math.round(0.1 * Math.max(w, h));
  let x0 = Math.max(0, x - pad), y0 = Math.max(0, y - pad), x1 = Math.min(W, x + w + pad), y1 = Math.min(H, y + h + pad);
  const minS = Math.min(256, W, H);
  if (x1 - x0 < minS) { const c = (x0 + x1) / 2; x0 = Math.max(0, Math.min(W - minS, Math.round(c - minS / 2))); x1 = x0 + minS; }
  if (y1 - y0 < minS) { const c = (y0 + y1) / 2; y0 = Math.max(0, Math.min(H - minS, Math.round(c - minS / 2))); y1 = y0 + minS; }
  return [x0, y0, x1 - x0, y1 - y0];
}

export function cropCanvas(img, [x, y, w, h]) {
  const c = mk(w, h);
  c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return c;
}
export const cropToDataUrl = (img, box) => cropCanvas(img, box).toDataURL('image/png');

// ---------- limit masks (alpha canvases at the base image's full size) ----------

export async function maskCanvas(W, H, url) {
  const c = mk(W, H);
  if (url) c.getContext('2d').drawImage(await loadImage(url), 0, 0, W, H);
  return c;
}

export function maskBounds(canvas) {
  const W = canvas.width, H = canvas.height;
  const d = ctxOf(canvas).getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 4;
    for (let x = 0; x < W; x++) {
      if (d[row + x * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/**
 * Automatic limits from the 3D layout: a generous zone around each mannequin that never
 * covers another character or prop. Returned far → near.
 */
export async function autoLimits(shot, W, H, spreadFor, only) {
  const raws = await captureActorMasks(shot, { width: W, height: H, spread: spreadFor, only });
  const out = [];
  for (const r of raws) {
    const img = await loadImage(r.mask);
    const c = mk(W, H);
    const ctx = ctxOf(c);
    ctx.drawImage(img, 0, 0, W, H);
    const id = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < id.data.length; i += 4) { id.data[i + 3] = id.data[i]; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; }
    ctx.putImageData(id, 0, 0);
    out.push({ actorId: r.actorId, characterId: r.characterId, canvas: c, dist: r.dist });
  }
  return out;
}

// ---------- brush ----------

export function stamp(ctx, x, y, r, hardness, erase) {
  const g = ctx.createRadialGradient(x, y, Math.max(0, r * hardness), x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

export function strokeSegment(ctx, a, b, r, hardness, erase) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.2)));
  for (let i = 1; i <= n; i++) stamp(ctx, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, r, hardness, erase);
}

// ---------- take preparation ----------

function drawCover(ctx, img, w, h, dx = 0, dy = 0) {
  const [iw, ih] = dims(img);
  const ca = iw / ih, ba = w / h;
  let sw = iw, sh = ih, sx = 0, sy = 0;
  if (ca > ba) { sw = ih * ba; sx = (iw - sw) / 2; } else if (ca < ba) { sh = iw / ba; sy = (ih - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, w, h);
}

function binToCanvas(bin, w, h) {
  const c = mk(w, h);
  const ctx = ctxOf(c);
  const id = ctx.createImageData(w, h);
  for (let p = 0; p < bin.length; p++) { const i = p * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = bin[p] ? 255 : 0; }
  ctx.putImageData(id, 0, 0);
  return c;
}

/** Blur a binary mask and re-threshold: t=0.5 removes specks, a low t grows and closes gaps. */
function blurThreshold(bin, w, h, radius, t) {
  const c = mk(w, h);
  const ctx = ctxOf(c);
  ctx.filter = `blur(${radius}px)`;
  ctx.drawImage(binToCanvas(bin, w, h), 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  const cut = t * 255;
  for (let p = 0; p < out.length; p++) out[p] = d[p * 4 + 3] > cut ? 1 : 0;
  return out;
}

/** Fill enclosed holes (areas of 0 not connected to the border). */
function fillHoles(bin, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (p) => { if (!bin[p] && !seen[p]) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  for (let p = 0; p < bin.length; p++) if (!bin[p] && !seen[p]) bin[p] = 1;
}

/**
 * Turn a take into a paste-ready layer.
 *  source: canvas/image of the exact crop the model was given (box size)
 *  limit:  full-size alpha canvas — the take may never change anything outside it
 *  mode:   'smart' → limit ∩ changed pixels (default)   'region' → the whole limit
 * Returns { canvas (box-sized RGBA, alpha = where it will be pasted), info }.
 */
export async function prepareTake({ takeUrl, source, limit, box, mode = 'smart' }) {
  const [bx, by, w, h] = box;
  const take = await loadImage(takeUrl);
  const s = Math.min(1, 384 / Math.max(w, h));
  const aw = Math.max(8, Math.round(w * s)), ah = Math.max(8, Math.round(h * s));
  const n = aw * ah;
  const read = (draw, blur) => {
    const c = mk(aw, ah);
    const g = ctxOf(c);
    if (blur) g.filter = `blur(${blur}px)`;
    draw(g);
    return g.getImageData(0, 0, aw, ah).data;
  };
  const S = read((g) => g.drawImage(source, 0, 0, aw, ah), 0.8);
  const Lm = read((g) => g.drawImage(limit, bx, by, w, h, 0, 0, aw, ah));
  let T = read((g) => drawCover(g, take, aw, ah), 0.8);

  // reference pixels: outside the limit (they must not change), else the border band
  let ref = [];
  for (let p = 0; p < n; p++) if (Lm[p * 4 + 3] < 8) ref.push(p);
  if (ref.length < n * 0.04) {
    ref = [];
    const bw = Math.max(2, Math.round(aw * 0.06)), bh = Math.max(2, Math.round(ah * 0.06));
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) if (x < bw || y < bh || x >= aw - bw || y >= ah - bh) ref.push(y * aw + x);
  }

  // 1. alignment: best small shift of the take against the source, judged on reference pixels
  const lum = (D, i) => (D[i] * 2 + D[i + 1] * 5 + D[i + 2]) >> 3;
  let best = { dx: 0, dy: 0, e: Infinity }, e0 = Infinity;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      let e = 0, cnt = 0;
      for (let k = 0; k < ref.length; k += 2) {
        const p = ref[k], qx = (p % aw) + dx, qy = ((p / aw) | 0) + dy;
        if (qx < 0 || qy < 0 || qx >= aw || qy >= ah) continue;
        e += Math.abs(lum(S, p * 4) - lum(T, (qy * aw + qx) * 4));
        cnt++;
      }
      e = cnt ? e / cnt : Infinity;
      if (dx === 0 && dy === 0) e0 = e;
      if (e < best.e) best = { dx, dy, e };
    }
  }
  if (!(best.e < e0 * 0.9)) best = { dx: 0, dy: 0, e: e0 };
  if (best.dx || best.dy) T = read((g) => { g.drawImage(source, 0, 0, aw, ah); drawCover(g, take, aw, ah, -best.dx, -best.dy); }, 0.8);

  // 2. colour match: average offset on reference pixels that are essentially unchanged
  const off = [0, 0, 0];
  let oc = 0;
  for (const p of ref) {
    const i = p * 4;
    const d = Math.max(Math.abs(S[i] - T[i]), Math.abs(S[i + 1] - T[i + 1]), Math.abs(S[i + 2] - T[i + 2]));
    if (d < 36) { off[0] += S[i] - T[i]; off[1] += S[i + 1] - T[i + 1]; off[2] += S[i + 2] - T[i + 2]; oc++; }
  }
  for (let c = 0; c < 3; c++) off[c] = oc > 50 ? Math.max(-20, Math.min(20, off[c] / oc)) : 0;

  // 3. change map + noise level
  const diff = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    diff[p] = Math.min(255, Math.max(Math.abs(S[i] - T[i] - off[0]), Math.abs(S[i + 1] - T[i + 1] - off[1]), Math.abs(S[i + 2] - T[i + 2] - off[2])));
  }
  const hist = new Uint32Array(256);
  for (const p of ref) hist[diff[p]]++;
  let acc = 0, noise = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= ref.length / 2) { noise = v; break; } }
  const unreliable = noise > 26; // the model re-drew the surroundings too: a change map means nothing
  const thr = Math.max(16, Math.min(60, noise * 3 + 10));

  let used = mode;
  let changed = 1;
  const alpha = mk(w, h);
  const ag = alpha.getContext('2d');
  if (mode === 'smart' && !unreliable) {
    let bin = new Uint8Array(n);
    for (let p = 0; p < n; p++) bin[p] = diff[p] > thr ? 1 : 0;
    bin = blurThreshold(bin, aw, ah, 1.4, 0.5); // drop specks
    bin = blurThreshold(bin, aw, ah, 2.6, 0.1); // grow a few px, close gaps
    fillHoles(bin, aw, ah);
    let inLimit = 0, hit = 0;
    for (let p = 0; p < n; p++) if (Lm[p * 4 + 3] > 127) { inLimit++; if (bin[p]) hit++; }
    changed = inLimit ? hit / inLimit : 0;
    ag.filter = `blur(${Math.max(1.5, 0.006 * Math.max(w, h))}px)`;
    ag.imageSmoothingQuality = 'high';
    ag.drawImage(binToCanvas(bin, aw, ah), 0, 0, w, h);
    ag.filter = 'none';
    ag.globalCompositeOperation = 'destination-in';
    ag.drawImage(limit, bx, by, w, h, 0, 0, w, h);
  } else {
    if (mode === 'smart') used = 'region-fallback';
    ag.drawImage(limit, bx, by, w, h, 0, 0, w, h);
  }

  // 4. the layer: aligned + colour-matched take, cut to the alpha
  const out = mk(w, h);
  const og = ctxOf(out);
  og.drawImage(source, 0, 0, w, h);
  drawCover(og, take, w, h, -best.dx / s, -best.dy / s);
  if (Math.abs(off[0]) > 1 || Math.abs(off[1]) > 1 || Math.abs(off[2]) > 1) {
    const id = og.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) { d[i] += off[0]; d[i + 1] += off[1]; d[i + 2] += off[2]; }
    og.putImageData(id, 0, 0);
  }
  og.globalCompositeOperation = 'destination-in';
  og.drawImage(alpha, 0, 0);
  og.globalCompositeOperation = 'source-over';

  return { canvas: out, info: { mode: used, noise, changed, shift: [best.dx / s, best.dy / s], offset: off.map(Math.round) } };
}

/** Paste prepared layers onto the base. layers: [{ canvas, box }] in paint order (far → near). */
export function composite(baseImg, layers, scale = 1) {
  const [bw, bh] = dims(baseImg);
  const out = mk(bw * scale, bh * scale);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(baseImg, 0, 0, out.width, out.height);
  for (const L of layers) ctx.drawImage(L.canvas, L.box[0] * scale, L.box[1] * scale, L.box[2] * scale, L.box[3] * scale);
  return out;
}
