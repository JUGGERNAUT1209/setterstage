// Sound for a film, made from nothing but arithmetic: a small score that follows the cut, sounds of
// the place, single effects and footsteps. No samples, no models, no account, nothing to license.
// renderSound() is pure and slow (seconds), so soundJob() runs it in a worker.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export const RATE = 44100;
const TAU = Math.PI * 2, hz = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const random = (seed) => { let s = (Math.abs(Math.round(seed)) % 2147483646) + 1; for (let i = 0; i < 5; i++) s = (s * 16807) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// ---------- a stereo track and what goes on it
class Track {
  constructor(seconds) { this.n = Math.ceil(seconds * RATE); this.l = new Float32Array(this.n); this.r = new Float32Array(this.n); }
  /** Lay a mono sound down. pan: -1 left, 1 right, at equal loudness all the way across. */
  put(t, buf, gain = 1, pan = 0) {
    const a = Math.round(t * RATE), p = (clamp(pan, -1, 1) + 1) * Math.PI / 4, gl = Math.cos(p) * gain, gr = Math.sin(p) * gain;
    for (let i = Math.max(0, -a), e = Math.min(buf.length, this.n - a); i < e; i++) { this.l[a + i] += buf[i] * gl; this.r[a + i] += buf[i] * gr; }
  }
  mix(o, g = 1) { for (let i = 0; i < this.n; i++) { this.l[i] += o.l[i] * g; this.r[i] += o.r[i] * g; } return this; }
}
const make = (d, f) => { const o = new Float32Array(Math.max(1, Math.round(d * RATE))); for (let i = 0; i < o.length; i++) o[i] = f(i / RATE, i); return o; };
/** Second-order filter over a whole sound. */
function filter(buf, type, f, q = 0.707) {
  const w = TAU * Math.min(f, RATE * 0.45) / RATE, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const [b0, b1, b2] = type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [al, 0, -al];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) { const x = buf[i], y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; buf[i] = y; }
  return buf;
}
const noise = (d, rnd) => make(d, () => rnd() * 2 - 1);
/** Air: noise whose level falls towards the high end, the way wind, distance and rooms do. */
const brown = (d, rnd) => { let a = 0; return make(d, () => (a = (a + (rnd() * 2 - 1) * 0.06) * 0.994)); };
const shape = (buf, f) => { for (let i = 0; i < buf.length; i++) buf[i] *= f(i / RATE); return buf; };
const sum = (...bufs) => { const o = new Float32Array(Math.max(...bufs.map((b) => b.length))); for (const b of bufs) for (let i = 0; i < b.length; i++) o[i] += b[i]; return o; };
const times = (buf, g) => { for (let i = 0; i < buf.length; i++) buf[i] *= g; return buf; };
const edges = (d, i, o) => (x) => smooth(x / i) * smooth((d - x) / o);
/** Slow, never repeating movement around 1. */
const drift = (rnd, depth, rate) => { const p = [rnd(), rnd(), rnd()].map((x) => x * TAU); return (t) => 1 + depth * (0.5 * Math.sin(TAU * rate * t + p[0]) + 0.3 * Math.sin(TAU * rate * 2.37 * t + p[1]) + 0.2 * Math.sin(TAU * rate * 5.11 * t + p[2])); };

/** The loudest stretch of a sound (win seconds long), or all of it, in dB, with the deep end counted less, as the ear does. */
function heard(bufs, win, from = 170) {
  const w = win ? Math.max(1, Math.round(win * RATE)) : Infinity; let best = 0;
  const f = bufs.map((b) => filter(Float32Array.from(b), 'high', from)), n = f[0].length, h = Math.min(w, n) >> (win ? 1 : 0) || 1;
  for (let a = 0; a < n; a += h) { const e = Math.min(n, a + Math.min(w, n)); let s = 0; for (const b of f) for (let i = a; i < e; i++) s += b[i] * b[i]; best = Math.max(best, s / f.length / Math.min(w, n)); if (e === n) break; }
  return 10 * Math.log10(best + 1e-12);
}
const evenOut = (tr, db, win) => { const g = 10 ** ((db - heard([tr.l, tr.r], win)) / 20); times(tr.l, g); times(tr.r, g); return tr; };

/** A room: eight crossed delays that lose their highs as they go round. */
function room(src, { secs = 1.6, dark = 0.35, gain = 0.25, pre = 0.018 } = {}) {
  const len = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((n) => Math.round(n * 1.6)), D = len.map((n) => new Float32Array(n)), at = len.map(() => 0), lp = len.map(() => 0);
  const fb = len.map((n) => 10 ** (-3 * n / RATE / secs)), out = { l: new Float32Array(src.n), r: new Float32Array(src.n) }, p = Math.round(pre * RATE), v = new Float32Array(8);
  for (let i = p; i < src.n; i++) {
    let s = 0;
    for (let k = 0; k < 8; k++) { v[k] = D[k][at[k]]; s += v[k]; }
    s *= 0.25;
    for (let k = 0; k < 8; k++) { lp[k] += (v[k] - s - lp[k]) * (1 - dark); D[k][at[k]] = (k % 2 ? src.r[i - p] : src.l[i - p]) * 0.35 + lp[k] * fb[k]; if (++at[k] === len[k]) at[k] = 0; }
    out.l[i] = (v[0] - v[2] + v[4] - v[6]) * gain; out.r[i] = (v[1] - v[3] + v[5] - v[7]) * gain;
  }
  return out;
}

