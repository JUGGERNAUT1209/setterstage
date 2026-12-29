// What a connected agent can do beyond arranging the set: generate (with the person's yes when it
// costs money), look at results, and edit the cut. Uses the same functions as the buttons.
import { useStore, orderedShots, cutItems, shotCode, shotStills, shotClips } from './store.js';
import { registry } from './scene/registry.js';
import { framePlan, quoteFrame, prepareFrame, clipPlan, quoteClip, prepareClip, send } from './generate.js';
import { pipelinesNow } from './ui/GeneratePanel.jsx';
import { videoModelsNow } from './ui/Motion.jsx';
import { cloudModels, engineName, modelsOf, priceText, statusOf } from './engines.js';
import { askApproval, approval } from './approvals.js';
import { jobsStore } from './jobs.js';
import { capturePasses, filmStill, moveSheet } from './capture.js';
import { shotAt, hasMove, secsOf } from './staging.js';
import { checkFilm, coverage, applyFix } from './grammar.js';
import { saveCheck } from './finder.js';
import { loadImage } from './api.js';
import { LOOK_KEYS } from '../server/cutMath.js';
import { addPlayblast } from './playblast.js';
import { STYLES, DIALS, cleanSet, findStyle, styleName } from './filmstyles.js';
import { filmState, lastFilm, makeFilm, QUALITY } from './makeFilm.js';
import { applyCostumes } from './performSpec.js';
import { soundIsOld } from './sound.js';
import { TAG_COLORS, uid } from './store.js';

const low = (s) => String(s ?? '').trim().toLowerCase();
export function findShot(want) {
  const { project } = useStore.getState();
  if (want == null || want === '') return useStore.getState().shot();
  const s = project.shots.find((x) => low(shotCode(project, x.id)) === low(want)) || project.shots.find((x) => low(x.name) === low(want));
  if (!s) throw new Error(`No shot "${want}". Shots: ${project.shots.map((x) => `${shotCode(project, x.id) || '-'} ${x.name}`).join(', ')}`);
  return s;
}
/** Bring a shot onto the stage and wait until its figures are there. */
export async function stage(shot) {
  useStore.getState().setActiveShot(shot.id);
  const on = (o) => { while (o && o !== registry.content) o = o.parent; return !!o; }, wait = (ms) => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, ms); c.port2.postMessage(0); });
  await wait(30); // a scene that was just changed is drawn in the next moment, not this one
  for (let i = 0; i < 80; i++) {
    if (registry.content && shot.actors.every((a) => a.hidden || on(registry.actors[a.id]?.joints?.head)) && shot.props.every((p) => on(registry.props[p.id]))) { await wait(120); return; }
    await wait(25);
  }
  throw new Error('The 3D view is not ready. Ask the user to open the Stage page.');
}
const now = (id) => useStore.getState().project.shots.find((s) => s.id === id);
const change = (id, fn, label) => { if (!useStore.getState().updateShotById(id, fn, { label })) throw new Error('This shot is locked by the user. Ask them to unlock it, or use another shot.'); };
const takes = (list) => list.map((o, i) => ({ n: i + 1, url: o.url, label: o.label || o.pipeline, starred: !!o.bookmarked, ...(o.duration ? { seconds: o.duration } : {}), ...(o.check && !o.check.ok ? { check: o.check.issues } : {}) }));

export async function models() {
  const [p, v] = [await pipelinesNow(), await videoModelsNow()];
  return {
    frames: [...(statusOf(p, 'comfy')?.connected ? modelsOf(p, 'comfy').filter((m) => m.ready).map((m) => ({ model: m.id, name: m.name, engine: 'This computer', free: true })) : []), ...cloudModels(p).map((m) => ({ model: m.id, name: m.name, engine: engineName(m.backend), resolutions: m.resolutions }))],
    clips: [...(v.local || []).map((n) => ({ model: `custom:${n}`, engine: 'This computer', free: true })), ...v.models.filter((m) => v.engines[m.provider]?.connected).map((m) => ({ model: m.id, name: m.name, engine: engineName(m.provider), seconds: [m.durations[0], m.durations.at(-1)], resolutions: m.resolutions, startFrame: m.start, endFrame: m.end, references: m.refImages }))],
    note: 'Empty lists mean no engine is set up. The user does that in Settings.',
  };
}

