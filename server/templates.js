// Built-in ComfyUI pipelines, generated as API-format graphs.
// Model files are picked from whatever ComfyUI reports as installed, using a preference list,
// so swapping fp8/bf16 variants needs no code change.

class Graph {
  constructor() { this.nodes = {}; this.n = 0; }
  add(class_type, inputs, title) {
    const id = String(++this.n);
    this.nodes[id] = { class_type, inputs, _meta: { title: title || class_type } };
    return id;
  }
}
const L = (id, i = 0) => [id, i];

function options(oi, cls, input) {
  const def = oi[cls]?.input?.required?.[input] || oi[cls]?.input?.optional?.[input];
  if (!def) return [];
  return Array.isArray(def[0]) ? def[0] : def[1]?.options || [];
}

export function pick(oi, cls, input, prefs) {
  const opts = options(oi, cls, input);
  for (const p of prefs) if (opts.includes(p)) return p;
  // fuzzy: first option containing the first pref's stem
  const stem = prefs[0].replace(/\.(safetensors|gguf|pth|ckpt)$/, '').split(/[_-]fp|_bf16|_int8/)[0].toLowerCase();
  const fuzzy = opts.find((o) => o.toLowerCase().includes(stem));
  return fuzzy || prefs[0]; // validator will report it as missing
}

const r16 = (x) => Math.max(256, Math.round(x / 16) * 16);

// Image 1 (guide/base) keeps 1 MP; reference sheets can be smaller. Every reference adds
// ~(MP × 4096) tokens to attention, so 5+ sheets at 1 MP make sampling several times slower.
export function refMegapixels(p, i) {
  if (i === 0) return 1;
  if (p.refMP && p.refMP !== 'auto') return +p.refMP;
  const n = p.images.length - 1;
  return n <= 2 ? 1 : n <= 4 ? 0.6 : 0.4;
}

function flux2Loaders(g, oi, p) {
  const unet = g.add('UNETLoader', { unet_name: pick(oi, 'UNETLoader', 'unet_name', ['flux2_dev_fp8mixed.safetensors', 'flux2_dev_bf16.safetensors']), weight_dtype: 'default' });
  let model = unet;
  if (p.turbo) {
    model = g.add('LoraLoaderModelOnly', {
      model: L(unet),
      lora_name: pick(oi, 'LoraLoaderModelOnly', 'lora_name', ['Flux2TurboComfyv2.safetensors', 'Flux_2-Turbo-LoRA_comfyui.safetensors']),
      strength_model: 1,
    }, 'Turbo LoRA');
  }
  const clip = g.add('CLIPLoader', { clip_name: pick(oi, 'CLIPLoader', 'clip_name', ['mistral_3_small_flux2_fp8.safetensors', 'mistral_3_small_flux2_bf16.safetensors', 'mistral_3_small_flux2_fp4_mixed.safetensors']), type: 'flux2', device: 'default' });
  const vae = g.add('VAELoader', { vae_name: pick(oi, 'VAELoader', 'vae_name', ['flux2-vae.safetensors', 'full_encoder_small_decoder.safetensors']) });
  return { model, clip, vae };
}

/**
 * Character pass, local: one character's crop + their sheet → `count` repainted crops,
 * returned at the crop's exact pixel size (compositing happens in the browser).
 */
export function buildRegionCandidate(oi, p) {
  const g = new Graph();
  const { model, clip, vae } = flux2Loaders(g, oi, p);
  const w = Math.round(p.width), h = Math.round(p.height);
  const pos = g.add('CLIPTextEncode', { text: p.prompt, clip: L(clip) }, 'prompt');
  let cond = pos;
  for (const [j, name] of [p.crop, p.ref].entries()) {
    const load = g.add('LoadImage', { image: name }, j === 0 ? 'crop' : 'sheet');
    const scaled = g.add('ImageScaleToTotalPixels', { image: L(load), upscale_method: 'lanczos', megapixels: j === 0 ? 1 : 0.8, resolution_steps: 1 });
    const enc = g.add('VAEEncode', { pixels: L(scaled), vae: L(vae) });
    cond = g.add('ReferenceLatent', { conditioning: L(cond), latent: L(enc) });
  }
  const guided = g.add('FluxGuidance', { conditioning: L(cond), guidance: p.guidance ?? 4 });
  const guider = g.add('BasicGuider', { model: L(model), conditioning: L(guided) });
  const k = Math.sqrt(1_000_000 / (w * h));
  const gw = r16(w * k), gh = r16(h * k);
  const sched = g.add('Flux2Scheduler', { steps: p.turbo ? 8 : p.steps || 28, width: gw, height: gh });
  const sampler = g.add('KSamplerSelect', { sampler_name: 'euler' });
  const noise = g.add('RandomNoise', { noise_seed: p.seed });
  const latent = g.add('EmptyFlux2LatentImage', { width: gw, height: gh, batch_size: p.count || 1 });
  const out = g.add('SamplerCustomAdvanced', { noise: L(noise), guider: L(guider), sampler: L(sampler), sigmas: L(sched), latent_image: L(latent) });
  const dec = g.add('VAEDecode', { samples: L(out), vae: L(vae) });
  const back = g.add('ImageScale', { image: L(dec), upscale_method: 'lanczos', width: w, height: h, crop: 'disabled' });
  g.add('SaveImage', { images: L(back), filename_prefix: 'SetterStage/charpass' });
  return g.nodes;
}

