// Films to start from: whole little films made of ordinary shots, so they can be opened, played, taken apart and changed.
// Each is written in the same scene format an agent uses (server/sceneDoc.js).
import { useStore } from './store.js';
import { api, uploadRaw } from './api.js';
import { applySceneSpec } from './sceneSpec.js';
import { filmStill } from './capture.js';
import { secsOf } from './staging.js';
import { stage } from './agent.js';

const A = 'Asha', B = 'Ben';
const cam = (position, target, focal) => ({ position, target, focal });
// The set: tracks behind (z -3.4), platform in front. The camera never goes behind the tracks. Ben always travels left to right, the train right to left.
const PLATFORM = [
  { label: 'platform', shape: 'box', x: 0, y: -0.02, z: 7.8, w: 60, h: 0.02, d: 20, color: '#9a9aa3' }, { label: 'platform edge', shape: 'box', x: 0, y: -0.01, z: -2.06, w: 60, h: 0.02, d: 0.16, color: '#e9c64f' },
  { label: 'track bed', shape: 'box', x: 0, y: -0.03, z: -3.6, w: 60, h: 0.012, d: 2.9, color: '#4a4550' }, ...[-20, 0, 20].map((x) => ({ shape: 'rails', x, y: -0.02, z: -3.6 })),
  { shape: 'bench', x: 1.0, z: -0.45, color: '#8a5a3c' }, { shape: 'lamp', x: 3.1, z: -0.9 }, { shape: 'lamp', x: -4.4, z: -0.9 }, { shape: 'lamp', x: -12, z: -0.9 }, { shape: 'lamp', x: 11, z: -0.9 },
  { shape: 'clock', x: -1.7, z: -0.95 }, { shape: 'sign', x: 8.2, z: -1.0, color: '#1f5a5c' }, { shape: 'bench', x: -8, z: -0.45, color: '#8a5a3c' },
  ...[-17, -9.5, -1.5, 7.5, 15].map((x, i) => ({ shape: i % 2 ? 'tree' : 'pine', x: x * 1.5, y: -0.1, z: -19 - (i % 3) * 2, w: 4.6, d: 4.6, h: 8 + (i % 3) * 1.4, color: i % 2 ? '#4d6b52' : '#3b5a4d' })), ...[-13, -5, 3.4, 12].map((x) => ({ shape: 'fence', x, z: -6.1, w: 8, h: 1.1, color: '#6b6274' })),
];
const CASE = (x = 2.15, z = -0.3) => ({ shape: 'suitcase', x, z, w: 0.56, h: 0.5, d: 0.2, color: '#a4472f', rotation: 12 });
const TRAIN = (x, end) => [0, 1].map((i) => ({ shape: 'train', x: x + i * 14.4, y: 0.1, z: -3.6, color: '#8f2f35', glow: 0.55, ...(end ? { end: { ...end, x: end.x + i * 14.4 } } : {}) }));
const sit = { character: A, x: 1.0, z: -0.42, facing: 0, pose: 'Sit (chair)' };
const dusk = { group: 'The last train', aspect: '16:9', backdrop: { time: 'dusk', horizon: 'city', ground: 'earth' }, acting: 'natural', style: '', light: null };
const TRAIN_FILM = [
  { name: 'The platform', seconds: 5, scene: 'Asha waits alone for the last train.', camera: cam([-3.6, 1.15, 10.6], [-1.0, 2.35, -1], 30), focus: 'deep',
    actors: [{ ...sit, mood: 'tired', beats: [{ at: 1.6, act: 'Look around' }] }], props: [...PLATFORM, CASE()], end: { camera: { ...cam([-2.3, 1.15, 7.9], [-0.35, 1.85, -1], 30) } } },
  { name: 'Asha waits', seconds: 4, scene: 'She checks the time and gives up a little.', camera: cam([0.0, 1.02, 1.75], [0.84, 1.0, -0.4], 50), focus: { depth: 'shallow', on: A },
    actors: [{ ...sit, mood: 'neutral', joints: { head: [18, 0, 0], r_shoulder: [-38, 0, -4], r_elbow: [-88, 0, 0], l_shoulder: [-16, 0, 6], l_elbow: [-40, 0, 0] }, beats: [{ at: 1.0, pose: 'Sit (chair)', joints: { head: [-3, -34, 0], neck: [0, -10, 0], r_shoulder: [-22, 0, -6], r_elbow: [-55, 0, 0] }, mood: 'worried' }, { at: 2.5, pose: 'Sit (chair)', joints: { head: [13, -8, 7], neck: [5, -3, 0], chest: [6, 0, 0], spine: [4, 0, 0] }, mood: 'sad' }] }],
    props: [...PLATFORM, CASE(), { shape: 'phone', heldBy: A, hand: 'right' }], end: { camera: cam([0.16, 1.02, 1.38], [0.86, 1.04, -0.4], 50) } },
  { name: 'Ben runs', seconds: 2.5, scene: 'Ben runs along the platform.', camera: cam([-12.9, 0.75, 4.6], [-12.2, 1.02, 0.35], 38), focus: { depth: 'soft', on: B }, follow: B, handheld: 0.7,
    actors: [{ character: B, x: -13, z: 0.35, facing: 90, pose: 'Run', mood: 'determined' }], props: PLATFORM, end: { camera: cam([-2.9, 0.75, 4.3], [-2.4, 1.02, 0.35], 38), actors: [{ character: B, x: -3.3, z: 0.35, pose: 'Run' }] } },
  { name: 'She hears him', seconds: 2.5, scene: 'Footsteps. She looks up.', camera: cam([0.42, 0.98, 1.25], [0.84, 1.13, -0.4], 70), focus: { depth: 'shallow', on: A },
    actors: [{ ...sit, mood: 'sad', joints: { head: [13, -8, 7], neck: [5, -3, 0], chest: [6, 0, 0], spine: [4, 0, 0] }, beats: [{ at: 0.45, pose: 'Sit (chair)', joints: { head: [-4, -44, 0], neck: [-2, -16, 0], chest: [-3, -12, 0] }, mood: 'surprised' }, { at: 1.35, mood: 'happy', pose: 'Sit (chair)', joints: { head: [-7, -42, -5], neck: [-2, -16, 0], chest: [-4, -12, 0] } }] }],
    props: [...PLATFORM, CASE()], end: { move: 'Hold still' } },
  { name: 'He made it', seconds: 5, scene: 'Ben skids to a stop. Asha is up before he can speak.', camera: cam([-0.9, 1.25, 5.3], [-0.45, 1.0, 0], 35), focus: { depth: 'soft' },
    actors: [{ ...sit, watch: B, mood: 'happy', beats: [{ at: 1.15, pose: 'Stand', x: 0.95, z: 0.12, facing: -68 }, { at: 3.0, pose: 'Hands on hips', mood: 'angry' }] }, { character: B, x: -5.2, z: 0.35, facing: 90, pose: 'Run', mood: 'determined', beats: [{ at: 0, pose: 'Stand', x: -0.65, z: 0.3, facing: 80, seconds: 1.9 }, { at: 2.0, act: 'Catch breath', seconds: 2.4 }, { at: 2.1, mood: 'tired' }] }],
    props: [...PLATFORM, CASE()], end: { camera: cam([-0.45, 1.3, 4.2], [0.05, 1.12, 0], 35) } },
  { name: 'Close on Ben', seconds: 2.5, scene: 'He shrugs. Sorry.', camera: cam([1.15, 1.62, 1.75], [-0.42, 1.52, 0.3], 70), focus: { depth: 'shallow', on: B },
    actors: [{ character: A, x: 0.95, z: 0.12, facing: -68, pose: 'Hands on hips', mood: 'angry', watch: B }, { character: B, x: -0.65, z: 0.3, facing: 80, pose: 'Stand', mood: 'worried', watch: A, beats: [{ at: 0.35, act: 'Shrug', seconds: 1.4 }, { at: 1.3, mood: 'happy' }] }], props: [...PLATFORM, CASE()], end: { move: 'Hold still' } },
  { name: 'Close on Asha', seconds: 2.5, scene: 'She tries to stay cross, and cannot.', camera: cam([-0.75, 1.58, 1.85], [0.74, 1.5, 0.12], 70), focus: { depth: 'shallow', on: A },
    actors: [{ character: A, x: 0.95, z: 0.12, facing: -68, pose: 'Hands on hips', mood: 'angry', watch: B, beats: [{ at: 0.5, act: 'Shake head' }, { at: 1.15, mood: 'happy' }, { at: 1.35, act: 'Laugh', seconds: 1.2 }] }, { character: B, x: -0.65, z: 0.3, facing: 80, pose: 'Stand', watch: A }], props: [...PLATFORM, CASE()], end: { move: 'Hold still' } },
  { name: 'The train', seconds: 5, scene: 'The last train pulls in behind them.', camera: cam([-3.3, 1.0, 6.2], [0.5, 1.55, -1], 28), focus: 'deep',
    actors: [{ character: A, x: 0.95, z: 0.12, facing: -68, pose: 'Stand', mood: 'happy', beats: [{ at: 1.1, facing: 150, pose: 'Stand', mood: 'surprised' }, { at: 3.1, act: 'Jump' }, { at: 3.1, mood: 'happy' }] }, { character: B, x: -0.65, z: 0.3, facing: 80, pose: 'Stand', mood: 'happy', beats: [{ at: 1.35, facing: 140, pose: 'Stand', mood: 'surprised' }, { at: 2.9, pose: 'Arms up (cheer)', mood: 'happy' }] }],
    props: [...PLATFORM, CASE(), ...TRAIN(24, { x: 1.2, from: 0, to: 4.1, ease: 'out' })], end: { camera: cam([-3.0, 1.05, 5.6], [0.4, 1.5, -1], 28) } },
  { name: 'All aboard', seconds: 2.5, scene: 'They run for the door together.', camera: cam([-2.6, 1.3, 3.7], [0.5, 1.15, -0.3], 32), focus: 'soft', handheld: 0.4,
    actors: [{ character: A, x: 0.95, z: 0.12, facing: 150, pose: 'Stand', mood: 'happy' }, { character: B, x: -0.65, z: 0.3, facing: 140, pose: 'Stand', mood: 'happy' }],
    props: [...PLATFORM, CASE(), ...TRAIN(1.2)], end: { camera: cam([-1.7, 1.25, 3.4], [2.6, 1.1, -0.6], 32), actors: [{ character: A, x: 6.4, z: 0.3, facing: 95, pose: 'Run', at: 0.1 }, { character: B, x: 4.6, z: 0.55, facing: 95, pose: 'Run', at: 0.35 }] } },
  { name: 'Left behind', seconds: 5.5, scene: 'The train leaves. The suitcase does not.', camera: cam([0.3, 0.75, 3.5], [1.75, 0.8, -0.6], 35), focus: 'soft',
    actors: [], props: [...PLATFORM, CASE(), ...TRAIN(1.2, { x: -34, from: 0.2, to: 5.5, ease: 'in' })], end: { camera: cam([1.25, 0.52, 1.5], [2.12, 0.34, -0.35], 40) } },
].map((s) => ({ ...dusk, ...s }));

