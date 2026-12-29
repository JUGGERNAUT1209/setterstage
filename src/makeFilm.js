// The whole film in one press: record every shot that has changed from the stage, put the recordings in the cut
// and export it. Runs on this computer and costs nothing.
import { useSyncExternalStore } from 'react';
import { useStore, orderedShots, cutItems, isVideo, ASPECTS } from './store.js';
import { api } from './api.js';
import { recordMove, RECORDING } from './playblast.js';
import { trackJob, jobsStore, cancelJob } from './jobs.js';
import { swapMedia, forExport } from './cutModel.js';
import { secsOf } from './staging.js';
import { stage } from './agent.js';
import { freshSound } from './sound.js';

export const QUALITY = { draft: { label: 'Draft', edge: 960, samples: 6, lines: 540 }, full: { label: 'Full', edge: 1920, samples: 32, lines: 1080 } };
const PICTURE = ['actors', 'props', 'camera', 'camB', 'camFrom', 'camTo', 'aspect', 'light', 'acting', 'onTwos', 'follow', 'handheld', 'focus', 'focusOn', 'backdrop', 'floor'];
/** A short mark of everything that shows in a recording. The same mark means the same pictures, so there is no need to record again. */
export function stampOf(shot, library, project) {
  const cast = shot.actors.map((a) => { const c = library.characters.find((x) => x.id === a.characterId); return c && [c.id, c.name, c.color, c.costume]; }), kit = shot.props.map((p) => { const l = library.props.find((x) => x.id === p.propId); return l && [l.color, l.images?.[0]]; });
  const text = JSON.stringify([PICTURE.map((k) => shot[k] ?? null), secsOf(shot), cast, kit, project.filmStyle?.base || null, project.filmStyle?.set || null]);
  let a = 5381, b = 52711; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = ((a * 33) ^ c) >>> 0; b = ((b * 31) ^ c) >>> 0; }
  return a.toString(36) + b.toString(36);
}
const isStage = (o) => o?.pipeline === RECORDING, blank = (s) => !s.actors.length && !s.props.length && !s.backdrop;
/** What will happen to each shot in the cut: 'record', 'ready' (recorded and unchanged), 'keep' (a clip or picture made elsewhere) or 'skip'. */
export function filmPlan({ project, library }, { quality = 'full', mine = true } = {}) {
  const shown = new Map(cutItems(project).map((i) => [i.shot.id, i.media]));
  return orderedShots(project).filter(({ shot }) => !shot.cut?.skip).map(({ shot, code }) => {
    const now = shown.get(shot.id);
    if ((mine && now && isVideo(now) && !isStage(now)) || (blank(shot) && now)) return { shot, code, what: 'keep' };
    if (blank(shot)) return { shot, code, what: 'skip' };
    const stamp = stampOf(shot, library, project), have = (shot.outputs || []).find((o) => isStage(o) && o.stamp === stamp && (o.quality === quality || o.quality === 'full'));
    return { shot, code, what: have ? 'ready' : 'record', stamp, url: have?.url };
  });
}

/** Export the cut as it stands. Resolves to the record of the export, which goes on by itself. */
export async function exportCut({ lines = 1080, fps = 24 } = {}) {
  await freshSound().catch((e) => useStore.getState().notify(`The sound could not be brought up to date with the cut, so the earlier one is used: ${e.message}`, 'error'));
  const { project } = useStore.getState(), live = cutItems(project).filter((i) => !i.skip);
  if (!live.length) throw new Error('There is nothing in the cut yet');
  const a = ASPECTS[live[0].shot.aspect] || 16 / 9, music = project.cutAudio;
  const { jobId } = await api.post('/api/cut/render', {
    projectId: project.id, name: project.name, fps, audio: !project.cutMuted, music: music ? { url: music.url, gain: music.gain, duck: music.duck } : null, voice: project.cutVoice || [], effects: project.cutEffects ? { url: project.cutEffects.url, gain: project.cutEffects.gain } : null, level: project.cutLevel !== false,
    width: a >= 1 ? Math.round(lines * a) : lines, height: a >= 1 ? lines : Math.round(lines / a), items: live.map(forExport),
  });
  const rec = { id: jobId, cut: true, projectId: project.id, shotId: 'cuts', shotName: project.name, pipeline: 'Export' };
  trackJob(rec); return rec;
}