function flux2References(g, cond, images, vae, p) {
  let c = cond;
  for (const [i, img] of images.entries()) {
    const load = g.add('LoadImage', { image: img }, `ref ${i + 1}`);
    const scaled = g.add('ImageScaleToTotalPixels', { image: L(load), upscale_method: 'lanczos', megapixels: refMegapixels(p, i), resolution_steps: 1 });
    const enc = g.add('VAEEncode', { pixels: L(scaled), vae: L(vae) });
    c = g.add('ReferenceLatent', { conditioning: L(c), latent: L(enc) }, `reference ${i + 1}`);
  }
  return c;
}

export const TEMPLATES = {
  'flux2-dev': {
    name: 'FLUX.2 [dev], up to 9 references',
    short: 'FLUX.2 dev',
    description: 'Keeps many characters looking like themselves.',
    maxImages: 10,
    licence: 'FLUX.2 [dev] Non-Commercial',
    defaults: { steps: 28, guidance: 4, turbo: false },
    build(oi, p) {
      const g = new Graph();
      const { model, clip, vae } = flux2Loaders(g, oi, p);
      const pos = g.add('CLIPTextEncode', { text: p.prompt, clip: L(clip) }, 'prompt');
      const cond = flux2References(g, pos, p.images, vae, p);
      const guided = g.add('FluxGuidance', { conditioning: L(cond), guidance: p.guidance ?? 4 });
      const guider = g.add('BasicGuider', { model: L(model), conditioning: L(guided) });
      const W = r16(p.width), H = r16(p.height);
      const sched = g.add('Flux2Scheduler', { steps: p.turbo ? 8 : p.steps || 28, width: W, height: H });
      const sampler = g.add('KSamplerSelect', { sampler_name: 'euler' });
      const noise = g.add('RandomNoise', { noise_seed: p.seed });
      const latent = g.add('EmptyFlux2LatentImage', { width: W, height: H, batch_size: 1 });
      const out = g.add('SamplerCustomAdvanced', { noise: L(noise), guider: L(guider), sampler: L(sampler), sigmas: L(sched), latent_image: L(latent) });
      const dec = g.add('VAEDecode', { samples: L(out), vae: L(vae) });
      g.add('SaveImage', { images: L(dec), filename_prefix: 'SetterStage/flux2' });
      return g.nodes;
    },
  },

  'flux2-klein': {
    name: 'FLUX.2 [klein] 9B, fast drafts',
    short: 'FLUX.2 klein',
    description: 'For quick tries, with up to 3 references.',
    maxImages: 4,
    licence: 'non-commercial unless you buy one from Black Forest Labs',
    defaults: { steps: 4 },
    build(oi, p) {
      const g = new Graph();
      let model = g.add('UNETLoader', { unet_name: pick(oi, 'UNETLoader', 'unet_name', ['flux-2-klein-9b-kv-fp8.safetensors', 'flux-2-klein-9b-fp8.safetensors']), weight_dtype: 'default' });
      if (oi.FluxKVCache) model = g.add('FluxKVCache', { model: L(model) });
      const clip = g.add('CLIPLoader', { clip_name: pick(oi, 'CLIPLoader', 'clip_name', ['qwen_3_8b_fp8mixed.safetensors', 'qwen_3_8b.safetensors']), type: 'flux2', device: 'default' });
      const vae = g.add('VAELoader', { vae_name: pick(oi, 'VAELoader', 'vae_name', ['flux2-vae.safetensors']) });
      const pos = g.add('CLIPTextEncode', { text: p.prompt, clip: L(clip) }, 'prompt');
      const neg = g.add('ConditioningZeroOut', { conditioning: L(pos) });
      const posR = flux2References(g, pos, p.images, vae, p);
      const negR = flux2References(g, neg, p.images, vae, p);
      const guider = g.add('CFGGuider', { model: L(model), positive: L(posR), negative: L(negR), cfg: 1 });
      const W = r16(p.width), H = r16(p.height);
      const sched = g.add('Flux2Scheduler', { steps: p.steps || 4, width: W, height: H });
      const sampler = g.add('KSamplerSelect', { sampler_name: 'euler' });
      const noise = g.add('RandomNoise', { noise_seed: p.seed });
      const latent = g.add('EmptyFlux2LatentImage', { width: W, height: H, batch_size: 1 });
      const out = g.add('SamplerCustomAdvanced', { noise: L(noise), guider: L(guider), sampler: L(sampler), sigmas: L(sched), latent_image: L(latent) });
      const dec = g.add('VAEDecode', { samples: L(out), vae: L(vae) });
      g.add('SaveImage', { images: L(dec), filename_prefix: 'SetterStage/klein' });
      return g.nodes;
    },
  },

  'zimage-control': {
    name: 'Z-Image Turbo, exact pose from text',
    short: 'Z-Image ControlNet',
    description: 'Pixel-accurate pose and depth from the 3D scene, but identity comes from text only. Used as pass 1 of the "Exact pose" pipeline.',
    maxImages: 0,
    licence: 'Apache 2.0',
    defaults: { steps: 8, strength: 0.9 },
    build(oi, p) {
      const g = new Graph();
      const unet = g.add('UNETLoader', { unet_name: pick(oi, 'UNETLoader', 'unet_name', ['z_image_turbo_bf16.safetensors']), weight_dtype: 'default' });
      const clip = g.add('CLIPLoader', { clip_name: pick(oi, 'CLIPLoader', 'clip_name', ['qwen_3_4b.safetensors']), type: 'lumina2', device: 'default' });
      const vae = g.add('VAELoader', { vae_name: pick(oi, 'VAELoader', 'vae_name', ['ae.safetensors']) });
      const patch = g.add('ModelPatchLoader', { name: pick(oi, 'ModelPatchLoader', 'name', ['Z-Image-Turbo-Fun-Controlnet-Union-2.1-2601-8steps.safetensors', 'Z-Image-Turbo-Fun-Controlnet-Union.safetensors']) });
      let model = g.add('ModelSamplingAuraFlow', { model: L(unet), shift: 3 });
      const controls = p.controls || [];
      if (!controls.length) throw new Error('No control image (pose/depth) was supplied');
      const each = (p.strength ?? 0.9) / Math.sqrt(controls.length);
      for (const [i, c] of controls.entries()) {
        const load = g.add('LoadImage', { image: c.image }, `control ${c.kind}`);
        model = g.add('QwenImageDiffsynthControlnet', { model: L(model), model_patch: L(patch), vae: L(vae), image: L(load), strength: c.strength ?? each }, `controlnet ${i + 1}`);
      }
      const pos = g.add('CLIPTextEncode', { text: p.prompt, clip: L(clip) }, 'prompt');
      const neg = g.add('ConditioningZeroOut', { conditioning: L(pos) });
      const latent = g.add('EmptySD3LatentImage', { width: r16(p.width), height: r16(p.height), batch_size: 1 });
      const ks = g.add('KSampler', {
        model: L(model), seed: p.seed, steps: p.steps || 8, cfg: 1, sampler_name: 'res_multistep', scheduler: 'simple',
        positive: L(pos), negative: L(neg), latent_image: L(latent), denoise: 1,
      });
      const dec = g.add('VAEDecode', { samples: L(ks), vae: L(vae) });
      g.add('SaveImage', { images: L(dec), filename_prefix: 'SetterStage/zimage' });
      return g.nodes;
    },
  },
};

