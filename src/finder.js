// Finds people in a finished frame, on this computer. The model file is fetched once, when the user asks for it.
import { api, loadImage } from './api.js';
import { useStore } from './store.js';
import { compare, expected } from './check.js';
import { capturePasses } from './capture.js';
import { shotAt } from './staging.js';
import { askConfirm } from './ui/dialog.jsx';
import wasmLoaderPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';

let ready = null; // the loaded finder, once
export const finderInstalled = async () => (await api.get('/api/finder')).installed;
async function load() {
  const { ObjectDetector } = await import('@mediapipe/tasks-vision');
  const model = new Uint8Array(await (await fetch('/api/finder/model')).arrayBuffer());
  return ObjectDetector.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.25, maxResults: 40, categoryAllowlist: ['person'] });
}
async function findPeople(url) {
  ready ||= load().catch((e) => { ready = null; throw new Error(`The people finder could not start: ${e.message}`); });
  const finder = await ready, img = await loadImage(url), w = img.naturalWidth, h = img.naturalHeight;
  return finder.detect(img).detections.map((d) => ({ score: d.categories[0]?.score || 0, box: [d.boundingBox.originX / w, d.boundingBox.originY / h, (d.boundingBox.originX + d.boundingBox.width) / w, (d.boundingBox.originY + d.boundingBox.height) / h] }));
}
export const saveCheck = (shotId, url, check) => useStore.getState().updateShotById(shotId, (s) => { s.outputs = s.outputs.map((o) => (o.url === url ? { ...o, check } : o)); return s; }, { history: false });

/** Runs by itself on a new frame when the finder is there. Never a reason for a job to fail. */
export async function autoCheck(shotId, url, expect) {
  try { if (expect?.length && await finderInstalled()) saveCheck(shotId, url, { by: 'Setter Stage', at: Date.now(), ...compare(expect, await findPeople(url)) }); } catch (e) { console.warn('Frame check skipped:', e.message); }
}
/** The button on Frames. Offers the finder first if it is not there yet. */
export async function checkFrame(shot, take) {
  const st = useStore.getState();
  if (!(await finderInstalled())) {
    if (!(await askConfirm('Setter Stage can count the people in a frame and compare their places with your set. It needs a free 7.5 MB model from Google, downloaded once. The check then runs on this computer and your frames are not sent anywhere.', { title: 'Get the frame checker?', confirmLabel: 'Download', danger: false }))) return;
    st.notify('Downloading the frame checker…');
    await api.post('/api/finder/install');
  }
  let want = take.expect;
  if (!want) { const img = await loadImage(take.url); want = expected(await capturePasses(shotAt(shot, take.label === 'End frame' ? 'camB' : 'camera'), st.library, { width: img.naturalWidth, height: img.naturalHeight })); }
  if (!want.length) throw new Error('Nobody is in view on the stage, so there is nothing to compare');
  saveCheck(shot.id, take.url, { by: 'Setter Stage', at: Date.now(), ...compare(want, await findPeople(take.url)) });
}
