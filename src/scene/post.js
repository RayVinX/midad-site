// ASCII post-process: the scene is rendered to a target, then every screen cell is drawn
// as one glyph from a runtime atlas. Also holds the dissolve and the ink-blot colour wipe.
import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';

export const RAMP = ' .:-=+*#%@';
const EXTRA = '01/\\|<>[]{}$&?!;~^_';
export const GLYPHS = RAMP + EXTRA;
const GW = 28;
const GH = 48;

export function makeAtlas(family) {
  const canvas = document.createElement('canvas');
  canvas.width = GW * GLYPHS.length;
  canvas.height = GH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = `500 40px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  [...GLYPHS].forEach((ch, i) => {
    if (ch !== ' ') ctx.fillText(ch, i * GW + GW / 2, GH * 0.78);
  });
  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tGlyph;
uniform vec2 uRes;
uniform vec2 uCell;
uniform float uLod;
uniform float uTime;
uniform float uDissolve;
uniform float uFade;
uniform float uGlyphs;
uniform float uPortrait;
uniform vec3 uPaperA;
uniform vec3 uInkA;
uniform vec3 uPaperB;
uniform vec3 uInkB;
uniform float uWipe;
uniform vec2 uWipeC;
uniform float uMaxR;
uniform float uOutDark;
uniform float uInDark;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 px = vUv * uRes;
  vec2 id = floor(px / uCell);
  vec2 cuv = fract(px / uCell);
  vec2 center = (id + 0.5) * uCell / uRes;
  float tick = floor(uTime * 8.0);

  vec2 jitter = vec2(hash(id + 3.1 + tick), hash(id + 7.7 + tick)) - 0.5;
  vec2 samplePos = center + jitter * uDissolve * uDissolve * 0.1;
  float lum = textureLod(tScene, samplePos, uLod).r;
  lum = clamp(pow(clamp(lum * 1.7, 0.0, 1.0), 0.8), 0.0, 1.0);

  // keep the text side calm: the scene is fainter where HTML words sit
  float safe = mix(
    smoothstep(0.36, 0.56, vUv.x),
    smoothstep(0.30, 0.46, vUv.y),
    uPortrait);
  float calm = mix(0.2, 1.0, safe);
  lum *= uFade;

  float gi = floor(lum * 9.999);
  gi = lum < 0.05 ? 0.0 : max(gi, 1.0);
  float scrambled = step(hash(id + tick * 0.37), uDissolve * 1.05);
  float occupied = step(0.05, lum);
  float rain = step(hash(id + 9.1 + tick * 0.11), uDissolve * 0.45);
  float rnd = floor(hash(id * 1.7 + tick + 11.0) * (uGlyphs - 1.0)) + 1.0;
  float useRand = scrambled * max(occupied, rain);
  gi = mix(gi, rnd, useRand);
  float strength = mix(smoothstep(0.0, 0.3, lum) * 0.5 + 0.5, 0.75, useRand * (1.0 - occupied));

  vec2 guv = vec2((gi + clamp(cuv.x, 0.03, 0.97)) / uGlyphs, clamp(cuv.y, 0.02, 0.98));
  float g = texture2D(tGlyph, guv).r * (gi < 0.5 ? 0.0 : 1.0);
  g *= strength * mix(0.22, 1.0, safe);
  g *= mix(1.0, 0.9, useRand);

  // ink blot: a noisy circle growing from the drop switches palettes
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  float d = length((vUv - uWipeC) * asp);
  float n = vnoise(vUv * asp * 6.0 + uTime * 0.1) * 0.1 + vnoise(vUv * asp * 17.0 - uTime * 0.2) * 0.03;
  float radius = uWipe * uMaxR + n * smoothstep(0.0, 0.06, uWipe);
  float inside = (uWipe > 0.0005 && d < radius) ? 1.0 : 0.0;
  float dark = mix(uOutDark, uInDark, inside);
  vec3 paper = mix(uPaperA, uPaperB, dark);
  vec3 ink = mix(uInkA, uInkB, dark);
  gl_FragColor = vec4(mix(paper, ink, clamp(g, 0.0, 1.0)), 1.0);
}`;

export function makePost(atlas) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = {
    tScene: { value: null },
    tGlyph: { value: atlas },
    uRes: { value: new Vector2(1, 1) },
    uCell: { value: new Vector2(9, 15.4) },
    uLod: { value: 2 },
    uTime: { value: 0 },
    uDissolve: { value: 0 },
    uFade: { value: 1 },
    uGlyphs: { value: GLYPHS.length },
    uPortrait: { value: 0 },
    uPaperA: { value: new Vector3() },
    uInkA: { value: new Vector3() },
    uPaperB: { value: new Vector3() },
    uInkB: { value: new Vector3() },
    uWipe: { value: 0 },
    uWipeC: { value: new Vector2(0.7, 0.5) },
    uMaxR: { value: 1.5 },
    uOutDark: { value: 0 },
    uInDark: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms, material, geo };
}
