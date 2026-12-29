// Send a shot to Blender: the set, the figures, the camera and the light as a .glb, with the move as animation.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { stageCopy } from './capture.js';
import { useStore, shotSize, fovFromFocal } from './store.js';
import { shotAt, shotBetween, hasMove, secsOf, lightDir, LIGHT, TONES } from './staging.js';
import { BACKDROPS } from './look.js';
import { act } from './scene/Costume.jsx';
import { sunOf } from './scene/Backdrop.jsx';
import { api } from './api.js';
import { trackJob } from './jobs.js';

const FPS = 24;
const q = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0])));

/** The light for Blender. Dressed, it is the hour of the shot, with the colour of its sky; plain, the even light of the blocking. */
function lightFor(shot, look, lamps) {
  const l = shot.light || LIGHT, tone = new THREE.Color(TONES[l.tone] || '#ffffff');
  if (!look) return { dir: lightDir(l), energy: l.hard ? 4 : 3, size: l.hard ? 0.5 : 20, fill: !shot.light ? 0.9 : l.hard ? 0.35 : 0.6, color: tone.toArray() };
  const b = BACKDROPS[shot.backdrop?.time] || BACKDROPS.studio;
  return {
    dir: sunOf(shot), energy: b.k * (shot.light ? (l.hard ? 1.2 : 0.95) : 1), size: l.hard ? 0.5 : 6, color: (shot.light ? tone : new THREE.Color('#ffffff')).multiply(new THREE.Color(b.sun)).toArray(),
    fill: b.fill * (l.hard ? 0.35 : 0.5), ambient: new THREE.Color(b.sky).toArray(), sky: new THREE.Color(b.low).lerp(new THREE.Color(b.top), 0.3).toArray(), lamps,
  };
}
/** { glb: ArrayBuffer, spec } for the start or the end of the shot, or for the whole move. `look`: dressed, as the stage shows it. */
export async function shotToGlb(shot, { key = 'camera', move = false, look = useStore.getState().look } = {}) {
  const size = shotSize(shot), secs = secsOf(shot);
  const frames = move ? Math.round(secs * FPS) : 1;
  const at = (i) => (move ? shotBetween(shot, i / Math.max(1, frames - 1)) : shotAt(shot, key));
  const { root, figures, pieces, lamps } = stageCopy(at(0), look);
  const cam = new THREE.PerspectiveCamera(fovFromFocal(shot.camera.focal), size.width / size.height, 0.05, 500);
  cam.name = 'Shot camera';
  root.add(cam);
  const aim = (c) => { cam.position.set(...c.position); cam.lookAt(...c.target); };
  aim(at(0).camera);
  const tracks = new Map(), times = [];
  const put = (o, kind, v) => { const k = `${o.uuid}.${kind}`; if (!tracks.has(k)) tracks.set(k, { kind, v: [] }); tracks.get(k).v.push(...v); };
  const lens = [];
  for (let i = 0; i < frames; i++) {
    const s = at(i);
    lens.push(+s.camera.focal.toFixed(3));
    if (!move) break;
    times.push(i / FPS);
    aim(s.camera);
    put(cam, 'position', cam.position.toArray()); put(cam, 'quaternion', cam.quaternion.toArray());
    for (const a of s.actors) {
      const f = figures[a.id];
      if (!f) continue;
      put(f.root, 'position', a.position); put(f.root, 'quaternion', q([0, a.rotationY || 0, 0]).toArray());
      if (f.offset) put(f.offset, 'position', a.pose.offset || [0, 0, 0]);
      for (const [n, o] of Object.entries(f.joints)) put(o, 'quaternion', q(a.pose.joints[n]).toArray());
      if (!look) continue;
      act(f, a); // eyes, brows, hair and cloth; the shape of the mouth cannot travel in a .glb
      for (const o of [f.root, f.hem, f.face.eyeR, f.face.eyeL]) if (o) put(o, 'scale', o.scale.toArray());
      for (const o of [f.hem, f.tail, f.scarf, f.face.browR, f.face.browL]) if (o) put(o, 'quaternion', o.quaternion.toArray());
      for (const o of [f.face.browR, f.face.browL]) if (o) put(o, 'position', o.position.toArray());
    }
    for (const p of s.props) { const o = pieces[p.id], src = shot.props.find((x) => x.id === p.id); if (o && (src?.end || src?.heldBy)) { put(o, 'position', p.position); put(o, 'quaternion', q(p.rotation).toArray()); } }
  }
  aim(at(0).camera);
  const clip = move && new THREE.AnimationClip('Move', times.at(-1), [...tracks].map(([k, t]) => new (t.kind === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(k, times, t.v)));
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: clip ? [clip] : [] });
  return {
    glb,
    spec: {
      ...size, fps: FPS, frames, lens,
      light: lightFor(shot, look, lamps),
    },
  };
}
const b64 = (buf) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(new Blob([buf])); });

/** mode: 'still' and 'move' render without a window; 'open' shows the shot in Blender. */
export async function sendToBlender(shot, mode, key) {
  useStore.getState().notify('Preparing the shot for Blender…');
  await new Promise((r) => setTimeout(r, 30)); // so the message is on screen before the work starts
  const { glb, spec } = await shotToGlb(shot, { key, move: mode === 'move' || (mode === 'open' && hasMove(shot)) });
  const project = useStore.getState().project;
  const r = await api.post('/api/blender', { projectId: project.id, shotId: shot.id, mode, ...spec, glb: await b64(glb) });
  if (r.jobId) trackJob({ id: r.jobId, projectId: project.id, shotId: shot.id, shotName: shot.name, pipeline: 'Blender', seed: null, prompt: '', label: mode === 'move' ? 'Blender render' : key === 'camB' ? 'End frame' : 'Blender render', ...(mode === 'move' ? { media: 'clip' } : {}) });
  return r;
}
export async function downloadGlb(shot, key) {
  const { glb } = await shotToGlb(shot, { key, move: hasMove(shot) });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })); a.download = `${shot.name.replace(/[^\w -]+/g, '') || 'shot'}.glb`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