async function hand(ready, { who, what, shot, engine, free, price }) {
  const code = shotCode(useStore.getState().project, shot.id), name = `${code ? `${code} ` : ''}${shot.name}`;
  if (free) return { status: 'started', job: await send(ready), cost: 'free, on the user\'s computer' };
  const id = askApproval({ who, what, shot: name, engine, price, prompt: ready.rec.prompt, run: () => send(ready) });
  return { status: 'waiting for the user', request: id, price: price || 'unknown', next: 'The user sees the price in Setter Stage and decides. Tell them it is waiting, then call check_request.' };
}

/** { shot, kind: 'frame'|'clip', end, model, resolution, seconds, action, startFrame, endFrame } */
export async function generate(p, who) {
  const shot = findShot(p.shot), st = useStore.getState();
  if (p.kind === 'clip') {
    const data = await videoModelsNow(), m = p.model && [...data.models, ...(data.local || []).map((n) => ({ id: `custom:${n}` }))].find((x) => x.id === p.model);
    if (p.model && !m) throw new Error(`No clip model "${p.model}". Call get_models.`);
    const set = { ...(m ? { model: m.id } : {}), ...(p.resolution ? { resolution: p.resolution } : {}), ...(p.seconds ? { duration: +p.seconds } : {}), ...(p.action != null ? { action: String(p.action), prompt: null } : {}) };
    for (const [k, key] of [['startFrame', 'start'], ['endFrame', 'end']]) if (p[k]) { if (!String(p[k]).startsWith('/files/')) throw new Error(`${k} must be a /files/ address from get_results`); set[key] = p[k]; set.mode = 'frames'; }
    if (Object.keys(set).length) change(shot.id, (s) => { s.video = { ...(s.video || {}), ...set }; return s; }, 'Clip settings');
    const plan = clipPlan({ project: useStore.getState().project, shot: now(shot.id), library: st.library, data });
    if (plan.problem) throw new Error(plan.problem);
    const price = plan.model.local ? null : priceText(await quoteClip(plan));
    return hand(await prepareClip(plan), { who, what: `make a ${plan.v.duration} second clip`, shot, engine: `${plan.model.name}, ${plan.model.local ? 'on this computer' : engineName(plan.model.provider)}`, free: !!plan.model.local, price });
  }
  const data = await pipelinesNow();
  if (p.end && !shot.camB) throw new Error('This shot has no end yet. Give it one with set_scene and "end".');
  if (p.model || p.resolution) {
    const m = p.model && [...modelsOf(data, 'comfy').map((x) => ({ ...x, backend: 'comfy' })), ...cloudModels(data)].find((x) => x.id === p.model);
    if (p.model && !m) throw new Error(`No frame model "${p.model}". Call get_models.`);
    change(shot.id, (s) => { if (m) { s.backend = m.backend; s.pipeline = m.id; } if (p.resolution) s.resolution = p.resolution; return s; }, 'Model');
  }
  await stage(now(shot.id));
  const plan = framePlan(now(shot.id), st.library, data, p.end ? 'camB' : 'camera');
  const price = plan.cloud ? priceText(await quoteFrame(plan)) : null;
  return hand(await prepareFrame(plan), { who, what: p.end ? 'make the end frame' : 'make a frame', shot, engine: `${plan.pipe.short || plan.pipe.name}, ${plan.cloud ? engineName(plan.shot.backend) : 'on this computer'}`, free: !plan.cloud, price });
}
export function request(id) {
  const a = approval(id), job = jobsStore.jobs.find((j) => j.id === (a ? a.jobId : id));
  if (!a && !job) return { status: 'unknown', note: 'Finished requests are forgotten after a while. Call get_results to see what is there.' };
  if (a && a.status !== 'approved') return { status: a.status === 'waiting' ? 'waiting for the user' : a.status, ...(a.error ? { error: a.error } : {}) };
  return job ? { status: job.status, progress: job.progress, ...(job.error ? { error: job.error } : {}) } : { status: 'done', next: 'Call get_results.' };
}
export async function results(want) {
  const s = findShot(want), { v } = clipPlan({ project: useStore.getState().project, shot: s, library: useStore.getState().library, data: await videoModelsNow() });
  return { shot: s.name, code: shotCode(useStore.getState().project, s.id), frames: takes(shotStills(s)), clips: takes(shotClips(s)), clipSettings: { mode: v.mode, start: v.start, end: v.end, model: v.model, seconds: v.duration, resolution: v.resolution, action: v.action } };
}
async function small(url, edge = 1024) {
  const im = await loadImage(url), k = Math.min(1, edge / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}
/** A finished frame beside the set it was made from, for an agent to compare. */
export async function viewFrame({ shot: want, n = 1 }) {
  const shot = findShot(want), o = shotStills(shot)[n - 1];
  if (!o) throw new Error(`Shot "${shot.name}" has no frame ${n}`);
  await stage(shot);
  const im = await loadImage(o.url), k = 896 / Math.max(im.naturalWidth, im.naturalHeight);
  const passes = await capturePasses(shotAt(shot, o.label === 'End frame' ? 'camB' : 'camera'), useStore.getState().library, { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) });
  return { frame: await small(o.url), set: passes.blocking, url: o.url, expected: passes.layout.filter((l) => l.kind === 'actor' && !l.offscreen).sort((a, b) => a.cx - b.cx).map((l) => ({ name: l.name, where: l.where, facing: l.facing })), check: o.check || null };
}
export function noteFrame({ shot: want, url, issues = [] }, who) {
  const s = findShot(want);
  if (!s.outputs?.some((o) => o.url === url)) throw new Error('No such frame in this shot');
  const list = issues.map((x) => String(x).slice(0, 200)).slice(0, 8);
  saveCheck(s.id, url, { by: who, at: Date.now(), ok: !list.length, issues: list });
  return { saved: true };
}
export async function record(want) {
  const s = findShot(want);
  if (!hasMove(s)) throw new Error('Nothing moves in this shot yet. Give it an "end", or an actor "beats", with set_scene.');
  await stage(s);
  const url = await addPlayblast(s.id);
  if (!url) throw new Error('The move could not be recorded');
  return { url, note: 'Free recording of the stage, added to the shot\'s clips.' };
}