// ---------- instruments: (midi note, seconds held) → a sound that rings on a little
const TABLE = 2048;
const wave = (amps) => { const t = new Float32Array(TABLE + 1); amps.forEach((a, n) => { for (let i = 0; i <= TABLE; i++) t[i] += a * Math.sin(TAU * (n + 1) * i / TABLE); }); return t; };
const read = (t, ph) => { const x = (ph - Math.floor(ph)) * TABLE, i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };
const partials = (f, top, roll) => Array.from({ length: Math.max(1, Math.min(40, Math.floor(top / f))) }, (_, i) => roll(i + 1));
const PLAY = {
  piano(m, d, rnd, vel = 0.7) {
    const f = hz(m), end = Math.min(5, d + 0.5), o = new Float32Array(Math.round(end * RATE)), base = 0.45 + Math.max(0, m - 45) * 0.035;
    for (let n = 1; n <= Math.min(12, Math.floor(9000 / f)); n++) {
      const fn = n * f * Math.sqrt(1 + 0.00038 * n * n), a = n ** -(1.75 - vel * 0.7) * (n === 7 ? 0.3 : 1), dec = Math.exp(-base * (1 + 0.32 * n) / RATE), fast = Math.exp(-(6 + n) / RATE);
      for (const cent of [-0.0004, 0.0005]) { const w = TAU * fn * (1 + cent) / RATE, c = 2 * Math.cos(w); let y1 = 0, y0 = -Math.sin(w), e = a * 0.36, q = a * 0.2; for (let i = 0; i < o.length; i++) { const y = c * y1 - y0; y0 = y1; y1 = y; o[i] += y * (e + q); e *= dec; q *= fast; } }
    }
    const knock = filter(noise(0.03, rnd), 'low', 900); for (let i = 0; i < knock.length; i++) o[i] += knock[i] * 0.25 * vel * Math.exp(-i / 300);
    return shape(o, (x) => Math.min(1, x * 350) * smooth((end - x) / Math.min(0.45, end * 0.4)));
  },
  strings(m, d, rnd, vel = 0.6) {
    const f = hz(m), tail = 0.7, o = new Float32Array(Math.round((d + tail) * RATE)), t = wave(partials(f, 2200 + 3600 * vel, (n) => 1 / n ** 1.25)), rise = Math.min(0.55, d * 0.4);
    for (let p = 0; p < 4; p++) { let ph = rnd(); const det = 1 + (p - 1.5) * 0.0021 + (rnd() - 0.5) * 0.001, vr = 4.6 + rnd() * 1.1, vp = rnd() * TAU; for (let i = 0; i < o.length; i++) { const x = i / RATE; ph += f * det * (1 + 0.0035 * smooth(x / 0.8) * Math.sin(TAU * vr * x + vp)) / RATE; o[i] += read(t, ph) * 0.17; } }
    return shape(o, (x) => smooth(x / rise) * smooth((d + tail - x) / tail) * (0.86 + 0.14 * Math.sin(Math.PI * clamp(x / d))));
  },
  flute(m, d, rnd, vel = 0.6) {
    const f = hz(m), end = d + 0.12, t = wave([1, 0.32 * vel + 0.12, 0.16 * vel, 0.05]), air = filter(noise(end, rnd), 'band', f * 2, 1.2); let ph = 0;
    return make(end, (x, i) => { ph += f * (1 + 0.005 * smooth((x - 0.18) / 0.4) * Math.sin(TAU * 5.1 * x) - 0.012 * Math.exp(-x * 40)) / RATE; return smooth(x / 0.07) * smooth((end - x) / 0.13) * (0.5 * read(t, ph) * (1 + 0.1 * Math.sin(TAU * 5.1 * x)) + air[i] * 0.16); });
  },
  guitar(m, d, rnd, vel = 0.7) {
    const f = hz(m), per = RATE / f - 0.5, n = Math.floor(per), fr = per - n, line = filter(noise((n + 1) / RATE, rnd), 'low', 1200 + 4200 * vel), end = Math.min(4, d + 0.8), keep = 10 ** (-3 / (f * (3.6 - Math.min(2.6, m * 0.022)))); let k = 0, last = 0;
    const size = line.length;
    return make(end, (x) => { const a = line[k], b = line[(k + 1) % size], y = a + (b - a) * (1 - fr); const s = (y + last) * 0.5 * keep; last = y; line[k] = s; k = (k + 1) % size; return y * 0.9 * smooth((end - x) / 0.3); });
  },
  pizz(m, d, rnd, vel = 0.7) { const f = hz(m), t = wave(partials(f, 3200, (n) => 1 / n ** 1.9)); let ph = 0; return make(0.6, (x) => { ph += f * (1 + 0.012 * Math.exp(-x * 60)) / RATE; return Math.min(1, x * 700) * Math.exp(-x * (8 + m * 0.05)) * read(t, ph) * (0.5 + 0.3 * vel); }); },
  bell(m, d, rnd, vel = 0.6) { const w = TAU * hz(m), end = 2.4; return make(end, (x) => Math.min(1, x * 900) * smooth((end - x) / 0.6) * 0.42 * (Math.exp(-x * 2.2) * Math.sin(w * x) + 0.28 * vel * Math.exp(-x * 5) * Math.sin(w * 3.99 * x) + 0.12 * vel * Math.exp(-x * 11) * Math.sin(w * 9.1 * x))); },
  bass(m, d, rnd, vel = 0.7) { const f = hz(m), t = wave(partials(f, 1100, (n) => [1, 0.55, 0.28, 0.14][n - 1] || 0.4 / n ** 1.6)), end = d + 0.12, click = filter(noise(0.02, rnd), 'low', 1500); let ph = 0; return make(end, (x, i) => { ph += f / RATE; return Math.min(1, x * 160) * Math.exp(-x * 1.7) * smooth((end - x) / 0.12) * read(t, ph) * 0.7 + (i < click.length ? click[i] * 0.12 * vel : 0); }); },
  horn(m, d, rnd, vel = 0.6) { const f = hz(m), end = d + 0.3, soft = wave(partials(f, 900, (n) => 1 / n ** 1.4)), bright = wave(partials(f, 1500 + 2200 * vel, (n) => 1 / n)); let p1 = rnd(), p2 = rnd(); return make(end, (x) => { p1 += f * 0.9988 / RATE; p2 += f * 1.0012 / RATE; const b = smooth(x / 0.18) * vel * 0.7; return smooth(x / 0.09) * smooth((end - x) / 0.32) * 0.24 * ((read(soft, p1) + read(soft, p2)) * (1 - b) + (read(bright, p1) + read(bright, p2)) * b); }); },
};
const DRUM = {
  kick: () => make(0.45, (x) => Math.min(1, x * 500) * Math.exp(-x * 9) * Math.sin(TAU * (46 * x + 2.6 * (1 - Math.exp(-x * 34))))),
  timpani: (rnd) => { const n = filter(noise(0.08, rnd), 'low', 500); return make(1.6, (x, i) => Math.min(1, x * 300) * (Math.exp(-x * 2.8) * Math.sin(TAU * 73 * x) + 0.4 * Math.exp(-x * 4) * Math.sin(TAU * 110 * x)) * smooth((1.6 - x) / 0.4) * 0.7 + (i < n.length ? n[i] * 0.5 : 0)); },
  brush: (rnd) => shape(filter(noise(0.2, rnd), 'band', 5200, 0.6), (x) => Math.sin(Math.PI * clamp(x / 0.2)) ** 1.4 * 0.6),
  shaker: (rnd) => shape(filter(noise(0.09, rnd), 'high', 5500), (x) => smooth(x / 0.02) * Math.exp(-x * 45) * 0.6),
  tick: (rnd) => shape(filter(noise(0.05, rnd), 'band', 2600, 3), (x) => Math.exp(-x * 110) * 1.6),
  clap: (rnd) => shape(filter(noise(0.18, rnd), 'band', 1500, 1.1), (x) => (x < 0.024 ? Math.abs(Math.sin(x * 390)) : Math.exp(-(x - 0.024) * 26)) * 0.9),
};

