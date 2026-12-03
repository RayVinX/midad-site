// World furniture: rail, grid, guide lines, signal gates, paper slips,
// ASCII glyph particles, speed streaks, bokeh orbs and the ink bead.
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Line,
  LineSegments,
  Points,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { Lines, TAU, arc, lin, lineMat, mix3, rng, rrect } from './lines.js';

export const SPAN = 70;
export const railX = (r) => 1.8 * Math.sin(r * 2.1 + 0.4);
export const railY = (r) => 1.75 + 0.3 * Math.sin(r * 3.3);
export const railAtZ = (z) => ({ x: railX(-z / SPAN), y: railY(-z / SPAN) });
export const R0 = -1.6;
export const R1 = 7.6;

export function makeCurve() {
  const pts = [];
  for (let r = R0; r <= R1 + 1e-6; r += 0.1) pts.push(new Vector3(railX(r), railY(r), -r * SPAN));
  const curve = new CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const v = new Vector3();
  return {
    curve,
    at(r, out = v) {
      const u = Math.min(1, Math.max(0, (r - R0) / (R1 - R0)));
      return curve.getPoint(u, out);
    },
  };
}

export const ACCENTS = ['#F0C27A', '#C3A6F2', '#7CCFD6', '#A8D890', '#F08A7A', '#E8D27A', '#A9B8F0'];
const ACC_LIN = ACCENTS.map((h) => lin(h));
export function accentAt(f) {
  const x = Math.min(6, Math.max(0, f));
  const i = Math.min(5, Math.floor(x));
  const t = x - i;
  const s = t * t * (3 - 2 * t);
  return mix3(ACC_LIN[i], ACC_LIN[i + 1], s);
}
const INK = lin('#EFE8DA');

// ------------------------------------------------------------ glyph atlas
const GLYPHS = ['.', ':', '-', '=', '+', '*', '#', '%', '@', '>', '_', '/', '0', '1', '~', '<'];