// ---------- the cut
const r2 = (v) => Math.round(v * 100) / 100;
export function getCut() {
  const { project } = useStore.getState(), items = cutItems(project), used = items.filter((i) => !i.skip);
  const a = project.cutAudio;
  return {
    seconds: r2(used.reduce((n, i) => n + i.dur, 0)),
    shots: orderedShots(project).map(({ shot, code }) => {
      const its = items.filter((i) => i.shot.id === shot.id), c = shot.cut || {}, f = its[0];
      return {
        shot: code || shot.name, name: shot.name, use: !c.skip, showing: !f || f.kind === 'empty' ? null : { url: f.media.url, kind: f.kind, ...(f.srcDur ? { seconds: f.srcDur } : {}) }, starts: f ? r2(f.start) : null,
        pieces: its.map((i) => ({ in: r2(i.in), seconds: i.dur, speed: i.speed })), dissolve: c.mix || 0, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, volume: c.vol ?? 1, look: c.look || null,
      };
    }),
    music: a ? { name: a.name, url: a.url, volume: a.gain ?? 1, dropUnderVoice: a.duck !== false } : null,
    voice: (project.cutVoice || []).map((v) => ({ name: v.name, url: v.url, at: v.at, seconds: v.duration, volume: v.gain ?? 1 })),
    effects: project.cutEffects ? { name: project.cutEffects.name, volume: project.cutEffects.gain ?? 1 } : null, sound: project.cutSound ? { ...project.cutSound.recipe, beds: undefined, upToDate: !soundIsOld(project) } : null,
    evenLoudness: project.cutLevel !== false, clipSound: !project.cutMuted,
  };
}
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const lengthOf = (url) => new Promise((ok, no) => { if (!String(url).startsWith('/files/')) return no(new Error('Sound must be an uploaded /files/ address')); const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => ok(a.duration); a.onerror = () => no(new Error(`Could not read ${url}`)); a.src = url; });
/** Change only what is given. One undo step. */
export async function setCut(p) {
  const st = useStore.getState();
  const next = {};
  if (p.music !== undefined) next.cutAudio = p.music === null ? null : { ...(st.project.cutAudio || {}), ...(p.music.url ? { url: p.music.url, name: p.music.name || 'Music', duration: await lengthOf(p.music.url) } : {}), ...(p.music.volume != null ? { gain: num(p.music.volume, 0, 1, 0.8) } : {}), ...(p.music.dropUnderVoice != null ? { duck: !!p.music.dropUnderVoice } : {}), ...(p.music.url ? { made: undefined } : {}) };
  if (next.cutAudio && !next.cutAudio.url) throw new Error('There is no music yet. Give its "url".');
  if (Array.isArray(p.voice)) { next.cutVoice = []; for (const v of p.voice) next.cutVoice.push({ id: Math.random().toString(36).slice(2, 10), url: v.url, name: v.name || 'Voice', at: num(v.at, 0, 36000, 0), duration: await lengthOf(v.url), gain: num(v.volume, 0, 2, 1) }); }
  if (p.effectsVolume != null) { if (!st.project.cutEffects) throw new Error('There are no sound effects yet. Make them with make_sound.'); next.cutEffects = { ...st.project.cutEffects, gain: num(p.effectsVolume, 0, 1.5, 1) }; }
  if (p.evenLoudness != null) next.cutLevel = !!p.evenLoudness;
  const edits = new Map((p.shots || []).map((e) => [findShot(e.shot).id, e]));
  const shots = st.project.shots.map((s) => {
    const e = edits.get(s.id);
    if (!e) return s;
    const c = { ...(s.cut || {}) };
    if (e.use != null) c.skip = !e.use;
    if (e.show) { if (!s.outputs?.some((o) => o.url === e.show)) throw new Error(`${e.show} is not one of the takes of ${s.name}`); if (c.url !== e.show) { delete c.parts; delete c.in; delete c.dur; delete c.speed; } c.url = e.show; }
    if (Array.isArray(e.pieces) && e.pieces.length) {
      const ps = e.pieces.map((q, i) => ({ id: `a${Date.now().toString(36)}${i}`, in: num(q.in, 0, 36000, 0), dur: num(q.seconds, 0.25, 600, 3), speed: num(q.speed, 0.25, 4, 1) }));
      delete c.parts; delete c.in; delete c.dur; delete c.speed;
      if (ps.length === 1) { c.in = ps[0].in; c.dur = ps[0].dur; c.speed = ps[0].speed; } else c.parts = ps;
    }
    for (const [k, to] of [['dissolve', 'mix'], ['fadeIn', 'fadeIn'], ['fadeOut', 'fadeOut']]) if (e[k] != null) c[to] = num(e[k], 0, 3, 0);
    if (e.volume != null) c.vol = num(e.volume, 0, 1, 1);
    if (e.look !== undefined) c.look = e.look && Object.fromEntries(LOOK_KEYS.map(([k]) => [k, num(e.look[k], -100, 100, 0)]));
    return { ...s, cut: c };
  });
  const cur = useStore.getState().project; // sounds may have taken a moment to load
  st._commit({ ...cur, ...next, shots: cur.shots.map((s) => (edits.has(s.id) ? { ...s, cut: shots.find((x) => x.id === s.id).cut } : s)) });
  return getCut();
}

