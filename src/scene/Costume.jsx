// A dressed figure: rounded body, clothes, hair and a face that can act. It hangs on the same joints as the plain one.
import React, { useMemo } from 'react';
import * as THREE from 'three';

const sph = new THREE.SphereGeometry(1, 28, 20);
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
/** A limb: round at both ends, r1 at the joint, r2 `len` below it. */
const limb = (r1, r2, len) => once(`l${r1},${r2},${len}`, () => {
  const p = [];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.sin(a)), r1 * Math.cos(a))); }
  for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 + (i / 8) * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, r2 * Math.sin(a)), -len + r2 * Math.cos(a))); }
  return new THREE.LatheGeometry(p.reverse(), 20);
});
const cap = (theta) => once(`c${theta}`, () => new THREE.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, theta));
const ring = (r, t) => once(`t${r},${t}`, () => new THREE.TorusGeometry(r, t, 10, 28));
/** Cloth that hangs from the waist: an open cone with a slight flare and a thickness you can see. */
const hem = (r1, r2, len) => once(`h${r1},${r2},${len}`, () => new THREE.LatheGeometry([[0.0001, 0.05], [r1 * 0.8, 0.045], [r1 * 0.96, 0.02], [r1, 0], [r1 * 0.55 + r2 * 0.45, -len * 0.5], [r2, -len], [r2 * 0.955, -len], [r1 * 0.5 + r2 * 0.43, -len * 0.5], [r1 * 0.9, 0]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 28));
const shoe = once('shoe', () => { const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.35) p.setY(i, -0.35); g.computeVertexNormals(); return g; });
// The trunk is turned on a lathe and flattened front to back, so a coat front can be laid exactly on it.
const TRUNK = [[0.0001, 0.212], [0.06, 0.205], [0.112, 0.188], [0.146, 0.155], [0.16, 0.105], [0.158, 0.04], [0.15, -0.03], [0.142, -0.1], [0.136, -0.165], [0.0001, -0.175]], FLAT = 0.7;
const WAIST = [[0.0001, 0.13], [0.128, 0.12], [0.14, 0.06], [0.138, -0.03], [0.137, -0.1], [0.0001, -0.12]];
const turned = (k, pts) => once(k, () => new THREE.LatheGeometry(new THREE.SplineCurve([...pts].reverse().map(([x, y]) => new THREE.Vector2(x, y))).getPoints(36).map((p) => p.setX(Math.max(1e-4, p.x))), 32));
const wide = (y) => { for (let i = 1; i < TRUNK.length; i++) if (y >= TRUNK[i][1]) { const [a, b] = [TRUNK[i - 1], TRUNK[i]], t = (y - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; } return 0.136; };
/** Cloth lying on the front of the trunk between two edges, given as x at the top and x at the bottom. */
const onFront = (key, y0, y1, [l0, l1], [r0, r1], lift) => once(key, () => {
  const pos = [], idx = [], N = 14, C = 6;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= C; j++) { const t = i / N, y = y0 + (y1 - y0) * t, l = l0 + (l1 - l0) * t, x = l + (r0 + (r1 - r0) * t - l) * (j / C), w = wide(y); pos.push(x, y, FLAT * Math.sqrt(Math.max(0, w * w - x * x)) + lift); }
  for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j, b = a + C + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
});
/** One smooth head: a ball that narrows and comes forward toward the chin. */
const skull = once('skull', () => { const g = new THREE.SphereGeometry(1, 48, 36), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.max(0, -y), n = 1 - 0.16 * d * d; p.setXYZ(i, x * 0.118 * n, y * (y > 0 ? 0.14 : 0.132), z * 0.124 * n + 0.012 * d); } g.computeVertexNormals(); return g; });
const grin = once('grin', () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2));
const mouth = (s) => once(`m${s}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((x) => new THREE.Vector3(x * 0.034, s * 0.016 * (x * x - 0.4), -0.014 * x * x))), 14, 0.0052, 7));
const noPick = () => null;

export function useCostume(c, tag) {
  return useMemo(() => {
    const m = (color, o = {}) => { const x = new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o }); x.userData.maskColor = tag; return x; };
    const top = new THREE.Color(c.topColor), dark = `#${top.clone().multiplyScalar(0.72).getHexString()}`;
    return { skin: m(c.skin, { roughness: 0.62 }), blush: m(new THREE.Color(c.skin).lerp(new THREE.Color('#d9583f'), 0.28)), hair: m(c.hairColor, { roughness: 0.6 }), top: m(c.topColor, { side: THREE.DoubleSide }), trim: m(dark, { side: THREE.DoubleSide }), bottom: m(c.bottomColor), shoes: m(c.shoes, { roughness: 0.45 }), accent: m(c.accent, { side: THREE.DoubleSide }), eye: m('#16130f', { roughness: 0.15 }), shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }), inside: m('#6a2422'), lip: m(c.beard && c.beard !== 'none' ? '#d08a76' : '#6a2422'), teeth: m('#fff8ee', { roughness: 0.4 }) };
  }, [JSON.stringify(c), tag]); // eslint-disable-line
}

