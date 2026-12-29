// Render passes from the shot camera: blocking (colour mannequins), OpenPose, depth, ID mask.
import * as THREE from 'three';
import { registry } from './scene/registry.js';
import { OPENPOSE_KEYPOINTS, OPENPOSE_LIMBS, OPENPOSE_COLORS } from './rig.js';
import { fovFromFocal, shotSize, useStore } from './store.js';
import { loadImage } from './api.js';
import { shotBetween, secsOf } from './staging.js';
import { filmFrame } from './scene/film.js';
import { act } from './scene/Costume.jsx';
import { BACKDROPS } from './look.js';
import { styleOf } from './filmstyles.js';

let renderer = null;
function getRenderer(w, h) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(1);
  }
  renderer.setSize(w, h, false);
  return renderer;
}

function makeCamera(shot, w, h) {
  const cam = new THREE.PerspectiveCamera(fovFromFocal(shot.camera.focal), w / h, 0.05, 500);
  cam.position.set(...shot.camera.position);
  cam.lookAt(new THREE.Vector3(...shot.camera.target));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  cam.layers.enable(1); // the render-only floor
  return cam;
}

const blackMat = new THREE.MeshBasicMaterial({ color: '#000000' });
const depthMat = new THREE.ShaderMaterial({
  uniforms: { uNear: { value: 1 }, uFar: { value: 10 } },
  side: THREE.DoubleSide,
  vertexShader: `varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uNear; uniform float uFar; varying float vZ; void main(){ float d = clamp((vZ-uNear)/(uFar-uNear),0.0,1.0); float v = pow(1.0-d, 1.15); gl_FragColor = vec4(vec3(v),1.0); }`,
});

function withSceneState(content, fn) {
  const saved = [];
  content.traverse((o) => saved.push([o, o.visible, o.material]));
  try { return fn(); } finally { for (const [o, v, m] of saved) { o.visible = v; if (m !== undefined) o.material = m; } }
}

/** Leave out what is only for the screen. `look`: show the dressed set instead of the plain, colour-coded one the AI models are given. */
function hideHelpers(content, look = false) {
  content.traverse((o) => {
    const u = o.userData; if (!u) return;
    if (u.helper) o.visible = false; else if (u.lookOnly) o.visible = look; else if (u.plainOnly) o.visible = !look; else if (look && u.floor) o.visible = false;
  });
}

function renderToDataUrl(r, content, cam, clear) {
  r.setClearColor(clear, 1);
  r.clear();
  r.render(content, cam);
  return r.domElement.toDataURL('image/png');
}

/** Put the figures where `shot` says for the length of fn, whatever the stage is showing at the moment. */
function withFigures(shot, fn) {
  const back = [];
  const set = (o, k, v) => { if (o && v) { const was = o[k].clone(); back.push(() => o[k].copy(was)); o[k].set(...v); } };
  for (const a of shot.actors) {
    const e = registry.actors[a.id];
    if (a.hidden || !e?.root) continue;
    set(e.root, 'position', a.position);
    set(e.root, 'rotation', [0, a.rotationY || 0, 0]);
    set(e.offset, 'position', a.pose?.offset || [0, 0, 0]);
    for (const [n, o] of Object.entries(e.joints)) set(o, 'rotation', a.pose?.joints?.[n] || [0, 0, 0]);
    const size = e.root.scale.clone(); act(e, a); back.push(() => e.root.scale.copy(size));
  }
  for (const p of shot.props) { const o = registry.props[p.id]; if (o && (p.end || p.heldBy)) { set(o, 'position', p.position); set(o, 'rotation', p.rotation || [0, 0, 0]); set(o, 'scale', p.scale); } }
  registry.content.updateMatrixWorld(true);
  try { return fn(); } finally { back.reverse().forEach((f) => f()); registry.content.updateMatrixWorld(true); }
}

