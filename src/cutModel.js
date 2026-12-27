// What a shot's place in the cut means, as plain functions: pieces, speed, dissolves. The Cut page,
// the export and the tools an agent uses all go through here.
//   shot.cut = { url, skip, in, dur, speed, parts, mix, fadeIn, fadeOut, look, vol }
// A shot is one piece until it is split; then `parts` holds [{ id, in, dur, speed }] in order.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (v) => Math.round(v * 100) / 100;
export const MIN = 0.25; // shortest piece, in seconds
let count = 0;
const newId = () => `p${Date.now().toString(36)}${(count++).toString(36)}`;

/** A shot's pieces with their real times. `srcDur` is null for a still, which can hold as long as you like. */
export function pieces(cut, srcDur) {
  const c = cut || {}, still = srcDur == null;
  return (c.parts?.length ? c.parts : [{ id: null, in: c.in, dur: c.dur, speed: c.speed }]).map((p) => {
    const speed = still ? 1 : clamp(+p.speed || 1, 0.25, 4);
    const inn = still ? 0 : clamp(+p.in || 0, 0, Math.max(0, srcDur - 0.1));
    const most = still ? 600 : (srcDur - inn) / speed;
    return { id: p.id, in: inn, speed, dur: Math.max(0.04, r2(Math.min(+p.dur || (still ? 3 : most), most))), most };
  });
}
/** Change one piece. `n` is its place in the shot. */
export function patchPiece(cut, n, patch) {
  const c = { ...(cut || {}) };
  if (!c.parts?.length) return { ...c, ...patch };
  return { ...c, parts: c.parts.map((p, i) => (i === n ? { ...p, ...patch } : p)) };
}
/** Cut piece `n` in two, `x` seconds into it. null when there is no room. */
export function splitPiece(cut, srcDur, n, x) {
  const all = pieces(cut, srcDur), p = all[n];
  if (!p || x < MIN - 1e-6 || p.dur - x < MIN - 1e-6) return null;
  const { in: _i, dur: _d, speed: _s, ...c } = cut || {};
  const parts = all.map((q) => ({ id: q.id || newId(), in: q.in, dur: q.dur, speed: q.speed }));
  parts.splice(n, 1, { ...parts[n], dur: r2(x) }, { ...parts[n], id: newId(), in: srcDur == null ? 0 : p.in + x * p.speed, dur: r2(p.dur - x) });
  return { ...c, parts };
}
/** Take piece `n` out. The last one left cannot go: leave the shot out instead. */
export function removePiece(cut, n) {
  if (!(cut?.parts?.length > 1)) return null;
  const { parts, ...c } = cut, left = parts.filter((_, i) => i !== n);
  if (left.length > 1) return { ...c, parts: left };
  const { in: i, dur, speed } = left[0];
  return { ...c, in: i, dur, speed };
}
/** Use another take in the same place. Trims belong to the old one; the shot's joins and look stay. */
export function swapMedia(cut, url) {
  const { in: _i, dur: _d, speed: _s, parts: _p, ...c } = cut || {};
  return { ...c, url };
}

/**
 * Lay the shots end to end. entries: [{ shot, media, kind, srcDur, ... }] → one item per piece, with
 * `start` on the timeline. A dissolve can be no longer than the pictures on both sides allow.
 */
export function layOut(entries) {
  let at = 0, prev = null;
  return entries.flatMap(({ shot, ...e }) => {
    const c = shot.cut || {}, skip = !!c.skip || e.kind === 'empty';
    const all = pieces(c, e.kind === 'clip' ? e.srcDur : null);
    return all.map((p, n) => {
      const it = { ...e, shot, id: p.id || shot.id, n, of: all.length, in: p.in, speed: p.speed, dur: p.dur, most: p.most, skip, start: at, vol: c.vol ?? 1, look: c.look || null };
      it.mix = !skip && !n && c.mix && prev ? r2(Math.min(+c.mix, p.dur / 2, prev.dur - prev.mix)) : 0;
      it.fadeIn = !n && !it.mix && c.fadeIn ? Math.min(+c.fadeIn, p.dur / 2) : 0;
      it.fadeOut = n === all.length - 1 && c.fadeOut ? Math.min(+c.fadeOut, p.dur / 2) : 0;
      if (!skip) { at += it.dur; prev = it; }
      return it;
    });
  });
}
/** What the export needs to know about each item. */
export const forExport = (it) => ({ url: it.media.url, kind: it.kind, in: it.in, dur: it.dur, speed: it.speed, mix: it.mix, fadeIn: it.fadeIn, fadeOut: it.fadeOut, look: it.look, vol: it.vol });
/** Where the next voice clip goes: straight after the last one. */
export const voiceEnd = (voice) => (voice || []).reduce((m, v) => Math.max(m, (v.at || 0) + (v.duration || 0)), 0);