let state = null; // { step: 'record'|'export'|'done'|'error', n, of, name, part, left, url, error }
const subs = new Set(), tell = (v) => { state = v; subs.forEach((f) => f()); };
export const filmState = () => state;
let last = null; // the film made last, for an agent that asks after the window was closed
export const lastFilm = () => last;
export const useFilm = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const forgetFilm = () => { if (!running()) tell(null); };
const running = () => state?.step === 'record' || state?.step === 'export';
let stop = false, exporting = null;
export const stopFilm = () => { stop = true; if (exporting) cancelJob(exporting); };

export async function makeFilm({ quality = 'full', mine = true } = {}) {
  if (running()) throw new Error('The film is already being made');
  const st = () => useStore.getState(), q = QUALITY[quality], id = st().project.id, back = st().project.activeShotId;
  const plan = filmPlan(st(), { quality, mine }), todo = plan.filter((p) => p.what === 'record'), total = todo.reduce((n, p) => n + secsOf(p.shot), 0);
  if (!plan.some((p) => p.what !== 'skip')) throw new Error('Put someone or something in a shot first');
  stop = false; exporting = null; last = null; st().setUi({ moveT: null, win: 'film' }); // the window stays in front, so that nothing else changes the stage meanwhile
  const use = (shotId, url, add) => st().updateShotById(shotId, (s) => {
    const was = cutItems(st().project).find((i) => i.shot.id === shotId)?.media;
    if (add) s.outputs = [add, ...(s.outputs || [])];
    if (was?.url !== url) s.cut = isStage(was) ? { ...(s.cut || {}), url } : swapMedia(s.cut, url); // a trim made on a recording also fits the new recording
    return s;
  }, { history: false });
  const t0 = performance.now(); let done = 0;
  try {
    for (const p of plan) if (p.what === 'ready') use(p.shot.id, p.url);
    for (const [i, p] of todo.entries()) {
      const say = (part) => { const d = (done + part * secsOf(p.shot)) / total, gone = (performance.now() - t0) / 1000; tell({ step: 'record', n: i + 1, of: todo.length, name: `${p.code} ${p.shot.name}`, part: d, left: d > 0.04 ? (gone / d) * (1 - d) : null }); if (stop) throw new Error('Stopped'); if (st().project.id !== id) throw new Error('Stopped, because another project was opened'); };
      say(0);
      await stage(p.shot);
      const { url, duration } = await recordMove(p.shot, secsOf(p.shot), { ...q, onProgress: say });
      if (st().project.id !== id) say(1);
      use(p.shot.id, url, { url, kind: 'video', duration, createdAt: Date.now(), pipeline: RECORDING, label: 'Stage recording', seed: null, stamp: p.stamp, quality });
      done += secsOf(p.shot);
    }
    if (stop) throw new Error('Stopped');
    if (back) st().setActiveShot(back);
    tell({ step: 'export', part: 0 });
    exporting = await exportCut({ lines: q.lines });
    await new Promise((ok, no) => {
      const f = () => { if (exporting.status === 'running') return tell({ step: 'export', part: +(/(\d+)%/.exec(exporting.progress || '')?.[1] || 0) / 100 }); if (exporting.status === 'error') { jobsStore.listeners.delete(f); no(new Error(exporting.error === 'Cancelled' ? 'Stopped' : exporting.error)); } else if (exporting.url) { jobsStore.listeners.delete(f); ok(); } };
      jobsStore.listeners.add(f); f();
    });
    tell({ step: 'done', url: exporting.url, took: (performance.now() - t0) / 1000, recorded: todo.length, reused: plan.filter((p) => p.what === 'ready').length });
    last = { ...state, project: id }; return state;
  } catch (e) { tell({ step: 'error', error: e.message }); throw e; } finally { exporting = null; }
}