/** A copy of the set as it renders, with the figures where `shot` has them, for programs outside this page. `look`: dressed, as in a recording. */
export function stageCopy(shot, look = false) {
  if (!registry.content) throw new Error('Scene not ready');
  return withFigures(shot, () => withSceneState(registry.content, () => {
    hideHelpers(registry.content, look);
    if (look) registry.content.traverse((o) => { if (o.userData?.ground) o.visible = true; });
    const root = registry.content.clone(true), twin = new Map(), from = [], to = [];
    registry.content.traverse((o) => from.push(o)); root.traverse((o) => to.push(o));
    from.forEach((o, i) => twin.set(o, to[i]));
    const figures = {};
    for (const a of shot.actors) { const e = registry.actors[a.id]; if (!a.hidden && e?.root && twin.has(e.root)) figures[a.id] = { root: twin.get(e.root), offset: twin.get(e.offset), joints: Object.fromEntries(Object.entries(e.joints).map(([n, o]) => [n, twin.get(o)]).filter(([, o]) => o)),
      ...(look ? { ...Object.fromEntries(['hem', 'tail', 'scarf'].map((k) => [k, twin.get(e[k])])), face: Object.fromEntries(['eyeR', 'eyeL', 'browR', 'browL'].map((k) => [k, twin.get(e.face?.[k])])) } : {}) }; }
    const pieces = Object.fromEntries(shot.props.map((p) => [p.id, twin.get(registry.props[p.id])]).filter(([, o]) => o));
    const lamps = [];
    if (look) registry.content.traverseVisible((o) => { if (o.isPointLight) lamps.push({ at: worldPos(o).toArray(), color: o.color.toArray(), power: o.intensity }); });
    const drop = to.filter((o) => o !== root && (!o.visible || o.isLight || o.isSprite || o.isLine || o.isPoints || o.userData?.sky)); // the sky is a drawing only this page can make
    drop.forEach((o) => o.removeFromParent());
    return { root, figures, pieces, lamps };
  }));
}

function worldPos(o) { return o.getWorldPosition(new THREE.Vector3()); }

/** 2D layout facts per actor/prop, used by the prompt builder */
/**
 * How much of each actor and prop is actually visible from the camera (occlusion included):
 * renders every object in its own flat colour at low resolution and counts pixels.
 * Returns { [id]: fraction of the frame }.
 */
function visibility(shot, cam, W, H) {
  const content = registry.content;
  const k = Math.min(1, 320 / Math.max(W, H));
  const w = Math.max(16, Math.round(W * k)), h = Math.max(16, Math.round(H * k));
  const r = getRenderer(w, h);
  const owners = new Map(); // mesh -> object id
  const ids = [];
  const tag = (root, id) => root?.traverse((o) => { if (o.isMesh) owners.set(o, id); });
  for (const a of shot.actors) if (!a.hidden) { tag(registry.actors[a.id]?.root, a.id); ids.push(a.id); }
  for (const p of shot.props) { tag(registry.props[p.id], p.id); ids.push(p.id); }
  const mats = ids.map((_, i) => new THREE.MeshBasicMaterial({ color: new THREE.Color(((i + 1) * 37 % 256) / 255, (((i + 1) * 91) % 256) / 255, (((i + 1) * 173) % 256) / 255), side: THREE.DoubleSide }));
  const key = (rr, gg, bb) => `${rr},${gg},${bb}`;
  const byColor = new Map(ids.map((id, i) => [key(((i + 1) * 37) % 256, ((i + 1) * 91) % 256, ((i + 1) * 173) % 256), id]));
  const counts = {};
  withSceneState(content, () => {
    hideHelpers(content);
    content.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const id = owners.get(o);
      if (id == null) { if (!o.userData?.floor) o.visible = false; else o.material = blackMat; return; }
      o.material = mats[ids.indexOf(id)];
    });
    const prevTone = r.toneMapping, prevCS = r.outputColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // exact colours, no sRGB curve
    r.setClearColor('#000000', 1);
    r.clear();
    r.render(content, cam);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(r.domElement, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < d.length; i += 4) {
      const id = byColor.get(key(d[i], d[i + 1], d[i + 2]));
      if (id) counts[id] = (counts[id] || 0) + 1;
    }
    r.toneMapping = prevTone;
    r.outputColorSpace = prevCS;
  });
  mats.forEach((m) => m.dispose());
  const out = {};
  for (const id of ids) out[id] = (counts[id] || 0) / (w * h);
  return out;
}