export function glyphAtlas() {
  const S = 512;
  const cell = S / 4;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `500 ${Math.round(cell * 0.7)}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
  g.shadowColor = 'rgba(255,255,255,0.8)';
  g.shadowBlur = 6;
  GLYPHS.forEach((ch, i) => {
    const x = (i % 4) * cell + cell / 2;
    const y = Math.floor(i / 4) * cell + cell / 2;
    g.fillText(ch, x, y);
  });
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const GLYPH_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
varying float vG;
varying float vA;
varying vec3 vC;
void main() {
  vec2 cell = vec2(mod(vG, 4.0), floor(vG / 4.0));
  vec2 uv = vec2((cell.x + gl_PointCoord.x) / 4.0, 1.0 - (cell.y + gl_PointCoord.y) / 4.0);
  float a = texture2D(uAtlas, uv).r * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}`;

function glyphMat(vert, uniforms) {
  return new ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: GLYPH_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
}

// Drifting glyph dust that wraps around the camera.
export function glyphField(atlas, count, mobile) {
  const r = rng(3);
  const pos = new Float32Array(count * 3);
  const glyph = new Float32Array(count);
  const seed = new Float32Array(count);
  const size = new Float32Array(count);
  const tint = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = r() < 0.18 ? (r() - 0.5) * 6 : side * (2.5 + Math.pow(r(), 0.8) * 34);
    pos[i * 3] = x;
    pos[i * 3 + 1] = 0.1 + Math.pow(r(), 1.6) * 16;
    pos[i * 3 + 2] = -r() * 160;
    glyph[i] = Math.floor(r() * 16);
    seed[i] = r();
    size[i] = (0.08 + r() * r() * 0.3) * (mobile ? 1.15 : 1);
    tint[i] = r() < 0.25 ? 1 : 0;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aGlyph', new Float32BufferAttribute(glyph, 1));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  g.setAttribute('aSize', new Float32BufferAttribute(size, 1));
  g.setAttribute('aTint', new Float32BufferAttribute(tint, 1));
  const uniforms = {
    uAtlas: { value: atlas },
    uTime: { value: 0 },
    uCamZ: { value: 0 },
    uLen: { value: 160 },
    uScale: { value: 800 },
    uRate: { value: 1 },
    uOpacity: { value: 0.6 },
    uInk: { value: new Color(...INK) },
    uAccent: { value: new Color(1, 0.8, 0.5) },
  };
  const vert = /* glsl */ `
  attribute float aGlyph;
  attribute float aSeed;
  attribute float aSize;
  attribute float aTint;
  uniform float uTime;
  uniform float uCamZ;
  uniform float uLen;
  uniform float uScale;
  uniform float uRate;
  uniform float uOpacity;
  uniform vec3 uInk;
  uniform vec3 uAccent;
  varying float vG;
  varying float vA;
  varying vec3 vC;
  void main() {
    vec3 p = position;
    float head = uCamZ + 12.0;
    p.z = head - mod(head - p.z, uLen);
    p.x += sin(uTime * 0.21 + aSeed * 30.0) * 0.7;
    p.y += sin(uTime * 0.37 + aSeed * 17.0) * 0.4;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = -mv.z;
    gl_PointSize = aSize * uScale / max(d, 0.5);
    vA = uOpacity * smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(uLen * 0.45, uLen * 0.9, d)) * (0.45 + 0.55 * aTint);
    float rate = (0.25 + aSeed * 1.2) * uRate;
    vG = mod(floor(aGlyph + uTime * rate), 16.0);
    vC = mix(uInk, uAccent, aTint);
  }`;
  const pts = new Points(g, glyphMat(vert, uniforms));
  pts.frustumCulled = false;
  return pts;
}

// Glyphs orbiting the current landmark.
export function glyphSwirl(atlas, count) {
  const r = rng(9);
  const pos = new Float32Array(count * 3);
  const glyph = new Float32Array(count);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = 3.5 + r() * 6.5;
    pos[i * 3 + 1] = r() * TAU;
    pos[i * 3 + 2] = (r() - 0.35) * 8;
    glyph[i] = Math.floor(r() * 16);
    seed[i] = r();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aGlyph', new Float32BufferAttribute(glyph, 1));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const uniforms = {
    uAtlas: { value: atlas },
    uTime: { value: 0 },
    uScale: { value: 800 },
    uCenter: { value: new Vector3() },
    uSpread: { value: 1 },
    uOpacity: { value: 0 },
    uColor: { value: new Color(1, 0.8, 0.5) },
  };
  const vert = /* glsl */ `
  attribute float aGlyph;
  attribute float aSeed;
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uCenter;
  uniform float uSpread;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vG;
  varying float vA;
  varying vec3 vC;
  void main() {
    float dir = aSeed > 0.5 ? 1.0 : -1.0;
    float ang = position.y + uTime * (0.12 + aSeed * 0.35) * dir;
    float rad = position.x * uSpread;
    vec3 p = uCenter + vec3(cos(ang) * rad, position.z + sin(uTime * 0.5 + aSeed * 20.0) * 0.6, sin(ang) * rad);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = -mv.z;
    gl_PointSize = (0.16 + aSeed * 0.2) * uScale / max(d, 0.5);
    vA = uOpacity * smoothstep(1.0, 4.0, d) * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 40.0));
    vG = mod(floor(aGlyph + uTime * (0.5 + aSeed * 2.0)), 16.0);
    vC = mix(uColor, vec3(1.0), aSeed * 0.4);
  }`;
  const pts = new Points(g, glyphMat(vert, uniforms));
  pts.frustumCulled = false;
  return pts;
}

