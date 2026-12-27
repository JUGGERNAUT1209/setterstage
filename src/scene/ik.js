// Inverse kinematics on the live three.js rig. Everything works in world space, so actor
// position, turn, height scale and body offset are all handled automatically. Callers read the
// resulting joint rotations back from the objects and commit them to the store.
import * as THREE from 'three';
import { IK_END, IK_TWO_BONE } from '../rig.js';

const V = () => new THREE.Vector3();
const wp = (o) => o.getWorldPosition(V());
const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());

/** Rotate `joint` (minimal rotation) so the point currently at `endPos` swings toward `target`. */
export function aim(joint, endPos, target) {
  const p = wp(joint);
  const a = endPos.clone().sub(p), b = target.clone().sub(p);
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return;
  const delta = new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize());
  const world = delta.multiply(wq(joint));
  joint.quaternion.copy(wq(joint.parent).invert().multiply(world));
  joint.updateMatrixWorld(true);
}

/**
 * Two-bone IK (shoulder–elbow–wrist or hip–knee–ankle). The bend keeps its current direction
 * for continuity, with a small pull toward `hint` so a straight limb bends the natural way.
 */
export function solveTwoBone(upper, mid, end, target, hint) {
  const A = wp(upper), B = wp(mid), C = wp(end);
  const la = A.distanceTo(B), lb = B.distanceTo(C);
  const dir = target.clone().sub(A);
  let d = dir.length();
  if (d < 1e-5 || la < 1e-5 || lb < 1e-5) return;
  const dn = dir.divideScalar(d);
  d = THREE.MathUtils.clamp(d, Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
  const perp = (v) => v.clone().addScaledVector(dn, -v.dot(dn));
  const pole = perp(B.clone().sub(A)).divideScalar(la).addScaledVector(perp(hint).normalize(), 0.2);
  if (pole.lengthSq() < 1e-6) pole.copy(perp(new THREE.Vector3(0, 0, 1)));
  if (pole.lengthSq() < 1e-6) pole.copy(perp(new THREE.Vector3(1, 0, 0)));
  pole.normalize();
  const cosA = THREE.MathUtils.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
  const newB = A.clone().addScaledVector(dn, la * cosA).addScaledVector(pole, la * Math.sqrt(1 - cosA * cosA));
  aim(upper, B, newB);
  aim(mid, wp(end), A.clone().addScaledVector(dn, d));
}

/** Natural bend direction in world space: elbows go back and down, knees go forward. */
function hintFor(entry, joint) {
  const local = /knee|hip|ankle/.test(joint) ? new THREE.Vector3(0, 0.15, 1) : new THREE.Vector3(0, -0.5, -1);
  return local.applyQuaternion(wq(entry.root)).normalize();
}

const endObj = (entry, joint) => entry.joints[IK_END[joint]] || entry.markers[IK_END[joint]];

/** World position of the point that Move drags for this body part. */
export function endPosition(entry, joint) {
  entry.root.updateWorldMatrix(true, true);
  return endObj(entry, joint)?.getWorldPosition(V()) || null;
}

/** Drag the far end of body part `joint` to `target`. Returns the joints that changed. */
export function solvePart(entry, joint, target) {
  entry.root.updateWorldMatrix(true, true);
  const end = endObj(entry, joint);
  if (!end) return [];
  const upper = IK_TWO_BONE[joint];
  if (upper) {
    solveTwoBone(entry.joints[upper], entry.joints[joint], end, target, hintFor(entry, joint));
    return [upper, joint];
  }
  aim(entry.joints[joint], wp(end), target);
  return [joint];
}

const LEGS = ['r', 'l'];
export const LEG_JOINTS = LEGS.flatMap((s) => [`${s}_hip`, `${s}_knee`, `${s}_ankle`]);

/** Remember where both feet are (position + orientation) before the body moves. */
export function recordFeet(entry) {
  entry.root.updateWorldMatrix(true, true);
  return LEGS.map((s) => ({ s, pos: wp(entry.joints[`${s}_ankle`]), quat: wq(entry.joints[`${s}_ankle`]) }));
}

/** Re-solve both legs so the feet stay where they were recorded, flat as they were. */
export function plantFeet(entry, feet) {
  entry.root.updateWorldMatrix(true, true);
  for (const f of feet) {
    const hip = entry.joints[`${f.s}_hip`], knee = entry.joints[`${f.s}_knee`], ankle = entry.joints[`${f.s}_ankle`];
    solveTwoBone(hip, knee, ankle, f.pos, hintFor(entry, `${f.s}_knee`));
    ankle.quaternion.copy(wq(ankle.parent).invert().multiply(f.quat));
    ankle.updateMatrixWorld(true);
  }
}

export const eulerOf = (o) => [o.rotation.x, o.rotation.y, o.rotation.z];