// ---- an interrogation, all from one side of the table
const I = 'Ines', W = 'Walter';
const ROOM = [
  { label: 'back wall', shape: 'box', x: 0, z: -2.75, w: 22, h: 5, d: 0.1, color: '#6f7672' }, { label: 'skirting', shape: 'box', x: 0, z: -2.68, w: 22, h: 0.14, d: 0.06, color: '#3a3d3c' },
  { shape: 'door', x: 2.75, z: -2.63, color: '#4b3a30' }, { shape: 'window', x: -1.1, y: 1.15, z: -2.62, glow: 0.22 }, { shape: 'shelf', x: -2.95, z: -2.4, color: '#5a4434' },
  { shape: 'table', x: 0, z: 0, color: '#6b4c36' }, { shape: 'chair', x: -1.08, z: 0, rotation: 90, color: '#4d3a2d' }, { shape: 'chair', x: 1.35, z: 0.35, rotation: -60, color: '#4d3a2d' }, { shape: 'cup', x: -0.35, y: 0.75, z: 0.24 }, { shape: 'floorlamp', x: 4.0, z: -2.2, glow: 0.45 },
];
const PHONE = [{ label: 'phone', shape: 'box', x: 0.14, y: 0.75, z: 0.12, w: 0.09, h: 0.012, d: 0.18, rotation: 24, color: '#1b1d22' }, { label: 'phone screen', shape: 'box', x: 0.14, y: 0.76, z: 0.12, w: 0.076, h: 0.004, d: 0.156, rotation: 24, color: '#8fa9c4', glow: 0.55 }, { label: 'caller picture', shape: 'cylinder', x: 0.13, y: 0.763, z: 0.098, w: 0.042, h: 0.003, d: 0.042, color: '#20242b' }, { label: 'answer button', shape: 'cylinder', x: 0.177, y: 0.763, z: 0.162, w: 0.018, h: 0.003, d: 0.018, color: '#e8fff0', glow: 1.2 }, { label: 'decline button', shape: 'cylinder', x: 0.145, y: 0.763, z: 0.176, w: 0.018, h: 0.003, d: 0.018, color: '#3a1512' }];
const seat = { character: W, x: -1.02, z: 0, facing: 90, pose: 'Sit (chair)' }, over = { character: I, x: 1.0, z: -0.45, facing: -76 };
const night = { group: 'One more question', aspect: '16:9', backdrop: { time: 'room', horizon: 'none', ground: 'wood' }, acting: 'natural', style: '', light: { from: 'left', height: 34, shadows: 'hard', tone: 'neutral' } };
const NOIR_FILM = [
  { name: 'She comes in', seconds: 5, scene: 'Ines crosses the room to the table. Walter does not get up.', camera: cam([0.7, 1.25, 5.4], [0.5, 1.2, -0.4], 32), focus: 'deep',
    actors: [{ ...seat, mood: 'worried', watch: I }, { ...over, x: 2.5, z: -1.75, facing: -30, pose: 'Stand', mood: 'determined', watch: W, beats: [{ at: 0.6, pose: 'Stand', x: 1.0, z: -0.45, facing: -76, seconds: 2.4 }, { at: 3.4, pose: 'Hands on hips' }] }], props: ROOM, end: { camera: cam([0.35, 1.2, 4.1], [0.1, 1.15, -0.3], 32) } },
  { name: 'Walter waits', seconds: 3, scene: 'He holds her look, then loses it.', camera: cam([0.55, 1.22, 1.15], [-0.93, 1.17, 0], 62), focus: { depth: 'shallow', on: W },
    actors: [{ ...seat, mood: 'neutral', joints: { head: [-3, 0, 0] }, beats: [{ at: 1.3, pose: 'Sit (chair)', joints: { head: [14, -26, 4], neck: [6, -8, 0], chest: [6, 0, 0] }, mood: 'worried' }] }, { ...over, pose: 'Hands on hips', mood: 'determined', watch: W }], props: ROOM, end: { move: 'Hold still' } },
  { name: 'Ines asks', seconds: 3, scene: 'One more question.', light: { angle: -30, height: 32, shadows: 'hard', tone: 'neutral' }, camera: cam([-0.62, 1.38, 1.6], [0.92, 1.5, -0.42], 58), focus: { depth: 'shallow', on: I },
    actors: [{ ...seat, mood: 'worried' }, { ...over, pose: 'Hands on hips', mood: 'determined', watch: W, beats: [{ at: 0.5, act: 'Shake head' }, { at: 1.6, pose: 'Point forward', joints: { r_shoulder: [-52, 0, -4], r_elbow: [-14, 0, 0] } }] }], props: ROOM, end: { camera: cam([-0.44, 1.39, 1.38], [0.92, 1.52, -0.42], 58) } },
  { name: 'The phone', seconds: 2, scene: 'On the table, a phone lights up.', camera: cam([0.52, 1.18, 0.86], [0.08, 0.76, 0.1], 55), focus: 'soft', actors: [], props: [...ROOM, ...PHONE], end: { camera: cam([0.42, 1.08, 0.64], [0.12, 0.76, 0.12], 55) } },
  { name: 'He knows the number', seconds: 2.5, scene: 'Walter has seen who is calling.', camera: cam([0.1, 1.0, 0.86], [-0.94, 1.22, 0], 70), focus: { depth: 'shallow', on: W },
    actors: [{ ...seat, mood: 'worried', joints: { head: [15, 0, 0], neck: [5, 0, 0] }, beats: [{ at: 0.45, pose: 'Sit (chair)', joints: { head: [4, 0, 0], neck: [-4, 0, 0], chest: [-7, 0, 0], spine: [-5, 0, 0] }, mood: 'surprised', seconds: 0.35 }, { at: 1.5, pose: 'Sit (chair)', joints: { head: [-9, 6, 0], chest: [-7, 0, 0], spine: [-5, 0, 0] }, mood: 'worried' }] }], props: [...ROOM, ...PHONE], end: { move: 'Hold still' } },
  { name: 'Do not answer it', seconds: 5, scene: 'It keeps ringing. She looks at it, then at him. He shakes his head.', camera: cam([0.12, 1.55, 4.3], [0.04, 1.12, -0.1], 35), focus: 'deep',
    actors: [{ ...seat, mood: 'worried', joints: { chest: [-7, 0, 0], spine: [-5, 0, 0] }, watch: I, beats: [{ at: 2.9, act: 'Shake head' }] }, { ...over, pose: 'Stand', mood: 'surprised', beats: [{ at: 0.4, pose: 'Stand', joints: { head: [26, -10, 0], neck: [8, 0, 0], chest: [6, 0, 0] } }, { at: 2.0, pose: 'Stand', joints: { head: [6, 0, 0] }, mood: 'determined' }, { at: 4.1, pose: 'Arms crossed' }] }], props: [...ROOM, ...PHONE], end: { camera: cam([0.1, 1.3, 3.2], [0.04, 1.12, -0.1], 35) } },
].map((s) => ({ ...night, ...s }));