// Glyph packets streaming through the four tunnels.
export function glyphPackets(atlas, zMouth, len, gap, tints) {
  const per = 46;
  const count = per * 4;
  const r = rng(21);
  const pos = new Float32Array(count * 3);
  const glyph = new Float32Array(count);
  const seed = new Float32Array(count);
  const col = new Float32Array(count * 3);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < per; i++) {
      const k = j * per + i;
      pos[k * 3] = j;
      // packets travel in small bursts
      pos[k * 3 + 1] = Math.floor(i / 6) / (per / 6) + (i % 6) * 0.006 + r() * 0.01;
      pos[k * 3 + 2] = r() * TAU;
      glyph[k] = Math.floor(r() * 16);
      seed[k] = r();
      col.set(tints[j], k * 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aGlyph', new Float32BufferAttribute(glyph, 1));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  g.setAttribute('aCol', new Float32BufferAttribute(col, 3));
  const uniforms = {
    uAtlas: { value: atlas },
    uTime: { value: 0 },
    uScale: { value: 800 },
    uOpacity: { value: 0 },
    uZ0: { value: zMouth },
    uLen: { value: len },
    uGap: { value: gap },
    uSpeed: { value: [0.11, 0.15, 0.08, 0.022] },
  };
  const vert = /* glsl */ `
  attribute float aGlyph;
  attribute float aSeed;
  attribute vec3 aCol;
  uniform float uTime;
  uniform float uScale;
  uniform float uOpacity;
  uniform float uZ0;
  uniform float uLen;
  uniform float uGap;
  uniform vec4 uSpeed;
  varying float vG;
  varying float vA;
  varying vec3 vC;
  void main() {
    float j = position.x;
    float sp = dot(uSpeed, vec4(equal(vec4(j), vec4(0.0, 1.0, 2.0, 3.0))));
    float f = fract(position.y + uTime * sp);
    float z = uZ0 - f * uLen;
    float r = -z / 70.0;
    float cx = 1.8 * sin(r * 2.1 + 0.4) + j * uGap;
    float cy = 1.75 + 0.3 * sin(r * 3.3);
    float rr = 0.25 + aSeed * 0.55;
    vec3 p = vec3(cx + cos(position.z) * rr, cy + sin(position.z) * rr, z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = -mv.z;
    gl_PointSize = (0.22 + aSeed * 0.12) * uScale / max(d, 0.5);
    vA = uOpacity * smoothstep(0.5, 2.5, d) * smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.9, 1.0, f));
    vG = mod(floor(aGlyph + uTime * 3.0 * (0.5 + aSeed)), 16.0);
    vC = aCol * 1.3;
  }`;
  const pts = new Points(g, glyphMat(vert, uniforms));
  pts.frustumCulled = false;
  return pts;
}

// Speed streaks that stretch with scroll velocity.
export function streaks(count) {
  const r = rng(5);
  const pos = new Float32Array(count * 6);
  const end = new Float32Array(count * 2);
  const seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (1.5 + Math.pow(r(), 0.7) * 22);
    const y = 0.2 + Math.pow(r(), 1.3) * 12;
    const z = -r() * 120;
    pos.set([x, y, z, x, y, z], i * 6);
    end[i * 2 + 1] = 1;
    const s = r();
    seed[i * 2] = s;
    seed[i * 2 + 1] = s;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new Float32BufferAttribute(end, 1));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const mat = new ShaderMaterial({
    uniforms: {
      uCamZ: { value: 0 },
      uLen: { value: 120 },
      uStretch: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new Color(1, 0.8, 0.5) },
    },
    vertexShader: /* glsl */ `
    attribute float aEnd;
    attribute float aSeed;
    uniform float uCamZ;
    uniform float uLen;
    uniform float uStretch;
    uniform float uOpacity;
    varying float vA;
    void main() {
      vec3 p = position;
      float head = uCamZ + 6.0;
      p.z = head - mod(head - p.z, uLen);
      p.z += aEnd * uStretch * (0.4 + aSeed);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float d = -mv.z;
      vA = uOpacity * (1.0 - aEnd) * smoothstep(0.5, 6.0, d) * (1.0 - smoothstep(60.0, 110.0, d));
    }`,
    fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vA;
    void main() {
      gl_FragColor = vec4(uColor, vA);
      #include <colorspace_fragment>
    }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const m = new LineSegments(g, mat);
  m.frustumCulled = false;
  return m;
}

// ------------------------------------------------------------ static world
export function worldLines(rail, landmarkZs, parts = ['grid', 'guides', 'rail', 'gates', 'slips']) {
  const out = {};
  const want = (n) => parts.includes(n);
  // ground grid, recentred on the camera each frame
  if (want('grid')) {
  const G = new Lines(mix3(INK, [0.3, 0.27, 0.22], 0.5));
  for (let x = -45; x <= 45; x += 3) G.seg(x, 0, 30, x, 0, -90);
  for (let z = 30; z >= -90; z -= 3) G.seg(-45, 0, z, 45, 0, z);
  out.grid = G.mesh(lineMat({ opacity: 0.26, near: 6, far: 48, shimmer: 0 }));
  }

  // long converging guides, recentred too
  if (want('guides')) {
  const U = new Lines(INK);
  const r = rng(13);
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    const over = i % 3 === 0;
    const x = side * (over ? 3 + r() * 24 : 6 + r() * 40);
    const y = over ? 9 + r() * 10 : r() < 0.5 ? 0.02 : 0.5 + r() * 3;
    U.color(r() < 0.3 ? mix3(INK, [1, 0.75, 0.45], 0.6) : INK);
    U.seg(x, y, 60, x * (over ? 1 : 1), y, -320);
  }
  // overhead long arcs (like a ribbed sky)
  for (let k = 0; k < 6; k++) {
    const R = 22 + k * 5;
    U.color(mix3(INK, [0.4, 0.36, 0.3], 0.6));
    const pts = arc(R, 30, 0.18, Math.PI - 0.18).map(([x, y]) => [x, y - R * 0.35, -60 - k * 30]);
    U.poly(pts);
  }
  out.guides = U.mesh(lineMat({ opacity: 0.26, near: 20, far: 230, shimmer: 0.3 }));
  }

  // ink rail with ruler ticks, coloured through the stop accents
  if (want('rail')) {
  const RL = new Lines(INK);
  const pts = [];
  for (let rr = R0; rr <= R1; rr += 0.01) {
    const z = -rr * SPAN;
    const c = rail(z);
    pts.push([c.x, 0.04, z, rr]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    RL.color(accentAt(a[3] - 0.2));
    RL.seg(a[0], a[1], a[2], b[0], b[1], b[2], 0);
    RL.seg(a[0] - 0.9, a[1], a[2], b[0] - 0.9, b[1], b[2], 0);
    RL.seg(a[0] + 0.9, a[1], a[2], b[0] + 0.9, b[1], b[2], 0);
    if (i % 3 === 0) {
      const w = i % 15 === 0 ? 1.6 : 0.9;
      RL.seg(a[0] - w, a[1], a[2], a[0] + w, a[1], a[2], 0);
    }
  }
  out.rail = RL.mesh(lineMat({ opacity: 0.5, near: 25, far: 160, shimmer: 0.25 }));
  }

  // signal gates over the rail between stops
  if (want('gates')) {
  const S = new Lines(INK);
  for (let rr = -1.375; rr < 7.2; rr += 0.25) {
    const f = rr - Math.floor(rr);
    if (f > 0.02 && f < 0.42) continue;
    if (rr > 2.05 && rr < 2.98) continue;
    if (rr > 6.0) continue;
    const z = -rr * SPAN;
    const c = rail(z);
    const col = accentAt(Math.ceil(rr - 0.2));
    S.color(col);
    for (const R of [7.2, 8.3, 9.4]) S.xy(arc(R, 40, 0.05, Math.PI - 0.05, c.x, 0), z);
    S.color(mix3(col, INK, 0.5));
    for (let i = 0; i <= 28; i++) {
      const a = 0.05 + ((Math.PI - 0.1) * i) / 28;
      const l = i % 7 === 0 ? 0.9 : 0.4;
      S.seg(c.x + Math.cos(a) * 9.4, Math.sin(a) * 9.4, z, c.x + Math.cos(a) * (9.4 + l), Math.sin(a) * (9.4 + l), z);
    }
    for (const sx of [-1, 1]) {
      S.seg(c.x + sx * 7.2, 0, z, c.x + sx * 7.2, 0, z - 1.2);
      S.xy(rrect(1.4, 0.5, 0.05, 1, c.x + sx * 8.3, 1.3), z);
    }
  }
  out.gates = S.mesh(lineMat({ opacity: 0.7, near: 18, far: 150, shimmer: 0.35 }));
  }

  // floating paper slips with lines of text
  if (want('slips')) {
  const P = new Lines(INK);
  const r2 = rng(17);
  let made = 0;
  for (let i = 0; made < 340 && i < 2000; i++) {
    const rr = R0 + 0.4 + r2() * (6.8 - R0);
    const z = -rr * SPAN;
    const c = rail(z);
    const side = r2() < 0.5 ? -1 : 1;
    const x = c.x + side * (6 + r2() * 30);
    const y = 0.6 + r2() * 14;
    if (landmarkZs.some((lz) => Math.abs(z - lz.z) < 14 && Math.sign(x - c.x) === lz.side && Math.abs(x - c.x) < 18)) continue;
    const key = r2();
    const w = 0.7 + r2() * 0.9;
    const h = w * (0.55 + r2() * 0.8);
    const a = r2() * TAU;
    const tilt = (r2() - 0.5) * 0.8;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const pl = (px, py) => [x + px * ca, y + py + px * sa * tilt, z + px * sa];
    const rect = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
      [-w / 2, -h / 2],
    ];
    P.color(r2() < 0.25 ? accentAt(Math.round(rr)) : INK);
    P.poly(rect.map(([px, py]) => pl(px, py)), key);
    const lines = 2 + Math.floor(r2() * 3);
    for (let l = 0; l < lines; l++) {
      const py = h / 2 - (h / (lines + 1)) * (l + 1);
      const len = (w - 0.2) * (l === lines - 1 ? 0.5 : 0.9);
      const A = pl(-w / 2 + 0.1, py);
      const B = pl(-w / 2 + 0.1 + len, py);
      P.seg(A[0], A[1], A[2], B[0], B[1], B[2], key);
    }
    made++;
  }
  out.slips = P.mesh(lineMat({ opacity: 0.3, near: 16, far: 110, float: 0.35, shimmer: 0.2 }));
  }
  return out;
}

