import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls, useTexture } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import Mannequin from './Mannequin.jsx';
import { registry } from './registry.js';
import { endPosition, solvePart, recordFeet, plantFeet, eulerOf, LEG_JOINTS } from './ik.js';
import { IK_END, IK_TWO_BONE } from '../rig.js';
import { useStore, useShot, fovFromFocal, ASPECTS, shotCode, shotSize } from '../store.js';
import { shotAt, shotBetween, hasMove, lightDir, LIGHT, TONES, secsOf } from '../staging.js';
import { SETS, SHAPES, backdropOf } from '../look.js';
import Backdrop from './Backdrop.jsx';
import { readShapes, restyle } from './ink.js';
import { styleOf } from '../filmstyles.js';

const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 32).translate(0, 0.5, 0);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 32).translate(0, 0.5, 0);
const sphGeo = new THREE.SphereGeometry(0.5, 32, 20).translate(0, 0.5, 0);
const wallGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const GEOS = { box: boxGeo, cylinder: cylGeo, cone: coneGeo, sphere: sphGeo, wall: wallGeo, card: wallGeo };
export const PROP_SHAPES = SHAPES;
const prismGeo = new THREE.BufferGeometry(); // a pitched roof
prismGeo.setAttribute('position', new THREE.Float32BufferAttribute([[-.5, 0, .5], [.5, 0, .5], [.5, 1, 0], [-.5, 0, .5], [.5, 1, 0], [-.5, 1, 0], [.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, 0], [.5, 0, -.5], [-.5, 1, 0], [.5, 1, 0], [.5, 0, .5], [.5, 0, -.5], [.5, 1, 0], [-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, 0], [-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]].flat(), 3)); prismGeo.computeVertexNormals();
const domeGeo = new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1);
const midGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 32), rockGeo = new THREE.IcosahedronGeometry(0.5, 1).translate(0, 0.5, 0);
/** A box with rounded corners; the rounding is measured in metres, so it stays round on long shapes. */
const softs = new Map();
function softBox(w, h, d) {
  const k = [w, h, d].map((v) => v.toFixed(2)).join();
  if (!softs.has(k)) softs.set(k, new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.24).scale(1 / w, 1 / h, 1 / d).translate(0, 0.5, 0));
  return softs.get(k);
}

function useMaskMaterial(color, opts = {}) {
  return useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, ...opts });
    m.userData.maskColor = color;
    return m;
  }, [color, opts.map]);
}