// ---------- the score
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10] };
// bpm, beats in a bar, chords as steps of the scale, who plays the tune, who plays the pattern, how the bass moves, drums from which strength
export const MOODS = {
  calm: { scale: 'major', key: 60, bpm: 72, meter: 4, chords: [0, 4, 5, 3], lead: 'piano', figure: 'guitar', bass: 'long', busy: 0.35 },
  hopeful: { scale: 'major', key: 62, bpm: 96, meter: 4, chords: [0, 5, 3, 4], lead: 'piano', figure: 'guitar', bass: 'pulse', drums: 'soft', busy: 0.55 },
  sad: { scale: 'minor', key: 57, bpm: 62, meter: 4, chords: [0, 5, 2, 6], lead: 'piano', figure: 'piano', bass: 'long', busy: 0.25 },
  tense: { scale: 'minor', key: 50, bpm: 104, meter: 4, chords: [0, 0, 5, 4], lead: 'strings', figure: 'pizz', bass: 'pulse', drums: 'clock', busy: 0.15 },
  mystery: { scale: 'dorian', key: 50, bpm: 84, meter: 4, chords: [0, 3, 0, 4], seventh: true, lead: 'flute', figure: 'piano', bass: 'walk', drums: 'brush', busy: 0.4, offbeat: true },
  playful: { scale: 'major', key: 60, bpm: 126, meter: 4, chords: [0, 3, 4, 0], lead: 'flute', figure: 'pizz', bass: 'hop', drums: 'light', busy: 0.7, offbeat: true },
  adventure: { scale: 'mixolydian', key: 62, bpm: 116, meter: 4, chords: [0, 6, 3, 0], lead: 'horn', figure: 'strings', bass: 'pulse', drums: 'big', busy: 0.5 },
  romantic: { scale: 'major', key: 65, bpm: 92, meter: 3, chords: [0, 5, 1, 4], lead: 'strings', figure: 'piano', bass: 'long', busy: 0.4 },
  magical: { scale: 'lydian', key: 64, bpm: 84, meter: 3, chords: [0, 1, 0, 4], lead: 'bell', figure: 'bell', bass: 'long', busy: 0.45 },
};
/** How strongly the music plays through a stretch: [at its start, at its end]. */
export const FEELS = { silence: [0, 0], quiet: [0.28, 0.28], normal: [0.58, 0.58], building: [0.32, 0.95], full: [1, 1], fading: [0.6, 0.15] };
export const INSTRUMENTS = Object.keys(PLAY);
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** "C4", "F#3", "Bb5" or a MIDI number → a MIDI number; null when it is neither. */
export function midiOf(x) {
  if (Number.isFinite(+x) && x !== '' && x !== null) return +x >= 21 && +x <= 108 ? Math.round(+x) : null;
  const m = /^([a-g])([#b]?)(-?\d)$/i.exec(String(x).trim()); if (!m) return null;
  const n = (+m[3] + 1) * 12 + NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return n >= 21 && n <= 108 ? n : null;
}

/** Write the piece as a list of notes. Every stretch begins on a beat, so the music turns where the picture does. */
export function compose({ seconds, mood = 'calm', key, tempo, variation = 1, sections = [], notes = [], lead }) {
  const out = [], rnd = random(variation * 7919 + 13), base = MOODS[mood] || MOODS.calm;
  const say = (t, i, m, d, v, pan = 0) => { if (t < seconds - 0.05 && v > 0.01) out.push({ t: Math.max(0, t), i, m, d, v, pan }); };
  const list = (sections.length ? sections : [{ at: 0, feel: 'quiet' }, { at: seconds * 0.22, feel: 'normal' }, { at: seconds * 0.6, feel: 'full' }, { at: seconds * 0.85, feel: 'quiet' }]).filter((s) => s.at < seconds - 0.3).sort((a, b) => a.at - b.at);
  if (list[0] && list[0].at > 0.05) list.unshift({ at: 0, feel: 'quiet' });
  let bar = 0, motif = null, low = null, lastTune = null;
  list.forEach((s, si) => {
    const M = MOODS[s.mood] || base, feel = FEELS[s.feel] || FEELS.normal, end = list[si + 1]?.at ?? seconds, len = end - s.at, closing = si === list.length - 1;
    if (!feel[1] && !feel[0]) { bar = 0; return; }
    const scale = SCALES[M.scale], root = (midiOf(key) ?? M.key) % 12 + 12 * Math.floor(M.key / 12), step = (k, from = root) => from + 12 * Math.floor(k / 7) + scale[((k % 7) + 7) % 7];
    // bend the tempo a little so that a whole number of beats fills the stretch
    const want = 60 / clamp(+s.tempo || +tempo || M.bpm, 40, 190), count = Math.max(1, Math.round(len / want)), beat = len / count, bars = Math.ceil(count / M.meter);
    const power = (t) => feel[0] + (feel[1] - feel[0]) * clamp((t - s.at) / len), inst = PLAY[s.lead || lead] ? (s.lead || lead) : M.lead;
    if (!motif || s.mood) motif = rhythm(M, rnd);
    const from = out.length;
    for (let b = 0; b < bars; b++) {
      const t0 = s.at + b * M.meter * beat, left = Math.min(M.meter, count - b * M.meter), last = closing && b === bars - 1, d = M.chords[bar % M.chords.length], deg = last ? 0 : d, g = power(t0), hum = () => (rnd() - 0.5) * 0.014;
      const chord = [0, 2, 4, ...(M.seventh ? [6] : [])].map((k) => step(deg + k)), span = left * beat;
      // the chord itself, kept near where it was so that voices move by small steps
      chord.forEach((m, i) => { let n = m; while (n > root + 9) n -= 12; while (n < root - 4) n += 12; say(t0, 'strings', n, last ? Math.max(span, seconds - t0) : span, (M.lead === 'strings' ? 0.13 : 0.17) * (0.45 + 0.6 * g), i % 2 ? 0.45 : -0.45); if (g > 0.85 && i < 2) say(t0, 'strings', n + 12, span, 0.07 * g, i ? -0.6 : 0.6); });
      // bass
      const bm = (k) => { let n = step(deg + k, root - 24); while (n < 33) n += 12; while (n > 47) n -= 12; return n; };
      if (M.bass === 'long' || last || g < 0.35) say(t0, 'bass', bm(0), Math.min(span, 2.6), 0.3 * (0.5 + 0.5 * g));
      else if (M.bass === 'walk') for (let k = 0; k < left; k++) { let n = k === 0 ? bm(0) : k === left - 1 ? step(M.chords[(bar + 1) % M.chords.length], root - 24) - 1 : bm([0, 2, 4, 6][k % 4]); while (n < 33) n += 12; while (n > 50) n -= 12; if (n === low) n += 2; low = n; say(t0 + k * beat + hum(), 'bass', n, beat * 0.92, 0.34 * (0.6 + 0.4 * g)); }
      else if (M.bass === 'hop') for (let k = 0; k < left; k += 2) say(t0 + k * beat, 'bass', bm(k % 4 ? 4 : 0), beat * 0.5, 0.34 * (0.6 + 0.4 * g));
      else for (let k = 0; k < left; k += g > 0.7 ? 1 : 2) say(t0 + k * beat, 'bass', bm(0), beat * (g > 0.7 ? 0.85 : 1.7), (k ? 0.24 : 0.32) * (0.6 + 0.4 * g));
      // the pattern that keeps it moving
      if (!last && g > 0.22) {
        const notesUp = [...chord, chord[0] + 12, chord[1] + 12], pat = M.meter === 3 ? [0, 2, 3, 4, 3, 2] : [0, 2, 3, 1, 4, 2, 3, 1], sub = g > 0.5 && !M.offbeat ? 2 : 1;
        if (M.offbeat) for (let k = 0; k < left; k++) { if (M.bass === 'walk' ? k % 2 === 0 || rnd() < 0.35 : k % 2 === 0) continue; chord.slice(0, 3).forEach((m, i) => say(t0 + k * beat + (M.bass === 'walk' && rnd() < 0.4 ? beat / 2 : 0) + i * 0.004, M.figure, m > root + 12 ? m - 12 : m, beat * 0.5, 0.15 * (0.5 + 0.6 * g), (i - 1) * 0.3)); }
        else for (let k = 0; k < left * sub; k++) { const v = M.figure === 'strings' ? 0.1 : 0.17; say(t0 + k * beat / sub + hum(), M.figure, notesUp[pat[k % pat.length] % notesUp.length] + (M.figure === 'bell' ? 12 : 0), beat / sub * (M.figure === 'strings' ? 0.6 : 1.6), v * (k % (2 * sub) ? 0.72 : 1) * (0.45 + 0.6 * g) * (0.9 + rnd() * 0.2), ((k % 3) - 1) * 0.35); }
      }
      if (last) chord.forEach((m, i) => say(t0 + i * 0.035, M.figure === 'strings' ? 'piano' : M.figure, m + (i === 0 ? 0 : 0), 3.5, 0.2 * (0.6 + 0.4 * g), (i - 1) * 0.25));
      // drums
      if (M.drums && !last && g > 0.45) for (let k = 0; k < left; k++) {
        const t = t0 + k * beat, on = (i, v, at = 0, pan = 0) => out.push({ t: t + at, drum: i, v: v * g, pan });
        if (M.drums === 'soft') { if (k % 2 === 0) on('kick', 0.42); on('shaker', 0.11, beat / 2, 0.35); if (g > 0.75) on('shaker', 0.06, 0, 0.35); }
        if (M.drums === 'big') { if (k % 2 === 0) on('timpani', k ? 0.3 : 0.44); else on('clap', 0.13, 0, 0.2); if (g > 0.75) { on('kick', 0.34); on('kick', 0.18, beat / 2); } on('shaker', 0.09, beat / 2, 0.4); }
        if (M.drums === 'clock') { on('tick', 0.14, 0, 0.25); on('tick', 0.07, beat / 2, 0.25); if (k === 0) on('timpani', 0.3); }
        if (M.drums === 'brush') { on('brush', k % 2 ? 0.2 : 0.09, 0, 0.3); if (k % 2) on('brush', 0.08, beat * 0.66, 0.3); }
        if (M.drums === 'light') { if (k % 2) on('shaker', 0.16, 0, 0.3); if (k % 4 === 0) on('kick', 0.26); }
      }
      // the tune: one small idea, said, said again a little changed, answered, brought home
      const rests = g < 0.35 ? bar % 2 === 1 : bar % 4 === 3 && rnd() < 0.6;
      if (!rests && !last && g > 0.12) {
        const idea = motif[bar % 4], high = { piano: 12, flute: 12, bell: 12, guitar: 7, strings: 12, horn: 0, pizz: 12, bass: -12 }[inst]; let at = 0;
        idea.forEach(([dur, move], k) => {
          if (at >= left - 0.05) return;
          let pos = k === 0 || Number.isInteger(at) && at % 2 === 0 ? [0, 2, 4].map((c) => deg + c).flatMap((c) => [c - 7, c, c + 7]).reduce((m, c) => (Math.abs(c - ((lastTune ?? 3) + move)) < Math.abs(m - ((lastTune ?? 3) + move)) ? c : m)) : (lastTune ?? 2) + move;
          if (pos > 8) pos -= 7; if (pos < -2) pos += 7; lastTune = pos;
          const dd = Math.min(dur, left - at) * beat, v = 0.36 * (0.5 + 0.55 * g) * (k ? 0.9 : 1) * (0.93 + rnd() * 0.14);
          say(t0 + at * beat + hum(), inst, step(pos) + high, dd * 0.96, v * (inst === 'strings' ? 0.95 : 1), 0.08); if (g > 0.85 && inst !== 'bell') say(t0 + at * beat, 'bell', step(pos) + high + 12, dd, 0.07, -0.25);
          at += dur;
        });
      }
      if (last) say(t0, inst, step(0) + ({ horn: 0, bass: -12 }[inst] ?? 12), Math.max(1, seconds - t0 - 0.4), 0.28 * (0.6 + 0.4 * g), 0.08);
      bar++;
    }
    for (let k = from; k < out.length; k++) out[k].v *= 10 ** ((power(out[k].t) - 1) * 0.45); // quiet has to be quiet, or full means nothing
  });
  for (const n of notes) { const m = midiOf(n.note); if (m !== null) say(+n.at || 0, PLAY[n.instrument] ? n.instrument : 'piano', m, clamp(+n.seconds || 0.5, 0.05, 20), 0.36 * clamp(n.volume ?? 1, 0, 2), 0); }
  return out;
}
/** Four bars of one idea: A, A with its end changed, B, A again. Each note is [beats, steps from the note before]. */
function rhythm(M, rnd) {
  const pick = (a) => a[Math.floor(rnd() * a.length)], cells = M.meter === 3 ? [[2, 1], [1, 1, 1], [1.5, 0.5, 1], [3]] : [[1.5, 0.5, 2], [1, 1, 2], [0.5, 0.5, 1, 2], [2, 1, 1], [3, 1], [1, 0.5, 0.5, 2]];
  const calm = cells.filter((c) => c.length <= 2 + Math.round(M.busy * 3)), bar = () => pick(calm.length ? calm : cells).map((d, i) => [d, i ? pick([1, 1, -1, -1, 2, -2, 1]) : pick([0, 2, 4, -1])]);
  const A = bar(), B = bar(), A2 = A.map((n) => [...n]); A2[A2.length - 1][1] = pick([-2, 2, 3]); const home = A.map((n) => [...n]); home[home.length - 1][1] = -1;
  return [A, A2, B, home];
}
function perform(score, seconds) {
  const level = (b) => times(b, 10 ** ((-14 - heard([b], 0.15, 60)) / 20)); // so that the volumes in the score mean the same for every instrument
  const dry = new Track(seconds), rnd = random(4241), cache = new Map(), VEL = [0.35, 0.55, 0.75, 0.95];
  for (const n of score) {
    if (n.drum) { const k = `d:${n.drum}`; if (!cache.has(k)) cache.set(k, level(DRUM[n.drum](rnd))); dry.put(n.t, cache.get(k), n.v, n.pan); continue; }
    const vel = VEL.reduce((a, b) => (Math.abs(b - n.v * 2) < Math.abs(a - n.v * 2) ? b : a)), d = Math.round(Math.min(n.d, 14) * 10) / 10 || 0.1, k = `${n.i}:${n.m}:${d}:${vel}`;
    if (!cache.has(k)) cache.set(k, level(PLAY[n.i](n.m, d, rnd, vel))); dry.put(n.t, cache.get(k), n.v, n.pan);
  }
  return dry.mix(room(dry, { secs: 2.1, gain: 0.5 }));
}

// ---------- effects. bed: goes on for as long as it is told; the others have a length of their own.
// db: how loud it is heard at volume 1, over all of a bed or the loudest tenth of a second of anything else
const hit = (rnd, f, q, dec, g, d = 0.4) => shape(filter(noise(d, rnd), 'band', f, q), (x) => Math.min(1, x * 1500) * Math.exp(-x * dec) * g);
const tone = (f, dec, g, d = 1) => make(d, (x) => Math.min(1, x * 800) * Math.exp(-x * dec) * Math.sin(TAU * f * x) * g * smooth((d - x) / 0.03));
const scatter = (d, rnd, rate, one) => { const o = new Track(d); for (let t = -Math.log(1 - rnd()) / rate; t < d; t += -Math.log(1 - rnd() * 0.999) / rate) { const s = one(t); if (s) o.put(t, s.buf, s.g, s.pan ?? rnd() * 1.6 - 0.8); } return o; };
const wide = (d, f) => { const o = new Track(d); o.put(0, f(), 1, -0.8); o.put(0, f(), 1, 0.8); return o; };
const one = (buf) => { const o = new Track(buf.length / RATE); o.put(0, buf, Math.SQRT2, 0); return o; };
const SOLES = { stone: [[1700, 1.1, 85, 1.1], [120, 1, 60, 1.6]], wood: [[420, 2.2, 48, 2], [150, 1.6, 34, 2.2]], grass: [[2600, 0.5, 26, 0.5], [170, 0.9, 60, 0.6]], earth: [[700, 0.7, 40, 1.1], [130, 0.9, 50, 1.2]], gravel: [[3300, 0.7, 24, 0.9], [900, 0.8, 40, 0.8]], snow: [[1100, 0.8, 15, 0.9], [300, 0.9, 24, 0.8]], sand: [[1500, 0.5, 19, 0.6], [200, 0.8, 40, 0.5]], carpet: [[260, 0.9, 50, 1.2], [90, 1, 50, 0.8]], metal: [[1250, 7, 20, 2.4], [310, 5, 16, 2.4]], water: [[900, 0.7, 14, 1.2], [2400, 0.8, 18, 0.7]] };
export const SURFACES = Object.keys(SOLES);
const sole = (rnd, on, run) => { const heel = sum(...SOLES[on].map(([f, q, dec, g]) => hit(rnd, f * (0.88 + rnd() * 0.24), q, dec, g, 0.28))); if (run) return heel; const o = new Float32Array(Math.round(0.4 * RATE)); o.set(heel); const a = Math.round((0.055 + rnd() * 0.02) * RATE), toe = hit(rnd, SOLES[on][0][0] * 1.25, 0.7, 60, SOLES[on][0][3] * 0.4, 0.2); for (let i = 0; i < toe.length; i++) o[a + i] += toe[i]; return o; };
const bump = (rnd, g = 1) => times(sum(tone(74, 26, 1.1, 0.3), hit(rnd, 260, 0.9, 34, 1.6, 0.25)), g);
const rumble = (d, rnd, f = 180) => { const o = wide(d, () => times(filter(brown(d, rnd), 'low', f), 2.6)); return o; };
function rails(d, rnd, speed) { const o = rumble(d, rnd, 260); o.mix(wide(d, () => times(filter(noise(d, rnd), 'band', 700, 0.5), 0.09))); let t = 0.1; while (t < d) { const v = speed(t); if (v > 0.04) for (const k of [0, 0.085 / Math.max(0.35, v)]) o.put(t + k, sum(hit(rnd, 240, 2, 38, 1.2, 0.2), tone(82, 30, 0.5, 0.2)), 0.6 * Math.sqrt(v), 0); t += 0.62 / Math.max(0.22, v); } for (let i = 0; i < o.n; i++) { const g = 0.12 + 0.88 * smooth(speed(i / RATE)); o.l[i] *= g; o.r[i] *= g; } return o; }
const whistle = () => { const f = [440, 554.4, 659.3]; return make(1.5, (x) => edges(1.5, 0.08, 0.35)(x) * f.reduce((s, h) => s + Math.sin(TAU * h * x) + 0.4 * Math.sin(TAU * 2 * h * x) + 0.2 * Math.sin(TAU * 3 * h * x), 0) * 0.13 * (1 + 0.04 * Math.sin(TAU * 7 * x))); };
const pass = (d, rnd, f0, f1) => { const o = new Track(d), mid = d * 0.48, body = brown(d, rnd), hiss = filter(noise(d, rnd), 'band', 1100, 0.5); let ph = 0; for (let i = 0; i < o.n; i++) { const x = i / RATE, u = (x - mid) / (d * 0.13), g = 1 / (1 + u * u), pan = clamp(u / 4, -1, 1), f = f1 + (f0 - f1) * smooth(0.5 - u / 5); ph += f / RATE; const saw = 2 * (ph % 1) - 1, s = (body[i] * 2 + hiss[i] * 0.5 + Math.sin(TAU * ph) * 0.35 + saw * 0.08) * g * edges(d, 0.3, 0.5)(x), p = (pan + 1) * Math.PI / 4; o.l[i] = s * Math.cos(p); o.r[i] = s * Math.sin(p); } return o; };
const chirp = (rnd) => { const f = 2600 + rnd() * 1900, n = 1 + Math.floor(rnd() * 4), len = 0.06 + rnd() * 0.07, bend = (rnd() - 0.35) * 1500; return make(n * len * 1.5, (x) => { const k = x % (len * 1.5); return k > len ? 0 : Math.sin(Math.PI * k / len) ** 1.5 * Math.sin(TAU * (f + bend * k / len / 2) * k) * 0.5; }); };
const strike = (parts, d) => make(d, (x) => Math.min(1, x * 1500) * parts.reduce((s, [f, g, dec]) => s + g * Math.exp(-x * dec) * Math.sin(TAU * f * x), 0) * smooth((d - x) / 0.2));
export const EFFECTS = {
  // the place
  'room tone': { bed: true, db: -44, f: (d, r) => rumble(d, r, 240) },
  wind: { bed: true, db: -33, f: (d, r) => wide(d, () => { const a = brown(d, r), b = filter(noise(d, r), 'band', 480, 1.4), g = drift(r, 0.75, 0.13), h = drift(r, 1.2, 0.17); return make(d, (x, i) => (a[i] * 1.5 + b[i] * 0.42 * Math.max(0, h(x) - 0.35)) * Math.max(0.1, g(x))); }) },
  rain: { bed: true, db: -31, f: (d, r) => { const o = wide(d, () => { const n = filter(filter(noise(d, r), 'high', 900), 'low', 7500); return shape(n, drift(r, 0.15, 0.2)); }); o.mix(scatter(d, r, 70, () => ({ buf: hit(r, 1800 + r() * 4200, 5, 130, 2.6, 0.06), g: 0.2 + r() * 0.8 })), 0.55); return o; } },
  thunder: { secs: 5, db: -17, f: (d, r) => wide(d, () => { const n = filter(brown(d, r), 'low', 320), c = filter(noise(d, r), 'band', 900, 0.6), w = drift(r, 0.9, 1.4); return make(d, (x, i) => smooth(x / 0.05) * smooth((d - x) / 1.5) * (n[i] * 5 * Math.exp(-x * 0.75) * Math.max(0.15, w(x)) + c[i] * 0.5 * Math.exp(-x * 7))); }) },
  sea: { bed: true, db: -31, f: (d, r) => wide(d, () => { const low = brown(d, r), hi = filter(noise(d, r), 'band', 1500, 0.4), p = r() * 2; return make(d, (x, i) => { const u = ((x + p) % 7.4) / 7.4, w = smooth(u / 0.38) * (1 - smooth((u - 0.42) / 0.55)); return low[i] * (0.7 + 1.1 * w) + hi[i] * 0.6 * w ** 2; }); }) },
  stream: { bed: true, db: -33, f: (d, r) => { const o = wide(d, () => filter(noise(d, r), 'band', 900, 0.4)); for (const b of [o.l, o.r]) times(b, 0.35); o.mix(scatter(d, r, 26, () => { const f = 500 + r() * 1300; return { buf: make(0.06, (x) => Math.sin(Math.PI * x / 0.06) * Math.sin(TAU * (f + 5200 * x) * x) * 0.6), g: 0.1 + r() * 0.35 }; })); return o; } },
  birds: { bed: true, db: -37, f: (d, r) => scatter(d, r, 1.5, () => ({ buf: chirp(r), g: 0.12 + r() * 0.6 })).mix(rumble(d, r, 500), 0.12) },
  crickets: { bed: true, db: -40, f: (d, r) => { const o = new Track(d); for (const [f, pan, gap] of [[4300, -0.6, 0.62], [4650, 0.5, 0.81], [3950, 0.1, 1.13]]) o.put(0, make(d, (x) => { const k = (x + gap * 0.3) % gap; return k < 0.2 ? Math.sin(Math.PI * k / 0.2) * Math.max(0, Math.sin(TAU * 32 * k)) * Math.sin(TAU * f * x) * 0.5 : 0; }), 1, pan); return o; } },
  city: { bed: true, db: -36, f: (d, r) => { const o = wide(d, () => { const g = drift(r, 0.35, 0.09); return shape(filter(brown(d, r), 'low', 520), (x) => 2.1 * g(x)); }); return o.mix(scatter(d, r, 0.16, () => ({ buf: shape(filter(brown(4.5, r), 'band', 420, 0.5), (x) => Math.sin(Math.PI * clamp(x / 4.5)) ** 2 * 3.2), g: 0.5 }))); } },
  crowd: { bed: true, db: -34, f: (d, r) => wide(d, () => { const o = new Float32Array(Math.round(d * RATE)); for (let p = 0; p < 7; p++) { const f = 105 + r() * 120, F1 = 380 + r() * 380, F2 = 1000 + r() * 900, w = drift(r, 1.6, 0.8), s = 3 + r() * 2, q = r() * 9; let ph = r(); const v = make(d, (x) => { ph += f * (1 + 0.09 * Math.sin(TAU * 0.6 * x + q) + 0.03 * Math.sin(x * 7 + q)) / RATE; return (2 * (ph % 1) - 1) * Math.max(0, w(x) - 0.45) * Math.max(0, Math.sin(TAU * s * x + q) * 0.6 + 0.4); }); const a = filter(Float32Array.from(v), 'band', F1, 3), b = filter(v, 'band', F2, 4); for (let i = 0; i < o.length; i++) o[i] += a[i] * 0.42 + b[i] * 0.22; } return filter(o, 'low', 1500); }) },
  fire: { bed: true, db: -34, f: (d, r) => rumble(d, r, 300).mix(scatter(d, r, 11, () => ({ buf: hit(r, 900 + r() * 3200, 2.5, 150, 3, 0.05), g: r() ** 3 + 0.05, pan: r() - 0.5 })), 0.75) },
  engine: { bed: true, db: -33, f: (d, r) => { const g = drift(r, 0.06, 0.4); let ph = 0; const saw = filter(make(d, (x) => { ph += 38 * g(x) / RATE; return (2 * (ph % 1) - 1) + 0.6 * (2 * ((ph * 2.01) % 1) - 1); }), 'low', 260); return one(saw).mix(rumble(d, r, 200), 0.6); } },
  heartbeat: { bed: true, db: -40, f: (d) => { const o = new Track(d); for (let t = 0.1; t < d; t += 0.86) { o.put(t, tone(52, 17, 1.2, 0.35)); o.put(t + 0.27, tone(46, 20, 0.8, 0.35)); } return o; } },
  clock: { bed: true, db: -40, f: (d, r) => { const o = new Track(d); for (let t = 0.2, k = 0; t < d; t += 0.5, k++) o.put(t, hit(r, k % 2 ? 2350 : 2900, 7, 85, 3, 0.09), 1, 0.15); return o; } },
  typing: { bed: true, db: -35, f: (d, r) => { const o = new Track(d); for (let t = 0.05; t < d; t += 0.07 + r() * 0.13 + (r() < 0.12 ? 0.3 : 0)) o.put(t, sum(hit(r, 1900 + r() * 1400, 2, 110, 1.6, 0.08), hit(r, 320, 1.5, 80, 0.8, 0.08)), 0.5 + r() * 0.5, r() * 0.4 - 0.2); return o; } },
  applause: { bed: true, db: -28, f: (d, r) => scatter(d, r, 85, () => ({ buf: hit(r, 900 + r() * 1500, 1.4, 70, 1.6, 0.08), g: 0.25 + r() * 0.6 })) },
  'train running': { bed: true, db: -28, f: (d, r) => rails(d, r, () => 1) },
  // things that happen
  'train arriving': { secs: 6, db: -22, f: (d, r) => { const o = rails(d, r, (t) => Math.max(0, 1 - (t / (d * 0.86)) ** 1.6) * smooth(t / 1.5 + 0.12)); o.put(d * 0.52, shape(sum(filter(noise(d * 0.3, r), 'band', 2700, 22), filter(noise(d * 0.3, r), 'band', 3450, 26)), edges(d * 0.3, 0.6, 0.3)), 1.1, 0.1); o.put(d * 0.84, shape(filter(noise(d * 0.16, r), 'high', 1500), (x) => smooth(x / 0.02) * Math.exp(-x * 4.5) * 0.5), 0.8, 0.1); return o; } },
  'train leaving': { secs: 6, db: -24, f: (d, r) => { const o = rails(d, r, (t) => 0.12 + 0.88 * smooth(t / (d * 0.75))); for (const b of [o.l, o.r]) shape(b, (x) => 0.03 + 0.97 * (1 - smooth((x / d - 0.3) / 0.65)) ** 1.5); return o; } },
  'train horn': { secs: 1.5, db: -20, f: () => one(whistle()) },
  'car passing': { secs: 4, db: -20, f: (d, r) => pass(d, r, 128, 96) },
  'car horn': { secs: 0.7, db: -21, f: () => one(make(0.7, (x) => edges(0.7, 0.02, 0.08)(x) * [392, 494].reduce((s, f) => s + Math.sin(TAU * f * x) + 0.5 * Math.sin(TAU * 2 * f * x) + 0.33 * Math.sin(TAU * 3 * f * x), 0) * 0.28)) },
  'phone ringing': { secs: 3, db: -22, f: (d) => one(make(d, (x) => { const c = x % 2; if (c > 1.1) return 0; const k = Math.floor(x / 0.05) % 2; return edges(1.1, 0.02, 0.05)(c) * (Math.sin(TAU * (k ? 1480 : 1245) * x) + 0.3 * Math.sin(TAU * 2 * (k ? 1480 : 1245) * x)) * 0.5; })) },
  'phone buzz': { secs: 1.6, db: -26, f: (d) => one(filter(make(d, (x) => (x % 0.8 < 0.5 ? edges(0.5, 0.02, 0.05)(x % 0.8) * (2 * ((x * 155) % 1) - 1) : 0)), 'band', 330, 1.2)) },
  doorbell: { secs: 2.2, db: -22, f: (d) => { const o = new Track(d); o.put(0, strike([[659, 0.6, 2.4], [1318, 0.2, 4], [1977, 0.08, 7]], 1.8)); o.put(0.55, strike([[523, 0.6, 2], [1046, 0.2, 3.6], [1569, 0.08, 6]], 1.6)); return o; } },
  bell: { secs: 4, db: -19, f: (d) => one(strike([[262, 0.35, 0.7], [524, 0.5, 0.9], [629, 0.35, 1.3], [786, 0.25, 1.8], [1048, 0.3, 2.4], [1572, 0.12, 4]], d)) },
  knock: { secs: 1, db: -20, f: (d, r) => { const o = new Track(d); [0, 0.2, 0.4].forEach((t, i) => o.put(t, sum(hit(r, 360, 2.6, 46, 2.6, 0.2), tone(140, 36, 0.8, 0.2)), 0.8 + i * 0.1)); return o; } },
  'door opening': { secs: 1.3, db: -26, f: (d, r) => { const o = new Track(d); o.put(0, sum(hit(r, 1900, 3, 95, 1.8, 0.1), hit(r, 500, 2, 60, 1.2, 0.12))); let ph = 0, g = 60; const creak = filter(make(0.95, (x) => { g = 62 + 46 * Math.sin(x * 2.9) + 16 * Math.sin(x * 21); ph += g / RATE; return ((ph % 1) < 0.07 ? 1 : 0) * edges(0.95, 0.15, 0.3)(x); }), 'band', 950, 5); o.put(0.18, creak, 1.5); return o; } },
  'door closing': { secs: 0.7, db: -20, f: (d, r) => { const o = new Track(d); o.put(0, bump(r, 1)); o.put(0.045, hit(r, 1700, 2.6, 85, 1.5, 0.12)); return o; } },
  thud: { secs: 0.6, db: -20, f: (d, r) => one(bump(r, 1)) },
  'put down': { secs: 0.4, db: -26, f: (d, r) => { const o = new Track(d); o.put(0, sum(hit(r, 420, 2, 55, 1.6, 0.18), tone(120, 42, 0.6, 0.16))); o.put(0.06, hit(r, 700, 2, 70, 0.7, 0.12)); return o; } },
  whoosh: { secs: 0.7, db: -23, f: (d, r) => { const n = noise(d, r); let a = 0, b = 0; return one(make(d, (x, i) => { const u = x / d, k = 0.02 + 0.22 * Math.sin(Math.PI * u) ** 2; a += (n[i] - a) * k; b += (a - b) * 0.012; return (a - b) * Math.sin(Math.PI * u) ** 2 * 1.9; })); } },
  splash: { secs: 1.3, db: -21, f: (d, r) => { const o = one(shape(filter(noise(d, r), 'band', 1300, 0.5), (x) => smooth(x / 0.03) * Math.exp(-x * 5) * 1.7)); return o.mix(scatter(d, r, 24, (t) => ({ buf: make(0.05, (x) => Math.sin(Math.PI * x / 0.05) * Math.sin(TAU * (800 + 9000 * x) * x)), g: 0.35 * Math.exp(-t * 2) }))); } },
  'glass breaking': { secs: 1.4, db: -19, f: (d, r) => { const o = one(shape(filter(noise(d, r), 'high', 3000), (x) => Math.exp(-x * 26) * 1.3)); for (let i = 0; i < 26; i++) { const f = 2300 + r() * 5200; o.put((r() ** 2) * 0.75, strike([[f, 0.5, 16 + r() * 20], [f * 1.51, 0.25, 26]], 0.35), 0.1 + r() * 0.32, r() * 1.2 - 0.6); } return o; } },
  paper: { secs: 0.9, db: -28, f: (d, r) => { const o = new Track(d); for (let t = 0; t < d * 0.75; t += 0.02 + r() * 0.06) o.put(t, hit(r, 2500 + r() * 3000, 0.9, 60, 1.1, 0.09), 0.2 + r() * 0.7, r() * 0.4 - 0.2); return o; } },
  click: { secs: 0.15, db: -29, f: (d, r) => { const o = new Track(d); o.put(0, hit(r, 2600, 3, 160, 2.6, 0.05)); o.put(0.07, hit(r, 2000, 3, 190, 1.6, 0.05)); return o; } },
  pop: { secs: 0.2, db: -24, f: () => one(make(0.18, (x) => Math.min(1, x * 500) * Math.exp(-x * 34) * Math.sin(TAU * (330 + 2400 * x) * x))) },
  sparkle: { secs: 1.8, db: -24, f: (d, r) => { const o = new Track(d), n = [84, 86, 88, 91, 93, 96, 98, 100, 103]; n.forEach((m, i) => o.put(i * 0.07 + r() * 0.03, strike([[hz(m), 0.5, 5], [hz(m) * 2.76, 0.12, 11]], 1), 0.6, (i / n.length) * 1.4 - 0.7)); return o; } },
  impact: { secs: 3, db: -15, f: (d, r) => { const o = one(make(d, (x) => Math.min(1, x * 300) * Math.exp(-x * 2) * Math.sin(TAU * (38 * x + 3.5 * (1 - Math.exp(-x * 16)))) * 1.1 * smooth((d - x) / 0.5))); o.put(0, shape(filter(noise(1.2, r), 'low', 900), (x) => Math.exp(-x * 7) * 0.9)); return o; } },
};

/** What renderSound understands, for the app and for agents. */
export const soundInfo = () => ({ moods: Object.keys(MOODS), feels: Object.keys(FEELS), instruments: INSTRUMENTS, surfaces: SURFACES, effects: Object.keys(EFFECTS), beds: Object.keys(EFFECTS).filter((k) => EFFECTS[k].bed) });
/** Sound brought from elsewhere (interleaved stereo samples) as a track. */
const brought = (pcm, d) => { const n = Math.min(pcm.length >> 1, Math.round(d * RATE)), o = new Track(n / RATE); for (let i = 0; i < Math.min(n, o.n); i++) { o.l[i] = pcm[2 * i]; o.r[i] = pcm[2 * i + 1]; } return o; };

const LOUD = (tr, a = 0, b = tr.n) => { let s = 0; for (let i = a; i < b; i++) s += tr.l[i] ** 2 + tr.r[i] ** 2; return 10 * Math.log10(s / Math.max(1, 2 * (b - a)) + 1e-9); };
/** Bring a track to a level (dB, measured over the parts that sound) and round off peaks instead of clipping them. */
function settle(tr, db) {
  const w = RATE >> 1, parts = []; for (let a = 0; a + w <= tr.n; a += w) { const v = LOUD(tr, a, a + w); if (v > -60) parts.push(10 ** (v / 10)); }
  const g = db == null || !parts.length ? 1 : 10 ** ((db - 10 * Math.log10(parts.reduce((s, x) => s + x, 0) / parts.length)) / 20);
  for (const b of [tr.l, tr.r]) for (let i = 0; i < tr.n; i++) { const x = b[i] * g, a = Math.abs(x); b[i] = a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
  return tr;
}
export function wav(tr) {
  const o = Buffer.alloc(44 + tr.n * 4); o.write('RIFF', 0); o.writeUInt32LE(36 + tr.n * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(RATE, 24); o.writeUInt32LE(RATE * 4, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(tr.n * 4, 40);
  for (let i = 0; i < tr.n; i++) { o.writeInt16LE(Math.round(clamp(tr.l[i], -1, 1) * 32767), 44 + i * 4); o.writeInt16LE(Math.round(clamp(tr.r[i], -1, 1) * 32767), 46 + i * 4); }
  return o;
}
/**
 * spec: { seconds, music: { mood, ... } | null, effects: [{ sound or pcm, at, seconds, volume, pan }], steps: [{ t, g, pan, run, on }], marks: [seconds] }
 * → { music, effects: WAV buffers or null, levels: per mark, in dB, what each track does there }
 */
export function renderSound(spec) {
  const T = spec.seconds, out = { music: null, effects: null }, marks = [...(spec.marks || [0]), T], measure = (tr) => marks.slice(0, -1).map((a, i) => { const e = Math.min(tr.n, Math.round(marks[i + 1] * RATE)), b = Math.min(e - 1, Math.round(a * RATE)); return Math.max(-90, Math.round(heard([tr.l.subarray(b, e), tr.r.subarray(b, e)], 0))); });
  const levels = {};
  if (spec.music) {
    const tr = settle(perform(compose({ ...spec.music, seconds: T }), T), -21), fade = Math.min(1.4, T / 4);
    for (let i = 0; i < tr.n; i++) { const g = smooth((T - i / RATE) / fade); tr.l[i] *= g; tr.r[i] *= g; }
    out.music = wav(tr); levels.music = measure(tr);
  }
  if (spec.effects?.length || spec.steps?.length) {
    const near = new Track(T), beds = new Track(T), rnd = random(97);
    (spec.effects || []).forEach((e, i) => {
      if (e.at >= T) return;
      if (e.pcm) { const d = +e.seconds || e.pcm.length / 2 / RATE, tr = brought(e.pcm, d), g = clamp(e.volume ?? 1, 0, 2), a = Math.round(e.at * RATE), p = clamp(+e.pan || 0, -1, 1), end = edges(tr.n / RATE, 0.004, 0.03); for (let k = 0; k < tr.n && a + k < beds.n; k++) { const s = g * end(k / RATE); beds.l[a + k] += tr.l[k] * s * Math.min(1, 1 - p); beds.r[a + k] += tr.r[k] * s * Math.min(1, 1 + p); } return; }
      const E = Object.hasOwn(EFFECTS, e.sound) && EFFECTS[e.sound]; if (!E) return;
      const d = clamp(+e.seconds || (E.bed ? T - e.at : E.secs), 0.1, T + 1), r = random(1000 + i * 37), tr = evenOut(E.f(E.bed || e.seconds ? d : E.secs, r), E.db, E.bed ? 0 : 0.1), g = clamp(e.volume ?? 1, 0, 2), to = E.bed ? beds : near, a = Math.round(e.at * RATE), p = clamp(+e.pan || 0, -1, 1);
      const edge = E.bed ? edges(d, Math.min(0.5, d / 4), Math.min(0.8, d / 3)) : (x) => smooth((tr.n / RATE - x) / 0.03);
      for (let k = 0; k < tr.n && a + k < to.n; k++) { const s = g * edge(k / RATE); to.l[a + k] += tr.l[k] * s * Math.min(1, 1 - p); to.r[a + k] += tr.r[k] * s * Math.min(1, 1 + p); }
    });
    let foot; for (const s of spec.steps || []) near.put(s.t - 0.004, times(foot = sole(rnd, SOLES[s.on] ? s.on : 'stone', s.run), 10 ** ((-19 - heard([foot], 0.05)) / 20)), s.g * (0.85 + rnd() * 0.3), s.pan);
    const all = near.mix(room(near, { secs: 0.55, dark: 0.5, gain: 0.35, pre: 0.008 })).mix(beds);
    filter(all.l, 'high', 55); filter(all.r, 'high', 55); // rumble too deep to hear only eats up level
    settle(all, null); out.effects = wav(all); levels.effects = measure(all);
  }
  return { ...out, levels };
}
export const soundJob = (spec) => new Promise((resolve, reject) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { sound: spec } });
  w.once('message', (m) => (m.error ? reject(new Error(m.error)) : resolve({ ...m, music: m.music && Buffer.from(m.music), effects: m.effects && Buffer.from(m.effects) })));
  w.once('error', reject); w.once('exit', (c) => c && reject(new Error('The sound maker stopped')));
});
if (!isMainThread && workerData?.sound) { try { parentPort.postMessage(renderSound(workerData.sound)); } catch (e) { parentPort.postMessage({ error: e.message }); } }