function layoutInfo(shot, cam, w, h, library, vis = null) {
  const camPos = cam.position.clone();
  const toScreen = (v) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, z: p.z }; };
  const describeX = (fx) => (fx < 0.2 ? 'on the far left' : fx < 0.4 ? 'on the left' : fx < 0.6 ? 'in the centre' : fx < 0.8 ? 'on the right' : 'on the far right');
  const items = [];
  for (const a of shot.actors) {
    const e = registry.actors[a.id];
    if (a.hidden || !e?.joints?.neck) continue;
    const pts = [...Object.values(e.joints), ...Object.values(e.markers)].map((o) => toScreen(worldPos(o)));
    const vis = pts.filter((p) => p.z < 1);
    if (!vis.length) continue;
    const xs = vis.map((p) => p.x), ys = vis.map((p) => p.y);
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const cx = (bbox[0] + bbox[2]) / 2 / w;
    const hips = worldPos(e.joints.hips);
    const dist = hips.distanceTo(camPos);
    // facing: chest forward (+Z local) vs direction to camera
    // Which way the body faces: the chest, unless the torso is leaning so far that its forward
    // direction is mostly up or down (reclining, bowing) — then the pelvis is the better guide.
    const fwdOf = (o) => new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
    let fwd = fwdOf(e.joints.chest);
    if (Math.hypot(fwd.x, fwd.z) < 0.8) fwd = fwdOf(e.root);
    fwd.y = 0; fwd.normalize();
    const toCam = camPos.clone().sub(hips); toCam.y = 0; toCam.normalize();
    const dot = fwd.dot(toCam);
    const side = new THREE.Vector3().crossVectors(toCam, fwd).y > 0; // true: turned toward frame right
    const facing = dot > 0.75 ? 'facing the camera'
      : dot > 0.25 ? `in three-quarter view turned toward frame ${side ? 'right' : 'left'}`
        : dot > -0.25 ? `in profile facing frame ${side ? 'right' : 'left'}`
          : dot > -0.75 ? `seen from behind in three-quarter view, facing frame ${side ? 'right' : 'left'}`
            : 'with their back to the camera';
    const heightFrac = (bbox[3] - bbox[1]) / h;
    const offscreen = bbox[2] < 0 || bbox[0] > w || bbox[3] < 0 || bbox[1] > h;
    const char = library.characters.find((c) => c.id === a.characterId);
    items.push({ kind: 'actor', id: a.id, characterId: a.characterId, name: char?.name || 'Person', color: char?.color, bbox, cx, dist, facing, where: describeX(cx), heightFrac, offscreen });
  }
  if (items.length) {
    const ds = items.map((i) => i.dist);
    const min = Math.min(...ds), max = Math.max(...ds);
    for (const i of items) i.depth = max - min < 0.8 ? '' : i.dist - min < (max - min) / 3 ? 'in the foreground' : i.dist - min > (2 * (max - min)) / 3 ? 'in the background' : 'in the midground';
  }
  for (const p of shot.props) {
    const o = registry.props[p.id];
    if (!o) continue;
    // Only props that are actually in frame. Sample points over the prop's box (corners, edge
    // midpoints, face centres) and keep the part that lands inside the picture.
    const box = new THREE.Box3().setFromObject(o);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, inside = 0;
    for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) for (const fz of [0, 0.5, 1]) {
      const v = new THREE.Vector3(
        THREE.MathUtils.lerp(box.min.x, box.max.x, fx), THREE.MathUtils.lerp(box.min.y, box.max.y, fy), THREE.MathUtils.lerp(box.min.z, box.max.z, fz));
      const s = toScreen(v);
      if (s.z >= 1 || s.z <= -1) continue;
      const cx = Math.min(w, Math.max(0, s.x)), cy = Math.min(h, Math.max(0, s.y));
      if (s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h) inside++;
      x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
    }
    // a big wall can span the frame with every sample point outside it, so also accept a clipped area
    const area = (x1 - x0) * (y1 - y0);
    if (!inside && !(area > w * h * 0.02 && x1 > x0)) continue;
    if (!isFinite(x0) || x1 - x0 < 2 || y1 - y0 < 2) continue;
    // hidden behind something else (a chair behind the table) or only a sliver at the edge: leave it out
    if (vis && (vis[p.id] ?? 1) < 0.002) continue;
    const fx = (x0 + x1) / 2 / w;
    const lib = library.props.find((x) => x.id === p.propId);
    items.push({ kind: 'prop', id: p.id, propId: p.propId, name: lib?.name || p.label || p.shape, color: lib?.color || p.color, cx: fx, where: describeX(fx), partial: inside < 27 });
  }
  return items;
}