function CardMesh({ url, color, onPick }) {
  const tex = useTexture(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = useMaskMaterial(color, { map: tex, transparent: true, alphaTest: 0.05 });
  mat.color.set('#ffffff');
  return <mesh geometry={wallGeo} material={mat} onPointerDown={onPick} castShadow userData={{ body: true }} />;
}

/** A set piece, put together from its parts. */
function SetPiece({ inst, color, onPick, look, dark }) {
  const set = SETS[inst.shape], size = inst.scale;
  const mats = useMemo(() => set.parts.map(([, , , c, o = {}]) => {
    const base = new THREE.Color(c === 'tint' ? color : c); if (o.shade) base.multiplyScalar(o.shade);
    const m = new THREE.MeshStandardMaterial({ color: base, roughness: o.shine ? 0.25 : 0.82, metalness: o.shine ? 0.15 : 0, flatShading: !!o.flat, side: o.flat || inst.shape === 'umbrella' ? THREE.DoubleSide : THREE.FrontSide });
    if (o.glow) { m.emissive.set(c === 'tint' ? color : c); m.emissiveIntensity = o.glow * (inst.glow ?? 1) * (0.12 + 0.88 * dark); }
    m.userData.maskColor = color; return m;
  }), [set, color, dark, inst.glow, inst.shape]);
  return (
    <>
      {set.parts.map(([kind, p, s, , o = {}], i) => {
        const g = o.soft ? softBox(s[0] * size[0], s[1] * size[1], s[2] * size[2]) : kind === 'prism' ? prismGeo : kind === 'dome' ? domeGeo : o.flat ? rockGeo : o.mid ? midGeo : GEOS[kind];
        // turned parts are sized in metres first, or the piece's own proportions would skew them
        return o.rot && o.mid
          ? <group key={i} position={[p[0], p[1], p[2] + (o.flip ? 0 : 0)]} scale={[1 / size[0], 1 / size[1], 1 / size[2]]}><group rotation={o.rot}><mesh geometry={g} material={mats[i]} scale={o.rot[2] ? [s[2] * size[2], s[1] * size[0], s[2] * size[2]] : [s[0] * size[0], s[1] * size[2], s[0] * size[0]]} onPointerDown={onPick} castShadow receiveShadow userData={{ body: true }} /></group></group>
          : <mesh key={i} geometry={g} material={mats[i]} position={p} scale={s} rotation={o.rot} onPointerDown={onPick} castShadow={!o.glow} receiveShadow userData={{ body: true }} />;
      })}
      {set.light && (inst.glow ?? 1) > 0 && <pointLight visible={look} userData={{ lookOnly: true }} position={set.light} color="#ffc27a" intensity={(set.power || 1) * (inst.glow ?? 1) * (1 + 26 * dark)} distance={13} decay={1.8} />}
    </>
  );
}

function PropMesh({ inst, lib, onPick, look, dark = 0 }) {
  const color = lib?.color || inst.color || '#9aa0a6';
  const mat = useMaskMaterial(color);
  mat.emissive.set(inst.glow ? color : '#000000'); mat.emissiveIntensity = (inst.glow || 0) * 1.6;
  const img = lib?.images?.[0];
  return (
    <group
      ref={(o) => { if (o) registry.props[inst.id] = o; }}
      position={inst.position}
      rotation={inst.rotation}
      scale={inst.scale}
    >
      {SETS[inst.shape] ? <SetPiece inst={inst} color={color} onPick={onPick} look={look} dark={dark} /> : inst.shape === 'card' && img ? (
        <Suspense fallback={<mesh geometry={wallGeo} material={mat} />}>
          <CardMesh url={img} color={color} onPick={onPick} />
        </Suspense>
      ) : (
        <mesh geometry={GEOS[inst.shape] || boxGeo} material={mat} onPointerDown={onPick} castShadow receiveShadow userData={{ body: true }} />
      )}
    </group>
  );
}

function Floor({ look, open }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b9bcc2', roughness: 1 }), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1d1d1d', roughness: 1 }), []);
  // The pale floor belongs to the renders (layer 1, seen only by the capture camera). On screen a
  // dark one stands in, so the figures are what you look at.
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={mat} userData={{ floor: true }} layers={1}>
        <planeGeometry args={[80, 80]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow material={dark} visible={!(look && open)} userData={{ helper: true }}>
        <planeGeometry args={[80, 80]} />
      </mesh>
    </>
  );
}

/** The end of the shot being worked on. */
const useCamKey = (shot) => (useStore((s) => s.camKey) === 'camB' && shot.camB ? 'camB' : 'camera');

/** Without a set light the stage is lit evenly; with one, its direction shows in every render. */
function Lights({ light, look }) {
  const l = light || LIGHT, set = !!light;
  return (
    <group visible={!look} userData={{ plainOnly: true }}>
      <hemisphereLight args={['#ffffff', '#666a70', !set ? 1.4 : l.hard ? 0.55 : 0.95]} />
      <directionalLight position={lightDir(l).map((v) => v * 12)} color={TONES[l.tone] || TONES.neutral} intensity={!set ? 1.8 : l.hard ? 3 : 2.3} castShadow={!look} shadow-mapSize={[2048, 2048]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} shadow-bias={-0.0003} shadow-normalBias={0.03} />
    </group>
  );
}