// ---------- a whole film
const missing = (cast) => cast.filter((c) => c?.name && !useStore.getState().library.characters.some((x) => low(x.name) === low(c.name))).slice(0, 12);
function addPeople(fresh, added, warnings) {
  const st = () => useStore.getState();
  st().setLibrary((l) => { for (const c of fresh) { const used = new Set(l.characters.map((x) => x.color)), id = uid(); added.push(c.name); l.characters.push({ id, name: String(c.name).slice(0, 60), color: (TAG_COLORS.find((t) => !used.has(t.hex)) || TAG_COLORS[l.characters.length % TAG_COLORS.length]).hex, description: String(c.description || ''), tags: '', looks: [{ id: uid(), name: 'Default', images: [], description: '' }] }); } return l; }, { label: 'Add the cast' });
  const dress = Object.fromEntries(fresh.filter((c) => c.costume).map((c) => [c.name, c.costume])); if (Object.keys(dress).length) applyCostumes(dress, st(), warnings);
}
/** More people for the film that is open. */
export function addCast({ cast = [] }) {
  const fresh = missing(cast), added = [], warnings = [];
  if (!cast.some((c) => c?.name)) throw new Error('Give "cast": a list of { name, description?, costume? }');
  if (fresh.length) addPeople(fresh, added, warnings);
  return { added, alreadyThere: cast.filter((c) => c?.name && !added.includes(c.name)).map((c) => c.name), warnings, next: 'Place them with set_scene. To change what somebody already there wears, use "costumes" in set_scene.' };
}
/** Start a film of its own, so nothing the user has is touched: a new project, with the people who are missing added to the library. */
export async function newFilm({ title, cast = [], aspect }) {
  const st = () => useStore.getState(), name = String(title || '').trim().slice(0, 60), warnings = [], added = [];
  if (!name) throw new Error('A film needs a "title"');
  await st().createProject(name);
  st().renameScene(st().project.scenes[0].id, name);
  if (aspect) st().updateShot((s) => { s.aspect = aspect; return s; }, { history: false });
  const fresh = missing(cast);
  if (fresh.length) addPeople(fresh, added, warnings);
  return { film: name, added, alreadyThere: cast.filter((c) => c?.name && !added.includes(c.name)).map((c) => c.name), warnings, next: 'The film has one empty shot. Fill it with set_scene target "active", then add the others with target "new". They all belong to the scene named after the film; give "group" only to start another scene.' };
}
export const styleList = () => ({ now: styleName(useStore.getState().project.filmStyle), builtIn: Object.fromEntries(Object.values(STYLES).map((s) => [s.label, s.about])), yours: (useStore.getState().library.styles || []).map((s) => s.name) });
/** { style, adjust: { line, texture, grain, colour, contrast, ink, paper, accent }, saveAs } */
export function setStyle({ style, adjust, saveAs }) {
  const st = useStore.getState(), own = st.library.styles || [], now = style ? findStyle(style, own) : st.project.filmStyle || { base: 'natural', set: {} };
  if (!now) throw new Error(`No style "${style}". There are: ${[...own.map((s) => s.name), ...Object.values(STYLES).map((s) => s.label)].join(', ')}`);
  const as = { texture: 'tex', colour: 'sat', color: 'sat', contrast: 'con' }, set = cleanSet(now.base, { ...now.set, ...Object.fromEntries(Object.entries(adjust || {}).map(([k, v]) => [as[k] || k, v])) });
  const next = now.base === 'natural' ? null : { ...now, set };
  if (saveAs && next) { next.name = String(saveAs).slice(0, 40); st.setLibrary((l) => { l.styles = [...(l.styles || []).filter((s) => low(s.name) !== low(next.name)), { id: uid(), name: next.name, base: next.base, set }]; return l; }, { label: 'Save a film style' }); }
  useStore.getState()._commit({ ...useStore.getState().project, filmStyle: next }, { label: 'Film style' });
  const uses = STYLES[now.base].uses; return { style: styleName(next), canAdjust: Object.fromEntries(uses.map((k) => [Object.keys(as).find((a) => as[a] === k) || k, DIALS[k].slice(1)])), colours: Object.keys(STYLES[now.base].tones || {}) };
}
/** The same moment in several styles, side by side. */
export async function viewStyles({ shot: want, at, styles }) {
  const s = findShot(want); await stage(s);
  const own = useStore.getState().library.styles || [], list = styles?.length ? styles.map((n) => findStyle(n, own)).filter(Boolean) : Object.keys(STYLES).map((base) => ({ base, set: {} })), cols = list.length < 5 ? 2 : list.length < 10 ? 3 : 4, w = Math.round(1920 / cols), h = Math.round(w * 9 / 16), c = document.createElement('canvas');
  c.width = w * cols; c.height = h * Math.ceil(list.length / cols); const x = c.getContext('2d'); x.font = '600 18px "Segoe UI", sans-serif'; x.textBaseline = 'top';
  list.forEach((fs, i) => { const X = (i % cols) * w, Y = Math.floor(i / cols) * h, n = styleName(fs); x.drawImage(filmStill(s, at ?? secsOf(s) * 0.55, { width: w, height: h, samples: 10, filmStyle: fs }), X, Y); x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(X + 8, Y + 8, x.measureText(n).width + 18, 28); x.fillStyle = '#fff'; x.fillText(n, X + 17, Y + 12); });
  return { image: c.toDataURL('image/jpeg', 0.9), styles: list.map(styleName) };
}
/** Start the film, or say how it is going. It takes minutes, so it answers at once. */
export async function film({ start = false, quality = 'full', useFinishedClips = true }) {
  const now = filmState(), busy = now?.step === 'record' || now?.step === 'export';
  if (start && !busy) { if (!QUALITY[quality]) throw new Error('quality is "draft" or "full"'); const p = makeFilm({ quality, mine: useFinishedClips }); let early = null; p.catch((e) => { early = e; }); await new Promise((r) => setTimeout(r, 400)); if (early) throw early; }
  const f = filmState() || (lastFilm()?.project === useStore.getState().project.id ? lastFilm() : null);
  if (!f) return { status: 'not started', next: 'Call it with start: true.' };
  if (f.step === 'error') return { status: 'stopped', error: f.error };
  if (f.step === 'done') return { status: 'done', url: f.url, recorded: f.recorded, reused: f.reused, seconds: Math.round(f.took), note: 'It is also listed under Export on the Cut page.' };
  return { status: f.step === 'record' ? 'recording the shots' : 'joining them', part: Math.round((f.part || 0) * 100) / 100, ...(f.name ? { shot: f.name } : {}), ...(f.left ? { secondsLeft: Math.round(f.left) } : {}), next: 'Call it again without start in a while.' };
}

