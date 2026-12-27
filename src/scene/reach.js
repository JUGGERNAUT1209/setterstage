// Hands and feet put at a point, worked out without the 3D view. Used for poses in the middle and at the end of a shot.
import * as THREE from 'three';
import { JOINTS } from '../rig.js';
import { endPosition, eulerOf, solvePart } from './ik.js';

export const REACH_PART = { r_hand: 'r_elbow', l_hand: 'l_elbow', r_foot: 'r_knee', l_foot: 'l_knee' };

/** A bare skeleton standing as figure `a` does. */
export function bodyOf(a) {
  const root = new THREE.Object3D(), offset = new THREE.Object3D(), joints = {};
  root.position.set(...a.position); root.rotation.y = a.rotationY || 0; root.scale.setScalar(a.height || 1); root.add(offset);
  offset.position.set(...(a.pose.offset || [0, 0, 0]));
  for (const [n, [parent, at]] of Object.entries(JOINTS)) { const o = joints[n] = new THREE.Object3D(); o.position.set(...at); o.rotation.set(...(a.pose.joints[n] || [0, 0, 0])); (parent ? joints[parent] : offset).add(o); }
  root.updateWorldMatrix(true, true);
  return { root, offset, joints, markers: {} };
}
/** The pose of `a` with its hands or feet at `reach` ({ r_hand: [x, y, z] }), and how far each one falls short. */
export function reachPose(a, reach) {
  const body = bodyOf(a), joints = { ...a.pose.joints }, short = {}, unknown = [];
  for (const [limb, to] of Object.entries(reach)) {
    const part = REACH_PART[limb];
    if (!part || !Array.isArray(to) || to.length !== 3 || !to.every((v) => Number.isFinite(+v))) { unknown.push(limb); continue; }
    const goal = new THREE.Vector3(...to.map(Number));
    for (const j of solvePart(body, part, goal)) joints[j] = eulerOf(body.joints[j]);
    short[limb] = endPosition(body, part).distanceTo(goal);
  }
  return { pose: { ...a.pose, joints }, short, unknown };
}