function Content() {
  const saved = useShot();
  const camKey = useCamKey(saved);
  const moveT = useStore((s) => s.moveT);
  const shot = useMemo(() => (moveT === null ? shotAt(saved, camKey) : shotBetween(saved, moveT)), [saved, camKey, moveT]);
  const library = useStore((s) => s.library);
  const selection = useStore((s) => s.selection);
  const showLabels = useStore((s) => s.showLabels);
  const look = useStore((s) => s.look), bd = backdropOf(shot);
  const select = useStore((s) => s.select);
  const ref = useRef();
  useEffect(() => { registry.content = ref.current; });

  // drop stale registry entries
  useEffect(() => {
    const ids = new Set(shot.actors.filter((a) => !a.hidden).map((a) => a.id)); // hidden figures are unmounted
    for (const k of Object.keys(registry.actors)) if (!ids.has(k)) delete registry.actors[k];
    const pids = new Set(shot.props.map((a) => a.id));
    for (const k of Object.keys(registry.props)) if (!pids.has(k)) delete registry.props[k];
  }, [shot]);

  const charById = useMemo(() => Object.fromEntries(library.characters.map((c) => [c.id, c])), [library.characters]);
  const propById = useMemo(() => Object.fromEntries(library.props.map((c) => [c.id, c])), [library.props]);

  return (
    <group ref={ref}>
      <Lights light={shot.light} look={look} />
      <Backdrop shot={shot} look={look} />
      {shot.floor && <Floor look={look} open={!!bd} />}
      {shot.actors.filter((a) => !a.hidden).map((a) => {
        const sel = selection?.kind === 'actor' && selection.id === a.id;
        const char = charById[a.characterId];
        return (
          <Mannequin
            key={a.id}
            actor={a}
            character={char}
            look={look}
            color={char?.color || '#999999'}
            label={showLabels ? char?.name || 'Missing character' : null}
            selected={sel}
            selJoint={sel ? selection.joint : null}
            // first click selects the character (move/turn it); clicking again picks the body part
            onPickJoint={(joint) => select(sel ? { kind: 'actor', id: a.id, joint } : { kind: 'actor', id: a.id })}
          />
        );
      })}
      {shot.props.map((p) => (
        <PropMesh key={p.id} inst={p} lib={propById[p.propId]} look={look} dark={bd?.dark || 0} onPick={(e) => { e.stopPropagation(); select({ kind: 'prop', id: p.id }); }} />
      ))}
    </group>
  );
}

/**
 * What the gizmo does for the current selection:
 *  prop / whole character → move, turn, scale
 *  pelvis + Move  → slide the body; feet stay planted (legs re-solved) when "Plant feet" is on
 *  body part + Move → drag the far end of that part (IK): forearm → hand goes there, shin → foot goes there
 *  body part + Rotate → rotation rings on that joint (FK)
 */
