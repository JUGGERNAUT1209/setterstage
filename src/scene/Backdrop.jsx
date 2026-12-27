// The world around the stage when it is dressed: sky, haze, horizon, ground and the light that belongs to the hour.
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { BACKDROPS, GROUNDS } from '../look.js';
import { lightDir, TONES } from '../staging.js';

const FAR = 95;
const skyGeo = new THREE.SphereGeometry(FAR * 2, 48, 32);
const vert = 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
const frag = `varying vec3 vD; uniform vec3 top; uniform vec3 low; uniform vec3 sun; uniform vec3 sunDir; uniform float clouds, stars, disc, moon;
float h(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0);
  vec3 c = mix(low, top, pow(smoothstep(0.0, 0.62, y), 0.72));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  c += sun * (pow(s, 6.0) * 0.16 + pow(s, 40.0) * 0.22) * (disc + 0.25);
  if (stars > 0.0) { vec3 q = d * 150.0, id = floor(q); float r = h(id); float b = smoothstep(0.42, 0.0, length(fract(q) - 0.5)); c += vec3(0.95, 0.97, 1.0) * b * step(0.988, r) * stars * smoothstep(0.08, 0.4, d.y) * (0.35 + 1.3 * fract(r * 91.7)); }
  if (disc > 0.0) c += sun * smoothstep(0.9986, 0.9992, s) * 2.2;
  if (moon > 0.0) { float m = smoothstep(0.99925, 0.9995, s); c = mix(c, vec3(1.5, 1.55, 1.6) * (0.82 + 0.3 * n(d * 60.0)), m); }
  if (clouds > 0.0) { vec2 p = d.xz / (y + 0.16); float f = fbm(vec3(p * vec2(0.75, 1.5), 3.7)); float k = smoothstep(0.62 - clouds * 0.22, 0.86, f) * smoothstep(0.01, 0.16, y); vec3 lit = mix(low, vec3(1.0), 0.42) + sun * 0.12 * pow(s, 3.0); c = mix(c, mix(mix(top, low, 0.6), lit, smoothstep(0.45, 0.8, f)), k * 0.72); }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const col = (c) => new THREE.Color(c);
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** A strip of hills, trees or roofs all the way round, far enough away to sit in the haze. */
function skyline(kind, r, hgt, seed) {
  const n = 360, pos = [], idx = [];
  const at = (i) => {
    const a = (i / n) * Math.PI * 2;
    if (kind === 'city') { const b = Math.floor(i / 7 + seed); return hgt * (0.32 + 0.95 * rnd(b) ** 1.6) * (i % 7 === 0 ? 0.2 + rnd(b) * 0.3 : 1); }
    if (kind === 'trees') return hgt * (0.42 + 0.16 * Math.abs(Math.sin(i * 0.83 + seed)) + 0.16 * Math.abs(Math.sin(i * 0.37 + seed * 2)) + 0.1 * rnd(i + seed));
    return hgt * (0.42 + 0.26 * Math.sin(a * 3 + seed) + 0.18 * Math.sin(a * 7 + seed * 2.1) + 0.08 * Math.sin(a * 17 + seed));
  };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, y0 = Math.max(0.1, at(i)), y1 = kind === 'city' ? y0 : Math.max(0.1, at((i + 1) % n)), k = pos.length / 3;
    pos.push(Math.sin(a) * r, -1, Math.cos(a) * r, Math.sin(b) * r, -1, Math.cos(b) * r, Math.sin(a) * r, y0, Math.cos(a) * r, Math.sin(b) * r, y1, Math.cos(b) * r);
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
/** Lit windows in the far buildings, as points. */
function windows(r, hgt, seed) {
  const p = [];
  for (let b = 0; b < 52; b++) { const top = hgt * (0.32 + 0.95 * rnd(b + Math.floor(seed)) ** 1.6); for (let j = 0; j < 26; j++) if (rnd(b * 31 + j) < 0.3) { const a = ((b * 7 + 1.4 + (j % 4) * 1.35) / 360) * Math.PI * 2, y = 0.8 + Math.floor(j / 4) * 0.85; if (y < top - 0.5) p.push(Math.sin(a) * (r - 0.4), y, Math.cos(a) * (r - 0.4)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
}
/** Where the key light stands: set by hand, or where the sun is at that hour. */
export const sunOf = (shot) => { const b = BACKDROPS[shot.backdrop?.time] || BACKDROPS.studio; return lightDir(shot.light || { az: b.az, el: b.el }); };

export default function Backdrop({ shot, look }) {
  const time = shot.backdrop?.time, b = BACKDROPS[time] || BACKDROPS.studio, l = shot.light, open = !!BACKDROPS[time];
  const horizon = shot.backdrop?.horizon ?? { day: 'hills', golden: 'hills', dusk: 'hills', night: 'hills', overcast: 'hills' }[time] ?? 'none';
  const ground = GROUNDS[shot.backdrop?.ground], dir = useMemo(() => sunOf(shot), [time, l?.az, l?.el]); // eslint-disable-line
  const sky = useMemo(() => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: col(b.top) }, low: { value: col(b.low) }, sun: { value: col(b.sun) }, sunDir: { value: new THREE.Vector3(...dir) }, clouds: { value: b.clouds || 0 }, stars: { value: b.stars || 0 }, disc: { value: b.disc || 0 }, moon: { value: b.moon || 0 } } }), [b, dir]);
  const floor = useMemo(() => { const c = col(b.ground); if (ground) { c.set(ground); if (b.dark) c.lerp(col(b.ground), 0.35 + 0.35 * b.dark).multiplyScalar(1 - 0.45 * b.dark); } return new THREE.MeshStandardMaterial({ color: c, roughness: 0.96 }); }, [b, ground]);
  const far = useMemo(() => {
    if (horizon === 'none') return [];
    const tone = (k) => new THREE.MeshBasicMaterial({ color: col(b.ground).lerp(col(b.top), 0.25).lerp(col(b.low), k), fog: false, side: THREE.DoubleSide });
    const H = { hills: [13, 6.5], trees: [6.5, 4.2], city: [17, 10] }[horizon];
    return [[skyline(horizon, FAR * 0.93, H[0], 2.3), tone(b.dark > 0.7 ? 0.42 : 0.72)], [skyline(horizon, FAR * 0.72, H[1], 5.9), tone(b.dark > 0.7 ? 0.16 : 0.42)]];
  }, [b, horizon]);
  const lit = useMemo(() => (horizon === 'city' && b.dark > 0.3 ? [windows(FAR * 0.72, 10, 5.9), new THREE.PointsMaterial({ color: '#ffd08a', size: 0.42, fog: false, transparent: true, opacity: 0.85 })] : null), [b, horizon]);
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.Fog(b.low, b.haze[0], b.haze[1]), [b]);
  useEffect(() => { scene.fog = look && open ? fog : null; return () => { scene.fog = null; }; }, [scene, look, open, fog]);
  const c = shot.camera, back = Math.atan2(c.target[0] - c.position[0], c.target[2] - c.position[2]);
  const rimAt = [Math.sin(back + 0.75) * 12, 7, Math.cos(back + 0.75) * 12]; // behind the people, seen from the camera: it draws their edge
  const side = Math.sign(Math.sin(Math.atan2(dir[0], dir[2]) - back)) || 1, fillAt = [Math.sin(back + Math.PI + side * 0.7) * 12, 5, Math.cos(back + Math.PI + side * 0.7) * 12]; // near the camera, away from the key: faces stay readable
  const tint = l ? col(TONES[l.tone] || '#ffffff').multiply(col(open ? b.sun : '#ffffff')) : col(b.sun);
  return (
    <group visible={look} userData={{ lookOnly: true, backdrop: b, fog, open }}>
      <hemisphereLight args={[b.sky, b.bounce, b.fill * (l?.hard ? 0.7 : 1)]} />
      <directionalLight position={dir.map((v) => v * 18)} color={tint} intensity={b.k * (l ? (l.hard ? 1.2 : 0.95) : 1)} castShadow={look} shadow-mapSize={[2048, 2048]} shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={11} shadow-camera-bottom={-11} shadow-camera-far={60} shadow-bias={-0.0004} shadow-normalBias={0.035} shadow-radius={l?.hard ? 1.5 : 4} userData={{ key: true }} />
      <directionalLight position={fillAt} color={b.dark > 0.3 ? '#ffd2ae' : b.sky} intensity={0.25 + 1.15 * b.dark * (l?.hard ? 0.6 : 1)} />
      <directionalLight position={rimAt} color={b.sky} intensity={b.rim} />
      <group visible={open} userData={{ world: true }}>
        <mesh geometry={skyGeo} material={sky} raycast={() => null} renderOrder={-10} userData={{ sky: true }} />
        {far.map(([g, m], i) => <mesh key={i} geometry={g} material={m} raycast={() => null} />)}
        {lit && <points geometry={lit[0]} material={lit[1]} raycast={() => null} />}
      </group>
      <mesh visible={open} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} material={floor} receiveShadow raycast={() => null} userData={{ ground: true }}><circleGeometry args={[FAR, 72]} /></mesh>
    </group>
  );
}
