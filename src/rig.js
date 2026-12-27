// Mannequin rig: an FK joint hierarchy whose world positions map 1:1 onto
// the OpenPose BODY-18 (COCO) keypoints. Units are metres, Y up, the
// character faces +Z. Character's right side is -X.

const D = Math.PI / 180;

// name: [parent, offset[x,y,z]]
export const JOINTS = {
  hips: [null, [0, 0.95, 0]],
  spine: ['hips', [0, 0.12, 0]],
  chest: ['spine', [0, 0.2, 0]],
  neck: ['chest', [0, 0.2, 0]],
  head: ['neck', [0, 0.08, 0]],
  r_shoulder: ['chest', [-0.18, 0.17, 0]],
  r_elbow: ['r_shoulder', [0, -0.28, 0]],
  r_wrist: ['r_elbow', [0, -0.25, 0]],
  l_shoulder: ['chest', [0.18, 0.17, 0]],
  l_elbow: ['l_shoulder', [0, -0.28, 0]],
  l_wrist: ['l_elbow', [0, -0.25, 0]],
  r_hip: ['hips', [-0.095, -0.02, 0]],
  r_knee: ['r_hip', [0, -0.44, 0]],
  r_ankle: ['r_knee', [0, -0.43, 0]],
  l_hip: ['hips', [0.095, -0.02, 0]],
  l_knee: ['l_hip', [0, -0.44, 0]],
  l_ankle: ['l_knee', [0, -0.43, 0]],
};

// Non-rotatable marker points (used for OpenPose face keypoints + visuals)
export const MARKERS = {
  nose: ['head', [0, 0.1, 0.1]],
  r_eye: ['head', [-0.035, 0.13, 0.085]],
  l_eye: ['head', [0.035, 0.13, 0.085]],
  r_ear: ['head', [-0.08, 0.11, 0]],
  l_ear: ['head', [0.08, 0.11, 0]],
  r_hand: ['r_wrist', [0, -0.09, 0]],
  l_hand: ['l_wrist', [0, -0.09, 0]],
  r_toe: ['r_ankle', [0, -0.05, 0.14]],
  l_toe: ['l_ankle', [0, -0.05, 0.14]],
  head_top: ['head', [0, 0.24, 0]],
};

// ---- posing: each body part is "the segment driven by a joint" ----
// Move drags the far end of the part (IK); Rotate spins it around its joint (FK).
export const IK_END = {
  spine: 'chest', chest: 'neck', neck: 'head', head: 'head_top',
  r_shoulder: 'r_elbow', r_elbow: 'r_wrist', r_wrist: 'r_hand',
  l_shoulder: 'l_elbow', l_elbow: 'l_wrist', l_wrist: 'l_hand',
  r_hip: 'r_knee', r_knee: 'r_ankle', r_ankle: 'r_toe',
  l_hip: 'l_knee', l_knee: 'l_ankle', l_ankle: 'l_toe',
};
// Parts that solve as a two-bone chain (drag the hand → shoulder and elbow both follow)
export const IK_TWO_BONE = { r_elbow: 'r_shoulder', l_elbow: 'l_shoulder', r_knee: 'r_hip', l_knee: 'l_hip' };
// Clicking the dot at a joint selects the part that ENDS there, so Move drags that point.
export const HANDLE_SELECTS = {
  r_wrist: 'r_elbow', l_wrist: 'l_elbow', r_elbow: 'r_shoulder', l_elbow: 'l_shoulder',
  r_ankle: 'r_knee', l_ankle: 'l_knee', r_knee: 'r_hip', l_knee: 'l_hip',
  head: 'neck', neck: 'chest', chest: 'spine',
};
export const PART_LABEL = {
  hips: 'Pelvis', spine: 'Waist', chest: 'Chest', neck: 'Neck', head: 'Head',
  r_shoulder: 'R upper arm', r_elbow: 'R forearm', r_wrist: 'R hand',
  l_shoulder: 'L upper arm', l_elbow: 'L forearm', l_wrist: 'L hand',
  r_hip: 'R thigh', r_knee: 'R shin', r_ankle: 'R foot',
  l_hip: 'L thigh', l_knee: 'L shin', l_ankle: 'L foot',
};

