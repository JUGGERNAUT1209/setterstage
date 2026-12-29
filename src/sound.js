// Sound for the film from a short recipe: music that turns where the picture does, effects tied to moments in shots,
// and footsteps read from the acting. The recipe is kept with the project, so the sound can be made again when the cut changes.
import { useStore, cutItems, orderedShots } from './store.js';
import { api } from './api.js';
import { footfalls } from './animate.js';
import { cameraNow, secsOf } from './staging.js';
import { RECORDING } from './playblast.js';

const low = (s) => String(s ?? '').trim().toLowerCase(), r2 = (v) => Math.round(v * 100) / 100, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (v, a, b, d) => (v !== null && v !== '' && Number.isFinite(+v) ? clamp(+v, a, b) : d);
const FLOOR = { grass: 'grass', paving: 'stone', sand: 'sand', snow: 'snow', wood: 'wood', earth: 'earth', asphalt: 'stone' }, TIME = { room: 'wood', day: 'grass', golden: 'earth' };
const inCut = (project) => cutItems(project).filter((i) => !i.skip);
/** A mark of everything the sound was timed to. When it changes, the sound is out of date. */
export const soundMark = (project) => JSON.stringify(inCut(project).map((i) => [i.shot.id, r2(i.start), r2(i.in), i.dur, i.speed, i.media?.stamp || null]));
export const soundIsOld = (project) => !!project.cutSound && project.cutSound.mark !== soundMark(project);