const M = ({ g = sph, m, p, s, r, pick, shadow = true, ...o }) => <mesh geometry={g} material={m} position={p} scale={s} rotation={r} castShadow={shadow} receiveShadow onPointerDown={pick} raycast={pick ? undefined : noPick} {...o} />;

/** The clothes and body on one joint. `k`: how broad the build is. */
export function Dressed({ name, c, mat, k, pick, entry }) {
  const long = c.top !== 'shirt' && c.top !== 'dress', side = name[0] === 'r' ? -1 : 1, base = name.slice(2);
  const coat = c.top === 'coat', dress = c.top === 'dress', P = { pick };
  if (name === 'hips') return (
    <>
      <M {...P} m={dress ? mat.top : mat.bottom} p={[0, 0, 0]} s={[0.148 * k, 0.115, 0.112 * k]} />
      {!dress && <M {...P} m={mat.trim} g={once('belt', () => new THREE.CylinderGeometry(1, 1, 1, 28))} p={[0, 0.075, 0]} s={[0.138 * k, 0.03, 0.105 * k]} />}
      {(coat || dress) && <group ref={(o) => { entry.hem = o; }} position={[0, 0.05, 0]}><M {...P} g={coat ? hem(0.17, 0.232, 0.46) : hem(0.16, 0.28, 0.5)} m={mat.top} s={[k, 1, 0.86 * k]} /></group>}
    </>
  );
  if (name === 'spine') return <M {...P} g={turned('waist', WAIST)} m={mat.top} p={[0, 0.03, 0]} s={[k, 1, 0.74 * k]} />;
  if (name === 'chest') return (
    <>
      <M {...P} g={turned('trunk', TRUNK)} m={mat.top} s={[k, 1, FLAT * k]} />
      <M {...P} m={mat.top} p={[0, 0.158, -0.002]} s={[0.215 * k, 0.062, 0.076 * k]} />
      {(coat || c.top === 'jacket') && <>
        <group scale={[k, 1, k]}>
          <M {...P} g={onFront('shirt', 0.195, 0.0, [-0.05, 0], [0.05, 0], 0.004)} m={mat.accent} shadow={false} />
          <M {...P} g={onFront('lapelR', 0.195, 0.0, [-0.085, -0.03], [-0.04, 0.004], 0.0085)} m={mat.trim} shadow={false} />
          <M {...P} g={onFront('lapelL', 0.195, 0.0, [0.04, -0.004], [0.085, 0.03], 0.0085)} m={mat.trim} shadow={false} />
          <M {...P} g={onFront('front', 0.0, -0.16, [-0.003, -0.003], [0.003, 0.003], 0.004)} m={mat.trim} shadow={false} />
          {[-0.035, -0.1].map((y) => <M key={y} m={mat.accent} p={[0.02, y, FLAT * wide(y) + 0.002]} s={[0.0095, 0.0095, 0.005]} shadow={false} />)}
        </group>
      </>}
    </>
  );
  if (name === 'neck') return (
    <>
      <M {...P} g={limb(0.05, 0.052, 0.09)} m={mat.skin} p={[0, 0.09, 0.004]} />
      <M {...P} g={ring(0.058, c.top === 'jumper' ? 0.022 : 0.015)} m={mat.top} p={[0, 0.004, 0.004]} r={[Math.PI / 2 - 0.12, 0, 0]} />
      {c.scarf && <><M {...P} g={ring(0.066, 0.032)} m={mat.accent} p={[0, 0.03, 0.006]} r={[Math.PI / 2 - 0.1, 0, 0]} /><group ref={(o) => { entry.scarf = o; }} position={[0.05, 0.01, -0.108]}><M {...P} g={limb(0.034, 0.042, 0.3)} m={mat.accent} s={[1, 1, 0.36]} /></group></>}
    </>
  );
  if (name === 'head') return <Head c={c} mat={mat} pick={pick} entry={entry} />;
  if (base === 'shoulder') return (
    <>
      <M {...P} g={limb(0.053 * k, 0.045 * k, 0.28)} m={long ? mat.top : mat.skin} />
      {!long && <M {...P} g={limb(0.058 * k, 0.062 * k, 0.12)} m={mat.top} />}
    </>
  );
  if (base === 'elbow') return <><M {...P} g={limb(0.046 * k, 0.035 * k, 0.25)} m={long ? mat.top : mat.skin} />{long && <M {...P} g={ring(0.034 * k, 0.012)} m={mat.trim} p={[0, -0.238, 0]} r={[Math.PI / 2, 0, 0]} />}</>;
  if (base === 'wrist') return (
    <>
      <M {...P} m={mat.skin} p={[0, -0.052, 0.002]} s={[0.022, 0.05, 0.036]} />
      <M {...P} g={limb(0.0125, 0.01, 0.055)} m={mat.skin} p={[-side * 0.008, -0.03, 0.03]} r={[-0.5, 0, 0]} />
      <M {...P} m={mat.skin} p={[-side * 0.007, -0.092, 0.004]} s={[0.017, 0.028, 0.032]} />
    </>
  );
  if (base === 'hip') return <M {...P} g={limb((coat || dress ? 0.076 : 0.088) * k, 0.062 * k, 0.44)} m={dress ? mat.skin : mat.bottom} />;
  if (base === 'knee') return (
    <>
      <M {...P} g={limb(0.062 * k, 0.045, 0.41)} m={c.bottom === 'shorts' || dress ? mat.skin : mat.bottom} />
      {c.bottom !== 'shorts' && !dress && <M {...P} g={once('cuff', () => new THREE.CylinderGeometry(0.052, 0.062, 0.12, 20, 1))} m={mat.bottom} p={[0, -0.335, 0]} />}
    </>
  );
  if (base === 'ankle') return (
    <>
      <M {...P} m={dress ? mat.skin : mat.accent} p={[0, 0.012, 0]} s={0.041} />
      <M {...P} g={shoe} m={mat.shoes} p={[0, -0.027, 0.045]} s={[0.052, 0.062, 0.12]} />
      <M {...P} g={shoe} m={mat.trim} p={[0, -0.047, 0.046]} s={[0.056, 0.026, 0.125]} />
    </>
  );
  return null;
}

