// Draws a finished picture in a film style. It works from two things: the picture itself, and a "data" picture
// of the same moment that knows which way every surface faces, how far away it is and whether it is a person.
// So outlines follow the shapes in the set, and nothing has to be guessed from colours.
import * as THREE from 'three';

const kinds = new WeakMap(); // 0 the set, 1 a person, 2 the sky
const kindOf = (o) => { if (!kinds.has(o)) { let k = o.userData?.sky ? 2 : 0; for (let p = o; p && !k; p = p.parent) if (p.userData?.actorId) k = 1; kinds.set(o, k); } return kinds.get(o); };
const dataMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, toneMapped: false, uniforms: { kind: { value: 0 } },
  vertexShader: 'varying vec3 n; varying float z; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.0); z = -v.z; n = normalMatrix * normal; gl_PointSize = 1.0; gl_Position = projectionMatrix * v; }',
  fragmentShader: 'varying vec3 n; varying float z; uniform float kind; void main(){ float l = length(n); vec3 m = l > 0.0 ? n / l : vec3(0.0, 0.0, 1.0); if (!gl_FrontFacing) m = -m; if (kind > 1.5) gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0); else gl_FragColor = vec4(m.xy, 1.0 / max(z, 0.05), kind); }',
});
dataMat.onBeforeRender = (r, s, c, g, o) => { dataMat.uniforms.kind.value = kindOf(o); dataMat.uniformsNeedUpdate = true; };

