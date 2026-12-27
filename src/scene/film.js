// The film camera. Each frame is the average of many exposures spread over the time the shutter is open and over
// the opening of the lens, so motion blur, depth of field and soft edges come out the way a real camera makes them.
import * as THREE from 'three';
import { readShapes, restyle } from './ink.js';

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const V = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const add = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float w; void main(){ gl_FragColor = vec4(min(texture2D(t,u).rgb, vec3(12.0)) * w, 1.0); }', uniforms: { t: { value: null }, w: { value: 1 } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
const blur = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: `varying vec2 u; uniform sampler2D t; uniform vec2 d; uniform float cut;
void main(){ vec3 s = vec3(0.0); float k = 0.0; for (int i=-8;i<=8;i++){ float w = exp(-float(i*i)/26.0); vec3 c = texture2D(t, u + d*float(i)).rgb; if (cut > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut + 0.9, l); } s += c*w; k += w; } gl_FragColor = vec4(s/k, 1.0); }`, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false });
const print = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: `varying vec2 u; uniform sampler2D t, b1, b2; uniform float seed, bloom, vig, grain;
float r(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + seed) * 43758.5453); }
void main(){ vec3 c = texture2D(t,u).rgb + (texture2D(b1,u).rgb * 0.5 + texture2D(b2,u).rgb * 0.42) * bloom; vec2 p = u - 0.5; c *= 1.0 - vig * smoothstep(0.12, 0.62, dot(p,p) * 1.7);
gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb += (r(gl_FragCoord.xy) - 0.5) * grain; }`, uniforms: { t: { value: null }, b1: { value: null }, b2: { value: null }, seed: { value: 0 }, bloom: { value: 0.5 }, vig: { value: 0.32 }, grain: { value: 0.022 } }, depthTest: false, depthWrite: false });

let set = null;
function targets(w, h) {
  if (set?.w === w && set.h === h) return set;
  if (set) for (const t of set.all) t.dispose();
  const mk = (W, H, o = {}) => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const k = Math.max(w, h) / 1920, q = (n) => [Math.max(8, Math.round(w / n / k)), Math.max(8, Math.round(h / n / k))]; // the glow is as wide in a small picture as in a big one
  const all = [mk(w, h, { depthBuffer: true, samples: 4 }), mk(w, h), mk(...q(4)), mk(...q(4)), mk(...q(10)), mk(...q(10))];
  return (set = { w, h, all, one: all[0], sum: all[1], a1: all[2], b1: all[3], a2: all[4], b2: all[5] });
}
const pass = (r, m, to) => { quad.material = m; r.setRenderTarget(to); r.render(quad, flat); };

/** Move the eye across the lens opening without moving what is in focus, and shift by part of a pixel. */
function lens(cam, dx, dy, dist, px, py, w, h) {
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), e = cam.projectionMatrix.elements;
  cam.position.addScaledVector(right, dx).addScaledVector(up, dy);
  e[8] -= (e[0] * dx) / dist - (2 * px) / w; e[9] -= (e[5] * dy) / dist - (2 * py) / h;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
}

/**
 * One frame. `expose(time, draw)` puts the scene as it is at that moment (0..1 through the open shutter) and calls draw(scene, camera, { focus, aperture }).
 * Returns the renderer's canvas.
 */
export function filmFrame(r, { width: w, height: h, samples = 32, seed = 0, bloom = 0.5, style = null, expose }) {
  const T = targets(w, h), old = { tone: r.toneMapping, auto: r.autoClear, sh: r.shadowMap.autoUpdate };
  r.setRenderTarget(T.sum); r.setClearColor('#000000', 1); r.clear(); r.autoClear = false;
  add.uniforms.w.value = 1 / samples;
  for (let i = 0; i < samples; i++) {
    const a = i * 2.39996 + seed * 1.7, rad = Math.sqrt((i + 0.5) / samples), time = ((i * 7) % samples + 0.5) / samples; // spread evenly over lens and shutter, not in step with each other
    expose(samples > 1 ? time : 0.5, (scene, cam, { focus = 4, aperture = 0, clear = '#000000' }) => {
      const soft = samples > 1 ? 1 : 0;
      lens(cam, Math.cos(a) * rad * aperture * soft, Math.sin(a) * rad * aperture * soft, focus, ((i * 0.618) % 1 - 0.5) * soft, ((i * 0.381) % 1 - 0.5) * soft, w, h);
      r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = i % 4 === 0;
      r.setRenderTarget(T.one); r.setClearColor(clear, 1); r.clear(); r.render(scene, cam);
    });
    add.uniforms.t.value = T.one.texture; pass(r, add, T.sum);
  }
  r.shadowMap.autoUpdate = old.sh;
  const B = (from, mid, to, cut) => { blur.uniforms.cut.value = cut; blur.uniforms.t.value = from.texture; blur.uniforms.d.value.set(1 / mid.width, 0); pass(r, blur, mid); blur.uniforms.cut.value = 0; blur.uniforms.t.value = mid.texture; blur.uniforms.d.value.set(0, 1 / to.height); pass(r, blur, to); };
  B(T.sum, T.a1, T.b1, 1.15); B(T.b1, T.a2, T.b2, 0);
  print.uniforms.t.value = T.sum.texture; print.uniforms.b1.value = T.b1.texture; print.uniforms.b2.value = T.b2.texture; print.uniforms.seed.value = (seed * 0.731) % 10; print.uniforms.bloom.value = bloom;
  r.toneMapping = THREE.NeutralToneMapping; r.setClearColor('#000000', 1); pass(r, print, null);
  if (style) { expose(0.5, (scene, cam) => readShapes(r, scene, cam, w, h)); r.toneMapping = THREE.NoToneMapping; restyle(r, style, w, h, seed); }
  r.toneMapping = old.tone; r.autoClear = old.auto;
  return r.domElement;
}