/**
 * Bind a user-supplied API-format workflow. Bindings by node title (case-insensitive):
 *  sf_prompt, sf_negative  → text input
 *  sf_seed                 → seed / noise_seed
 *  sf_size                 → width / height
 *  LoadImage titled sf_guide, sf_pose, sf_depth, sf_mask, sf_blocking, sf_base, sf_ref1..sf_ref16
 * Plus {{prompt}}, {{negative}}, {{seed}}, {{width}}, {{height}} placeholders in any string input.
 */
export function bindCustom(workflow, p, uploaded) {
  if (Array.isArray(workflow.nodes)) throw new Error('This is a UI-format workflow. In ComfyUI use Workflow → Export (API) and import that file.');
  const g = JSON.parse(JSON.stringify(workflow));
  const vars = { prompt: p.prompt, negative: p.negative || '', seed: p.seed, width: p.width, height: p.height };
  const bound = new Set();
  for (const node of Object.values(g)) {
    const title = (node._meta?.title || '').trim().toLowerCase();
    const inp = node.inputs || {};
    for (const [k, v] of Object.entries(inp)) {
      if (typeof v === 'string' && v.includes('{{')) {
        inp[k] = v.replace(/\{\{(\w+)\}\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
        if (/^\{\{(seed|width|height)\}\}$/.test(v)) inp[k] = Number(inp[k]);
      }
    }
    const setText = (val) => { for (const k of ['text', 'prompt', 'positive', 'text_g', 'string', 'value']) if (typeof inp[k] === 'string') { inp[k] = val; return true; } return false; };
    if (title === 'sf_prompt' && setText(p.prompt)) bound.add('prompt');
    if (title === 'sf_negative' && setText(p.negative || '')) bound.add('negative');
    if (title === 'sf_seed') for (const k of ['seed', 'noise_seed', 'value']) if (k in inp && !Array.isArray(inp[k])) { inp[k] = p.seed; bound.add('seed'); }
    if (title === 'sf_size') { if ('width' in inp) inp.width = p.width; if ('height' in inp) inp.height = p.height; bound.add('size'); }
    const m = /^sf_(guide|pose|depth|mask|blocking|base|start|end|ref\d+)$/.exec(title);
    if (m && 'image' in inp) {
      const key = m[1];
      if (uploaded[key]) { inp.image = uploaded[key]; bound.add(key); }
    }
  }
  return { graph: g, bound: [...bound] };
}
