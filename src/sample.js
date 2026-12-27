// A small film to learn on: three blocked shots, one of them with a camera move. Everything in it is
// ordinary project content, made by the same code Claude uses, so it can be taken apart and changed.
import { useStore } from './store.js';
import { api } from './api.js';
import { applySceneSpec } from './sceneSpec.js';
import { capturePasses } from './capture.js';
import { moveCamera, STAGE_MOVES } from './motion.js';
import { keepHeads } from './grammar.js';

const CAST = [
  { id: 'sample-asha', name: 'Asha', color: '#f47c20', description: 'woman in her early 30s, short black hair, round glasses, calm and curious', wear: 'long navy raincoat over a grey jumper, dark trousers, brown boots' },
  { id: 'sample-ben', name: 'Ben', color: '#0f9488', description: 'man in his late 20s, curly brown hair, light beard, restless energy', wear: 'mustard corduroy jacket, white T-shirt, jeans, canvas shoes' },
];
const PLACE = { id: 'sample-platform', name: 'Railway platform', description: 'quiet railway platform at dusk after rain, wet concrete, one long bench, a warm lamp overhead, empty track behind', images: [] };
const STYLE = 'cinematic live-action film still, soft dusk light, natural colour';
const BENCH = [
  { label: 'long wooden platform bench', shape: 'box', x: 0, z: -0.25, w: 2.4, h: 0.45, d: 0.5, color: 'brown' },
  { label: 'platform lamp post', shape: 'cylinder', x: 1.9, z: -0.6, w: 0.12, h: 3.2, d: 0.12, color: 'navy' },
  { label: 'large travel suitcase', shape: 'box', x: -1.55, z: 0.15, w: 0.5, h: 0.7, d: 0.28, color: 'olive' },
];
const SHOTS = [
  { name: 'Waiting', scene: 'Asha waits alone on the bench. Ben walks up along the platform, late.', camera: { angle: 'eye', azimuth: 18, focal: 28 }, props: BENCH,
    actors: [{ character: 'Asha', x: -0.4, z: -0.2, facing: 0, pose: 'Sit (chair)', note: 'looking down the track' }, { character: 'Ben', x: 2.7, z: 0.5, facing: -80, pose: 'Walk', lookAt: 'Asha', note: 'out of breath' }] },
  { name: 'Recognition', scene: 'Asha looks up and recognises him.', camera: { angle: 'eye', azimuth: -14, focal: 50 }, props: BENCH, move: 'Push in',
    actors: [{ character: 'Asha', x: -0.4, z: -0.2, facing: 0, pose: 'Sit (chair)', lookAt: 'camera', note: 'surprise turning into a small smile' }] },
  { name: 'The train is gone', scene: 'Ben points down the empty track. Asha laughs.', camera: { angle: 'low', azimuth: 26, focal: 35 }, props: BENCH,
    actors: [{ character: 'Asha', x: -0.45, z: 0.75, facing: 25, pose: 'Hands on hips', lookAt: 'Ben', note: 'laughing' }, { character: 'Ben', x: 0.55, z: 0.65, facing: 40, pose: 'Point forward', note: 'pointing down the track' }] },
];

export async function openSample() {
  const st = () => useStore.getState();
  await st().createProject('Sample film');
  st().setLibrary((l) => {
    for (const { wear, ...c } of CAST) if (!l.characters.some((x) => x.id === c.id)) l.characters.push({ ...c, tags: 'sample', looks: [{ id: `${c.id}-look`, name: 'Default', images: [], description: wear }] });
    if (!l.environments.some((x) => x.id === PLACE.id)) l.environments.push({ ...PLACE });
    return l;
  }, { label: 'Add the sample cast' });
  const lib = st().library; // names may have been changed since the sample was first opened
  const nameOf = (id) => lib.characters.find((c) => c.id === id).name;
  const now = { Asha: nameOf('sample-asha'), Ben: nameOf('sample-ben') };
  const place = lib.environments.find((e) => e.id === PLACE.id).name;
  st().renameScene(st().project.scenes[0].id, 'The platform');
  for (const [i, { move, ...s }] of SHOTS.entries()) {
    const actors = s.actors.map((a) => ({ ...a, character: now[a.character], ...(now[a.lookAt] ? { lookAt: now[a.lookAt] } : {}) }));
    await applySceneSpec({ ...s, actors, style: STYLE, place, group: 'The platform' }, { target: i ? 'new' : 'active' });
    if (move) st().updateShot((x) => { x.camB = keepHeads(x, moveCamera(x.camera, STAGE_MOVES.find(([n]) => n === move)[1])); x.camMove = { name: move, end: JSON.stringify(x.camB) }; return x; });
    // a picture of the set stands in for the finished frame, so Frames, Motion and Cut have something to show
    const pic = (await capturePasses(st().shot(), st().library, { width: 960, height: 544 })).blocking;
    const { url } = await api.post('/api/upload', { dataUrl: pic, name: 'sample' });
    st().updateShot((x) => { x.outputs = [{ url, createdAt: Date.now(), pipeline: 'Stage render', label: 'Stage render', seed: null }]; return x; }, { history: false });
  }
  st().setActiveShot(st().project.shots[0].id);
  st().setUi({ past: [], future: [] });
}
