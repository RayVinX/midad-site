// Line-art toolkit: a segment builder, a draw-on shader and small shape helpers.
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Float32BufferAttribute,
  LineSegments,
  Matrix4,
  ShaderMaterial,
  Vector3,
} from 'three';

export const TAU = Math.PI * 2;

export function lin(hex, k = 1) {
  const c = new Color(hex);
  return [c.r * k, c.g * k, c.b * k];
}

export function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Deterministic random so every visit draws the same world.
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D point lists ---------------------------------------------------------
export function arc(r, n, a0 = 0, a1 = TAU, cx = 0, cy = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export function rrect(w, h, r, nc = 6, cx = 0, cy = 0) {
  const hw = w / 2;
  const hh = h / 2;
  r = Math.min(r, hw, hh);
  const pts = [];
  const corner = (x, y, a0) => {
    for (let i = 0; i <= nc; i++) {
      const a = a0 + (Math.PI / 2) * (i / nc);
      pts.push([cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r]);
    }
  };
  corner(hw - r, hh - r, 0);
  corner(-hw + r, hh - r, Math.PI / 2);
  corner(-hw + r, -hh + r, Math.PI);
  corner(hw - r, -hh + r, Math.PI * 1.5);
  pts.push(pts[0]);
  return pts;
}

export function ngon(n, r, rot = 0, cx = 0, cy = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = rot + (TAU * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

// Segment builder ----------------------------------------------------------
export class Lines {
  constructor(color = [1, 1, 1]) {
    this.pos = [];
    this.col = [];
    this.keys = [];
    this.c = color;
    this.m = null;
    this.keyFn = null;
    this.jitter = 0;
    this._r = rng(7);
    this._a = new Vector3();
    this._b = new Vector3();
  }
  color(c) {
    this.c = c;
    return this;
  }
  matrix(m) {
    this.m = m;
    return this;
  }
  seg(ax, ay, az, bx, by, bz, key) {
    const a = this._a.set(ax, ay, az);
    const b = this._b.set(bx, by, bz);
    if (this.m) {
      a.applyMatrix4(this.m);
      b.applyMatrix4(this.m);
    }
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const c = this.c;
    this.col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
    let k = key;
    if (k === undefined) {
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const mz = (az + bz) / 2;
      k = this.keyFn ? this.keyFn(mx, my, mz) : my;
    }
    this.keys.push(k + (this.jitter ? this._r() * this.jitter : 0));
    return this;
  }
  // 3D polyline
  poly(pts, key) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      this.seg(a[0], a[1], a[2], b[0], b[1], b[2], key);
    }
    return this;
  }
  // 2D polyline placed by a mapper (x, y) => [x, y, z]
  flat(pts2, map, key) {
    return this.poly(
      pts2.map((p) => map(p[0], p[1])),
      key,
    );
  }
  xy(pts2, z = 0, key) {
    return this.flat(pts2, (x, y) => [x, y, z], key);
  }
  xz(pts2, y = 0, key) {
    return this.flat(pts2, (x, z) => [x, y, z], key);
  }
  box(x, y, z, w, h, d, key) {
    const X = [x - w / 2, x + w / 2];
    const Y = [y - h / 2, y + h / 2];
    const Z = [z - d / 2, z + d / 2];
    for (const yy of Y) for (const zz of Z) this.seg(X[0], yy, zz, X[1], yy, zz, key);
    for (const xx of X) for (const zz of Z) this.seg(xx, Y[0], zz, xx, Y[1], zz, key);
    for (const xx of X) for (const yy of Y) this.seg(xx, yy, Z[0], xx, yy, Z[1], key);
    return this;
  }
  // Edges of any three geometry, transformed by m
  geo(geometry, m, thresholdDeg = 1, key) {
    const edges = new EdgesGeometry(geometry, thresholdDeg);
    const p = edges.getAttribute('position');
    const prev = this.m;
    this.m = prev && m ? new Matrix4().multiplyMatrices(prev, m) : m || prev;
    for (let i = 0; i < p.count; i += 2) {
      this.seg(p.getX(i), p.getY(i), p.getZ(i), p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1), key);
    }
    this.m = prev;
    edges.dispose();
    geometry.dispose();
    return this;
  }
  get count() {
    return this.keys.length;
  }
  // Rank keys to an even 0..1 draw order.
  geometry() {
    const n = this.keys.length;
    const idx = [...Array(n).keys()].sort((a, b) => this.keys[a] - this.keys[b]);
    const ord = new Float32Array(n * 2);
    idx.forEach((segI, rank) => {
      const o = n > 1 ? rank / (n - 1) : 0;
      ord[segI * 2] = o;
      ord[segI * 2 + 1] = o;
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aCol', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('aOrd', new Float32BufferAttribute(ord, 1));
    g.computeBoundingSphere();
    return g;
  }
  mesh(mat) {
    const m = new LineSegments(this.geometry(), mat);
    m.frustumCulled = false;
    return m;
  }
}

// Draw-on line shader --------------------------------------------------------
const VERT = /* glsl */ `
attribute vec3 aCol;
attribute float aOrd;
uniform float uReveal;
uniform float uOpacity;
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uFloat;
uniform float uShimmer;
uniform vec3 uTint;
varying vec3 vC;
varying float vA;
varying float vEdge;
void main() {
  vec3 p = position;
  p.y += sin(uTime * 0.7 + aOrd * 37.0) * uFloat;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = -mv.z;
  float fog = 1.0 - smoothstep(uNear, uFar, depth);
  float nearF = smoothstep(0.2, 1.6, depth);
  float shown = step(aOrd, uReveal);
  vEdge = shown * exp(-max(uReveal - aOrd, 0.0) * 28.0) * step(uReveal, 0.999);
  float tw = 1.0 - uShimmer + uShimmer * (0.5 + 0.5 * sin(uTime * 2.3 + aOrd * 90.0));
  vA = uOpacity * fog * nearF * shown * tw;
  vC = aCol * uTint;
}`;

const FRAG = /* glsl */ `
varying vec3 vC;
varying float vA;
varying float vEdge;
void main() {
  vec3 c = vC * (1.0 + vEdge * 3.0) + vEdge * 0.35;
  gl_FragColor = vec4(c, vA);
  #include <colorspace_fragment>
}`;

export function lineMat({ opacity = 1, near = 40, far = 150, float = 0, shimmer = 0.18, reveal = 1 } = {}) {
  return new ShaderMaterial({
    uniforms: {
      uReveal: { value: reveal },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uNear: { value: near },
      uFar: { value: far },
      uFloat: { value: float },
      uShimmer: { value: shimmer },
      uTint: { value: new Color(1, 1, 1) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
}
