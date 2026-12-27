import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { JOINTS, childrenOf, BUILDS, HANDLE_SELECTS } from '../rig.js';
import { actorEntry } from './registry.js';
import { Dressed, useCostume, act } from './Costume.jsx';
import { costumeOf } from '../look.js';

// Limb radius per (parent → child) segment, metres
const RADIUS = {
  'hips>spine': 0.13, 'spine>chest': 0.145, 'chest>neck': 0.055, 'neck>head': 0.05,
  'chest>r_shoulder': 0.05, 'chest>l_shoulder': 0.05,
  'r_shoulder>r_elbow': 0.05, 'l_shoulder>l_elbow': 0.05, 'r_elbow>r_wrist': 0.04, 'l_elbow>l_wrist': 0.04,
  'r_wrist>r_hand': 0.035, 'l_wrist>l_hand': 0.035,
  'hips>r_hip': 0.085, 'hips>l_hip': 0.085, 'r_hip>r_knee': 0.075, 'l_hip>l_knee': 0.075,
  'r_knee>r_ankle': 0.055, 'l_knee>l_ankle': 0.055, 'r_ankle>r_toe': 0.042, 'l_ankle>l_toe': 0.042,
};
const DRAWN_MARKERS = ['r_hand', 'l_hand', 'r_toe', 'l_toe'];

const UP = new THREE.Vector3(0, 1, 0);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1);
const sph = new THREE.SphereGeometry(1, 20, 14);
const handleGeo = new THREE.SphereGeometry(0.03, 12, 8);
// Selection outline: a slightly larger back-face shell. Marked as helper so renders skip it.
const outlineMat = new THREE.MeshBasicMaterial({ color: '#f0a24a', side: THREE.BackSide });
const noRaycast = () => null;
const HELPER = { helper: true };
const BODY = { body: true };
const PLAIN = { plainOnly: true }, LOOK = { lookOnly: true }; // the colour-coded figure, and the dressed one

function Segment({ to, radius, material, onPick, highlight, look }) {
  const { pos, quat, len } = useMemo(() => {
    const v = new THREE.Vector3(...to);
    const len = v.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, v.clone().normalize());
    return { pos: v.clone().multiplyScalar(0.5), quat: q, len };
  }, [to]);
  const o = radius * (look ? 1.4 : 1.22) + 0.008;
  return (
    <group position={pos} quaternion={quat}>
      <group visible={!look} userData={PLAIN}>
        <mesh geometry={cyl} scale={[radius, len, radius]} material={material} onPointerDown={look ? undefined : onPick} raycast={look ? noRaycast : undefined} castShadow userData={BODY} />
        <mesh geometry={sph} position={[0, len / 2, 0]} scale={radius} material={material} onPointerDown={look ? undefined : onPick} raycast={look ? noRaycast : undefined} castShadow userData={BODY} />
      </group>
      {highlight && (
        <>
          <mesh geometry={cyl} scale={[o, len, o]} material={outlineMat} raycast={noRaycast} userData={HELPER} />
          <mesh geometry={sph} position={[0, len / 2, 0]} scale={o} material={outlineMat} raycast={noRaycast} userData={HELPER} />
          <mesh geometry={sph} position={[0, -len / 2, 0]} scale={o} material={outlineMat} raycast={noRaycast} userData={HELPER} />
        </>
      )}
    </group>
  );
}

function Joint({ name, ctx }) {
  const { actor, entry, material, handleMat, selJoint, onPickJoint, buildK, label, color, look, costume, mat } = ctx;
  const [, offset] = JOINTS[name];
  const rot = actor.pose?.joints?.[name] || [0, 0, 0];
  const kids = childrenOf(name);
  const pick = (e) => { e.stopPropagation(); onPickJoint(name); };
  const pickHandle = (e) => { e.stopPropagation(); onPickJoint(HANDLE_SELECTS[name] || name); };
  const hl = selJoint === name;
  return (
    <group
      ref={(o) => { if (o) entry.joints[name] = o; }}
      name={name}
      position={offset}
      rotation={[rot[0], rot[1], rot[2]]}
    >
      {kids.map((k) => {
        if (k.marker && !DRAWN_MARKERS.includes(k.name)) return null;
        const r = (RADIUS[`${name}>${k.name}`] || 0.05) * buildK;
        return <Segment key={k.name} to={k.offset} radius={r} material={material} onPick={pick} highlight={hl} look={look} />;
      })}
      {name === 'head' && (
        <group>
          <group visible={!look} userData={PLAIN}>
          <mesh geometry={sph} position={[0, 0.11, 0.015]} scale={[0.095, 0.12, 0.105]} material={material} onPointerDown={look ? undefined : pick} raycast={look ? noRaycast : undefined} castShadow userData={BODY} />
          {/* nose wedge so the facing direction is obvious */}
          <mesh geometry={sph} position={[0, 0.1, 0.105]} scale={[0.022, 0.03, 0.03]} material={material} onPointerDown={look ? undefined : pick} raycast={look ? noRaycast : undefined} userData={BODY} />
          </group>
          {hl && <mesh geometry={sph} position={[0, 0.11, 0.015]} scale={look ? [0.142, 0.158, 0.15] : [0.107, 0.132, 0.117]} material={outlineMat} raycast={noRaycast} userData={HELPER} />}
          {label && (
            <Html position={[0, 0.36, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
              <div className="mlabel" style={{ borderColor: color }}>{label}</div>
            </Html>
          )}
        </group>
      )}
      <group visible={look} userData={LOOK}><Dressed name={name} c={costume} mat={mat} k={0.55 + 0.45 * buildK} pick={look ? pick : undefined} entry={entry} /></group>
      {kids.filter((k) => k.marker).map((k) => (
        <group key={k.name} position={k.offset} ref={(o) => { if (o) entry.markers[k.name] = o; }} />
      ))}
      {handleMat && <mesh geometry={handleGeo} material={handleMat} onPointerDown={pickHandle} renderOrder={10} userData={HELPER} />}
      {kids.filter((k) => !k.marker).map((k) => <Joint key={k.name} name={k.name} ctx={ctx} />)}
    </group>
  );
}

export default function Mannequin({ actor, character, color, selected, selJoint, onPickJoint, label, look = false }) {
  const entry = actorEntry(actor.id);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 });
    m.userData.maskColor = color;
    return m;
  }, [color]);
  // joint dots are only present (and clickable) on the selected character
  const handleMat = useMemo(() => (selected ? new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.9 }) : null), [selected]);
  const buildK = BUILDS[actor.build] || 1;
  const off = actor.pose?.offset || [0, 0, 0];
  const costume = useMemo(() => costumeOf(character), [character]);
  const mat = useCostume(costume, color);
  useLayoutEffect(() => act(entry, actor));
  const ctx = { actor, entry, material, handleMat, selJoint: selected ? selJoint : null, onPickJoint, buildK, label, color, look, costume, mat };
  return (
    <group
      ref={(o) => { if (o) { entry.root = o; o.userData.actorId = actor.id; } }}
      position={actor.position}
      rotation={[0, actor.rotationY || 0, 0]}
      scale={actor.height || 1}
    >
      <group ref={(o) => { if (o) entry.offset = o; }} position={off}>
        <Joint name="hips" ctx={ctx} />
      </group>
    </group>
  );
}
