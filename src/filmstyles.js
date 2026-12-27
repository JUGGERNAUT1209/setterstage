// Film styles: how the finished picture is drawn. Plain data, no 3D and no React.
// A project keeps { base, name?, set } in `filmStyle`; `set` holds only what was changed from the style as it comes.
// The pictures sent to an AI model never go through this. A style's `words` can be handed to the model instead.

/** What can be turned, with its range. A style says which of these it uses, and what "tex" means for it. */
export const DIALS = { line: ['Line weight', 0, 2.5], tex: ['Texture', 0, 2], grain: ['Grain', 0, 0.3], sat: ['Colour', 0, 2], con: ['Contrast', 0.5, 1.8] };
export const TONES3 = { ink: 'Ink', paper: 'Paper', accent: 'Second colour' };

const S = (label, kind, about, words, set, uses, tex, tones) => ({ label, kind, about, words, set: { line: 0, tex: 1, grain: 0, sat: 1, con: 1, ink: '#1b1a1e', paper: '#ffffff', accent: '#e8553d', ...set }, uses, tex, tones });
export const STYLES = {
  natural: { label: 'Natural', kind: 'photo', about: 'The stage as the film camera sees it.', words: '', set: {}, uses: [] },
  film: S('Film stock', 'photo', 'Warm highlights, soft glow and fine grain.', 'shot on 35mm colour negative film, fine grain, warm halation around lights', { grain: 0.06, con: 1.06 }, ['tex', 'grain', 'sat', 'con'], 'Glow'),
  blockbuster: S('Blockbuster', 'photo', 'Teal shadows, orange light, long flares.', 'big-budget feature film grade, teal shadows and warm orange light, anamorphic lens flares', { con: 1.16, sat: 1.1, grain: 0.025 }, ['tex', 'grain', 'sat', 'con'], 'Flares'),
  noir: S('Noir', 'photo', 'Hard black and white with deep corners.', '1940s film noir, high-contrast black and white, deep shadows', { con: 1.28, grain: 0.09, ink: '#07070a', paper: '#f4f1ea' }, ['tex', 'grain', 'con'], 'Dark corners', { ink: 'Shadows', paper: 'Lights' }),
  super8: S('Home movie', 'photo', 'Faded colour, light leaks, dust and a shaky gate.', 'faded Super 8 home movie, light leaks, dust, soft focus', { grain: 0.13, sat: 0.86 }, ['tex', 'grain', 'sat', 'con'], 'Wear'),
  tape: S('Videotape', 'photo', 'Smeared colour, scan lines and tracking noise.', '1980s VHS videotape, smeared colour, scan lines', { grain: 0.07, sat: 1.25 }, ['tex', 'grain', 'sat', 'con'], 'Damage'),
  cel: S('Cel cartoon', 'drawn', 'Flat painted colour with clean ink lines.', 'hand-painted cel animation, flat colour, clean ink outlines', { line: 1, sat: 1.12, con: 1.05, ink: '#241c22' }, ['line', 'tex', 'sat', 'con'], 'Shading steps', { ink: 'Line' }),
  comic: S('Comic book', 'drawn', 'Heavy ink and printed dots.', 'printed comic book panel, heavy black inks, halftone dots', { line: 1.4, sat: 1.15, con: 1.12, ink: '#141014', paper: '#fff3d9' }, ['line', 'tex', 'sat', 'con'], 'Dots', { ink: 'Line', paper: 'Paper' }),
  pencil: S('Pencil storyboard', 'drawn', 'Graphite lines and hatching on paper.', 'pencil storyboard drawing on paper, graphite hatching', { line: 1, sat: 0.3, ink: '#2c2b30', paper: '#f6f1e6' }, ['line', 'tex', 'sat'], 'Hatching', { ink: 'Pencil', paper: 'Paper' }),
  watercolour: S('Watercolour', 'drawn', 'Pooled washes on rough paper.', 'loose watercolour illustration, pooled pigment, rough paper', { line: 0.55, sat: 1.2, ink: '#4a4250', paper: '#fdf8ee' }, ['line', 'tex', 'sat'], 'Pooling', { ink: 'Line', paper: 'Paper' }),
  engraving: S('Engraving', 'drawn', 'Cut lines that swell with the shadow.', 'nineteenth-century steel engraving, fine parallel lines, sepia ink on cream paper', { line: 0.8, ink: '#2b1d14', paper: '#f3e6cc', con: 1.15 }, ['line', 'tex', 'con'], 'Line density', { ink: 'Ink', paper: 'Paper' }),
  screenprint: S('Screen print', 'drawn', 'Three inks, slightly out of line.', 'three-colour screen-printed poster, slight misregistration, halftone', { line: 0, con: 1.2, ink: '#1d2a4d', accent: '#f0624d', paper: '#f7ead0' }, ['tex', 'con'], 'Misprint', { ink: 'Dark ink', accent: 'Bright ink', paper: 'Paper' }),
  blueprint: S('Blueprint', 'drawn', 'White construction lines on blue.', 'architectural blueprint, white construction lines on deep blue', { line: 1, ink: '#eaf4ff', paper: '#15407f', accent: '#ffd66b' }, ['line', 'tex'], 'Grid', { ink: 'Line', paper: 'Sheet', accent: 'People' }),
  neon: S('Neon', 'drawn', 'Glowing outlines in the dark.', 'glowing neon outlines in darkness, magenta and cyan', { line: 1, sat: 1.2, ink: '#28d7ff', accent: '#ff3fa4', paper: '#07060f' }, ['line', 'tex', 'sat'], 'Glow', { ink: 'Set', accent: 'People', paper: 'Dark' }),
  pixel: S('Pixel game', 'drawn', 'Big square pixels and few colours.', '16-bit pixel art, limited palette, dithering', { line: 0.8, sat: 1.2, con: 1.08, ink: '#1a1426' }, ['line', 'tex', 'sat', 'con'], 'Pixel size', { ink: 'Line' }),
};
export const MODES = Object.keys(STYLES);
const hex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
/** Only settings that exist, inside their range. */
export function cleanSet(base, set) {
  const st = STYLES[base], out = {};
  for (const k of st?.uses || []) if (set?.[k] != null && Number.isFinite(+set[k])) out[k] = Math.min(DIALS[k][2], Math.max(DIALS[k][1], +set[k]));
  for (const k of Object.keys(st?.tones || {})) if (hex(set?.[k])) out[k] = set[k];
  return out;
}
/** A stored style with everything filled in, or null for the natural picture. */
export function styleOf(fs) {
  const st = STYLES[fs?.base];
  if (!st || fs.base === 'natural') return null;
  return { base: fs.base, mode: MODES.indexOf(fs.base), drawn: st.kind === 'drawn', ...st.set, ...cleanSet(fs.base, fs.set) };
}
export const styleName = (fs) => fs?.name || STYLES[fs?.base]?.label || STYLES.natural.label;
/** Find a style by what someone calls it: one of their own first, then a built-in one. */
export function findStyle(name, own = []) {
  const n = String(name || '').trim().toLowerCase(), hit = (l) => l === n;
  const mine = own.find((s) => hit(s.name.toLowerCase())); if (mine) return { base: mine.base, name: mine.name, set: { ...mine.set } };
  const base = MODES.find((k) => k === n || hit(STYLES[k].label.toLowerCase())); return base ? { base, set: {} } : null;
}