function Head({ c, mat, pick, entry }) {
  const P = { pick }, H = mat.hair, hat = c.hat && c.hat !== 'none', bald = c.hair === 'bald';
  const at = (o, k) => { if (o) (entry.face ||= {})[k] = o; };
  return (
    <group position={[0, -0.005, 0]}>
      <M {...P} g={skull} m={mat.skin} p={[0, 0.13, 0.008]} />
      {[-1, 1].map((s) => <M key={s} {...P} m={mat.skin} p={[s * 0.117, 0.118, -0.004]} s={[0.018, 0.031, 0.024]} />)}
      <M {...P} m={mat.blush} p={[0, 0.102, 0.133]} s={[0.0155, 0.0145, 0.017]} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <group ref={(o) => at(o, s < 0 ? 'eyeR' : 'eyeL')} position={[s * 0.044, 0.132, 0.119]} rotation={[0, s * 0.3, 0]}>
            <M m={mat.eye} s={[0.0165, 0.0235, 0.0095]} shadow={false} />
            <M m={mat.shine} p={[-0.0045 + s * -0.001, 0.008, 0.0085]} s={[0.0046, 0.0058, 0.003]} shadow={false} />
          </group>
          <group ref={(o) => at(o, s < 0 ? 'browR' : 'browL')} position={[s * 0.046, 0.178, 0.117]}><M g={once('brow', () => new THREE.CapsuleGeometry(0.0056, 0.03, 4, 8).rotateZ(Math.PI / 2))} m={H} r={[0, s * 0.32, 0]} shadow={false} /></group>
        </group>
      ))}
      <group ref={(o) => at(o, 'mouth')} position={[0, 0.062, c.beard && c.beard !== 'none' ? 0.129 : 0.121]} rotation={[0.12, 0, 0]}><mesh geometry={mouth(0)} material={mat.lip} raycast={noPick} /></group>
      <group ref={(o) => at(o, 'open')} position={[0, 0.058, c.beard && c.beard !== 'none' ? 0.124 : 0.115]} visible={false}><M m={mat.inside} s={[0.022, 0.02, 0.011]} shadow={false} /><group visible={false}><M g={grin} m={mat.inside} p={[0, 0.012, 0]} s={[0.034, 0.034, 0.014]} shadow={false} /><M m={mat.teeth} p={[0, 0.0075, 0.003]} s={[0.027, 0.0065, 0.0125]} shadow={false} /></group></group>
      {c.beard && c.beard !== 'none' && <M {...P} m={H} g={cap(1.9)} p={[0, 0.07, 0.02]} r={[Math.PI * 0.86, 0, 0]} s={c.beard === 'full' ? [0.107, 0.112, 0.117] : [0.101, 0.094, 0.107]} />}
      {c.glasses && <>{[-1, 1].map((s) => <M key={s} m={mat.eye} g={ring(0.029, 0.0036)} p={[s * 0.044, 0.131, 0.131]} r={[0, s * 0.25, 0]} />)}<M m={mat.eye} p={[0, 0.136, 0.139]} s={[0.014, 0.0032, 0.0032]} /></>}
      {!bald && !hat && <>
        <M {...P} g={cap(1.75)} m={H} p={[0, 0.146, -0.002]} r={[-0.5, 0, 0]} s={[0.13, 0.142, 0.138]} />
        <M {...P} m={H} p={[-0.045, 0.232, 0.076]} r={[0.5, 0, 0.42]} s={[0.074, 0.034, 0.055]} />
        <M {...P} m={H} p={[0.05, 0.236, 0.066]} r={[0.5, 0, -0.4]} s={[0.068, 0.034, 0.055]} />
      </>}
      {!bald && hat && <M {...P} g={cap(1.9)} m={H} p={[0, 0.13, -0.012]} r={[-0.85, 0, 0]} s={[0.125, 0.13, 0.13]} />}
      {c.hair === 'curly' && !hat && [[-0.09, 0.22, 0], [0.09, 0.22, 0], [0, 0.27, 0.02], [-0.06, 0.26, -0.05], [0.06, 0.26, -0.05], [-0.11, 0.16, -0.05], [0.11, 0.16, -0.05], [0, 0.2, -0.12], [-0.06, 0.255, 0.06], [0.055, 0.258, 0.06]].map((p, i) => <M key={i} {...P} m={H} p={p} s={0.05} />)}
      {c.hair === 'bob' && [-1, 1].map((s) => <M key={s} {...P} g={limb(0.05, 0.036, 0.1)} m={H} p={[s * 0.103, 0.132, -0.022]} r={[0, 0, s * -0.08]} s={[0.72, 1, 1.35]} />)}
      {c.hair === 'bob' && <M {...P} m={H} p={[0, 0.085, -0.075]} s={[0.112, 0.088, 0.066]} />}
      {c.hair === 'bun' && <M {...P} m={H} p={[0, 0.278, -0.07]} s={0.056} />}
      {c.hair === 'long' && <group ref={(o) => { entry.tail = o; }} position={[0, 0.17, -0.085]}><M {...P} g={limb(0.095, 0.062, 0.26)} m={H} s={[1.08, 1, 0.55]} /></group>}
      {c.hair === 'ponytail' && <><M {...P} g={ring(0.026, 0.01)} m={mat.accent} p={[0, 0.2, -0.135]} r={[0.5, 0, 0]} /><group ref={(o) => { entry.tail = o; }} position={[0, 0.205, -0.14]}><M {...P} g={limb(0.036, 0.018, 0.2)} m={H} r={[0.32, 0, 0]} /></group></>}
      {c.hat === 'beanie' && <><M {...P} g={cap(1.62)} m={mat.accent} p={[0, 0.17, -0.008]} r={[-0.2, 0, 0]} s={[0.131, 0.135, 0.137]} /><M {...P} g={ring(0.121, 0.019)} m={mat.accent} p={[0, 0.182, -0.006]} r={[Math.PI / 2 - 0.2, 0, 0]} s={[1, 1.05, 1.2]} /></>}
      {c.hat === 'cap' && <><M {...P} g={cap(1.57)} m={mat.accent} p={[0, 0.178, -0.004]} r={[-0.1, 0, 0]} s={[0.13, 0.115, 0.136]} /><M {...P} m={mat.accent} p={[0, 0.186, 0.135]} r={[0.12, 0, 0]} s={[0.088, 0.009, 0.082]} /></>}
      {c.hat === 'brim' && <><M {...P} g={once('crown', () => new THREE.CylinderGeometry(0.1, 0.122, 0.125, 28))} m={mat.accent} p={[0, 0.262, -0.006]} r={[-0.08, 0, 0]} /><M {...P} g={once('brim', () => new THREE.CylinderGeometry(0.212, 0.212, 0.011, 36))} m={mat.accent} p={[0, 0.204, 0]} r={[-0.08, 0, 0]} /><M {...P} g={ring(0.12, 0.009)} m={mat.trim} p={[0, 0.215, -0.002]} r={[Math.PI / 2 - 0.08, 0, 0]} /></>}
    </group>
  );
}