export const JOINT_NAMES = Object.keys(JOINTS);

export const childrenOf = (name) => [
  ...Object.entries(JOINTS).filter(([, [p]]) => p === name).map(([n, [, o]]) => ({ name: n, offset: o, marker: false })),
  ...Object.entries(MARKERS).filter(([, [p]]) => p === name).map(([n, [, o]]) => ({ name: n, offset: o, marker: true })),
];

// OpenPose BODY-18 order
export const OPENPOSE_KEYPOINTS = [
  'nose', 'neck', 'r_shoulder', 'r_elbow', 'r_wrist', 'l_shoulder', 'l_elbow', 'l_wrist',
  'r_hip', 'r_knee', 'r_ankle', 'l_hip', 'l_knee', 'l_ankle', 'r_eye', 'l_eye', 'r_ear', 'l_ear',
];
// 0-indexed limb pairs, standard OpenPose draw order
export const OPENPOSE_LIMBS = [
  [1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10],
  [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17],
];
export const OPENPOSE_COLORS = [
  [255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0],
  [0, 255, 0], [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255],
  [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85],
];

// Joint rotation limits are intentionally loose — this is a blocking tool.
const deg = (x, y, z) => [x * D, y * D, z * D];

// A pose is { joints: {name: [rx,ry,rz]}, offset: [x,y,z] } — rotations in radians (XYZ Euler).
const P = (joints, offset = [0, 0, 0]) => {
  const j = {};
  for (const [k, v] of Object.entries(joints)) j[k] = deg(...v);
  return { joints: j, offset };
};

