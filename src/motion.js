// Motion: camera-move maths for the stage, and everything the Motion page sends to a video model.
import { planRefs } from './prompt.js';
import { shotStills, shotThumb, ASPECTS } from './store.js';
import { lightWords, travelWords } from './staging.js';
import { POSE_PHRASES } from './rig.js';

const clean = (s) => (s || '').trim().replace(/\s+/g, ' ').replace(/[.;,]+$/, '');
const sentence = (s) => { const c = clean(s); return c ? `${c[0].toUpperCase()}${c.slice(1)}.` : ''; };

export { shotAt, lerpCam, STAGE_MOVES, moveCamera } from './staging.js';

const MOVE_WORDS = {
  static: 'The camera is locked off and does not move.', pushIn: 'The camera pushes in slowly.', pullOut: 'The camera pulls out slowly.',
  truckLeft: 'The camera trucks left.', truckRight: 'The camera trucks right.', panLeft: 'The camera pans left.', panRight: 'The camera pans right.',
  tiltUp: 'The camera tilts up.', tiltDown: 'The camera tilts down.', craneUp: 'The camera cranes up.', craneDown: 'The camera cranes down.',
  pedestalUp: 'The camera rises straight up.', pedestalDown: 'The camera lowers straight down.', orbitLeft: 'The camera orbits left around the subject.', orbitRight: 'The camera orbits right around the subject.',
  zoomIn: 'The lens zooms in slowly.', zoomOut: 'The lens zooms out slowly.', handheld: 'Handheld camera with small natural movement.',
};
export const BASIC_MOVES = Object.keys(MOVE_WORDS);
export const moveLabel = (m) => m.replace(/([A-Z0-9]+)/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export const VIDEO_DEFAULTS = { mode: 'frames', model: 'minimax-video-3_0-max', duration: 5, resolution: '768p', move: 'static', sound: false, noMusic: true, start: null, end: null, action: '', prompt: null, negative: '', extra: [], off: [] };
/** The stage's move, in the words of the Motion page, until another is chosen there. */
const STAGED = { 'Push in': 'pushIn', 'Pull out': 'pullOut', 'Truck left': 'truckLeft', 'Truck right': 'truckRight', 'Crane up': 'craneUp', 'Crane down': 'craneDown', 'Orbit left': 'orbitLeft', 'Orbit right': 'orbitRight' };
const customModel = (name) => ({ id: `custom:${name}`, name: `${name} (ComfyUI)`, durations: [], resolutions: [], start: true, end: true, endNotAt: [], refImages: 16, moves: [], sound: 'none', negative: true, promptMax: 20000, note: 'Your own ComfyUI workflow, run on this computer.', local: true });
export const allModels = (data) => [...(data?.models || []), ...(data?.local || []).map(customModel)];
export const videoOf = (shot) => {
  const v = { ...VIDEO_DEFAULTS, ...(shot.camB && STAGED[shot.camMove?.name] ? { move: STAGED[shot.camMove.name] } : {}), ...(shot.video || {}) };
  return { ...v, extra: v.extra || [], off: v.off || [], start: v.start || shotThumb(shot) };
};

/** Reference images for the References mode: the shot's cast, place and props, then hand-picked stills. */
export function videoRefs(shot, library) {
  const v = videoOf(shot);
  const auto = planRefs(shot, library, 99).refs.map((r) => ({ ...r, src: null }));
  const extra = v.extra.map((url, i) => ({ key: `still:${url}`, kind: 'still', name: `Frame ${i + 1}`, urls: [url], src: url }));
  return [...auto, ...extra].map((r) => ({ ...r, off: v.off.includes(r.key) }));
}

/** The prompt written for you. Everything in it comes from the shot; `prompt` (typed) replaces it. */
export function motionPrompt(shot, library, model, refs) {
  const v = videoOf(shot);
  const people = shot.actors.filter((a) => !a.hidden).map((a) => {
    const c = library.characters.find((x) => x.id === a.characterId);
    if (!c) return '';
    const e = shot.camB && a.end, pose = e && e.pose && POSE_PHRASES[e.poseName];
    const act = [a.note, e && travelWords(a, shot.camera), pose && `ends ${pose}`, e && e.note && e.note !== a.note ? `ends ${e.note}` : ''].filter(Boolean).map(clean).join(', then ');
    return act ? `${c.name}: ${sentence(act)}` : '';
  }).filter(Boolean);
  const action = sentence(v.action) || sentence(shot.scenePrompt);
  const cam = model?.moves?.includes(v.move) ? '' : MOVE_WORDS[v.move] || '';
  const env = library.environments?.find((e) => e.id === shot.environmentId);
  if (v.mode === 'refs') {
    const who = refs.map((r, i) => ({
      character: `Image ${i + 1} is ${r.name}: keep the face, hair, clothing and proportions exactly.`,
      place: shot.placeUse === 'style' ? `Image ${i + 1} sets the art style only.` : `Image ${i + 1} is the location, ${r.name}: keep its layout, furniture and light.`,
      prop: `Image ${i + 1} is the ${r.name}: keep its design.`,
      still: `Image ${i + 1} is a frame from this film: match its look, light and framing.`,
    }[r.kind])).join('\n');
    return [who, action, ...people, !refs.some((r) => r.kind === 'place') && env && shot.placeUse !== 'style' ? `Setting: ${sentence(env.description || env.name)}` : '', lightWords(shot.light, shot.camera), shot.style ? `Style: ${sentence(shot.style)}` : '', cam, 'One continuous shot, natural movement, no text or captions.'].filter(Boolean).join('\n');
  }
  return [action, ...people, cam, v.end ? 'Move smoothly from the first frame to the last frame.' : '', 'Keep the characters, clothing, set, light and art style exactly as in the first frame. One continuous shot, natural movement, no text or captions.'].filter(Boolean).join('\n');
}

/**
 * What the Motion page works with: the shot's saved choices, made possible for the model it uses.
 * Nothing is written back. `gone` is set when the saved model does not exist in this copy.
 */
export function effectiveVideo(shot, data, all) {
  const v = videoOf(shot);
  const saved = shot.video?.model;
  let model = all.find((m) => m.id === v.model);
  if (!model && !saved && data) model = fallbackModel(data.models, v.mode, null, data.engines) || undefined;
  const f = fitToModel({ ...v, model: model?.id || v.model }, model);
  return { v: f, model, gone: !model && !!saved && !!data && !data.error, changed: !!shot.video && ((!!shot.video.duration && f.duration !== v.duration) || (!!shot.video.resolution && String(f.resolution).toLowerCase() !== String(v.resolution).toLowerCase())) };
}

/** The model to use when the shot's own one is missing here, or cannot do what is asked. */
export function fallbackModel(models, mode, provider, engines) {
  const can = models.filter((m) => (mode === 'refs' ? m.refImages : m.start));
  const live = can.filter((m) => m.local || engines?.[m.provider]?.connected);
  return live.find((m) => m.provider === provider) || live[0] || can.find((m) => m.provider === provider) || can[0] || null;
}

/** Settings the chosen model accepts (a model change never leaves an impossible request behind). */
export function fitToModel(v, m) {
  if (!m) return v;
  const near = (list, x) => list.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a), list[0]);
  const out = { ...v };
  if (m.durations?.length && !m.durations.includes(+v.duration)) out.duration = near(m.durations, +v.duration || 5);
  const same = m.resolutions?.find((r) => r.toLowerCase() === String(v.resolution).toLowerCase()); // "768p" and "768P" are the same choice
  if (m.resolutions?.length && !m.resolutions.includes(v.resolution)) out.resolution = same || m.resolutions.find((r) => /^7(20|68)p$/i.test(r)) || m.resolutions[0];
  if (v.mode === 'frames' && v.end && m.endNotAt?.includes(out.resolution)) out.resolution = m.resolutions.find((r) => !m.endNotAt.includes(r)) || out.resolution;
  return out;
}

export function videoRequest({ project, shot, refs, prompt, v = videoOf(shot) }) {
  const a = ASPECTS[shot.aspect] || 16 / 9;
  return {
    projectId: project.id, shotId: shot.id, model: v.model, mode: v.mode, prompt, negative: v.negative,
    duration: +v.duration, resolution: v.resolution, aspect: shot.aspect, move: v.move, sound: !!v.sound, noMusic: v.noMusic !== false,
    width: a >= 1 ? 1280 : Math.round((1280 * a) / 16) * 16, height: a >= 1 ? Math.round(1280 / a / 16) * 16 : 1280,
    start: v.mode === 'frames' ? v.start : null, end: v.mode === 'frames' ? v.end : null,
    refs: v.mode === 'refs' ? refs.map((r) => ({ src: r.src || r.urls[0], label: r.name })) : [],
  };
}
export const hasStill = (shot) => shotStills(shot).length > 0;
