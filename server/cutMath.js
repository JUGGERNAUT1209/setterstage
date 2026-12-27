// The arithmetic of the cut, shared by the page (preview) and the server (export) so both agree.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4];
export const LOOK_KEYS = [['exposure', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Colour'], ['warmth', 'Warmth']];

/**
 * A look ({ exposure, contrast, saturation, warmth }, each -100 to 100) as two colour matrices applied
 * one after the other, rows of [r, g, b, offset]. null when it changes nothing. Every value stays
 * within -2..2, the range ffmpeg's colorchannelmixer takes.
 */
export function lookMatrices(look) {
  const v = Object.fromEntries(LOOK_KEYS.map(([k]) => [k, clamp(+look?.[k] || 0, -100, 100) / 100]));
  if (!Object.values(v).some(Boolean)) return null;
  const L = [0.2126, 0.7152, 0.0722], s = v.saturation < 0 ? 1 + v.saturation : 1 + v.saturation * 0.6;
  const tint = [1 + 0.15 * v.warmth, 1, 1 - 0.15 * v.warmth];
  const first = [0, 1, 2].map((r) => [...L.map((l, c) => tint[r] * (l * (1 - s) + (r === c ? s : 0))), 0]);
  const c = 1 + v.contrast * 0.3, k = 2 ** (v.exposure * 0.6) * c, o = 0.5 * (1 - c);
  return [first, [0, 1, 2].map((r) => [0, 1, 2].map((x) => (x === r ? k : 0)).concat(o))];
}
/** For an SVG feColorMatrix. */
export const svgMatrix = (m) => m.map(([r, g, b, o]) => [r, g, b, 0, o].map((x) => +x.toFixed(5)).join(' ')).concat('0 0 0 1 0').join(' ');
/** For ffmpeg: the offset rides on the alpha channel, which is always full. */
export const ffMatrix = (m) => `colorchannelmixer=${m.flatMap((row, i) => row.map((x, j) => `${'rgb'[i]}${'rgba'[j]}=${x.toFixed(5)}`)).join(':')}`;

export const DUCK = { low: 0.25, ramp: 0.4 };
/** Stretches of time with a voice in them. Close neighbours join, so music does not pump between them. */
export function voiceSpans(voice, total = Infinity) {
  const out = [];
  for (const v of [...(voice || [])].filter((x) => x.duration > 0).sort((a, b) => (a.at || 0) - (b.at || 0))) {
    const a = v.at || 0, b = Math.min(total, a + v.duration), last = out[out.length - 1];
    if (a >= total) continue;
    if (last && a - last[1] < DUCK.ramp * 3) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
/** Music level (0..1) at a moment, with the drop under speech. */
export function duckAt(t, spans) {
  const r = DUCK.ramp;
  const d = spans.reduce((m, [a, b]) => Math.max(m, clamp(Math.min((t - a + r) / r, (b + r - t) / r), 0, 1)), 0);
  return 1 - (1 - DUCK.low) * d;
}
/** The same curve written for ffmpeg's volume filter. */
export const duckExpr = (gain, spans) => {
  if (!spans.length) return String(gain);
  const r = DUCK.ramp, sum = spans.map(([a, b]) => `clip(min((t-${(a - r).toFixed(3)})/${r},(${(b + r).toFixed(3)}-t)/${r}),0,1)`).join('+');
  return `${gain}*(1-${1 - DUCK.low}*(${sum}))`;
};
/** How visible an item is at `x` seconds into it, from its own fades (0 = black). */
export const fadeAt = (it, x) => Math.min(1, it.fadeIn ? x / it.fadeIn : 1, it.fadeOut ? (it.dur - x) / it.fadeOut : 1);