function Gizmo() {
  const shot = useShot();
  const selection = useStore((s) => s.selection);
  const mode = useStore((s) => s.gizmoMode);
  const plant = useStore((s) => s.plantFeet);
  const camKey = useCamKey(shot);
  const moving = useStore((s) => s.moveT !== null);
  const proxy = useMemo(() => new THREE.Object3D(), []);
  const [target, setTarget] = useState(null);
  const drag = useRef(null);

  useEffect(() => {
    let t = null;
    if (selection?.kind === 'prop') {
      const o = registry.props[selection.id];
      if (o) t = { obj: o, kind: 'prop', mode };
    } else if (selection?.kind === 'actor') {
      const e = registry.actors[selection.id];
      const j = selection.joint;
      if (e?.root) {
        if (!j) t = { obj: e.root, kind: 'actor', mode };
        else if (j === 'hips') t = mode === 'rotate' ? { obj: e.joints.hips, kind: 'fk', mode: 'rotate' } : { obj: e.offset, kind: 'body', mode: 'translate' };
        else if (mode !== 'rotate' && IK_END[j]) {
          const p = endPosition(e, j);
          if (p) { proxy.position.copy(p); proxy.updateMatrixWorld(); t = { obj: proxy, kind: 'ik', mode: 'translate', joint: j }; }
        } else if (e.joints[j]) t = { obj: e.joints[j], kind: 'fk', mode: 'rotate' };
      }
    }
    setTarget(t);
  }, [selection, shot, mode, proxy, camKey, moving]);

  const entry = selection?.kind === 'actor' ? registry.actors[selection.id] : null;

  // Ctrl while dragging moves in quarter metres and turns in 15° steps
  const [snap, setSnap] = useState(false);
  useEffect(() => {
    const k = (e) => setSnap(e.ctrlKey);
    window.addEventListener('keydown', k); window.addEventListener('keyup', k); window.addEventListener('blur', () => setSnap(false));
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', k); };
  }, []);
  // Escape during a drag puts everything back as it was
  const ctl = useRef();
  useEffect(() => {
    const k = (e) => {
      const d = drag.current;
      if (e.key !== 'Escape' || !d) return;
      e.preventDefault(); e.stopPropagation();
      drag.current = null;
      ctl.current?.reset();
      ctl.current?.pointerUp({ button: 0 });
      if (d.pose && entry) { for (const [n, r] of d.pose.joints) entry.joints[n]?.rotation.copy(r); entry.offset?.position.copy(d.pose.offset); }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [entry]);

  const onStart = () => {
    drag.current = {};
    if (entry?.offset) drag.current.pose = { joints: Object.entries(entry.joints).map(([n, o]) => [n, o.rotation.clone()]), offset: entry.offset.position.clone() };
    if (target?.kind === 'body' && plant && entry) drag.current.feet = recordFeet(entry);
  };
  const onChange = () => {
    if (!target || !drag.current || !entry) return;
    if (target.kind === 'ik') solvePart(entry, target.joint, proxy.position);
    if (target.kind === 'body' && drag.current.feet) plantFeet(entry, drag.current.feet);
  };
  const onEnd = () => {
    if (!target || !drag.current) return;
    const st = useStore.getState();
    const obj = target.obj;
    const id = selection.id;
    if (target.kind === 'fk') st.setJoint(id, selection.joint, eulerOf(obj));
    else if (target.kind === 'ik') {
      const names = IK_TWO_BONE[target.joint] ? [IK_TWO_BONE[target.joint], target.joint] : [target.joint];
      st.applyPose(id, { joints: Object.fromEntries(names.map((n) => [n, eulerOf(entry.joints[n])])) });
    } else if (target.kind === 'body') {
      const joints = drag.current.feet ? Object.fromEntries(LEG_JOINTS.map((n) => [n, eulerOf(entry.joints[n])])) : {};
      st.applyPose(id, { joints, offset: obj.position.toArray() });
    } else if (target.kind === 'actor') {
      if (target.mode === 'translate') st.updateActor(id, { position: [obj.position.x, Math.max(-5, obj.position.y), obj.position.z] });
      if (target.mode === 'rotate') st.updateActor(id, { rotationY: obj.rotation.y });
      if (target.mode === 'scale') st.updateActor(id, { height: +((obj.scale.x + obj.scale.y + obj.scale.z) / 3).toFixed(3) });
    } else if (target.kind === 'prop') {
      st.updatePropInst(id, { position: obj.position.toArray(), rotation: eulerOf(obj), scale: obj.scale.toArray() });
    }
    drag.current = null;
  };

  const actorTurn = target?.kind === 'actor' && target.mode === 'rotate';
  // `target` is set one render late (in an effect). If the selected thing was just hidden or
  // removed, its object is already out of the scene, so never hand that to the gizmo.
  const live = selection?.kind === 'prop'
    ? shot.props.some((p) => p.id === selection.id)
    : selection?.kind === 'actor' && shot.actors.some((a) => a.id === selection.id && !a.hidden);
  return (
    <>
      <primitive object={proxy} />
      {target && live && !shot.locked && !moving && (
        <TransformControls
          ref={ctl}
          object={target.obj}
          translationSnap={snap ? 0.25 : null}
          rotationSnap={snap ? Math.PI / 12 : null}
          scaleSnap={snap ? 0.1 : null}
          mode={target.mode}
          space={target.kind === 'fk' ? 'local' : 'world'}
          size={handleSize(target.kind)}
          showX={!actorTurn}
          showZ={!actorTurn}
          onMouseDown={onStart}
          onObjectChange={onChange}
          onMouseUp={onEnd}
        />
      )}
    </>
  );
}

const handleSize = (kind) => (kind === 'fk' || kind === 'ik' ? 0.7 : 0.9);
/** A press that just misses a handle must not swing the camera: around the handles, only the handles answer. */
function HandleGuard() {
  const { gl, camera, controls } = useThree();
  useEffect(() => {
    const el = gl.domElement.parentElement;
    if (!controls || !el) return;
    let held = false;
    const down = (e) => {
      const { selection: s, shot } = useStore.getState();
      if (e.button !== 0 || !s || shot().locked) return;
      const a = registry.actors[s.id];
      const o = s.kind === 'prop' ? registry.props[s.id] : s.joint ? a?.joints[s.joint] : a?.root;
      if (!o?.parent) return;
      const at = (s.joint && s.kind === 'actor' && endPosition(a, s.joint)) || o.getWorldPosition(new THREE.Vector3());
      const box = gl.domElement.getBoundingClientRect();
      const reach = 0.15 * handleSize(s.joint ? 'ik' : 'actor') * box.height;
      const close = [at, o.getWorldPosition(new THREE.Vector3())].some((p) => { p = p.clone().project(camera); return p.z < 1 && Math.hypot(e.clientX - box.left - ((p.x + 1) / 2) * box.width, e.clientY - box.top - ((1 - p.y) / 2) * box.height) < reach; });
      if (close && controls.enabled) { controls.enabled = false; held = true; }
    };
    const up = () => { if (held) { held = false; controls.enabled = true; } };
    el.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { up(); el.removeEventListener('pointerdown', down, true); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [gl, camera, controls]);
  return null;
}

let toldCamera = false;
const near = (a, b) => Math.abs(a - b) < 1e-3;

function ShotCamera() {
  const shot = useShot();
  const view = useStore((s) => s.view);
  const camKey = useCamKey(shot);
  const moving = useStore((s) => s.moveT !== null);
  const { camera, controls } = useThree();
  useFrame(() => {
    const { moveT } = useStore.getState();
    if (moveT === null || !hasMove(shot) || view !== 'shot') return;
    const c = shotBetween(shot, moveT).camera;
    camera.position.set(...c.position);
    camera.fov = fovFromFocal(c.focal);
    camera.updateProjectionMatrix();
    camera.lookAt(...c.target);
  });
  const freePose = useRef({ position: new THREE.Vector3(5, 3.2, 8), target: new THREE.Vector3(0, 1, 0), fov: 40 });
  const prevView = useRef('free');

  // helper camera (frustum) visible in free view
  const helperCam = useMemo(() => new THREE.PerspectiveCamera(30, 16 / 9, 0.2, 3), []);
  const helper = useMemo(() => new THREE.CameraHelper(helperCam), [helperCam]);

  useEffect(() => {
    const c = shot[camKey];
    helperCam.fov = fovFromFocal(c.focal);
    helperCam.aspect = ASPECTS[shot.aspect] || 16 / 9;
    helperCam.position.set(...c.position);
    helperCam.lookAt(...c.target);
    helperCam.updateProjectionMatrix();
    helperCam.updateMatrixWorld();
    helper.update();
  }, [shot[camKey], shot.aspect, helperCam, helper]); // eslint-disable-line

  // switching views: remember / restore the free camera
  useEffect(() => {
    if (!controls) return;
    if (view === 'shot' && prevView.current === 'free') {
      freePose.current = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
    } else if (view === 'free' && prevView.current === 'shot') {
      camera.position.copy(freePose.current.position);
      controls.target.copy(freePose.current.target);
      camera.fov = freePose.current.fov;
      camera.updateProjectionMatrix();
      controls.update();
    }
    prevView.current = view;
  }, [view, controls]); // eslint-disable-line

  // while looking through the shot camera, follow the stored camera (inspector edits, presets, undo, shot change)
  useEffect(() => {
    if (!controls || view !== 'shot' || moving) return;
    const c = shot[camKey];
    const same = c.position.every((v, i) => near(v, camera.position.getComponent(i))) && c.target.every((v, i) => near(v, controls.target.getComponent(i)));
    const fov = fovFromFocal(c.focal);
    if (same && near(fov, camera.fov)) return;
    camera.position.set(...c.position);
    controls.target.set(...c.target);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls.update();
  }, [view, controls, shot[camKey], shot.id, moving]); // eslint-disable-line

  // orbiting in shot view records the camera
  useEffect(() => {
    if (!controls || view !== 'shot') return;
    const onEnd = () => {
      const st = useStore.getState();
      const cur = st.shot()[camKey];
      const pos = camera.position.toArray().map((v) => +v.toFixed(4));
      const tgt = controls.target.toArray().map((v) => +v.toFixed(4));
      if (pos.every((v, i) => near(v, cur.position[i])) && tgt.every((v, i) => near(v, cur.target[i]))) return; // a click, not a move
      const c = cur;
      if (st.updateShot((s) => { s[camKey].position = pos; s[camKey].target = tgt; return s; }, { label: 'Move camera' })) {
        if (!toldCamera) { toldCamera = true; st.notifyUndo('You moved the shot’s camera. Use Free view to look around without changing it.'); }
      } else { // locked: go back to the recorded view
        camera.position.set(...c.position); controls.target.set(...c.target); controls.update();
      }
    };
    controls.addEventListener('end', onEnd);
    return () => controls.removeEventListener('end', onEnd);
  }, [controls, view, camera, camKey]);

  return view === 'free' ? <primitive object={helper} /> : null;
}

/** The film style on the stage itself. It steps aside while something is selected, so there are clean figures to work on. */
function Styled({ style }) {
  const size = useMemo(() => new THREE.Vector2(), []);
  useFrame(({ gl, scene, camera }) => {
    gl.setRenderTarget(null); gl.render(scene, camera); gl.getDrawingBufferSize(size);
    const { moveT } = useStore.getState(), tone = gl.toneMapping;
    readShapes(gl, scene, camera, size.x, size.y); gl.toneMapping = THREE.NoToneMapping; restyle(gl, style, size.x, size.y, moveT === null ? 1 : Math.round(moveT * secsOf(useStore.getState().shot()) * 24)); gl.toneMapping = tone;
  }, 1);
  return null;
}

export default function Viewport() {
  const view = useStore((s) => s.view);
  const shot = useShot();
  const project = useStore((s) => s.project);
  const page = useStore((s) => s.page);
  const guides = useStore((s) => s.guides);
  const look = useStore((s) => s.look);
  const picked = useStore((s) => !!s.selection), drawn = useMemo(() => styleOf(project.filmStyle), [project.filmStyle]);
  const atEnd = useStore((s) => s.camKey) === 'camB' && shot.camB;
  const moving = useStore((s) => s.moveT !== null);
  const select = useStore((s) => s.select);
  const cam = atEnd ? shot.camB : shot.camera;
  const size = shotSize(shot);
  const aspect = ASPECTS[shot.aspect] || 16 / 9;
  const wrapRef = useRef();
  const [box, setBox] = useState({ w: 800, h: 450 });

  useEffect(() => {
    const el = wrapRef.current;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // letterbox the canvas to the shot aspect when looking through the camera
  let style = { width: '100%', height: '100%' };
  if (view === 'shot') {
    const pad = 28;
    const W = box.w - pad * 2, H = box.h - pad * 2;
    const w = Math.min(W, H * aspect), h = w / aspect;
    style = { width: Math.max(50, w), height: Math.max(50, h) };
  }

  return (
    <div className="viewport-wrap" ref={wrapRef}>
      <div className={`canvas-box ${view === 'shot' ? 'framed' : ''}`} style={style}>
        <Canvas
          shadows
          dpr={[1, 2]}
          frameloop={page === 'stage' ? 'always' : 'demand'}
          camera={{ position: [5, 3.2, 8], fov: 40, near: 0.05, far: 500 }}
          gl={{ preserveDrawingBuffer: true, antialias: true, toneMapping: THREE.NeutralToneMapping }}
          onPointerMissed={(e) => { if (e.button === 0) select(null); }}
        >
          <color attach="background" args={['#161616']} />
          <Content />
          {!(look && backdropOf(shot)) && <gridHelper args={[40, 40, '#4a4a4a', '#2c2c2c']} position={[0, 0.002, 0]} />}
          <Gizmo />
          <HandleGuard />
          <ShotCamera />
          {drawn && look && view === 'shot' && !picked && backdropOf(shot) && <Styled style={drawn} />}
          <OrbitControls makeDefault enableDamping={false} enabled={!moving} />
        </Canvas>
        {view === 'shot' && guides && (
          <div className="thirds" aria-hidden>
            <i style={{ left: '33.33%' }} /><i style={{ left: '66.66%' }} />
            <b style={{ top: '33.33%' }} /><b style={{ top: '66.66%' }} />
          </div>
        )}
        {view === 'shot' && (
          <div className="hud" aria-hidden>
            <span>{shotCode(project, shot.id) || 'Shot'}{shot.camB ? (moving ? '  MOVE' : atEnd ? '  END' : '  START') : moving ? '  MOVE' : ''}</span>
            <span>{Math.round(cam.focal)}mm</span><span>{shot.aspect}</span><span>{size.width}×{size.height}</span>
          </div>
        )}
      </div>
    </div>
  );
}