const eul = new THREE.Euler(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
/** Everything about a figure that is not a joint: face, cloth and hair that follow, squash. Works on the objects directly, so a recording can use it too. */
export function act(entry, a) {
  const f = entry.face, [smile, open, brow, tilt, lid] = a.face?.mood || [0, 0, 0, 0, 0], blink = a.face?.blink || 0;
  if (entry.root) { const sq = 1 + (a.squash || 0), w = 1 / Math.sqrt(sq), h = a.height || 1; entry.root.scale.set(h * w, h * sq, h * w); }
  if (f?.eyeR) {
    for (const [k, s] of [['R', -1], ['L', 1]]) {
      const eye = f[`eye${k}`], b = f[`brow${k}`];
      eye.scale.y = Math.max(0.09, (1 - Math.max(0, lid) * 0.45 + Math.max(0, -lid) * 0.5) * (1 - blink)); eye.scale.x = 1 + 0.12 * blink + Math.max(0, -lid) * 0.12;
      b.position.y = 0.178 + 0.013 * brow - 0.004 * Math.abs(tilt) - 0.005 * blink; b.rotation.z = s * 0.42 * tilt - s * 0.06;
    }
    const g = mouth(Math.round(Math.max(-1, Math.min(1, smile)) * 12) / 8); if (f.mouth?.children[0]) f.mouth.children[0].geometry = g;
    if (f.open) { f.open.visible = open > 0.12; const g2 = smile > 0.35; f.open.scale.set(1 + 0.2 * Math.max(0, smile), (g2 ? 0.6 : 0.35) + open * (g2 ? 0.75 : 1.1), 1); f.open.children[0].visible = !g2; f.open.children[1].visible = g2; if (f.mouth) f.mouth.visible = open <= 0.12; }
  }
  const tr = a.trail || [0, 0, 0], J = a.pose?.joints || {}; // speed forward, sideways, and turning
  if (entry.hem) {
    qa.setFromEuler(eul.set(...(J.r_hip || [0, 0, 0]))); qb.setFromEuler(eul.set(...(J.l_hip || [0, 0, 0])));
    const apart = qa.angleTo(qb); entry.hem.quaternion.copy(qa.slerp(qb, 0.5)); entry.hem.rotateX(Math.max(-0.1, Math.min(0.3, tr[0] * 0.05)));
    const sat = Math.max(0, Math.min(1, (-((J.r_hip?.[0] || 0) + (J.l_hip?.[0] || 0)) / 2 - 0.7) / 0.6)); // sitting, the cloth lies on the thighs
    entry.hem.scale.set(1 - 0.18 * sat, 1 - 0.3 * sat, (1 + Math.min(1.1, apart * 0.75)) * (1 - 0.5 * sat));
  }
  const back = Math.max(-0.35, Math.min(1.15, tr[0] * 0.27));
  const lean = (J.head?.[0] || 0) + (J.neck?.[0] || 0) + (J.chest?.[0] || 0) + (J.spine?.[0] || 0); // hair hangs down whatever the head does
  if (entry.tail) entry.tail.rotation.set(back - Math.max(-0.5, Math.min(0.15, lean)) * 0.7, 0, Math.max(-0.7, Math.min(0.7, tr[2] * 0.16 - tr[1] * 0.2)));
  if (entry.scarf) entry.scarf.rotation.set(Math.max(0.07, back * 1.35 + 0.1 - lean * 0.5), 0, Math.max(-0.7, Math.min(0.7, tr[2] * 0.2 - tr[1] * 0.25)));
}
