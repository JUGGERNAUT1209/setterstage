// Character replacement engine shared by the Character pass window (manual review) and the
// automatic identity pass (after a pose-locked render, or "Fix identities" on any result).
import { api, loadImage } from './api.js';
import { useStore, getLook } from './store.js';
import { makeSheet } from './capture.js';
import { regionPrompt } from './prompt.js';
import { autoLimits, maskBounds, contextBox, fitBox, cropCanvas, prepareTake, composite, AUTO_SPREAD } from './charpass.js';
import { cloudModels, engineName, bestImage } from './engines.js';
import { clientJob, waitJob, addOutputsToShot } from './jobs.js';

export const LOCAL_ENGINES = [
  { id: 'local:draft', name: 'This computer, FLUX.2 dev draft', short: 'FLUX.2 dev draft', local: true, turbo: true },
  { id: 'local:final', name: 'This computer, FLUX.2 dev final', short: 'FLUX.2 dev', local: true, turbo: false },
];

/** Every engine that can redraw a character: connected cloud models, then the local GPU. */
export function engineList(pipelines) {
  const cloud = cloudModels(pipelines).map((m) => ({ id: m.id, backend: m.backend, name: `${engineName(m.backend)} · ${m.name}`, short: m.short || m.name, aspects: m.aspectRatios, resolutions: m.resolutions }));
  return [...cloud, ...LOCAL_ENGINES];
}
export function defaultEngine(engines, { preferLocal = false } = {}) {
  if (preferLocal) return 'local:draft';
  return bestImage(engines.filter((e) => !e.local))?.id || 'local:draft';
}

/** Ask for takes of one character. `crop` is a canvas of exactly `box`. Returns { jobId, seed, cropUrl }. */
export async function requestTakes({ projectId, shotId, actorId, engine, crop, sheet, prompt, count = 1, aspect, resolution = '1k', box }) {
  return api.post('/api/charpass/candidate', {
    projectId, shotId, actorId,
    backend: engine.local ? 'comfy' : engine.backend, model: engine.local ? null : engine.id, turbo: !!engine.turbo, steps: 28, guidance: 4,
    crop: crop.toDataURL('image/png'), ref: sheet, prompt, seed: Math.floor(Math.random() * 2 ** 31),
    count, aspect, resolution, width: box[2], height: box[3],
  });
}

/**
 * Snapshot everything the automatic pass needs while the shot is on screen (the limits come
 * from the live 3D view), so the pass itself can run later, even if you switch shots.
 */
export async function planIdentity(shot, library, W, H) {
  const cast = shot.actors.filter((a) => !a.hidden).map((actor) => {
    const char = library.characters.find((c) => c.id === actor.characterId);
    const look = getLook(char, actor.lookId);
    return char && look?.images?.length ? { actor, char, look } : null;
  }).filter(Boolean);
  const limits = await autoLimits(shot, W, H, () => AUTO_SPREAD, cast.map((c) => c.actor.id));
  const items = limits.map((l) => {
    const c = cast.find((x) => x.actor.id === l.actorId);
    return c && maskBounds(l.canvas) ? { ...c, limit: l.canvas, prompt: regionPrompt(shot, c.char, c.look, c.actor) } : null;
  }).filter(Boolean); // far → near
  const st = useStore.getState();
  return { projectId: st.project.id, shotId: shot.id, shotName: shot.name, W, H, items };
}

/**
 * Redraw every planned character on `baseUrl`, one at a time (far → near), each from the
 * current state of the image, and paste back only what changed inside that character's limit.
 * Saves the result to the shot's Results.
 */
export async function runIdentityPass(plan, baseUrl, engine, { label = 'Per-character identity' } = {}) {
  const st = useStore.getState();
  if (!plan.items.length) throw new Error('No visible characters with reference images in this shot');
  const job = clientJob({ shotName: plan.shotName, pipeline: `Identity pass · ${engine.short || engine.name}` });
  try {
    const base = await loadImage(baseUrl);
    const W = base.naturalWidth, H = base.naturalHeight;
    const k = W / plan.W; // limits were captured at the planned size
    const layers = [];
    const notes = [];
    for (const [i, it] of plan.items.entries()) {
      if (job.rec.cancelled) throw new Error('Cancelled');
      const tag = `${it.char.name} (${i + 1}/${plan.items.length})`;
      job.update(`${tag}: preparing…`);
      let limit = it.limit;
      if (Math.abs(k - 1) > 1e-3) { limit = document.createElement('canvas'); limit.width = W; limit.height = H; limit.getContext('2d').drawImage(it.limit, 0, 0, W, H); }
      const fit = fitBox(contextBox(maskBounds(limit), W, H), W, H, engine.local ? null : engine.aspects);
      const crop = cropCanvas(composite(base, layers), fit.box);
      try {
        const sheet = await makeSheet(it.look.images);
        const { jobId } = await requestTakes({ projectId: plan.projectId, shotId: plan.shotId, actorId: it.actor.id, engine, crop, sheet, prompt: it.prompt, count: 1, aspect: fit.aspect, box: fit.box });
        job.rec.serverJob = jobId;
        const outs = await waitJob(jobId, (p) => job.update(`${tag}: ${p}`));
        if (job.rec.cancelled) throw new Error('Cancelled');
        const prepared = await prepareTake({ takeUrl: outs[0].url, source: crop, limit, box: fit.box });
        if (prepared.info.mode === 'region-fallback') notes.push(`${it.char.name}: the model redrew the surroundings, so the whole region was used`);
        if (prepared.info.changed < 0.01) notes.push(`${it.char.name}: the model barely changed anything`);
        layers.push({ canvas: prepared.canvas, box: fit.box });
      } catch (e) {
        if (e.message === 'Cancelled') throw e;
        notes.push(`${it.char.name}: ${e.message}`);
      }
    }
    if (!layers.length) throw new Error(notes.join('\n') || 'No character could be redrawn');
    job.update('Saving…');
    const { url } = await api.post('/api/upload', { dataUrl: composite(base, layers).toDataURL('image/png'), name: `${plan.shotName}_identity.png` });
    await addOutputsToShot(plan.projectId, plan.shotId, [{ url, pipeline: `Identity pass · ${engine.short || engine.name}`, label, prompt: plan.items.map((x) => x.prompt).join('\n\n'), createdAt: Date.now() }]);
    job.done(`Done. ${layers.length} character${layers.length === 1 ? '' : 's'} redrawn`);
    st.notify(notes.length ? `Identity pass finished with notes:\n• ${notes.join('\n• ')}` : `Identity pass done for ${plan.shotName}`, notes.length ? 'error' : 'info');
    return url;
  } catch (e) {
    job.fail(e.message);
    if (e.message !== 'Cancelled') st.notify(`Identity pass: ${e.message}`, 'error');
    return null;
  }
}