function drawOpenPose(ctx, shot, cam, w, h) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const scale = Math.max(w, h) / 768;
  const stick = 4 * scale * 1.15;
  const camPos = cam.position;
  for (const a of shot.actors) {
    const e = registry.actors[a.id];
    if (a.hidden || !e?.joints?.neck) continue;
    const get = (name) => {
      if (name === 'neck') {
        const r = worldPos(e.joints.r_shoulder), l = worldPos(e.joints.l_shoulder);
        return r.add(l).multiplyScalar(0.5);
      }
      const o = e.joints[name] || e.markers[name];
      return o ? worldPos(o) : null;
    };
    // hide face points if the head looks away from camera (ears stay, like real OpenPose)
    const head = e.joints.head;
    const hf = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    const toCam = camPos.clone().sub(worldPos(head)).normalize();
    const faceVisible = hf.dot(toCam) > -0.15;
    const kp = OPENPOSE_KEYPOINTS.map((n, i) => {
      if (!faceVisible && (i === 0 || i === 14 || i === 15)) return null;
      // an ear on the far side of the head is occluded
      if (i === 16 || i === 17) {
        const side = new THREE.Vector3(i === 16 ? -1 : 1, 0, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
        if (side.dot(toCam) < -0.35) return null;
      }
      const v = get(n);
      if (!v) return null;
      const p = v.project(cam);
      if (p.z > 1 || p.z < -1) return null;
      return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
    });
    ctx.globalAlpha = 0.6;
    OPENPOSE_LIMBS.forEach(([i, j], li) => {
      const A = kp[i], B = kp[j];
      if (!A || !B) return;
      const [r, g, b] = OPENPOSE_COLORS[li];
      const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      const len = Math.hypot(A[0] - B[0], A[1] - B[1]) / 2;
      const ang = Math.atan2(A[1] - B[1], A[0] - B[0]);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.ellipse(mx, my, Math.max(len, 0.1), stick, ang, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    kp.forEach((p, i) => {
      if (!p) return;
      const [r, g, b] = OPENPOSE_COLORS[i];
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4 * scale, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

/**
 * Render every pass for a shot. Returns data URLs + layout facts.
 * opts.width/height default to the shot's output size.
 */
export async function capturePasses(shot, library, opts = {}) {
  if (!registry.content) throw new Error('Scene not ready');
  return withFigures(shot, () => renderPasses(shot, library, opts));
}

/** What the lens is focused on: a figure chosen by hand, or the one nearest the middle of the picture. */
function focusOf(shot, cam) {
  const at = (a) => registry.actors[a.id]?.joints?.head && worldPos(registry.actors[a.id].joints.head);
  const chosen = shot.focusOn && shot.actors.find((a) => a.id === shot.focusOn && !a.hidden), way = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const depth = (p) => p.clone().sub(cam.position).dot(way);
  if (chosen && at(chosen)) return Math.max(0.3, depth(at(chosen)));
  let best = null, off = Infinity;
  for (const a of shot.actors) { const p = !a.hidden && at(a); if (!p) continue; const d = depth(p); if (d < 0.2) continue; const s = p.clone().project(cam), x = Math.hypot(s.x, s.y * 0.6) + d * 0.03; if (x < off) { off = x; best = d; } }
  return best ?? cam.position.distanceTo(new THREE.Vector3(...shot.camera.target));
}
const FSTOP = { deep: 0, soft: 2.8, shallow: 1.2 };
const stage = new THREE.Scene(); // borrows the set, so the haze belongs to the recording and not to the screen
/** One frame of the dressed set at `t` seconds, as the film camera sees it, in the project's film style. Returns the canvas it was drawn on. */
export function filmStill(shot, t, { secs = secsOf(shot), fps = 24, width, height, samples = 32, still = false, filmStyle = useStore.getState().project?.filmStyle } = {}) {
  const style = styleOf(filmStyle); if (style?.drawn) { samples = Math.min(samples, 8); still = true; } // a drawing has clean edges and no lens
 
  const content = registry.content, r = getRenderer(width, height); let world = null;
  content.traverse((o) => { if (o.userData?.backdrop) world = o; });
  const b = BACKDROPS[shot.backdrop?.time], studio = BACKDROPS.studio;
  const twos = shot.onTwos, open = still ? 0 : 0.5 / fps; // the shutter is open for half of each frame, as on a film camera
  r.shadowMap.enabled = true;
  try {
    return withSceneState(content, () => {
      hideHelpers(content, true);
      world?.traverse((o) => { if (o.userData?.sky) o.scale.setScalar(1); });
      const keys = []; content.traverse((o) => { if (o.isDirectionalLight) { keys.push([o, o.castShadow]); o.castShadow = !!o.userData?.key; } });
      const plain = []; if (!b && world) world.traverse((o) => { if (o.userData?.ground) { plain.push([o, o.visible, o.material]); o.visible = true; } });
      stage.children = [content]; stage.fog = b ? new THREE.Fog(b.low, ...b.haze) : new THREE.Fog(studio.low, ...studio.haze);
      try {
        return filmFrame(r, { width, height, samples, style, seed: Math.round(t * fps), bloom: b?.dark > 0.3 ? 0.38 : 0.22, expose: (u, draw) => {
          const at = Math.min(secs, Math.max(0, t + (u - 0.5) * open)), s = shotBetween(shot, twos ? t / secs : at / secs, secs);
          withFigures(s, () => { const cam = makeCamera(s, width, height); draw(stage, cam, { focus: focusOf(s, cam), aperture: !style?.drawn && FSTOP[shot.focus || 'soft'] ? s.camera.focal / 1000 / FSTOP[shot.focus || 'soft'] / 2 : 0, clear: b ? b.low : studio.low }); });
        } });
      } finally { for (const [o, v] of keys) o.castShadow = v; for (const [o, v, m] of plain) { o.visible = v; o.material = m; } stage.children = []; }
    });
  } finally { r.shadowMap.enabled = false; }
}

/** The shot's move as frames: JPEG data URLs, start to end. `samples`: exposures per frame; more is smoother and slower. */
export async function captureMove(shot, { secs = 5, fps = 24, width, height, samples = 32, onProgress } = {}) {
  if (!registry.content) throw new Error('Scene not ready');
  const n = Math.max(2, Math.round(secs * fps)), out = [];
  for (let i = 0; i < n; i++) {
    out.push(filmStill(shot, (i / (n - 1)) * secs, { secs, fps, width, height, samples }).toDataURL('image/jpeg', 0.93));
    if (i % 4 === 3) { onProgress?.(i / n); await new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = res; c.port2.postMessage(0); });
      if (useStore.getState().project?.activeShotId !== shot.id) throw new Error('Stopped, because another shot was opened while this one was being recorded'); }
  }
  return out;
}
/** Moments of the move side by side, to judge the acting without watching it. */
export function moveSheet(shot, { count = 12, cols = 4, width = 1920, samples = 16 } = {}) {
  const secs = secsOf(shot), a = shotSize(shot), w = Math.round(width / cols), h = Math.round((w * a.height) / a.width), rows = Math.ceil(count / cols), c = document.createElement('canvas');
  c.width = w * cols; c.height = h * rows; const x = c.getContext('2d'); x.font = '600 17px "Segoe UI", sans-serif'; x.textBaseline = 'top';
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? (i / (count - 1)) * secs : 0, X = (i % cols) * w, Y = Math.floor(i / cols) * h;
    x.drawImage(filmStill(shot, t, { secs, width: w, height: h, samples }), X, Y, w, h);
    x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(X + 6, Y + 6, 58, 24); x.fillStyle = '#fff'; x.fillText(`${t.toFixed(1)} s`, X + 13, Y + 8);
  }
  return c.toDataURL('image/jpeg', 0.88);
}

function renderPasses(shot, library, opts) {
  const content = registry.content;
  const { width, height } = opts.width ? opts : shotSize(shot);
  const r = getRenderer(width, height);
  const cam = makeCamera(shot, width, height);

  const { blocking, mask } = withSceneState(content, () => {
    hideHelpers(content);
    // blocking
    const blocking = renderToDataUrl(r, content, cam, '#d9dadc');

    // mask
    const maskMats = new Map();
    content.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const mc = o.material?.userData?.maskColor;
      if (!mc) { o.visible = false; return; }
      if (!maskMats.has(mc)) maskMats.set(mc, new THREE.MeshBasicMaterial({ color: mc, side: THREE.DoubleSide }));
      o.material = maskMats.get(mc);
    });
    const mask = renderToDataUrl(r, content, cam, '#000000');
    maskMats.forEach((m) => m.dispose());
    return { blocking, mask };
  });

  // depth (separate state pass so floor comes back)
  const depth = withSceneState(content, () => {
    hideHelpers(content);
    const box = new THREE.Box3();
    let near = Infinity, far = 0;
    content.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData?.floor) return;
      box.setFromObject(o);
      if (box.isEmpty()) return;
      const s = box.getBoundingSphere(new THREE.Sphere());
      const d = s.center.distanceTo(cam.position);
      near = Math.min(near, d - s.radius);
      far = Math.max(far, d + s.radius);
    });
    if (!isFinite(near)) { near = 0.5; far = 12; }
    depthMat.uniforms.uNear.value = Math.max(0.05, near * 0.9);
    depthMat.uniforms.uFar.value = Math.max(far * 1.6, near + 2);
    content.traverse((o) => { if (o.isMesh && o.visible) o.material = depthMat; });
    return renderToDataUrl(r, content, cam, '#000000');
  });

  // openpose
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  drawOpenPose(c.getContext('2d'), shot, cam, width, height);
  const pose = c.toDataURL('image/png');

  let vis = null;
  try { vis = visibility(shot, cam, width, height); } catch (e) { console.warn('visibility pass failed', e); }
  const layout = layoutInfo(shot, cam, width, height, library, vis);
  return { blocking, mask, depth, pose, layout, width, height };
}