// ---- a windy afternoon
const M = 'Milo', J = 'June';
const HILL = [
  { shape: 'tree', x: 2.6, z: -1.6, w: 4.6, h: 6, d: 4.6, color: '#6fa04f' }, { shape: 'bench', x: 0.3, z: -0.9, color: '#a06a42' }, { label: 'path', shape: 'box', x: 0, y: -0.01, z: 1.5, w: 40, h: 0.02, d: 1.9, color: '#e0c795' },
  ...[[-7, -7, 5.4], [-11, -11, 7], [8.5, -9, 6.4], [13, -12, 7.6], [-3.5, -13, 6.8]].map(([x, z, h], i) => ({ shape: i % 2 ? 'pine' : 'tree', x, z, w: h * 0.62, d: h * 0.62, h, color: i % 2 ? '#4f8560' : '#82ab58' })), ...[[-3.4, -2.6], [5.6, -2.2], [-6, 0.2], [6.8, 0.1], [-1.6, -4]].map(([x, z]) => ({ shape: 'bush', x, z, color: '#6d9a52' })), { shape: 'rock', x: -2.7, z: 0.1 }, { shape: 'house', x: -9, z: -17, color: '#efdcb8' },
];
const RED = { shape: 'umbrella', color: '#d8402f' }, TOP = { ...RED, x: 1.7, y: 2.9, z: 0.5, rotation: 25 };
const windy = { group: 'The red umbrella', aspect: '16:9', backdrop: { time: 'day', horizon: 'hills', ground: 'grass' }, acting: 'cartoon', style: '', light: null };
const UMBRELLA_FILM = [
  { name: 'Not a cloud', seconds: 4, scene: 'Milo walks along the path with an umbrella, on a day that does not need one.', camera: cam([-2.0, 1.2, 7.6], [-1.9, 1.55, 0], 30), focus: 'deep',
    actors: [{ character: M, x: -5.2, z: 1.5, facing: 90, pose: 'Walk', mood: 'happy', scale: 0.86 }], props: [...HILL, { ...RED, heldBy: M, hand: 'right' }], end: { camera: cam([-0.8, 1.2, 7.2], [-0.7, 1.5, 0], 30), actors: [{ character: M, x: -0.6, z: 1.5, pose: 'Walk' }] } },
  { name: 'The wind', seconds: 3, scene: 'A gust takes it out of his hand.', camera: cam([1.15, 1.0, 4.0], [-0.42, 1.45, 1.4], 35), focus: 'soft',
    actors: [{ character: M, x: -0.6, z: 1.5, facing: 72, pose: 'Stand', mood: 'happy', scale: 0.86, beats: [{ at: 0.35, mood: 'surprised', pose: 'Arms up (cheer)', seconds: 0.4 }, { at: 1.0, act: 'Jump' }, { at: 1.95, pose: 'Stand', mood: 'worried', joints: { head: [-24, 10, 0], neck: [-8, 0, 0] } }] }], props: [...HILL, { ...RED, x: -0.3, y: 1.15, z: 1.62, end: { x: 1.1, y: 4.2, z: 0.6, rotation: 160, from: 0.3, to: 1.7, ease: 'in' } }], end: { move: 'Hold still' } },
  { name: 'Too high', seconds: 4.5, scene: 'It has landed in the tree. He is not tall enough.', camera: cam([-0.9, 0.6, 6.2], [1.2, 2.05, -0.2], 30), focus: 'deep',
    actors: [{ character: M, x: 1.45, z: 0.6, facing: 20, pose: 'Arms up (cheer)', mood: 'determined', scale: 0.86, joints: { head: [-26, 0, 0] }, beats: [{ at: 0.4, act: 'Jump' }, { at: 1.6, act: 'Jump' }, { at: 2.9, pose: 'Stand', mood: 'sad', joints: { head: [18, 0, 0], neck: [8, 0, 0], chest: [8, 0, 0] } }] }], props: [...HILL, TOP], end: { move: 'Hold still' } },
  { name: 'June has a look', seconds: 4, scene: 'June stops, looks up, and has no idea either.', camera: cam([0.55, 1.2, 3.5], [0.8, 1.32, 0.4], 38), focus: 'soft',
    actors: [{ character: M, x: 1.45, z: 0.4, facing: -45, pose: 'Stand', mood: 'sad', scale: 0.86, watch: J }, { character: J, x: -1.7, z: 0.6, facing: 90, pose: 'Walk', mood: 'happy', beats: [{ at: 0, pose: 'Stand', x: 0.3, z: 0.4, facing: 60, seconds: 1.4 }, { at: 1.6, pose: 'Stand', joints: { head: [-26, 0, 0], neck: [-10, 0, 0] } }, { at: 2.5, act: 'Shrug', seconds: 1.3 }] }], props: HILL, end: { move: 'Hold still' } },
  { name: 'Giving up', seconds: 5.5, scene: 'They sit down. That is when it comes down.', camera: cam([-0.75, 1.15, 2.1], [0.3, 1.2, -0.85], 35), focus: 'soft',
    actors: [{ character: M, x: -0.08, z: -0.85, facing: 0, pose: 'Sit (chair)', mood: 'sad', scale: 0.86, joints: { head: [16, 0, 0], neck: [6, 0, 0] }, beats: [{ at: 3.2, mood: 'surprised', pose: 'Sit (chair)', joints: { head: [-20, 24, 0], neck: [-8, 0, 0], chest: [-5, 0, 0] }, seconds: 0.4 }, { at: 4.5, mood: 'happy' }] }, { character: J, x: 0.68, z: -0.85, facing: 0, pose: 'Sit (chair)', mood: 'neutral', beats: [{ at: 1.0, act: 'Look around' }, { at: 3.35, mood: 'surprised', pose: 'Sit (chair)', joints: { head: [-18, -24, 0], neck: [-8, 0, 0] }, seconds: 0.4 }, { at: 4.4, act: 'Laugh' }, { at: 4.4, mood: 'happy' }] }],
    props: [...HILL, { ...RED, x: 0.9, y: 3.3, z: -0.8, end: { x: 0.32, y: 1.0, z: -0.98, rotation: 140, from: 1.6, to: 3.2, ease: 'inout' } }], end: { move: 'Hold still' } },
  { name: 'Just in case', seconds: 4.5, scene: 'They walk on together, under it, in the sun.', camera: cam([1.2, 1.2, 7.0], [1.2, 1.65, 0], 30), focus: 'deep',
    actors: [{ character: J, x: -0.6, z: 1.35, facing: 90, pose: 'Walk', mood: 'happy' }, { character: M, x: -1.25, z: 1.6, facing: 90, pose: 'Walk', mood: 'happy', scale: 0.86 }], props: [...HILL, { ...RED, w: 1.4, d: 1.4, heldBy: J, hand: 'left' }], end: { camera: cam([2.4, 1.4, 10.2], [2.3, 2.2, 0], 30), actors: [{ character: J, x: 4.6, z: 1.35, pose: 'Walk' }, { character: M, x: 3.95, z: 1.6, pose: 'Walk' }] } },
].map((s) => ({ ...windy, ...s }));