// ---------- directing
const nameIn = (shot, id) => useStore.getState().library.characters.find((c) => c.id === shot.actors.find((a) => a.id === id)?.characterId)?.name || 'the figure';
/** What the acting looks like: moments of the shot side by side, dressed and lit as in a recording. `at`: one moment, large. */
export async function viewMove({ shot: want, at = null, count = 12 }) {
  const s = findShot(want); await stage(s);
  const secs = secsOf(s), one = at != null ? filmStill(s, Math.min(secs, Math.max(0, +at)), { width: 1280, height: Math.round(1280 * 9 / 16), samples: 48 }).toDataURL('image/jpeg', 0.9) : null;
  return { image: one || moveSheet(s, { count: Math.min(24, Math.max(2, Math.round(count))), cols: count <= 6 ? 3 : 4, width: 1800 }), seconds: secs };
}
/** Notes on composition, continuity and rhythm, for one shot or the whole film. */
export function reviewFilm({ shot: want } = {}) {
  const { project } = useStore.getState(), r = checkFilm(project, nameIn), only = want ? findShot(want).id : null;
  const list = project.shots.filter((s) => !only || s.id === only).map((s) => ({ shot: shotCode(project, s.id) || s.name, name: s.name, size: r.shots[s.id].size, seconds: secsOf(s), notes: r.shots[s.id].shot.map(({ fix, ...n }) => ({ ...n, canFix: !!fix })), cutFromShotBefore: r.shots[s.id].cut.map(({ fix, ...n }) => ({ ...n, canFix: !!fix })) }));
  return { shots: list, scenes: only ? undefined : r.scenes.map((s) => ({ notes: s.notes, sizes: s.sizes })), how: 'These are guides, not laws. Each says why. Fix them, or keep one on purpose and say so.' };
}
/** Carry out the fix that goes with a note. */
export function fixNote({ shot: want, rule }) {
  const st = useStore.getState(), s = findShot(want), r = checkFilm(st.project, nameIn).shots[s.id], n = [...r.shot, ...r.cut].find((x) => low(x.rule) === low(rule) && x.fix);
  if (!n) throw new Error(`No fixable note "${rule}" on this shot`);
  if (s.locked) throw new Error('This shot is locked by the user');
  const prev = st.project.shots.find((x) => x.id === r.before);
  st.updateShotById(s.id, (x) => applyFix(x, n.fix, prev), { label: `Fix: ${n.rule}` });
  return { fixed: n.rule, left: reviewFilm({ shot: s.name }).shots[0] };
}
/** The standard shots of a conversation, as new shots after this one, all from the same side of the line. */
export function addCoverage({ shot: want, a, b, only = null }) {
  const st = useStore.getState(), s = findShot(want), by = (n) => s.actors.find((x) => !x.hidden && low(nameIn(s, x.id)) === low(n)), seen = s.actors.filter((x) => !x.hidden);
  const A = a ? by(a) : seen[0], B = b ? by(b) : seen.find((x) => x !== A); if (!A || !B) throw new Error('Coverage needs two people in the shot');
  const list = coverage(s, A.id, B.id).filter((c) => !only || only.some((o) => low(c.name).includes(low(o)))), made = [];
  let at = st.project.shots.findIndex((x) => x.id === s.id), shots = [...st.project.shots];
  for (const c of list) {
    const n = structuredClone(s); n.id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); n.name = c.name.replace(/\bA\b/, nameIn(s, A.id)).replace(/\bB\b/, nameIn(s, B.id)).slice(0, 60);
    Object.assign(n, { camera: c.camera, camB: s.camB ? structuredClone(c.camera) : null, focusOn: c.focusOn, follow: null, outputs: [], locked: false, cut: undefined }); n.camMove = n.camB ? { name: 'Hold still', end: JSON.stringify(n.camB) } : null;
    shots.splice(++at, 0, n); made.push(n.name);
  }
  st._commit({ ...st.project, shots }, { label: 'Add coverage' });
  return { added: made, note: 'All from one side of the line between them, so any of these cuts together.' };
}
