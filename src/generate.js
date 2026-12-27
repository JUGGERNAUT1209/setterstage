// Making a frame or a clip, in three steps: plan (what would be sent, and what is missing), prepare
// (render the guides and freeze the request) and send. The buttons and connected agents share them,
// so an agent can never do something the person could not see and price first.
import { modelsOf, statusOf, readyChoice, engineName, isKeyed } from './engines.js';
import { useStore, shotSize, shotStills } from './store.js';
import { shotAt, videoOf, effectiveVideo, videoRefs, motionPrompt, videoRequest, allModels } from './motion.js';
import { api, loadImage } from './api.js';
import { capturePasses, composeGuide, makeSheet } from './capture.js';
import { planRefs, buildPrompt } from './prompt.js';
import { trackJob } from './jobs.js';
import { engineList, planIdentity, runIdentityPass } from './identity.js';
import { promptLimit } from './promptLimits.js';
import { expected } from './check.js';

function modeFor(shot) {
  if (shot.backend !== 'comfy') return shot.baseImage ? 'edit' : 'guide';
  if (shot.pipeline === 'exact-pose' || shot.pipeline === 'exact-pose-global') return 'exact';
  if (shot.pipeline === 'zimage-control') return 'text';
  return shot.baseImage ? 'edit' : 'guide';
}

/** Everything about the next frame that does not need the 3D view. `key` is the end of the shot: 'camera' or 'camB'. */
export function framePlan(saved, library, data, camKey) {
  const shot = saved.backend ? saved : { ...saved, ...readyChoice(data) };
  const key = camKey === 'camB' && shot.camB ? 'camB' : 'camera';
  const cloud = shot.backend !== 'comfy', connected = !!statusOf(data, shot.backend)?.connected;
  const list = modelsOf(data, shot.backend), pipe = list.find((p) => p.id === shot.pipeline);
  const mode = modeFor(shot), perCharacter = shot.backend === 'comfy' && shot.pipeline === 'exact-pose';
  const maxImages = pipe?.maxImages ?? 10;
  const refBudget = mode === 'text' ? 0 : mode === 'exact' ? 9 : Math.max(0, maxImages - 1);
  const engines = engineList(data);
  return {
    shot, key, atEnd: key === 'camB', library, cloud, connected, list, pipe, mode, perCharacter, maxImages, refBudget, ...planRefs(shot, library, refBudget), engines,
    identityEngine: engines.find((e) => e.id === shot.identityEngine) || engines.find((e) => e.id === (shot.turbo ? 'local:draft' : 'local:final')),
    limit: cloud ? promptLimit(shot.pipeline) : null,
  };
}
export function framePrompts({ shot, key, library, refs, mode, perCharacter }, layout, frameH) {
  const at = shotAt(shot, key);
  if (mode === 'exact') {
    return {
      prompt: shot.promptOverride1 ?? buildPrompt({ shot: at, library, layout, refs: [], mode: 'text', frameH }),
      promptPass2: perCharacter ? null : shot.promptOverride ?? buildPrompt({ shot: at, library, layout, refs, mode: 'pass2', frameH }),
    };
  }
  return { prompt: shot.promptOverride ?? buildPrompt({ shot: at, library, layout, refs, mode, frameH }) };
}
/** What the frame will cost, for engines that say so before it is made. */
export async function quoteFrame({ shot, pipe, connected, maxImages, refs }) {
  if (!isKeyed(shot.backend) || !connected || !pipe?.ready) return null;
  const { width, height } = shotSize(shot);
  return api.post('/api/generate/quote', { pipeline: shot.pipeline, resolution: shot.resolution, width, height, images: Math.min(maxImages, 1 + refs.length) });
}