/**
 * One soft mask per visible character, for the per-character identity pass.
 * The character is rendered white and everyone else red (so nearer people occlude it).
 * The mask is grown by `spread` × figure height (for hair/clothes beyond the mannequin),
 * never into other characters, then feathered. Returns crop boxes in output pixels.
 */
export async function captureActorMasks(shot, { width, height, spread = 0.08, only = null }) {
  const spreadFor = typeof spread === 'function' ? spread : () => spread;
  const content = registry.content;
  if (!content) throw new Error('Scene not ready');
  const r = getRenderer(width, height);
  const cam = makeCamera(shot, width, height);
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const red = new THREE.MeshBasicMaterial({ color: '#ff0000', side: THREE.DoubleSide });
  const owner = new Map();
  for (const [id, e] of Object.entries(registry.actors)) e.root?.traverse((o) => { if (o.isMesh) owner.set(o, id); });

  const out = [];
  for (const a of shot.actors) {
    if (a.hidden || !registry.actors[a.id]?.root) continue;
    if (only && !only.includes(a.id)) continue;
    const dist = withFigures(shot, () => (registry.actors[a.id].joints.hips ? worldPos(registry.actors[a.id].joints.hips).distanceTo(cam.position) : 0));
    const url = withFigures(shot, () => withSceneState(content, () => {
      hideHelpers(content);
      content.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        if (o.userData?.floor) { o.visible = false; return; }
        o.material = owner.get(o) === a.id ? white : red;
      });
      return renderToDataUrl(r, content, cam, '#000000');
    }));
    const img = await loadImage(url);
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const src = ctx.getImageData(0, 0, width, height).data;
    const self = new Uint8ClampedArray(width * height);
    const other = new Uint8Array(width * height);
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let i = 0, p = 0; p < self.length; i += 4, p++) {
      const R = src[i], G = src[i + 1];
      if (R > 200 && G > 200) {
        self[p] = 255;
        const x = p % width, y = (p / width) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      } else if (R > 200 && G < 60) other[p] = 1;
    }
    if (x1 < 0) continue; // fully hidden / off-screen
    const figH = y1 - y0 + 1;
    const grow = Math.max(4, Math.round(spreadFor(a.id) * figH));
    const feather = Math.max(3, Math.round(grow * 0.6));

    // grow: blur the silhouette and threshold low
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    const tc = tmp.getContext('2d', { willReadFrequently: true });
    const sil = tc.createImageData(width, height);
    for (let p = 0; p < self.length; p++) { const v = self[p]; sil.data[p * 4] = v; sil.data[p * 4 + 1] = v; sil.data[p * 4 + 2] = v; sil.data[p * 4 + 3] = 255; }
    tc.putImageData(sil, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.filter = `blur(${grow / 2}px)`;
    ctx.drawImage(tmp, 0, 0);
    ctx.filter = 'none';
    const grown = ctx.getImageData(0, 0, width, height);
    let gx0 = width, gy0 = height, gx1 = -1, gy1 = -1;
    for (let p = 0; p < self.length; p++) {
      let v = grown.data[p * 4] > 8 ? 255 : 0;
      if (other[p]) v = 0; // never paint over another character
      grown.data[p * 4] = grown.data[p * 4 + 1] = grown.data[p * 4 + 2] = v;
      grown.data[p * 4 + 3] = 255;
      if (v) { const x = p % width, y = (p / width) | 0; if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y; }
    }
    tc.putImageData(grown, 0, 0);
    // feather
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.filter = `blur(${feather / 2}px)`;
    ctx.drawImage(tmp, 0, 0);
    ctx.filter = 'none';
    const mask = c.toDataURL('image/png');

    // crop box: grown bbox + margin so the model sees context, at least 256px
    const bw = gx1 - gx0 + 1, bh = gy1 - gy0 + 1;
    const pad = Math.round(0.12 * Math.max(bw, bh)) + feather;
    let bx0 = Math.max(0, gx0 - pad), by0 = Math.max(0, gy0 - pad);
    let bx1 = Math.min(width, gx1 + pad), by1 = Math.min(height, gy1 + pad);
    const minS = Math.min(256, width, height);
    if (bx1 - bx0 < minS) { const c2 = (bx0 + bx1) / 2; bx0 = Math.max(0, Math.round(c2 - minS / 2)); bx1 = Math.min(width, bx0 + minS); bx0 = bx1 - minS; }
    if (by1 - by0 < minS) { const c2 = (by0 + by1) / 2; by0 = Math.max(0, Math.round(c2 - minS / 2)); by1 = Math.min(height, by0 + minS); by0 = by1 - minS; }
    out.push({ actorId: a.id, characterId: a.characterId, mask, box: [bx0, by0, bx1 - bx0, by1 - by0], dist, figH });
  }
  white.dispose(); red.dispose();
  // far → near, so nearer characters are repainted last and stay on top
  return out.sort((p, q) => q.dist - p.dist);
}