// ------------------------------------------------------------ bokeh
function discTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.12, 'rgba(255,255,255,0.45)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grd.addColorStop(0.86, 'rgba(255,255,255,0.22)');
  grd.addColorStop(0.95, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  return new CanvasTexture(c);
}

export function glowTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.15, 'rgba(255,255,255,0.7)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.15)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  return new CanvasTexture(c);
}

export function bokeh(rail, count) {
  const tex = discTexture();
  const group = new Group();
  const r = rng(29);
  const items = [];
  for (let i = 0; i < count; i++) {
    const rr = R0 + 0.3 + r() * (6.9 - R0);
    const z = -rr * SPAN;
    const c = rail(z);
    const side = r() < 0.5 ? -1 : 1;
    const col = r() < 0.6 ? accentAt(Math.round(rr)) : [1, 0.92, 0.78];
    const mat = new SpriteMaterial({
      map: tex,
      color: new Color(...col),
      transparent: true,
      opacity: 0.06 + r() * 0.16,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const s = new Sprite(mat);
    const size = 0.5 + Math.pow(r(), 2) * 3.2;
    s.scale.setScalar(size);
    s.position.set(c.x + side * (2 + r() * 20), 0.8 + r() * 10, z);
    group.add(s);
    items.push({ s, y: s.position.y, ph: r() * TAU, sp: 0.3 + r() * 0.6, o: mat.opacity });
  }
  return {
    group,
    update(time, cam) {
      for (const it of items) {
        it.s.position.y = it.y + Math.sin(time * it.sp + it.ph) * 0.35;
        const d = it.s.position.distanceTo(cam);
        const f = Math.min(1, Math.max(0, (d - 5) / 10)) * (1 - Math.min(1, Math.max(0, (d - 70) / 40)));
        it.s.material.opacity = it.o * f * (0.75 + 0.25 * Math.sin(time * it.sp * 1.7 + it.ph));
      }
    },
  };
}

// ------------------------------------------------------------ ink bead
export function bead() {
  const group = new Group();
  const glow = glowTexture();
  const core = new Sprite(new SpriteMaterial({ map: glow, color: new Color(1, 0.97, 0.9), blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
  core.scale.setScalar(0.12);
  const halo = new Sprite(new SpriteMaterial({ map: glow, color: new Color(1, 0.8, 0.5), blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0.35 }));
  halo.scale.setScalar(0.75);
  const W = new Lines([1, 0.95, 0.85]);
  W.geo(new IcosahedronGeometry(0.13, 1));
  const wire = W.mesh(lineMat({ reveal: 1.02, near: 60, far: 200, shimmer: 0 }));
  group.add(halo, core, wire);
  // trail
  const N = 44;
  const tpos = new Float32Array(N * 3);
  const tcol = new Float32Array(N * 3);
  const tord = new Float32Array(N);
  const tg = new BufferGeometry();
  tg.setAttribute('position', new Float32BufferAttribute(tpos, 3));
  tg.setAttribute('aCol', new Float32BufferAttribute(tcol, 3));
  tg.setAttribute('aOrd', new Float32BufferAttribute(tord, 1));
  const trail = new Line(tg, lineMat({ reveal: 1.02, near: 60, far: 200, shimmer: 0 }));
  trail.frustumCulled = false;
  return { group, core, halo, wire, trail, N };
}