const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = `precision highp float;
varying vec2 u; uniform sampler2D tC, tD; uniform vec2 px; uniform float S, seed, line, tex, grain, sat, con; uniform vec3 ink, paper, accent;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i=0;i<4;i++){ s += a*ns(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
vec3 C(vec2 p){ return textureLod(tC, clamp(p, px, 1.0 - px), 0.0).rgb; }
vec4 D(vec2 p){ return textureLod(tD, clamp(p, px, 1.0 - px), 0.0); }
float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 adj(vec3 c){ float l = lu(c); c = mix(vec3(l), c, sat); return clamp((c - 0.45) * con + 0.45, 0.0, 1.0); }
vec3 nr(vec4 d){ return vec3(d.xy, sqrt(max(0.0, 1.0 - dot(d.xy, d.xy)))); }
vec2 at(){ return u / px / S; } // the picture in units of 1/1080 of its height, so every size looks alike
/** How much of an outline runs through here: x any line, y the outline of a person. */
vec2 edge(vec2 p, float w){
  vec2 o = px * max(S * w * 0.5, 0.55); vec4 c = D(p); float z = 0.0, n = 0.0, f = 0.0, near = c.z;
  for (int i=0;i<4;i++){ vec2 d = i==0 ? vec2(1,0) : i==1 ? vec2(0,1) : i==2 ? vec2(0.7,0.7) : vec2(0.7,-0.7); vec4 a = D(p + d*o), b = D(p - d*o);
    near = max(near, max(a.z, b.z)); z = max(z, abs(a.z + b.z - 2.0*c.z) / max(max(a.z, b.z), 0.003)); n = max(n, 1.0 - dot(nr(a), nr(b))); f = max(f, max(abs(a.w - c.w), abs(b.w - c.w))); }
  float close = smoothstep(0.03, 0.12, near), who = smoothstep(0.25, 0.75, f);
  if (c.w > 0.5) { vec3 a = C(p + vec2(o.x, 0.0)) - C(p - vec2(o.x, 0.0)), b = C(p + vec2(0.0, o.y)) - C(p - vec2(0.0, o.y)); n = max(n, 0.75 * smoothstep(0.16, 0.42, sqrt(dot(a, a) + dot(b, b))) * smoothstep(0.1, 0.3, c.z)); } // eyes, brows and mouths are only colour
  return vec2(max(max(smoothstep(0.05, 0.16, z) * mix(0.55, 1.0, close), smoothstep(0.3, 0.75, n) * 0.8 * close), who), who);
}
/** The calmest of four neighbourhoods: takes out detail and keeps the shapes, as a brush does. */
vec3 brush(vec2 p, float r){
  vec3 best = vec3(0.0); float low = 1e9; vec2 k = px * max(S * r, 0.6) / 3.0;
  for (int q=0;q<4;q++){ vec2 s = vec2(q==0||q==2 ? 1.0 : -1.0, q<2 ? 1.0 : -1.0); vec3 m = vec3(0.0), v = vec3(0.0);
    for (int i=0;i<4;i++) for (int j=0;j<4;j++){ vec3 c = C(p + s * k * vec2(float(i), float(j))); m += c; v += c*c; }
    m /= 16.0; v = abs(v/16.0 - m*m); float e = v.r + v.g + v.b; if (e < low) { low = e; best = m; } }
  return best;
}
/** Smooths a surface and stops at its edges, so that flat colour has clean borders. */
vec3 calm(vec2 p, float r){
  vec3 c = C(p), s = c; float w = 1.0; for (int i=1;i<33;i++){ float a = float(i)*2.4; vec3 d = C(p + vec2(cos(a), sin(a))*sqrt(float(i)/33.0)*r*S*px); vec3 e = d - c; float k = exp(-dot(e, e)*42.0); s += d*k; w += k; }
  return s/w;
}
vec3 lift(vec3 c, float g){ float l = max(lu(c), 0.004); return c * (pow(l, g)/l); } // opens the shadows and keeps the hue
float corner(float k){ vec2 p = u - 0.5; return 1.0 - k * smoothstep(0.1, 0.55, dot(p, p) * 1.6); }
`;
const BODY = {
  film: `vec3 c = C(u), g = vec3(0.0); for (int i=0;i<18;i++){ float a = float(i)*2.4, r = sqrt(float(i)+0.5)*7.0; g += max(C(u + vec2(cos(a), sin(a))*r*S*px) - 0.72, 0.0); }
    c = adj(c); c += g/18.0 * vec3(1.5, 0.62, 0.3) * 1.5 * tex; float l = lu(c); c *= mix(vec3(0.93, 0.99, 1.07), vec3(1.05, 1.0, 0.92), smoothstep(0.05, 0.75, l)); c = c*0.94 + vec3(0.035, 0.028, 0.03); c *= corner(0.25);`,
  blockbuster: `vec3 c = C(u), g = vec3(0.0); for (int i=-14;i<=14;i++){ float x = float(i)*float(i)*sign(float(i))*1.6; g += max(C(u + vec2(x*S*px.x, 0.0)) - 0.8, 0.0) * (1.0 - abs(float(i))/15.0); }
    c = adj(c); float l = lu(c); c = mix(c, c * mix(vec3(0.62, 1.02, 1.22), vec3(1.2, 1.0, 0.76), smoothstep(0.12, 0.68, l)), 0.85); c += lu(g) * vec3(0.16, 0.3, 0.5) * 0.35 * tex; c *= corner(0.4);`,
  noir: `vec3 c = C(u); float l = dot(c, vec3(0.62, 0.34, 0.04)); l = pow(l, 0.8); l = clamp((l - 0.42)*con*1.2 + 0.42, 0.0, 1.0); l = mix(l, l*l*(3.0-2.0*l), 0.8); float g = 0.0; for (int i=0;i<16;i++){ float a = float(i)*2.4; g += max(lu(C(u + vec2(cos(a), sin(a))*(4.0+float(i)*2.2)*S*px)) - 0.72, 0.0); } l += g/16.0*1.3; l *= corner(0.55*tex);
    l += (h1(gl_FragCoord.xy + seed*17.3) - 0.5)*grain*(1.0 - 0.5*l); c = mix(ink, paper, clamp(l, 0.0, 1.0)); gl_FragColor = vec4(c, 1.0); return;`,
  super8: `vec2 w = (vec2(ns(vec2(seed*0.7, 1.0)), ns(vec2(seed*0.7, 9.0))) - 0.5) * 7.0*S*px*tex, p = u + w; vec3 c = vec3(0.0); for (int i=0;i<9;i++){ float a = float(i)*2.4; c += C(p + vec2(cos(a), sin(a))*sqrt(float(i))*0.9*S*px); } c = adj(c/9.0);
    c = c*vec3(0.86, 0.8, 0.7) + vec3(0.13, 0.085, 0.075); c *= 0.95 + 0.07*ns(vec2(seed*1.3, 4.0));
    float leak = smoothstep(0.42, 0.0, abs(u.x - 1.05 + 0.25*ns(vec2(seed*0.03, 2.0))) + 0.18*fb(vec2(u.y*2.0, seed*0.02))); c = 1.0 - (1.0-c)*(1.0 - vec3(1.0, 0.42, 0.12)*leak*0.8*min(tex, 1.5));
    vec2 q = at(); float d = 0.0; for (int i=0;i<7;i++){ float k = float(i) + floor(seed)*7.0; if (h1(vec2(k, 3.0)) < 0.45*tex) { vec2 o = vec2(h1(vec2(k, 1.0))*1.8, h1(vec2(k, 2.0)))*1080.0, e = q - o; e.x += 3.0*sin(e.y*0.3); d = max(d, smoothstep(1.7 + 2.5*h1(vec2(k, 5.0)), 0.6, length(e*vec2(1.0, 0.25 + h1(vec2(k, 6.0)))))); } } c = mix(c, vec3(0.93, 0.88, 0.8), d*0.75);
    vec2 b = abs(u - 0.5)/px/S - (0.5/px/S - 46.0); float r = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0); c *= corner(0.5)*smoothstep(39.0, 30.0, r);`,
  tape: `float row = floor(at().y/2.25), j = (h1(vec2(row, seed)) - 0.5); vec2 p = u; float sw = smoothstep(26.0, 0.0, at().y); p.x += (j*1.4 + sw*(18.0 + 40.0*ns(vec2(row*0.4, seed))))*S*px.x*tex; float band = smoothstep(0.03, 0.0, abs(u.y - fract(seed*0.013)))*tex; p.x += band*j*26.0*S*px.x;
    float l = 0.0; l += lu(C(p))*1.5 - 0.25*(lu(C(p + vec2(2.5*S*px.x, 0.0))) + lu(C(p - vec2(2.5*S*px.x, 0.0)))); vec3 k = vec3(0.0); for (int i=0;i<10;i++) k += C(p + vec2((float(i) - 2.0)*3.2*S*px.x, 1.5*S*px.y)); k /= 10.0; vec3 c = l + (k - lu(k))*1.15; c = adj(c); c *= 0.93 + 0.07*sin(at().y*2.79); c += (band*0.12 + sw*0.25*tex)*h1(vec2(floor(at().x/7.0), row + seed)); c = c*0.93 + 0.035;`,
  cel: `vec3 c = adj(lift(calm(u, 11.0), 0.74)); float l = max(lu(c), 0.02), n = mix(6.5, 3.5, clamp(tex*0.5, 0.0, 1.0)), v = l*n, f = fract(v), q = (floor(v) + smoothstep(0.46, 0.54, f) + 0.25)/n; c = clamp(c*(min(q, 1.05)/l), 0.0, 1.0);
    vec2 e = edge(u, 2.3*line); c = mix(c, mix(ink, c*0.25, 0.3), max(e.x*0.9, e.y)*step(0.01, line));`,
  comic: `vec3 c = adj(lift(calm(u, 12.0), 0.68)); float l = max(lu(c), 0.02), q = l > 0.66 ? 0.92 : l > 0.42 ? 0.64 : l > 0.2 ? 0.38 : 0.16; vec3 f1 = clamp(c*(q/l), 0.0, 1.0); vec2 g = mat2(0.707, 0.707, -0.707, 0.707)*at()/9.5; float d = length(fract(g) - 0.5), t = l > 0.66 ? smoothstep(1.0, 0.66, l)*0.36 : l > 0.42 ? smoothstep(0.66, 0.42, l)*0.5 : 0.0, k = smoothstep(t + 0.08, t - 0.08, d)*step(0.03, t)*min(tex, 1.0); c = mix(f1, f1*mix(vec3(0.55), f1, 0.4), k*0.8); c *= mix(vec3(1.0), paper, 0.85);
    vec2 e = edge(u, 2.4*line), e2 = edge(u, 4.4*line); c = mix(c, ink, max(e.x, e2.y)*step(0.01, line)); float sh = abs(fract((at().x + at().y)/11.0) - 0.5)*2.0; c = mix(c, ink, smoothstep(0.2, 0.05, l)*smoothstep(0.35, 0.5, sh)*0.75);`,
  pencil: `vec2 q = at(); float b = floor(seed/3.0); vec2 w = (vec2(fb(q*0.02 + b), fb(q*0.02 + 40.0 + b)) - 0.47)*7.0*S*px; vec3 base = calm(u + w, 12.0); vec4 d = D(u + w); float l = pow(lu(base), 0.68), pg = fb(q*0.6), gr = h1(floor(q*1.1)), sky = step(d.z, 0.012), dk = clamp(1.12 - l*1.3, 0.0, 1.0)*mix(1.0, 0.62, sky); vec2 o = q + b*37.0; float turn = 0.75 + floor(d.x*2.5 + 0.5)*0.32 + floor(d.y*2.0 + 0.5)*0.4;
    float e = max(edge(u + w, 1.8*line).x, 0.7*edge(u - w*0.7, 1.3*line).x)*step(0.01, line); e = max(e, 0.95*edge(u + w*0.5, 3.0*line).y*step(0.01, line)); e *= 0.55 + 0.75*pg;
    float s1 = abs(fract((dot(o, vec2(cos(turn), sin(turn))) + 4.0*ns(o*0.03))/6.2) - 0.5)*2.0, s2 = abs(fract((dot(o, vec2(cos(turn + 0.9), sin(turn + 0.9))) + 4.0*ns(o*0.03 + 7.0))/5.6) - 0.5)*2.0, br = 0.45 + 0.8*ns(o*0.05);
    float t = smoothstep(1.0 - dk*0.8, 1.35 - dk*0.8, s1)*smoothstep(0.1, 0.35, dk)*0.55*br; t = max(t, smoothstep(1.15 - dk*0.8, 1.5 - dk*0.8, s2)*smoothstep(0.45, 0.7, dk)*0.75*br); t = (t + smoothstep(0.2, 1.0, dk)*0.3*(0.5 + pg))*min(tex, 1.5)*(0.72 + 0.4*gr);
    vec3 c = paper*(0.965 + 0.07*pg), wash = adj(lift(base, 0.55)); c = mix(c, c*wash, clamp(sat, 0.0, 1.0)*0.75); c = mix(c, ink, clamp(t, 0.0, 0.88)); c = mix(c, ink, clamp(e, 0.0, 0.93));`,
  watercolour: `vec2 q = at(); vec2 w = (vec2(fb(q*0.012), fb(q*0.012 + 30.0)) - 0.47)*18.0*S*px*tex; vec3 c = adj(lift(brush(u + w, 13.0), 0.62)), k = adj(lift(calm(u + w, 30.0), 0.62)); float pool = fb(q*0.006 + 3.0), pg = fb(q*0.42), rim = length(C(u + w + vec2(4.0*S*px.x, 0.0)) - C(u + w - vec2(4.0*S*px.x, 0.0))) + length(C(u + w + vec2(0.0, 4.0*S*px.y)) - C(u + w - vec2(0.0, 4.0*S*px.y)));
    c = mix(c, k, 0.4); c = mix(vec3(1.0), c, clamp(0.8 + 0.75*(pool - 0.47)*tex, 0.3, 1.0)); c *= 1.0 - 0.25*smoothstep(0.1, 0.5, rim)*min(tex, 1.5); c *= 0.94 + 0.12*pg; c *= paper;
    float e = edge(u + w, 1.3*max(line, 0.3)).x*min(line, 1.4)*0.95*(0.3 + 1.0*pg); c = mix(c, ink, clamp(e, 0.0, 0.8));
    float m = min(min(u.x/px.x, (1.0-u.x)/px.x), min(u.y/px.y, (1.0-u.y)/px.y))/S; c = mix(paper*(0.97 + 0.05*pg), c, smoothstep(16.0, 30.0, m + (fb(q*0.03) - 0.5)*26.0));`,
  engraving: `vec2 q = at(); vec4 d = D(u); float l = clamp((pow(lu(calm(u, 9.0)), 0.7) - 0.5)*con + 0.56, 0.0, 1.0), pitch = 7.6/mix(0.7, 1.4, clamp(tex*0.5, 0.0, 1.0)), on = smoothstep(0.02, 0.1, d.z); vec3 k = nr(d); float bow = on*d.w*(d.x*d.x*13.0 + d.y*9.0) + on*(1.0 - d.w)*d.x*5.0; float a = abs(fract((q.y + bow + 1.2*sin(q.x*0.006))/pitch) - 0.5)*2.0, b = abs(fract((q.x*0.72 + q.y*0.7 + bow)/pitch) - 0.5)*2.0, dk = 1.0 - l, aa = 1.1/(pitch*S) + 0.12;
    float g = smoothstep(1.0 - dk*0.92 - aa, 1.0 - dk*0.92 + aa, a)*smoothstep(0.02, 0.1, dk); g = max(g, smoothstep(0.5, 0.8, dk)*smoothstep(1.2 - dk*0.9 - aa, 1.2 - dk*0.9 + aa, b)); vec2 e = edge(u, 1.7*line); g = max(g, max(e.x*0.9, e.y)*step(0.01, line)); float pg = fb(q*0.3); vec3 c = mix(paper*(0.95 + 0.09*pg), ink, clamp(g*(0.85 + 0.3*pg), 0.0, 1.0));`,
  screenprint: `vec2 q = at(), off = vec2(3.2, -2.2)*S*px*tex; float l = clamp((pow(lu(calm(u, 9.0)), 0.78) - 0.45)*con + 0.48, 0.0, 1.0); l += 0.12*step(0.5, D(u).w); vec3 cb = calm(u + off, 9.0); float lb = clamp((lu(cb) - 0.42)*con + 0.42, 0.0, 1.0); vec4 d = D(u + off); float warm = smoothstep(0.03, 0.22, cb.r - cb.b), who = step(0.5, d.w);
    vec2 g = mat2(0.866, 0.5, -0.5, 0.866)*q/7.5; float dt = length(fract(g) - 0.5)*1.4; float bright = max(warm*0.95, who*0.8)*smoothstep(0.97, 0.7, lb); float A = smoothstep(dt - 0.08, dt + 0.08, bright*1.05); vec2 g2 = mat2(0.707, 0.707, -0.707, 0.707)*q/7.0; float dk = smoothstep(0.62, 0.16, l), K = max(smoothstep(0.0, 0.14, dk*1.12 - length(fract(g2) - 0.5)*1.4), 0.0); vec2 e = edge(u, 3.4); K = mix(K, 0.0, e.y*smoothstep(0.55, 0.3, l)); K = max(K, e.x*(1.0 - e.y)*step(0.5, D(u).w)*0.9);
    float pg = fb(q*0.35); vec3 c = paper*(0.97 + 0.05*pg); c = mix(c, c*accent*1.05, A*(0.9 + 0.14*pg)); c = mix(c, mix(ink, c*ink, 0.35), K*(0.92 + 0.12*pg));`,
  blueprint: `vec2 q = at(); float pg = fb(q*0.02), l = lu(brush(u, 6.0)); vec3 c = paper*(0.86 + 0.28*pg); vec2 g1 = abs(fract(q/36.0) - 0.5), g2 = abs(fract(q/180.0) - 0.5); c += ink*(0.05*smoothstep(0.47, 0.5, max(g1.x, g1.y)) + 0.09*smoothstep(0.492, 0.5, max(g2.x, g2.y)))*tex;
    float sh = abs(fract((q.x + q.y)/9.0) - 0.5)*2.0; c = mix(c, ink, smoothstep(0.42, 0.1, l)*smoothstep(0.72, 0.95, sh)*0.4*step(0.001, D(u).z)); c = mix(c, ink, 0.1*smoothstep(0.3, 0.9, l)*step(0.001, D(u).z)); vec4 d = D(u); vec2 e = edge(u, 1.9*max(line, 0.2)); float who = max(step(0.5, d.w), e.y); c = mix(c, mix(ink, accent, who), clamp(e.x*(0.75 + 0.4*fb(q*0.4)), 0.0, 1.0));`,
  neon: `vec3 b = adj(C(u)); vec3 c = paper + b*b*0.13; vec2 e = edge(u, 2.0*max(line, 0.2)); vec4 d = D(u); float who = max(step(0.5, d.w), e.y); vec3 g = vec3(0.0); for (int i=0;i<28;i++){ float a = float(i)*2.4, r = pow(float(i) + 1.0, 0.95)*1.55; vec2 p = u + vec2(cos(a), sin(a))*r*S*px; vec2 k = edge(p, 2.4); float w = max(step(0.5, D(p).w), k.y); g += mix(ink, accent, w)*k.x*exp(-r*0.055); }
    c += g/28.0*3.4*tex; c = mix(c, mix(mix(ink, accent, who), vec3(1.0), 0.55), e.x); c += max(lu(b) - 0.82, 0.0)*vec3(1.6, 1.3, 1.0);`,
  pixel: `float n = floor(1080.0/mix(3.6, 9.0, clamp(tex*0.5, 0.0, 1.0))), cell = 1.0/n; vec2 asp = vec2(px.y/px.x, 1.0), id = floor(u*asp/cell), p = (id + 0.5)*cell/asp; vec2 k = vec2(cell)/asp; vec3 c = vec3(0.0); for (int i=0;i<9;i++) c += C(p + (vec2(mod(float(i), 3.0), floor(float(i)/3.0)) - 1.0)*k*0.33); c = adj(c/9.0);
    vec2 m = mod(id, 4.0), hf = floor(m*0.5), lo = mod(m, 2.0); float by = fract(lo.x*0.5 + lo.y*lo.y*0.75) + 0.25*fract(hf.x*0.5 + hf.y*hf.y*0.75); c = lift(c, 0.8); c = floor(c*7.0 + (by - 0.47)*0.55 + 0.5)/7.0;
    vec4 d = D(p); float z = 0.0, w = 0.0; for (int i=0;i<4;i++){ vec4 a = D(p + (i==0 ? vec2(k.x, 0) : i==1 ? vec2(-k.x, 0) : i==2 ? vec2(0, k.y) : vec2(0, -k.y))); z = max(z, (a.z - d.z)/max(a.z, 0.003)); w = max(w, a.w*(1.0 - d.w)); } c = mix(c, ink, max(w, step(0.3, z)*0.6)*min(line, 1.0));`,
};
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), made = new Map(), kept = new WeakMap(); // a renderer keeps its own pictures
function material(base) {
  if (!made.has(base)) {
    const v3 = () => ({ value: new THREE.Vector3() }), n = () => ({ value: 0 });
    made.set(base, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `${HEAD}void main(){ ${BODY[base]}\n c += (h1(gl_FragCoord.xy + seed*17.3) - 0.5)*grain; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tC: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, S: n(), seed: n(), line: n(), tex: n(), grain: n(), sat: n(), con: n(), ink: v3(), paper: v3(), accent: v3() } }));
  }
  return made.get(base);
}
const rgb = (v, hex) => { const n = parseInt(hex.slice(1), 16); v.set((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); }; // as written: the picture is already in screen colours
function pictures(r, w, h) {
  let k = kept.get(r);
  if (k?.w === w && k.h === h) return k;
  if (k) { k.pic.dispose(); k.data.dispose(); }
  const pic = new THREE.FramebufferTexture(w, h); pic.minFilter = pic.magFilter = THREE.LinearFilter; pic.generateMipmaps = false;
  k = { w, h, pic, data: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 0 }) };
  kept.set(r, k); return k;
}
/** Take down the shapes of the scene as `cam` sees it now, for the next restyle on this renderer. */
export function readShapes(r, scene, cam, w, h) {
  const k = pictures(r, w, h), was = { over: scene.overrideMaterial, bg: scene.background, auto: r.autoClear, sh: r.shadowMap.autoUpdate, to: r.getRenderTarget(), col: r.getClearColor(new THREE.Color()), a: r.getClearAlpha() }, off = [];
  scene.traverse((o) => { if ((o.isLine || o.isSprite || o.isPoints) && o.visible) { o.visible = false; off.push(o); } });
  scene.overrideMaterial = dataMat; scene.background = null; r.shadowMap.autoUpdate = false; r.autoClear = false;
  r.setRenderTarget(k.data); r.setClearColor('#000000', 0); r.clear(); r.render(scene, cam);
  scene.overrideMaterial = was.over; scene.background = was.bg; r.shadowMap.autoUpdate = was.sh; r.autoClear = was.auto; r.setClearColor(was.col, was.a); r.setRenderTarget(was.to);
  for (const o of off) o.visible = true;
}
/** Redraw what is on the renderer's canvas in the style. readShapes must have been called for the same moment. */
export function restyle(r, style, w, h, seed = 0) {
  const k = pictures(r, w, h), m = material(style.base), U = m.uniforms;
  r.setRenderTarget(null); r.copyFramebufferToTexture(k.pic);
  U.tC.value = k.pic; U.tD.value = k.data.texture; U.px.value.set(1 / w, 1 / h); U.S.value = h / 1080; U.seed.value = seed % 997;
  for (const n of ['line', 'tex', 'grain', 'sat', 'con']) U[n].value = style[n];
  for (const n of ['ink', 'paper', 'accent']) rgb(U[n].value, style[n]);
  const auto = r.autoClear; r.autoClear = false; quad.material = m; r.render(quad, eye); r.autoClear = auto;
}