/** Compose the guide image sent to reference-based models */
export async function composeGuide(passes, kind) {
  if (kind === 'blocking') return passes.blocking;
  if (kind === 'pose') return passes.pose;
  if (kind === 'depth') return passes.depth;
  const c = document.createElement('canvas');
  c.width = passes.width; c.height = passes.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(await loadImage(passes.blocking), 0, 0);
  const pose = await loadImage(passes.pose);
  // draw only the skeleton (skip black background)
  const t = document.createElement('canvas');
  t.width = c.width; t.height = c.height;
  const tc = t.getContext('2d');
  tc.drawImage(pose, 0, 0);
  const id = tc.getImageData(0, 0, t.width, t.height);
  for (let i = 0; i < id.data.length; i += 4) {
    const m = Math.max(id.data[i], id.data[i + 1], id.data[i + 2]);
    id.data[i + 3] = m < 12 ? 0 : 255;
  }
  tc.putImageData(id, 0, 0);
  ctx.globalAlpha = 0.9;
  ctx.drawImage(t, 0, 0);
  return c.toDataURL('image/png');
}

/** Combine several reference images of one character/prop into a single sheet (keeps model slots free). */
// Always re-drawn on white: transparent PNGs otherwise reach the model as black backgrounds.
export async function makeSheet(urls, maxH = 1024, maxW = 2048) {
  const ims = await Promise.all(urls.slice(0, 6).map(loadImage));
  const H = Math.min(maxH, Math.max(...ims.map((i) => i.height)));
  const widths = ims.map((i) => (i.width * H) / i.height);
  let W = widths.reduce((a, b) => a + b, 0);
  const k = W > maxW ? maxW / W : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  let x = 0;
  ims.forEach((im, i) => { const w = widths[i] * k; ctx.drawImage(im, x, 0, w, H * k); x += w; });
  return c.toDataURL('image/jpeg', 0.93);
}