export const STARTERS = [
  { id: 'last-train', title: 'The last train', line: 'He is late, she is cross, and the suitcase is forgotten.', shots: TRAIN_FILM, style: null, music: 'Evening platform',
    cast: [{ name: A, color: '#f47c20', description: 'woman in her early 30s, dark ponytail', costume: { hair: 'ponytail', hairColor: '#3a1b18', skin: '#c98a5b', top: 'coat', topColor: '#d9992b', bottom: 'trousers', bottomColor: '#2b3553', shoes: '#5a3524', scarf: true, accent: '#efe2c6', hat: 'none' } },
      { name: B, color: '#0f9488', description: 'man in his late 20s, short beard, glasses', costume: { hair: 'short', hairColor: '#1b1614', skin: '#a86a42', top: 'jacket', topColor: '#2f6f8a', bottom: 'trousers', bottomColor: '#4a4038', shoes: '#e9e2d2', scarf: false, accent: '#d9d2c2', beard: 'short', glasses: true, hat: 'none' } }] },
  { id: 'one-more-question', title: 'One more question', line: 'A detective, a suspect, and a phone that starts to ring.', shots: NOIR_FILM, style: { base: 'noir', set: {} }, music: 'Late shift',
    cast: [{ name: I, color: '#7b3fe4', description: 'woman in her 40s in a long coat and hat, unhurried', costume: { hair: 'bob', hairColor: '#17130f', skin: '#c98a5b', top: 'coat', topColor: '#8d8474', bottom: 'trousers', bottomColor: '#2a2a2e', shoes: '#1c1a19', scarf: false, accent: '#e9e4d8', hat: 'brim', glasses: false } },
      { name: W, color: '#2f6fed', description: 'man in his 50s, grey hair, rolled-up sleeves, tired', costume: { hair: 'short', hairColor: '#7d7871', skin: '#e0a878', top: 'shirt', topColor: '#d9d6cc', bottom: 'trousers', bottomColor: '#3b3b42', shoes: '#2a2522', scarf: false, accent: '#2a2a2e', beard: 'none', hat: 'none', glasses: false } }] },
  { id: 'red-umbrella', title: 'The red umbrella', line: 'A gust of wind, a tall tree, and two people who give up at the right moment.', shots: UMBRELLA_FILM, style: { base: 'watercolour', set: {} }, music: 'Windy waltz',
    cast: [{ name: M, color: '#2bb24c', description: 'boy of about ten, curly hair, yellow jumper', costume: { hair: 'curly', hairColor: '#4a2f20', skin: '#f0bd9a', top: 'jumper', topColor: '#f0b429', bottom: 'shorts', bottomColor: '#3f6fa8', shoes: '#efe9df', scarf: false, accent: '#fff4dc', hat: 'none' } },
      { name: J, color: '#d63bd1', description: 'woman in her 20s, long dark hair, blue dress', costume: { hair: 'long', hairColor: '#2a1d18', skin: '#a86a42', top: 'dress', topColor: '#3f7fb5', bottom: 'trousers', bottomColor: '#2f3a4f', shoes: '#8a4f34', scarf: false, accent: '#fff4dc', hat: 'none' } }] },
];
export const starterSeconds = (s) => s.shots.reduce((n, x) => n + x.seconds, 0);