/** `at` seconds into a shot → seconds into the film, or null when that moment is cut away. */
export function filmTime(items, shotId, at) {
  for (const i of items) if (i.shot.id === shotId && at >= i.in - 0.02 && at < i.in + i.dur * i.speed) return i.start + Math.max(0, at - i.in) / i.speed;
  return null;
}
/** Every footstep heard in the cut: when, how near, where across the picture, and on what. Only for shots recorded from the stage. */
export function stepsOf(items, surface, volume = 1) {
  const out = [];
  for (const i of items) {
    if (i.kind !== 'clip' || i.media.pipeline !== RECORDING) continue;
    const s = i.shot, secs = secsOf(s), on = surface || FLOOR[s.backdrop?.ground] || TIME[s.backdrop?.time] || 'stone';
    for (const f of footfalls(s, secs)) {
      if (f.t < i.in || f.t >= i.in + i.dur * i.speed) continue;
      const c = cameraNow(s, f.t, secs), dx = c.target[0] - c.position[0], dz = c.target[2] - c.position[2], L = Math.hypot(dx, dz) || 1, x = f.p[0] - c.position[0], z = f.p[2] - c.position[2];
      const side = (-x * dz + z * dx) / L, far = Math.hypot(x, z, c.position[1] - f.p[1]);
      out.push({ t: r2(i.start + (f.t - i.in) / i.speed), g: r2(clamp((4.5 / Math.max(1.5, far)) ** 0.8, 0.12, 1.5) * f.g * volume), pan: r2(clamp(side / Math.max(1.5, far) * 1.3, -0.9, 0.9)), run: f.run, on });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The recipe, laid on the cut as it stands now. */
export function layOutSound(project, recipe) {
  const items = inCut(project), total = items.reduce((n, i) => n + i.dur, 0), warnings = [], shots = orderedShots(project);
  const find = (w) => (w === undefined || w === null || w === '' ? null : shots.find((x) => low(x.code) === low(w)) || shots.find((x) => low(x.shot.name) === low(w)));
  const place = (e, what) => {
    if (e.shot === undefined || e.shot === null || e.shot === '') return { at: num(e.at, 0, total, 0), end: total };
    const s = find(e.shot); if (!s) { warnings.push(`${what}: there is no shot "${e.shot}"`); return null; }
    const mine = items.filter((i) => i.shot.id === s.shot.id), at = num(e.at, 0, 3600, null); if (!mine.length) { warnings.push(`${what}: shot ${s.code} is not in the cut`); return null; }
    const t = at === null ? mine[0].start : filmTime(items, s.shot.id, at); if (t === null) { warnings.push(`${what}: ${at} s is outside the part of shot ${s.code} that is used`); return null; }
    const last = mine.find((i) => t >= i.start - 0.01 && t < i.start + i.dur) || mine[0]; return { at: t, end: last.start + last.dur };
  };
  const m = recipe.music, music = m ? { mood: m.mood || 'calm', key: m.key, tempo: num(m.tempo, 40, 190, undefined), lead: m.lead, variation: num(m.variation, 1, 9999, 1),
    sections: (m.sections || []).map((s) => { const p = place(s, 'music'); return p && { at: p.at, feel: s.feel || 'normal', mood: s.mood, tempo: num(s.tempo, 40, 190, undefined), lead: s.lead }; }).filter(Boolean),
    notes: (m.notes || []).slice(0, 2000).map((n) => { const p = place(n, 'note'); return p && { at: p.at, note: n.note, seconds: num(n.seconds, 0.05, 20, 0.5), instrument: n.instrument, volume: num(n.volume, 0, 2, 1) }; }).filter(Boolean) } : null;
  const effects = (recipe.effects || []).slice(0, 200).map((e) => {
    const p = place(e, e.sound || e.file || 'effect'); if (!p) return null;
    const bed = e.file ? false : (recipe.beds || []).includes(low(e.sound));
    return { sound: low(e.sound) || undefined, file: e.file, at: r2(p.at), seconds: num(e.seconds, 0.1, 600, bed ? r2(p.end - p.at) : undefined), volume: num(e.volume, 0, 2, 1), pan: num(e.pan, -1, 1, 0) };
  }).filter(Boolean);
  const f = recipe.footsteps, steps = f ? stepsOf(items, typeof f === 'string' ? low(f) : null, num(recipe.footstepVolume, 0, 2, 1)) : [];
  const first = items.filter((i, n) => items.findIndex((x) => x.shot.id === i.shot.id) === n);
  return { spec: { projectId: project.id, seconds: r2(total), music, effects, steps, marks: first.map((i) => r2(i.start)) }, warnings, first };
}

async function build(recipe, { history = true, label } = {}) {
  const st = () => useStore.getState(), project = st().project, live = inCut(project);
  if (!live.length) throw new Error('There is nothing in the cut yet. Make a draft of the film first (make_film with quality "draft"), so that the sound can be timed to it.');
  const { spec, warnings, first } = layOutSound(project, recipe), mark = soundMark(project);
  const made = await api.post('/api/sound', spec), now = st().project;
  if (now.id !== project.id) throw new Error('Another project was opened while the sound was being made. Open the film again and repeat.');
  const next = { cutSound: { recipe, mark } };
  if (made.music) next.cutAudio = { gain: 0.8, ...(now.cutAudio?.made ? { gain: now.cutAudio.gain, duck: now.cutAudio.duck } : {}), url: made.music, name: `Score, ${recipe.music.mood || 'calm'}`, duration: spec.seconds, made: true };
  if (!recipe.music && now.cutAudio?.made) next.cutAudio = null;
  next.cutEffects = made.effects ? { gain: now.cutEffects?.gain ?? 1, url: made.effects, name: spec.steps.length && !spec.effects.length ? 'Footsteps' : 'Sound effects', duration: spec.seconds } : null;
  if (!next.cutEffects && !recipe.music) next.cutSound = null;
  st()._commit({ ...now, ...next }, { history, label });
  return { spec, made, first, warnings: [...warnings, ...(made.warnings || [])] };
}

/** What an agent asks for. Parts that are left out stay as they were. */
export async function makeSound(p) {
  const { project } = useStore.getState(), old = project.cutSound?.recipe || {}, info = await api.get('/api/sound/info');
  const recipe = { ...old, beds: info.beds }; for (const k of ['music', 'effects', 'footsteps', 'footstepVolume']) if (p[k] !== undefined) recipe[k] = p[k];
  const warnings = [];
  if (p.music && project.cutAudio && !project.cutAudio.made && !p.replaceMusic) throw new Error(`The film already has music the user chose ("${project.cutAudio.name}"). Leave "music" out to keep it, or ask the user and then send replaceMusic: true.`);
  for (const s of [recipe.music, ...(recipe.music?.sections || [])]) if (s?.mood && !info.moods.includes(s.mood)) throw new Error(`There is no mood "${s.mood}". Choose from: ${info.moods.join(', ')}`);
  for (const s of recipe.music?.sections || []) if (s.feel && !info.feels.includes(s.feel)) throw new Error(`There is no feel "${s.feel}". Choose from: ${info.feels.join(', ')}`);
  for (const e of recipe.effects || []) if (!e.file && !info.effects.includes(low(e.sound))) throw new Error(`There is no sound "${e.sound}". Choose from: ${info.effects.join(', ')}. For anything else, bring a file with upload_sound.`);
  if (typeof recipe.footsteps === 'string' && !info.surfaces.includes(low(recipe.footsteps))) warnings.push(`There is no floor "${recipe.footsteps}", so stone was used. Known: ${info.surfaces.join(', ')}`);
  const { spec, made, first, warnings: more } = await build(recipe, { label: 'Make sound' });
  const names = new Map(orderedShots(useStore.getState().project).map((x) => [x.shot.id, x.code || x.shot.name]));
  const until = (n) => first[n + 1]?.start ?? spec.seconds, within = (t, n) => t >= first[n].start - 0.01 && t < until(n);
  return {
    seconds: spec.seconds, warnings: [...warnings, ...more],
    shots: first.map((i, n) => ({ shot: names.get(i.shot.id), starts: r2(i.start), ...(made.levels.music ? { musicDb: made.levels.music[n] } : {}), ...(made.levels.effects ? { effectsDb: made.levels.effects[n] } : {}), steps: spec.steps.filter((s) => within(s.t, n)).length,
      hears: spec.effects.filter((e) => within(e.at, n) || (e.seconds && e.at < i.start && e.at + e.seconds > i.start + 0.1)).map((e) => (within(e.at, n) ? `${e.sound || 'your file'} at ${r2(e.at - i.start)} s` : `${e.sound || 'your file'} goes on`)) })),
    note: 'It is in the cut now. You cannot hear it: compare the levels, then ask the user to play the Cut page and say what is too loud, too soft or wrong. A silent stretch shows about -90 dB. Call make_film again to put it in the film.',
  };
}
/** Bring the sound up to date with the cut, if it was made for an earlier one. */
export async function freshSound() { const { project } = useStore.getState(); if (soundIsOld(project) && inCut(project).length) await build(project.cutSound.recipe, { history: false }); }
