// The places work can run. Only the user's own copy has Magnific, so nothing here assumes it.
// KEYED engines run on the user's own account and key; the server has a file for each (server/<id>.js).
export const KEYED = [
  { id: 'fal', name: 'fal.ai', keys: 'https://fal.ai/dashboard/keys', billing: 'https://fal.ai/dashboard/billing', hint: 'The key has two parts joined by a colon.', privacy: 'Uploaded images can be opened by anyone who has their link, and Setter Stage asks fal.ai to delete them after one day.' },
  { id: 'higgsfield', name: 'Higgsfield', keys: 'https://console.higgsfield.ai', billing: 'https://console.higgsfield.ai', hint: 'Paste the key ID and the secret joined by a colon, like id:secret.', privacy: 'Higgsfield keeps files for 7 days, and on accounts that are not enterprise its terms let it train on what you send and make.' },
];
export const isKeyed = (id) => KEYED.some((k) => k.id === id);
export const ENGINE_NAMES = { comfy: 'This computer', magnific: 'Magnific', blender: 'Blender', ...Object.fromEntries(KEYED.map((k) => [k.id, k.name])) };
/** Is anything set up to generate with? */
export const anyReady = (data) => !!data && ['comfy', ...KEYED.map((k) => k.id), 'magnific'].some((b) => statusOf(data, b)?.connected);
export const engineName = (id) => ENGINE_NAMES[id] || id;
/** Image models of one engine, from /api/pipelines. */
export const modelsOf = (data, backend) => data?.[backend === 'comfy' ? 'local' : backend] || [];
export const statusOf = (data, backend) => (backend === 'comfy' ? { connected: !!data?.comfy?.ok } : data?.[`${backend}Status`]);
/** Cloud models that can be used right now, with the engine each belongs to. */
export const cloudModels = (data) => [...KEYED.map((k) => k.id), 'magnific'].flatMap((backend) => modelsOf(data, backend).filter((m) => m.ready).map((m) => ({ ...m, backend })));
export const BEST_IMAGE = ['imagen-nano-banana-2-1', 'fal:nano-banana-2.1'];
export const bestImage = (list) => list.find((m) => BEST_IMAGE.includes(m.id)) || list[0];
const LOCAL_NAMES = { 'flux2-dev': 'FLUX.2 dev', 'flux2-klein': 'FLUX.2 klein', 'exact-pose': 'Exact pose, one character at a time', 'exact-pose-global': 'Exact pose', 'zimage-control': 'Z-Image pose lock' };
/** A readable name for a saved model that is not in the list right now. */
export const savedName = (id) => LOCAL_NAMES[id] || String(id || '').replace(/^(custom|fal|higgsfield):/, '').replace(/^imagen-/, '').replace(/-/g, ' ');
/** The model an engine should start on: the best one that is ready. */
export const firstModel = (data, backend) => { const list = modelsOf(data, backend), ready = list.filter((p) => p.ready); return backend === 'comfy' ? ready[0] || null : bestImage(ready.length ? ready : list) || null; };
/** The engine and model for a shot that has none saved: whichever is ready, this computer first because it is free. */
export const readyChoice = (data) => { const backend = ['comfy', ...KEYED.map((k) => k.id), 'magnific'].find((b) => statusOf(data, b)?.connected) || 'comfy'; return { backend, pipeline: firstModel(data, backend)?.id || 'flux2-dev' }; };
/** A price as shown on a button. Null when the engine gave none. */
export const priceText = (q) => (q?.usd != null ? `${q.approximate ? 'about ' : ''}$${q.usd < 0.1 ? q.usd.toFixed(3) : q.usd.toFixed(2)}` : q?.credits != null ? `${q.credits.toLocaleString()} credits` : null);