/** Open one as a new project: its cast goes into the library, its shots, style and music into the project. */
export async function openStarter(s) {
  const st = () => useStore.getState(), idOf = (n) => `starter-${s.id}-${n.toLowerCase()}`;
  await st().createProject(s.title);
  st().setLibrary((l) => {
    for (const c of s.cast) if (!l.characters.some((x) => x.id === idOf(c.name))) l.characters.push({ ...structuredClone(c), id: idOf(c.name), name: l.characters.some((x) => x.name.toLowerCase() === c.name.toLowerCase()) ? `${c.name} (${s.title})` : c.name, tags: 'sample', looks: [{ id: `${idOf(c.name)}-look`, name: 'Default', images: [], description: '' }] });
    return l;
  }, { label: 'Add the cast' });
  const names = Object.fromEntries(s.cast.map((c) => [c.name, st().library.characters.find((x) => x.id === idOf(c.name)).name])), re = (v) => (Array.isArray(v) ? v.map(re) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['character', 'watch', 'heldBy', 'on', 'follow', 'lookAt'].includes(k) && names[x] ? names[x] : re(x)])) : v);
  st().renameScene(st().project.scenes[0].id, s.shots[0].group);
  st()._commit({ ...st().project, filmStyle: s.style }, { history: false });
  for (const [i, spec] of s.shots.entries()) {
    const { warnings } = await applySceneSpec(re(spec), { target: i ? 'new' : 'active' }); if (warnings.length) console.warn(spec.name, warnings);
    const shot = st().shot(); await stage(shot); // a small picture for the shot list
    const { url } = await api.post('/api/upload', { dataUrl: filmStill(st().shot(), secsOf(shot) * 0.6, { width: 640, height: 360, samples: 8 }).toDataURL('image/jpeg', 0.86), name: 'stage' });
    st().updateShot((x) => { x.outputs = [{ url, createdAt: Date.now(), pipeline: 'Stage render', label: 'Stage render', seed: null }]; return x; }, { history: false });
  }
  try {
    const r = await fetch(`starters/${s.id}.mp3`); if (!r.ok || !/audio/.test(r.headers.get('content-type'))) throw new Error('no music');
    const url = await uploadRaw(new File([await r.blob()], `${s.id}.mp3`, { type: 'audio/mpeg' }));
    st()._commit({ ...st().project, cutAudio: { url, name: s.music, duration: starterSeconds(s), gain: 0.9 } }, { history: false });
  } catch { /* the film works without its music */ }
  st().setActiveShot(st().project.shots[0].id); st().select(null);
  st().setUi({ past: [], future: [] });
}