export const POSE_PRESETS = {
  'Stand': P({ r_shoulder: [0, 0, -8], l_shoulder: [0, 0, 8], r_elbow: [-8, 0, 0], l_elbow: [-8, 0, 0] }),
  'T-pose': P({ r_shoulder: [0, 0, -90], l_shoulder: [0, 0, 90] }),
  'A-pose': P({ r_shoulder: [0, 0, -45], l_shoulder: [0, 0, 45] }),
  'Walk': P({
    r_hip: [-25, 0, 0], r_knee: [12, 0, 0], l_hip: [18, 0, 0], l_knee: [30, 0, 0], l_ankle: [-10, 0, 0],
    r_shoulder: [22, 0, -6], l_shoulder: [-25, 0, 6], r_elbow: [-15, 0, 0], l_elbow: [-30, 0, 0],
  }),
  'Run': P({
    spine: [12, 0, 0], r_hip: [-60, 0, 0], r_knee: [70, 0, 0], l_hip: [30, 0, 0], l_knee: [80, 0, 0],
    r_shoulder: [45, 0, -10], l_shoulder: [-60, 0, 10], r_elbow: [-80, 0, 0], l_elbow: [-90, 0, 0],
  }, [0, -0.05, 0]),
  'Sit (chair)': P({
    r_hip: [-90, 0, 4], l_hip: [-90, 0, -4], r_knee: [90, 0, 0], l_knee: [90, 0, 0],
    r_shoulder: [-25, 0, -8], l_shoulder: [-25, 0, 8], r_elbow: [-50, 0, 0], l_elbow: [-50, 0, 0],
  }, [0, -0.45, 0]),
  'Sit (floor, cross-legged)': P({
    r_hip: [-80, -40, -35], l_hip: [-80, 40, 35], r_knee: [140, 0, 0], l_knee: [140, 0, 0],
    r_shoulder: [-20, 0, -10], l_shoulder: [-20, 0, 10], r_elbow: [-40, 0, 0], l_elbow: [-40, 0, 0],
  }, [0, -0.82, 0]),
  'Kneel': P({
    r_hip: [-90, 0, 0], r_knee: [90, 0, 0], l_hip: [0, 0, 0], l_knee: [90, 0, 0], l_ankle: [-30, 0, 0],
    r_shoulder: [0, 0, -10], l_shoulder: [0, 0, 10],
  }, [0, -0.44, 0]),
  'Point forward': P({ r_shoulder: [-90, 0, 0], l_shoulder: [0, 0, 8], head: [0, -10, 0] }),
  'Wave': P({ r_shoulder: [0, 0, -100], r_elbow: [0, 0, -70], l_shoulder: [0, 0, 8], head: [0, 0, 6] }),
  'Arms up (cheer)': P({ r_shoulder: [0, 0, -160], l_shoulder: [0, 0, 160], r_elbow: [0, 0, -15], l_elbow: [0, 0, 15], head: [-15, 0, 0] }),
  'Arms crossed': P({
    r_shoulder: [-25, 35, -10], l_shoulder: [-25, -35, 10], r_elbow: [-115, 0, 0], l_elbow: [-110, 0, 0],
  }),
  'Hands on hips': P({ r_shoulder: [10, 0, -40], l_shoulder: [10, 0, 40], r_elbow: [-20, 0, 90], l_elbow: [-20, 0, -90] }),
  'Thinking': P({ r_shoulder: [-30, 30, -5], r_elbow: [-140, 0, 0], l_shoulder: [-30, -40, 5], l_elbow: [-100, 0, 0], head: [10, 0, -8] }),
  'Jump': P({
    r_hip: [-40, 0, 0], r_knee: [80, 0, 0], l_hip: [-20, 0, 0], l_knee: [60, 0, 0],
    r_shoulder: [0, 0, -150], l_shoulder: [0, 0, 150],
  }, [0, 0.35, 0]),
  'Look back': P({ spine: [0, 25, 0], chest: [0, 25, 0], head: [0, 50, 0], r_shoulder: [0, 0, -8], l_shoulder: [0, 0, 8] }),
};

// How each preset reads in a prompt (the character's own left/right)
export const POSE_PHRASES = {
  'Stand': 'standing relaxed', 'T-pose': 'arms stretched straight out to the sides', 'A-pose': 'arms angled down and out',
  'Walk': 'walking', 'Run': 'running', 'Sit (chair)': 'sitting on a seat', 'Sit (floor, cross-legged)': 'sitting cross-legged on the ground',
  'Kneel': 'kneeling on one knee', 'Point forward': 'pointing forward with the right arm', 'Wave': 'waving with the right hand raised',
  'Arms up (cheer)': 'cheering with both arms raised high', 'Arms crossed': 'arms crossed over the chest', 'Hands on hips': 'hands on hips',
  'Thinking': 'hand to chin, thinking', 'Jump': 'jumping in the air', 'Look back': 'looking back over the shoulder',
};

export const clonePose =(p) => ({
  joints: Object.fromEntries(Object.entries(p?.joints || {}).map(([k, v]) => [k, [...v]])),
  offset: [...(p?.offset || [0, 0, 0])],
});

const MIRROR = { r_shoulder: 'l_shoulder', r_elbow: 'l_elbow', r_wrist: 'l_wrist', r_hip: 'l_hip', r_knee: 'l_knee', r_ankle: 'l_ankle' };
for (const [a, b] of Object.entries({ ...MIRROR })) MIRROR[b] = a;

// Mirror left<->right (reflect across the YZ plane: x stays, y and z flip)
export function mirrorPose(p) {
  const out = clonePose({ offset: p.offset });
  for (const [k, [x, y, z]] of Object.entries(p.joints || {})) {
    out.joints[MIRROR[k] || k] = [x, -y, -z];
  }
  return out;
}

export const BUILDS = {
  slim: 0.8,
  average: 1,
  heavy: 1.35,
};
