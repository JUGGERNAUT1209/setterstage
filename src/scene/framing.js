// Camera helpers: frame the whole cast, with an optional camera height preset.
import * as THREE from 'three';
import { registry } from './registry.js';
import { fovFromFocal, ASPECTS } from '../store.js';

const DEG = Math.PI / 180;

export function castBounds() {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const e of Object.values(registry.actors)) {
    if (!e.root) continue;
    e.root.updateWorldMatrix(true, true);
    for (const o of [...Object.values(e.joints), ...Object.values(e.markers)]) box.expandByPoint(o.getWorldPosition(p));
  }
  // Characters are the subject: props (walls, floors, furniture) only count when there is no one in the shot.
  if (box.isEmpty()) for (const o of Object.values(registry.props)) if (o) box.expandByObject(o);
  return box.isEmpty() ? null : box;
}

/**
 * Camera that fits everything in frame. Keeps the current viewing direction unless
 * `elevation` (degrees above the horizon; negative = low angle) is given.
 */
export function frameCamera(shot, { elevation = null, margin = 1.1 } = {}) {
  const box = castBounds();
  if (!box) return null;
  box.expandByScalar(0.18);
  const center = box.getCenter(new THREE.Vector3());
  const cur = new THREE.Vector3(...shot.camera.position).sub(new THREE.Vector3(...shot.camera.target));
  const az = Math.atan2(cur.x, cur.z);
  const el = elevation != null ? elevation * DEG : Math.asin(THREE.MathUtils.clamp(cur.y / (cur.length() || 1), -1, 1));
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
  let right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();

  const vfov = fovFromFocal(shot.camera.focal) * DEG;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (ASPECTS[shot.aspect] || 16 / 9));
  let dist = 0.5;
  const c = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
    const along = c.dot(dir); // how far this corner sits toward the camera
    dist = Math.max(dist, Math.abs(c.dot(right)) / Math.tan(hfov / 2) + along, Math.abs(c.dot(up)) / Math.tan(vfov / 2) + along);
  }
  const pos = center.clone().addScaledVector(dir, dist * margin);
  if (pos.y < 0.12) pos.y = 0.12; // stay above the floor
  const r = (v) => +v.toFixed(4);
  return { position: pos.toArray().map(r), target: center.toArray().map(r) };
}

export const CAMERA_ANGLES = [
  { name: 'Eye level', elevation: 3 },
  { name: 'Low angle', elevation: -12 },
  { name: 'High angle', elevation: 28 },
  { name: 'Top down', elevation: 80 },
];

/** Shorten a camera move so it stops in front of a wall or furniture instead of passing through it. */
export function keepInRoom(from, to) {
  const a = new THREE.Vector3(...from.position), b = new THREE.Vector3(...to.position);
  const way = b.clone().sub(a), len = way.length();
  if (len < 0.01) return { cam: to, blocked: false };
  const near = 0.3; // room to breathe in front of whatever is in the way
  const hit = new THREE.Raycaster(a, way.normalize(), 0.01, len + near)
    .intersectObjects(Object.values(registry.props).filter(Boolean), true)
    .find((h) => h.object.userData.body);
  if (!hit) return { cam: to, blocked: false };
  const k = Math.max(0, hit.distance - near) / len;
  if (k >= 1) return { cam: to, blocked: false };
  const mix = (p, q) => p.map((v, i) => +(v + (q[i] - v) * k).toFixed(4));
  return { cam: { ...to, position: mix(from.position, to.position), target: mix(from.target, to.target) }, blocked: true, share: k };
}
