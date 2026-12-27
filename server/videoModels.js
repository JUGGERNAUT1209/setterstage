// Video models: one compact shape for every engine, plus the rules that decide what a request
// may contain. Magnific's live catalogue is used when the account is connected; the short list
// below keeps the Motion page usable (read-only) before that.

const MOVES = ['static', 'pushIn', 'pullOut', 'truckLeft', 'truckRight', 'panLeft', 'panRight', 'tiltUp', 'tiltDown', 'pedestalUp', 'pedestalDown', 'craneUp', 'craneDown', 'orbitLeft', 'orbitRight', 'zoomIn', 'zoomOut', 'crashZoomIn', 'doubleDolly', 'whipPan', 'handheld', 'fpvDrone', 'snorricam', 'focusChange'];
const AR6 = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const base = { aspects: AR6, start: true, end: true, endNotAt: [], refImages: 0, moves: [], sound: 'optional', noMusic: false, negative: false, promptMax: 7000, tier: 'recommended' };

export const FALLBACK_VIDEO_MODELS = [
  { ...base, id: 'bytedance-seedance-pro-2.5', name: 'Seedance 2.5', durations: range(4, 30), resolutions: ['1080p', '720p', '480p'], refImages: 30, moves: MOVES, noMusic: true, promptMax: 30000, tier: 'sota', rank: 1, note: 'Best overall. References, native audio, complex motion.' },
  { ...base, id: 'bytedance-seedance-pro-2.0', name: 'Seedance 2.0', durations: range(4, 15), resolutions: ['4K', '1080p', '720p', '480p'], refImages: 9, moves: MOVES, noMusic: true, promptMax: 40000, rank: 2, note: '4K output with multi-reference control.' },
  { ...base, id: 'bytedance-seedance-mini-2.0', name: 'Seedance 2.0 Mini', durations: range(4, 15), resolutions: ['720p', '480p'], refImages: 9, moves: MOVES, noMusic: true, promptMax: 40000, rank: 2, note: 'Best price for multi-reference video.' },
  { ...base, id: 'kling-25', name: 'Kling 2.5', aspects: ['1:1', '16:9', '9:16'], durations: [5, 10], resolutions: ['1080p', '720p'], endNotAt: ['720p'], sound: 'none', negative: true, promptMax: 2500, rank: 2, note: 'Good value for silent start/end-frame shots. An end frame needs 1080p.' },
  { ...base, id: 'minimax-video-3_0-max', name: 'MiniMax H3 Max', durations: range(5, 15), resolutions: ['768p', '480p'], refImages: 9, sound: 'always', rank: 3, note: 'Fast drafts with references.' },
  { ...base, id: 'minimax-video-3_0-max-turbo', name: 'MiniMax H3 Max Turbo', durations: range(5, 15), resolutions: ['768p', '480p'], sound: 'always', rank: 4, note: 'Lowest cost for start/end-frame drafts.' },
];

/** One entry of Magnific's video_models_list → the compact shape. Null when the app cannot drive it. */
export function normalizeVideoModel(m) {
  if (!m?.slug || m.available === false || m.private || (m.tool && m.tool !== 'video-generator')) return null;
  const image = (m.references || []).find((r) => r.type === 'image' && r.allowed !== false);
  const needsVideo = (m.references || []).some((r) => r.required && r.type !== 'image') || m.keyframes?.video?.required;
  const start = !!(m.supportsStartFrame || m.keyframes?.start);
  if (needsVideo || (!start && !image)) return null;
  const endRule = m.keyframes?.end?.prohibitedIf;
  const sfx = m.soundEffects;
  return {
    id: m.slug, name: m.name || m.slug,
    durations: (m.durations || []).map(Number).filter(Number.isFinite),
    resolutions: (m.resolutions || []).filter((r) => r !== 'Draft'),
    aspects: (m.aspectRatios || AR6).filter((a) => a !== 'auto'),
    start, end: !!(m.supportsEndFrame || m.keyframes?.end),
    endNotAt: endRule?.field === 'resolution' ? [].concat(endRule.equals || []) : [],
    refImages: image ? Number(image.limit) || 4 : 0,
    moves: m.cameraMotion?.values || [],
    sound: !sfx || sfx.allowed === false ? 'none' : sfx.editable === false ? 'always' : 'optional',
    noMusic: !!m.noMusic?.allowed,
    negative: !!m.negativePrompt,
    promptMax: Number(m.prompt?.maxLength) || 2500,
    tier: m.agentRecommendation?.tier || '', rank: m.agentRecommendation?.rank ?? 99,
    note: m.agentRecommendation?.summary || m.description || '',
  };
}

const fail = (msg) => { throw Object.assign(new Error(msg), { status: 400 }); };

/** Check a request against its model. Returns { mode, args } without images; ids are added at submit. */
export function planVideo(b, model) {
  if (!model) fail('Pick a video model first.');
  const mode = b.mode === 'refs' ? 'refs' : 'frames';
  const refs = Array.isArray(b.refs) ? b.refs : [];
  if (mode === 'frames') {
    if (!model.start) fail(`${model.name} does not take a start frame. Pick another model or switch to References.`);
    if (!b.start) fail('Choose a start frame.');
    if (b.end && !model.end) fail(`${model.name} does not take an end frame.`);
    if (b.end && model.endNotAt.includes(b.resolution)) fail(`${model.name} cannot use an end frame at ${b.resolution}. Choose another resolution.`);
  } else {
    if (!model.refImages) fail(`${model.name} does not take reference images. Pick another model or switch to Start / end frames.`);
    if (!refs.length) fail('Add at least one reference image.');
    if (refs.length > model.refImages) fail(`${model.name} takes up to ${model.refImages} reference images; this shot has ${refs.length}.`);
  }
  const prompt = String(b.prompt || '').trim();
  if (!prompt) fail('Describe the motion first.');
  if (prompt.length > model.promptMax) fail(`The prompt is ${prompt.length} characters; ${model.name} accepts ${model.promptMax}.`);
  const duration = Number(b.duration);
  if (model.durations.length && !model.durations.includes(duration)) fail(`${model.name} makes clips of ${model.durations[0]} to ${model.durations[model.durations.length - 1]} s; ${b.duration} s is not available.`);
  const args = { slug: model.id, duration, prompt, aspectRatio: model.aspects.includes(b.aspect) ? b.aspect : nearest(b.aspect, model.aspects) };
  if (model.resolutions.length) args.resolution = model.resolutions.includes(b.resolution) ? b.resolution : model.resolutions[0];
  if (b.move && model.moves.includes(b.move)) args.cameraMotion = b.move;
  if (model.sound === 'always') args.withSoundEffects = true;
  else if (model.sound === 'optional') args.withSoundEffects = !!b.sound;
  if (model.noMusic && args.withSoundEffects) args.noMusic = b.noMusic !== false;
  if (model.negative && b.negative?.trim()) args.negativePrompt = b.negative.trim().slice(0, 2000);
  return { mode, args };
}

function nearest(aspect, list) {
  const v = (s) => { const [a, b] = String(s || '16:9').split(':').map(Number); return Math.log((a || 16) / (b || 9)); };
  return [...list].sort((p, q) => Math.abs(v(p) - v(aspect)) - Math.abs(v(q) - v(aspect)))[0] || '16:9';
}