/** Render the guides and freeze the request. The shot must be the one on the stage. */
export async function prepareFrame(plan) {
  const { shot, key, atEnd, library, pipe, mode, perCharacter, refs, maxImages, identityEngine, limit } = plan;
  if (!pipe) throw new Error('Choose a model first');
  if (!pipe.ready) throw new Error(`${pipe.name} isn't ready: ${pipe.problems?.[0] || ''}`);
  if (!shot.actors.some((a) => !a.hidden) && !shot.scenePrompt.trim()) throw new Error('Add a character to the shot or describe the scene first');
  const project = useStore.getState().project;
  const passes = await capturePasses(shotAt(shot, key), library);
  const prompts = framePrompts(plan, passes.layout, passes.height);
  if (limit && prompts.prompt.length > limit) throw new Error(`The prompt is ${prompts.prompt.length.toLocaleString()} characters; ${pipe.short || 'this model'} accepts up to ${limit.toLocaleString()}. Shorten it first.`);
  const seed = shot.lockSeed && shot.seed !== '' ? +shot.seed : Math.floor(Math.random() * 2 ** 31);
  const body = {
    projectId: project.id, shotId: shot.id, backend: shot.backend, pipeline: shot.pipeline,
    ...prompts, negative: shot.negative, seed, width: passes.width, height: passes.height,
    steps: shot.steps, guidance: shot.guidance, turbo: shot.turbo, strength: shot.strength, resolution: shot.resolution, refMP: shot.refMP || 'auto',
    controlKinds: shot.controlKinds,
    images: { guide: await composeGuide(passes, shot.guideKind), pose: passes.pose, depth: passes.depth, mask: passes.mask, blocking: passes.blocking, base: shot.baseImage || undefined },
    refs: [],
  };
  let after = null;
  const rec = { projectId: project.id, shotId: shot.id, shotName: shot.name, pipeline: pipe.short || pipe.name, seed, prompt: prompts.promptPass2 || prompts.prompt };
  if (!perCharacter) rec.expect = expected(passes); // the pose pass is not the finished frame
  if (perCharacter) {
    // Pass 1 on the server (pose lock), then the per-character identity pass from the browser.
    if (!identityEngine) throw new Error('No engine available for the identity pass');
    const who = await planIdentity(shotAt(shot, key), library, passes.width, passes.height);
    if (!who.items.length) throw new Error('Per-character identity needs at least one visible character with reference images');
    body.pipeline = 'zimage-control';
    rec.pipeline = rec.label = 'Pose lock';
    after = (outs) => runIdentityPass(who, outs[0].url, identityEngine);
  } else if (mode !== 'text') {
    for (const r of refs) body.refs.push({ src: await makeSheet(r.urls), label: r.label });
  }
  if (atEnd) {
    rec.label = 'End frame';
    // the start frame goes along, so only what moved changes between the two
    const stills = shotStills(shot).filter((o) => o.label !== 'End frame');
    const startFrame = shot.video?.start || stills.find((o) => o.bookmarked)?.url || stills[0]?.url;
    if (startFrame && mode === 'guide' && body.refs.length < maxImages - 1) {
      body.refs.push({ src: startFrame, label: 'Start frame of this same shot' });
      body.prompt += `\n- Continuity: image ${body.refs.length + 1} is the first frame of this same shot, seen before anything moved. Keep the same people, clothing, set, light and art style. Only the camera and the people\u2019s positions and poses differ, and image 1 decides those.`;
    }
  }
  return { path: '/api/generate', body, rec, after };
}

/** Everything about the next clip, and what still stands in its way. */
export function clipPlan({ project, shot, library, data }) {
  const all = allModels(data);
  const { v, model, gone, changed } = effectiveVideo(shot, data, all);
  const refs = videoRefs(shot, library).filter((r) => !r.off);
  const auto = motionPrompt(shot, library, model, refs), prompt = v.prompt ?? auto;
  const engine = data?.engines?.[model?.provider];
  const connect = !!model && !model.local && !!data && !engine?.connected;
  const problem = !model ? (data ? 'Choose a model' : 'Loading models…')
    : connect ? `Set up ${engineName(model.provider)} first`
      : v.mode === 'frames' && !v.start ? 'Choose a start frame'
        : v.mode === 'refs' && !refs.length ? 'Add at least one reference'
          : v.mode === 'refs' && refs.length > model.refImages ? `${model.name} takes ${model.refImages} references. Leave out ${refs.length - model.refImages}.`
            : !prompt.trim() ? 'Describe the motion'
              : prompt.length > model.promptMax ? `Shorten the prompt by ${prompt.length - model.promptMax} characters` : null;
  return { all, v, model, gone, changed, refs, auto, prompt, engine, connect, problem, req: videoRequest({ project, shot, refs, prompt, v }), project, shot };
}
export const quoteClip = (plan) => (plan.problem || plan.model?.local ? Promise.resolve(null) : api.post('/api/video/quote', plan.req));
export async function prepareClip({ problem, req, v, model, refs, prompt, project, shot }) {
  if (problem) throw new Error(problem);
  const body = { ...req };
  if (v.mode === 'refs') { body.refs = []; for (const r of refs) body.refs.push({ src: r.src || await makeSheet(r.urls), label: r.name }); }
  else for (const u of [body.start, body.end]) if (u) await loadImage(u); // a missing file should fail here, not after the upload
  return {
    path: '/api/video/generate', body,
    rec: { media: 'clip', projectId: project.id, shotId: shot.id, shotName: shot.name, pipeline: model.name, prompt, label: `${model.name}, ${v.mode === 'refs' ? 'references' : v.end ? 'start to end' : 'from frame'}` },
  };
}

/** Send what was prepared. This is the only step that can cost money. */
export async function send({ path, body, rec, after }) {
  const { jobId } = await api.post(path, body);
  trackJob({ id: jobId, ...rec }, after);
  return jobId;
}
export { videoOf };
