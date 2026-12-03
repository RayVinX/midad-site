// The seven landmarks, drawn as dense line art. Each returns
// { group, focus, callouts, mats, update(ctx) }.
import {
  BufferAttribute,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  LineSegments,
  MathUtils,
  Matrix4,
  OctahedronGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { Lines, TAU, arc, lin, lineMat, mix3, ngon, rng, rrect } from './lines.js';

const { clamp, smoothstep, lerp } = MathUtils;
const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const easeIO = (x) => {
  x = clamp(x, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const INK = lin('#EFE8DA');

function mesh(L, opts) {
  const mat = lineMat({ near: 60, far: 170, reveal: 0, ...opts });
  return { m: L.mesh(mat), mat };
}

function latlong(L, r, nLat, nLon, cx = 0, cy = 0, cz = 0) {
  for (let i = 1; i < nLat; i++) {
    const phi = (Math.PI * i) / nLat;
    const y = Math.cos(phi) * r;
    const rr = Math.sin(phi) * r;
    L.flat(arc(rr, nLon * 2), (x, z) => [cx + x, cy + y, cz + z]);
  }
  for (let j = 0; j < nLon; j++) {
    const th = (TAU * j) / nLon;
    const pts = [];
    for (let i = 0; i <= nLat * 2; i++) {
      const phi = (Math.PI * i) / (nLat * 2);
      pts.push([cx + Math.sin(phi) * Math.cos(th) * r, cy + Math.cos(phi) * r, cz + Math.sin(phi) * Math.sin(th) * r]);
    }
    L.poly(pts);
  }
}

// ---------------------------------------------------------------- phone
const PW = 3.1;
const PH = 6.4;
const PD = 0.3;

function phoneShell(L) {
  const outer = rrect(PW, PH, 0.5, 8);
  L.xy(outer, PD / 2);
  L.xy(outer, -PD / 2);
  L.xy(rrect(PW + 0.04, PH + 0.04, 0.52, 8), 0);
  outer.forEach((p, i) => {
    if (i % 3 === 0) L.seg(p[0], p[1], PD / 2, p[0], p[1], -PD / 2);
  });
  L.xy(rrect(PW - 0.22, PH - 0.22, 0.4, 8), PD / 2 + 0.01);
  L.xy(rrect(0.8, 0.22, 0.11, 4, 0, PH / 2 - 0.42), PD / 2 + 0.02);
  // side buttons
  for (const [y, len] of [
    [2.2, 0.3],
    [1.6, 0.55],
    [0.9, 0.55],
  ]) {
    for (const z of [-0.07, 0.07]) L.seg(-PW / 2 - 0.04, y, z, -PW / 2 - 0.04, y - len, z);
    L.seg(-PW / 2 - 0.04, y, -0.07, -PW / 2 - 0.04, y, 0.07);
    L.seg(-PW / 2 - 0.04, y - len, -0.07, -PW / 2 - 0.04, y - len, 0.07);
  }
  for (const z of [-0.07, 0.07]) L.seg(PW / 2 + 0.04, 1.8, z, PW / 2 + 0.04, 0.9, z);
  // camera bump on the back
  const bz = -PD / 2 - 0.02;
  L.xy(rrect(1.3, 1.3, 0.32, 6, -PW / 2 + 0.85, PH / 2 - 0.85), bz);
  for (const [cx, cy] of [
    [-PW / 2 + 0.58, PH / 2 - 0.58],
    [-PW / 2 + 0.58, PH / 2 - 1.12],
    [-PW / 2 + 1.12, PH / 2 - 0.85],
  ]) {
    L.xy(arc(0.24, 18, 0, TAU, cx, cy), bz - 0.04);
    L.xy(arc(0.13, 12, 0, TAU, cx, cy), bz - 0.06);
  }
}

function keyboard(L, z) {
  const rows = [10, 9, 7];
  const kw = 0.245;
  const kh = 0.3;
  rows.forEach((n, r) => {
    const y = -1.95 - r * 0.38;
    const x0 = (-(n - 1) * (kw + 0.035)) / 2;
    for (let i = 0; i < n; i++) L.xy(rrect(kw, kh, 0.05, 2, x0 + i * (kw + 0.035), y), z);
  });
  L.xy(rrect(0.4, kh, 0.05, 2, -1.15, -2.71), z);
  L.xy(rrect(0.4, kh, 0.05, 2, 1.15, -2.71), z);
  L.xy(rrect(0.55, kh, 0.05, 2, -1.0, -3.1 + 0.01), z);
  L.xy(rrect(1.5, kh, 0.05, 2, 0, -3.09), z);
  L.xy(rrect(0.55, kh, 0.05, 2, 1.0, -3.09), z);
}

function bubble(L, side, y, w, h, lines, z, hatch) {
  const cx = side > 0 ? 1.38 - w / 2 : -1.38 + w / 2;
  L.xy(rrect(w, h, 0.16, 4, cx, y), z);
  // tail
  const tx = side > 0 ? cx + w / 2 - 0.1 : cx - w / 2 + 0.1;
  L.seg(tx, y - h / 2, z, tx + side * 0.14, y - h / 2 - 0.1, z);
  const lh = h / (lines + 1);
  for (let i = 0; i < lines; i++) {
    const ly = y + h / 2 - lh * (i + 1);
    const len = (w - 0.36) * (i === lines - 1 ? 0.55 : 1);
    // words
    let x = cx - w / 2 + 0.18;
    const end = x + len;
    let k = 0;
    while (x < end - 0.05) {
      const wl = Math.min(0.12 + ((i * 7 + k * 3) % 5) * 0.07, end - x);
      L.seg(x, ly, z, x + wl, ly, z);
      x += wl + 0.07;
      k++;
    }
  }
  if (hatch) {
    for (let yy = y - h / 2 + 0.06; yy < y + h / 2 - 0.05; yy += 0.06) {
      L.seg(cx - w / 2 + 0.12, yy, z - 0.005, cx + w / 2 - 0.12, yy, z - 0.005);
    }
  }
}

function platform(L, y, r0 = 1.7) {
  for (const r of [r0, r0 * 1.45, r0 * 1.95]) L.xz(arc(r, 64), y);
  for (let i = 0; i < 48; i++) {
    const a = (TAU * i) / 48;
    const r1 = r0 * 1.95;
    const r2 = r1 + (i % 4 === 0 ? 0.5 : 0.22);
    L.seg(Math.cos(a) * r1, y, Math.sin(a) * r1, Math.cos(a) * r2, y, Math.sin(a) * r2);
  }
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8 + 0.2;
    L.seg(Math.cos(a) * r0, y, Math.sin(a) * r0, Math.cos(a) * r0 * 1.95, y, Math.sin(a) * r0 * 1.95);
  }
}

function makePhone(accent, { chat = true } = {}) {
  const group = new Group();
  const tilt = new Group();
  tilt.position.y = PH / 2 + 1.1;
  group.add(tilt);
  const base = new Lines(accent);
  base.jitter = 0.4;
  phoneShell(base);
  base.color(mix3(accent, INK, 0.35));
  keyboard(base, PD / 2 + 0.02);
  const b = mesh(base, { shimmer: 0.12 });
  tilt.add(b.m);

  const ground = new Lines(mix3(accent, INK, 0.2));
  ground.keyFn = (x, y, z) => Math.hypot(x, z);
  platform(ground, -PH / 2 - 1.05);
  // light columns from the plate to the phone corners
  for (const [x, z] of [
    [-1.2, 0.8],
    [1.2, 0.8],
    [-1.2, -0.8],
    [1.2, -0.8],
  ]) {
    ground.seg(x * 2.1, -PH / 2 - 1.05, z * 2.1, x, -PH / 2 + 0.2, z * 0.2);
  }
  const g = mesh(ground, { opacity: 0.55 });
  tilt.add(g.m);

  let content = null;
  if (chat) {
    const C = new Lines(INK);
    C.keyFn = (x, y) => -y * 10 + x * 0.4;
    const z = PD / 2 + 0.03;
    // status bar and header
    C.seg(-1.25, 2.86, z, -0.95, 2.86, z);
    C.xy(rrect(0.3, 0.14, 0.04, 2, 1.15, 2.86), z);
    for (let i = 0; i < 4; i++) C.seg(0.72 + i * 0.07, 2.8, z, 0.72 + i * 0.07, 2.84 + i * 0.025, z);
    C.xy(arc(0.15, 14, 0, TAU, -1.1, 2.42), z);
    C.seg(-0.85, 2.48, z, -0.2, 2.48, z);
    C.seg(-0.85, 2.36, z, -0.45, 2.36, z);
    C.seg(-1.4, 2.16, z, 1.4, 2.16, z);
    C.color(accent);
    bubble(C, 1, 1.72, 1.9, 0.52, 2, z, true);
    C.color(INK);
    bubble(C, -1, 0.92, 2.25, 0.8, 3, z, false);
    C.color(accent);
    bubble(C, 1, 0.18, 1.3, 0.38, 1, z, true);
    C.color(INK);
    bubble(C, -1, -0.72, 2.45, 0.98, 1, z, false);
    // a code box inside the last reply
    C.xy(rrect(2.0, 0.5, 0.06, 2, -0.18, -0.86), z);
    for (let i = 0; i < 3; i++) C.seg(-1.08 + i * 0.12, -0.76 - i * 0.12, z, -0.4 + i * 0.25, -0.76 - i * 0.12, z);
    C.xy(rrect(0.3, 0.14, 0.03, 2, 0.62, -0.72), z);
    // input bar
    C.color(mix3(accent, INK, 0.5));
    C.xy(rrect(2.6, 0.34, 0.17, 4, -0.1, -1.42), z);
    C.xy(arc(0.15, 12, 0, TAU, 1.3, -1.42), z);
    C.seg(1.3, -1.5, z, 1.3, -1.34, z);
    C.seg(1.24, -1.4, z, 1.3, -1.34, z);
    C.seg(1.36, -1.4, z, 1.3, -1.34, z);
    const c = mesh(C, { shimmer: 0.1 });
    tilt.add(c.m);
    content = c.mat;
  }
  return { group, tilt, mats: [b.mat, g.mat], content, ground: g.mat };
}

// ---------------------------------------------------------------- 01 ASK
export function lmAsk(accent) {
  const p = makePhone(accent);
  const { group, tilt } = p;
  const callouts = [
    { obj: tilt, local: new Vector3(PW / 2 - 0.2, PH / 2 - 0.5, 0.2), name: 'Phone', sub: 'Ask anything' },
    { obj: tilt, local: new Vector3(-PW / 2 + 0.3, 0.9, 0.2), name: 'Chat · memory', sub: 'code boxes', minor: true, side: 'left', len: 34 },
  ];
  let loop = 0;
  return {
    group,
    focus: new Vector3(0, PH / 2 + 1.1, 0),
    callouts,
    mats: [...p.mats, p.content],
    update(ctx) {
      const r = ctx.rev;
      p.mats[0].uniforms.uReveal.value = r * 1.02;
      p.ground.uniforms.uReveal.value = clamp(r * 1.3 - 0.1, 0, 1.02);
      // chat types in, holds, clears, again
      loop = (loop + ctx.dt / 7.5) % 1;
      const typed = r < 1 ? r * 0.2 : loop < 0.7 ? loop / 0.7 : 1.02;
      p.content.uniforms.uReveal.value = typed * 1.02;
      p.content.uniforms.uOpacity.value = loop > 0.92 ? 1 - (loop - 0.92) / 0.08 : 1;
      tilt.rotation.y = lerp(tilt.rotation.y, -0.32 + ctx.px * 0.45, 0.06);
      tilt.rotation.x = lerp(tilt.rotation.x, -ctx.py * 0.18, 0.06);
      tilt.position.y = PH / 2 + 1.1 + Math.sin(ctx.time * 0.9) * 0.12;
    },
  };
}

// ---------------------------------------------------------------- 02 THINK
const MODELS = ['Anthropic', 'OpenRouter', 'Gemini', 'Apple on-device', 'Hugging Face'];

export function lmThink(accent) {
  const group = new Group();
  const center = new Group();
  center.position.y = 4.2;
  group.add(center);

  const core = new Lines(accent);
  core.jitter = 0.5;
  core.geo(new IcosahedronGeometry(1.35, 2));
  core.color(mix3(accent, INK, 0.5));
  for (const [rx, rz] of [
    [0, 0],
    [1.2, 0.3],
    [-0.6, 1.1],
  ]) {
    const m = new Matrix4().makeRotationX(rx).multiply(new Matrix4().makeRotationZ(rz));
    core.matrix(m);
    core.xz(arc(1.95, 72), 0);
    core.matrix(null);
  }
  const coreM = mesh(core, { shimmer: 0.25 });
  center.add(coreM.m);

  const inner = new Lines(INK);
  inner.geo(new OctahedronGeometry(0.7, 0));
  const innerM = mesh(inner, {});
  center.add(innerM.m);

  const orbit = new Group();
  orbit.rotation.set(0.32, 0, 0.12);
  center.add(orbit);
  const ringL = new Lines(mix3(accent, INK, 0.3));
  ringL.keyFn = (x, y, z) => Math.atan2(z, x);
  ringL.xz(arc(3.9, 160), 0);
  for (let i = 0; i < 160; i += 2) {
    const a0 = (TAU * i) / 160;
    const a1 = (TAU * (i + 1)) / 160;
    ringL.seg(Math.cos(a0) * 4.5, 0, Math.sin(a0) * 4.5, Math.cos(a1) * 4.5, 0, Math.sin(a1) * 4.5);
  }
  for (let i = 0; i < 72; i++) {
    const a = (TAU * i) / 72;
    const l = i % 6 === 0 ? 0.35 : 0.14;
    ringL.seg(Math.cos(a) * 3.9, 0, Math.sin(a) * 3.9, Math.cos(a) * (3.9 + l), 0, Math.sin(a) * (3.9 + l));
  }
  const ringM = mesh(ringL, { opacity: 0.7 });
  orbit.add(ringM.m);

  const orbs = [];
  const shapes = [
    (L) => latlong(L, 0.62, 7, 12),
    (L) => L.geo(new IcosahedronGeometry(0.66, 1)),
    (L) => L.geo(new TorusGeometry(0.46, 0.17, 8, 22)),
    (L) => {
      L.geo(new DodecahedronGeometry(0.66, 0));
      latlong(L, 0.32, 4, 8);
    },
    (L) => L.geo(new OctahedronGeometry(0.66, 1)),
  ];
  shapes.forEach((fn, k) => {
    const pivot = new Group();
    const L = new Lines(k % 2 ? accent : mix3(accent, INK, 0.45));
    fn(L);
    const om = mesh(L, { shimmer: 0.2 });
    pivot.add(om.m);
    orbit.add(pivot);
    orbs.push({ pivot, mat: om.mat, a: (TAU * k) / 5 });
  });

  // spokes from the core to each orb, updated each frame
  const spokes = new Lines(INK);
  for (let k = 0; k < 5; k++) spokes.seg(0, 0, 0, 1, 0, 0);
  const spokeM = mesh(spokes, { opacity: 0.45, reveal: 1.02 });
  const spokePos = spokeM.m.geometry.getAttribute('position');
  orbit.add(spokeM.m);

  let active = 0;
  let clock = 0;
  const callouts = [
    {
      obj: orbs[0].pivot,
      local: new Vector3(0, 0.75, 0),
      name: MODELS[0],
      sub: 'model 01 / 05',
      dyn: true,
    },
    { obj: center, local: new Vector3(-1.2, -1.5, 0), name: 'Your pick', sub: 'chat · supervisor', minor: true, side: 'left', len: 30 },
  ];
  return {
    group,
    focus: new Vector3(0, 4.2, 0),
    callouts,
    mats: [coreM.mat, innerM.mat, ringM.mat, spokeM.mat, ...orbs.map((o) => o.mat)],
    update(ctx) {
      const r = ctx.rev;
      coreM.mat.uniforms.uReveal.value = r * 1.05;
      innerM.mat.uniforms.uReveal.value = r * 1.05;
      ringM.mat.uniforms.uReveal.value = clamp(r * 1.4 - 0.3, 0, 1.02);
      center.rotation.y += ctx.dt * 0.12;
      coreM.m.rotation.x += ctx.dt * 0.15;
      innerM.m.rotation.y -= ctx.dt * 0.8;
      innerM.m.rotation.z += ctx.dt * 0.4;
      orbit.rotation.y += ctx.dt * 0.25;
      const spread = easeOut(r * 1.2 - 0.15);
      clock += ctx.dt;
      if (clock > 1.9) {
        clock = 0;
        active = (active + 1) % 5;
        callouts[0].obj = orbs[active].pivot;
        callouts[0].name = MODELS[active];
        callouts[0].sub = `model 0${active + 1} / 05`;
        callouts[0].changed = true;
      }
      orbs.forEach((o, k) => {
        const rad = 3.9 * spread;
        o.pivot.position.set(Math.cos(o.a) * rad, Math.sin(ctx.time * 1.3 + k) * 0.18, Math.sin(o.a) * rad);
        o.pivot.rotation.x += ctx.dt * (0.4 + k * 0.1);
        o.pivot.rotation.y += ctx.dt * 0.6;
        const on = k === active;
        const s = lerp(o.pivot.scale.x, on ? 1.35 : 0.95, 0.08);
        o.pivot.scale.setScalar(Math.max(0.001, s * spread));
        o.mat.uniforms.uReveal.value = clamp(r * 1.5 - 0.35, 0, 1.02);
        o.mat.uniforms.uOpacity.value = on ? 1.3 : 0.75;
        spokePos.setXYZ(k * 2, 0, 0, 0);
        spokePos.setXYZ(k * 2 + 1, o.pivot.position.x, o.pivot.position.y, o.pivot.position.z);
      });
      spokePos.needsUpdate = true;
      spokeM.mat.uniforms.uOpacity.value = 0.45 * spread;
    },
  };
}

// ---------------------------------------------------------------- 03 TRAVEL
export const ROUTES = ['Wi-Fi', 'Direct link', 'WireGuard', 'Bluetooth'];
const ROUTE_SUB = ['route 01', 'route 02', 'beta', 'slow'];
export const TUNNEL_GAP = 3.3;
export const TUNNEL_LEN = 52;

export function lmTravel(accent, rail, zMouth) {
  // built in world space: tunnels follow the rail
  const group = new Group();
  const tints = [accent, lin('#9FE0C8'), lin('#8FB8E8'), lin('#6FA8B0')];
  const shapes = [
    (r) => ngon(28, r * 1.3, 0),
    (r) => ngon(6, r * 1.42, Math.PI / 6),
    (r) => ngon(4, r * 1.6, Math.PI / 4),
    (r) => ngon(8, r * 1.4, Math.PI / 8),
  ];
  const tunnels = [];
  const N = 32;
  const step = TUNNEL_LEN / N;
  for (let j = 0; j < 4; j++) {
    const L = new Lines(tints[j]);
    L.keyFn = (x, y, z) => zMouth - z;
    const rings = [];
    for (let k = 0; k <= N; k++) {
      const z = zMouth - k * step;
      const c = rail(z);
      const cx = c.x + j * TUNNEL_GAP;
      const pts = shapes[j](1).map(([x, y]) => [cx + x, c.y + y, z]);
      rings.push(pts);
      L.poly(pts);
      if (k % 3 === 0) L.poly(shapes[j](0.78).map(([x, y]) => [cx + x, c.y + y, z]));
    }
    // long lines between rings
    const stepV = Math.max(1, Math.floor((rings[0].length - 1) / 6));
    for (let k = 0; k < N; k++) {
      for (let v = 0; v < rings[k].length - 1; v += stepV) {
        const a = rings[k][v];
        const b = rings[k + 1][v];
        L.seg(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
    // mouth frame
    const c0 = rail(zMouth);
    const mx = c0.x + j * TUNNEL_GAP;
    L.xy(rrect(2.9, 2.9, 0.12, 3, mx, c0.y), zMouth + 0.3);
    L.seg(mx - 1.45, c0.y + 1.75, zMouth + 0.3, mx + 1.45, c0.y + 1.75, zMouth + 0.3);
    L.seg(mx - 1.45, c0.y + 1.75, zMouth + 0.3, mx - 1.45, c0.y + 1.45, zMouth + 0.3);
    L.seg(mx + 1.45, c0.y + 1.75, zMouth + 0.3, mx + 1.45, c0.y + 1.45, zMouth + 0.3);
    const m = mesh(L, { near: 6, far: 42, shimmer: 0.25, opacity: 0.6 });
    group.add(m.m);
    tunnels.push({ mat: m.mat, anchor: new Vector3(mx, c0.y + 1.75, zMouth + 0.3) });
  }
  const callouts = tunnels.map((t, j) => ({
    obj: group,
    local: t.anchor,
    name: ROUTES[j],
    sub: ROUTE_SUB[j],
    len: j % 2 ? 78 : 40,
    minor: j === 1 || j === 3 ? 'phone' : false,
    c: j,
  }));
  return {
    group,
    world: true,
    focus: new Vector3(rail(zMouth).x + TUNNEL_GAP * 1.5, rail(zMouth).y, zMouth),
    callouts,
    tints,
    mats: tunnels.map((t) => t.mat),
    update(ctx) {
      const hi = ctx.route;
      tunnels.forEach((t, j) => {
        t.mat.uniforms.uReveal.value = clamp(ctx.rev * 1.4 - j * 0.1, 0, 1.02);
        const target = hi === j ? 1.0 : 0.5;
        t.mat.uniforms.uOpacity.value = lerp(t.mat.uniforms.uOpacity.value, target, 0.08);
      });
    },
  };
}

// ---------------------------------------------------------------- Mac
const MW = 6.6;
const MH = 4.1;
const MD = 0.18;
const MY = 3.5; // display centre above the desk

function macShell(L, { keyboardOn = true } = {}) {
  const outer = rrect(MW, MH, 0.22, 5, 0, MY);
  L.xy(outer, MD / 2);
  L.xy(outer, -MD / 2);
  outer.forEach((p, i) => {
    if (i % 3 === 0) L.seg(p[0], p[1], MD / 2, p[0], p[1], -MD / 2);
  });
  L.xy(rrect(MW - 0.3, MH - 0.62, 0.06, 2, 0, MY + 0.16), MD / 2 + 0.01);
  L.seg(-MW / 2, MY - MH / 2 + 0.46, MD / 2, MW / 2, MY - MH / 2 + 0.46, MD / 2);
  L.xy(arc(0.04, 8, 0, TAU, 0, MY + MH / 2 - 0.08), MD / 2 + 0.01);
  // stand: two bent profiles joined
  const prof = (x) => [
    [x, MY - 0.4, -MD / 2],
    [x, MY - 1.3, -0.7],
    [x, 0.02, -0.25],
    [x, 0.02, 0.85],
  ];
  const a = prof(-0.75);
  const b = prof(0.75);
  L.poly(a);
  L.poly(b);
  for (let i = 0; i < a.length; i++) L.seg(a[i][0], a[i][1], a[i][2], b[i][0], b[i][1], b[i][2]);
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    L.seg(-0.75, lerp(MY - 1.3, 0.02, t), lerp(-0.7, -0.25, t), 0.75, lerp(MY - 1.3, 0.02, t), lerp(-0.7, -0.25, t));
  }
  L.xz(rrect(1.9, 1.7, 0.3, 4, 0, 0.3), 0.01);
  if (!keyboardOn) return;
  // keyboard and trackpad on the desk
  const kz = 3.0;
  L.xz(rrect(5.2, 1.85, 0.12, 3, -0.4, kz), 0.04);
  const cols = 14;
  const rows = 5;
  const kw = 0.31;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 4 && c > 3 && c < 10) continue;
      const x = -0.4 - 2.4 + c * (kw + 0.035) + kw / 2;
      const z = kz - 0.72 + r * 0.33 + 0.02;
      L.xz(rrect(kw, 0.28, 0.04, 1, x, z), 0.06);
      L.xz(rrect(kw * 0.62, 0.16, 0.03, 1, x, z), 0.1);
    }
  }
  L.xz(rrect(2.0, 0.28, 0.04, 1, -0.4 - 0.15, kz - 0.72 + 4 * 0.33 + 0.02), 0.06);
  L.xz(rrect(1.6, 1.3, 0.12, 3, 3.3, kz), 0.04);
  // desk
  L.xz(rrect(11.5, 7.2, 0.3, 4, 0, 1.4), 0);
  L.xz(rrect(11.0, 6.7, 0.25, 4, 0, 1.4), 0);
}

function macScreen(z, accent) {
  const S = new Lines(INK);
  S.jitter = 0.2;
  const top = MY + MH / 2 - 0.25;
  // menu bar
  S.seg(-MW / 2 + 0.2, top - 0.06, z, MW / 2 - 0.2, top - 0.06, z);
  for (let i = 0; i < 5; i++) S.seg(-3.0 + i * 0.42, top + 0.05, z, -2.75 + i * 0.42, top + 0.05, z);
  for (let i = 0; i < 4; i++) S.xy(arc(0.045, 8, 0, TAU, 2.4 + i * 0.22, top + 0.05), z);
  // terminal window
  const tx = -1.25;
  const ty = MY + 0.05;
  S.color(accent);
  S.xy(rrect(3.5, 2.75, 0.08, 2, tx, ty), z);
  S.seg(tx - 1.75, ty + 1.15, z, tx + 1.75, ty + 1.15, z);
  for (let i = 0; i < 3; i++) S.xy(arc(0.055, 8, 0, TAU, tx - 1.55 + i * 0.17, ty + 1.26), z);
  // editor window
  S.color(mix3(INK, accent, 0.25));
  const ex = 1.75;
  S.xy(rrect(2.6, 2.95, 0.08, 2, ex, MY + 0.12), z - 0.005);
  S.seg(ex - 1.3, MY + 1.35, z, ex + 1.3, MY + 1.35, z);
  S.seg(ex - 0.6, MY + 1.35, z, ex - 0.6, MY - 1.35, z);
  const r = rng(11);
  for (let i = 0; i < 16; i++) {
    const y = MY + 1.15 - i * 0.15;
    S.seg(ex - 1.15, y, z, ex - 0.75 - r() * 0.1, y, z);
    const ind = (i % 5) * 0.12;
    S.seg(ex - 0.45 + ind, y, z, ex - 0.45 + ind + 0.3 + r() * 1.0, y, z);
  }
  // dock
  S.color(INK);
  S.xy(rrect(2.6, 0.32, 0.12, 3, 0, MY - MH / 2 + 0.72), z);
  for (let i = 0; i < 8; i++) S.xy(rrect(0.2, 0.2, 0.05, 2, -1.05 + i * 0.3, MY - MH / 2 + 0.72), z);
  return S;
}

function terminalLines(z, accent) {
  const T = new Lines(INK);
  T.keyFn = (x, y) => -y * 20 + x;
  const r = rng(5);
  const tx = -1.25 - 1.6;
  for (let i = 0; i < 12; i++) {
    const y = MY + 0.95 - i * 0.18;
    let x = tx;
    const prompt = i % 4 === 0;
    if (prompt) {
      T.color(accent);
      T.seg(x, y + 0.04, z, x + 0.06, y, z);
      T.seg(x + 0.06, y, z, x, y - 0.04, z);
      x += 0.14;
    } else T.color(INK);
    const words = 2 + Math.floor(r() * 5);
    for (let w = 0; w < words; w++) {
      const wl = 0.1 + r() * 0.42;
      if (x + wl > tx + 3.2) break;
      T.seg(x, y, z, x + wl, y, z);
      x += wl + 0.08;
    }
    if (i % 4 === 3) {
      T.color(accent);
      for (let k = 0; k < 10; k++) T.seg(tx + 0.2 + k * 0.12, y - 0.06, z, tx + 0.27 + k * 0.12, y - 0.06, z);
    }
  }
  return T;
}

function arrowCursor(col) {
  const L = new Lines(col);
  const pts = [
    [0, 0],
    [0, -0.34],
    [0.085, -0.26],
    [0.155, -0.4],
    [0.205, -0.375],
    [0.135, -0.24],
    [0.245, -0.235],
    [0, 0],
  ];
  L.xy(pts, 0);
  L.xy(rrect(0.56, 0.17, 0.05, 2, 0.6, -0.4), 0);
  L.seg(0.4, -0.4, 0, 0.75, -0.4, 0);
  const m = mesh(L, { reveal: 1.02, shimmer: 0 });
  return m;
}

export function lmWork(accent) {
  const group = new Group();
  const shell = new Lines(accent);
  shell.jitter = 0.3;
  macShell(shell);
  const s = mesh(shell, { shimmer: 0.12 });
  group.add(s.m);
  const scr = mesh(macScreen(MD / 2 + 0.02, accent), { shimmer: 0.1 });
  group.add(scr.m);
  const term = mesh(terminalLines(MD / 2 + 0.03, accent), { shimmer: 0 });
  group.add(term.m);
  const cursors = [lin('#A8D890'), lin('#E8D27A'), lin('#C3A6F2')].map((c) => {
    const m = arrowCursor(c);
    group.add(m.m);
    return m;
  });
  let loop = 0;
  const callouts = [
    { obj: group, local: new Vector3(MW / 2 - 0.3, MY + MH / 2, 0), name: 'Agents write, run, ship', sub: 'on your Mac' },
    { obj: group, local: new Vector3(-MW / 2 + 0.4, MY + 0.9, 0.2), name: 'Terminal', sub: 'live', minor: true, side: 'left', len: 36 },
  ];
  return {
    group,
    focus: new Vector3(0, MY - 0.4, 0),
    callouts,
    mats: [s.mat, scr.mat, term.mat, ...cursors.map((c) => c.mat)],
    update(ctx) {
      const r = ctx.rev;
      s.mat.uniforms.uReveal.value = r * 1.02;
      scr.mat.uniforms.uReveal.value = clamp(r * 1.6 - 0.5, 0, 1.02);
      loop = (loop + ctx.dt / 6) % 1;
      term.mat.uniforms.uReveal.value = r < 1 ? 0 : Math.min(loop / 0.75, 1.02);
      term.mat.uniforms.uOpacity.value = loop > 0.9 ? 1 - (loop - 0.9) / 0.1 : 1;
      cursors.forEach((c, k) => {
        const t = ctx.time * (0.35 + k * 0.12) + k * 2.1;
        c.m.position.set(Math.sin(t) * 2.4 - 0.2, MY + Math.sin(t * 1.7 + k) * 1.1 + 0.1, MD / 2 + 0.06);
        c.mat.uniforms.uOpacity.value = clamp(r * 2 - 1, 0, 1);
      });
    },
  };
}

// ---------------------------------------------------------------- 05 GUARD
export function lmGuard(accent) {
  const group = new Group();
  const mac = new Group();
  mac.scale.setScalar(0.62);
  group.add(mac);
  const shell = new Lines(mix3(accent, INK, 0.55));
  macShell(shell, { keyboardOn: false });
  const s = mesh(shell, { shimmer: 0.1 });
  mac.add(s.m);
  const scr = mesh(macScreen(MD / 2 + 0.02, accent), { shimmer: 0.1 });
  mac.add(scr.m);

  const N = 10;
  const RC = 4.4;
  const HC = 6.0;
  const pw = 2 * RC * Math.sin(Math.PI / N);
  const panels = [];
  const panelL = new Lines(accent);
  panelL.keyFn = (x, y) => y;
  panelL.xy(rrect(pw - 0.08, HC, 0.04, 1, 0, HC / 2), 0);
  for (let i = 1; i < 6; i++) panelL.seg(-pw / 2 + (pw * i) / 6, 0, 0, -pw / 2 + (pw * i) / 6, HC, 0);
  for (let i = 1; i < 6; i++) panelL.seg(-pw / 2, (HC * i) / 6, 0, pw / 2, (HC * i) / 6, 0);
  panelL.color(INK);
  for (let i = 0; i < 4; i++) {
    const x = -pw / 2 + 0.15 + i * 0.6;
    const y = 0.6 + ((i * 1.7) % 4.6);
    panelL.seg(x, y, 0.01, x + 0.3, y + 0.3, 0.01);
    panelL.seg(x + 0.08, y, 0.01, x + 0.38, y + 0.3, 0.01);
  }
  for (const [x, y] of [
    [-pw / 2 + 0.12, 0.12],
    [pw / 2 - 0.12, 0.12],
    [-pw / 2 + 0.12, HC - 0.12],
    [pw / 2 - 0.12, HC - 0.12],
  ])
    panelL.xy(arc(0.06, 8, 0, TAU, x, y), 0.01);
  const panelGeo = panelL.geometry();
  const panelMat = lineMat({ near: 60, far: 170, reveal: 0, shimmer: 0.2 });
  for (let k = 0; k < N; k++) {
    const a = (TAU * k) / N;
    const holder = new Group();
    holder.position.set(Math.sin(a) * RC * Math.cos(Math.PI / N), 0, Math.cos(a) * RC * Math.cos(Math.PI / N));
    holder.rotation.y = a;
    const hinge = new Group();
    holder.add(hinge);
    const m = new LineSegments(panelGeo, panelMat);
    m.frustumCulled = false;
    hinge.add(m);
    group.add(holder);
    panels.push(hinge);
  }
  // dome
  const dome = new Lines(mix3(accent, INK, 0.3));
  for (let j = 0; j < 20; j++) {
    const th = (TAU * j) / 20;
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const phi = (Math.PI / 2) * (i / 10);
      pts.push([Math.cos(th) * Math.cos(phi) * RC, HC + Math.sin(phi) * 2.2, Math.sin(th) * Math.cos(phi) * RC]);
    }
    dome.poly(pts);
  }
  for (const f of [0.3, 0.6, 0.85]) {
    const phi = (Math.PI / 2) * f;
    dome.xz(arc(Math.cos(phi) * RC, 60), HC + Math.sin(phi) * 2.2);
  }
  const domeM = mesh(dome, { shimmer: 0.2 });
  group.add(domeM.m);

  // lock ring
  const ring = new Lines(accent);
  ring.keyFn = (x, y, z) => Math.atan2(z, x);
  ring.xz(arc(1, 120), 0);
  ring.xz(arc(1.04, 120), 0);
  for (let i = 0; i < 60; i++) {
    const a = (TAU * i) / 60;
    ring.seg(Math.cos(a), 0, Math.sin(a), Math.cos(a) * 1.07, i % 5 ? 0 : 0.08, Math.sin(a) * 1.07);
  }
  const ringM = mesh(ring, { shimmer: 0.3 });
  ringM.m.position.y = HC * 0.52;
  group.add(ringM.m);

  // padlock
  const lock = new Group();
  lock.position.set(0, HC * 0.52, RC + 0.9);
  group.add(lock);
  const body = new Lines(accent);
  const br = rrect(1.6, 1.25, 0.2, 4);
  body.xy(br, 0.14);
  body.xy(br, -0.14);
  br.forEach((p, i) => {
    if (i % 2 === 0) body.seg(p[0], p[1], 0.14, p[0], p[1], -0.14);
  });
  body.xy(arc(0.16, 16, 0, TAU, 0, 0.1), 0.16);
  body.xy(
    [
      [-0.06, 0.0],
      [-0.1, -0.35],
      [0.1, -0.35],
      [0.06, 0.0],
    ],
    0.16,
  );
  body.color(INK);
  for (let i = 0; i < 4; i++) body.seg(-0.6 + i * 0.4, -0.5, 0.16, -0.45 + i * 0.4, -0.5, 0.16);
  const bodyM = mesh(body, { shimmer: 0 });
  lock.add(bodyM.m);
  const shackle = new Group();
  lock.add(shackle);
  const sh = new Lines(accent);
  const sa = arc(0.5, 24, 0, Math.PI, 0, 0.95).map(([x, y]) => [x, y, 0]);
  sh.poly([[0.5, 0.6, 0], ...sa, [-0.5, 0.6, 0]]);
  sh.poly([[0.38, 0.6, 0], ...arc(0.38, 24, 0, Math.PI, 0, 0.95).map(([x, y]) => [x, y, 0]), [-0.38, 0.6, 0]]);
  const shM = mesh(sh, { shimmer: 0 });
  shackle.add(shM.m);

  let snapped = false;
  let flash = 0;
  const callouts = [
    { obj: lock, local: new Vector3(0.8, 0.9, 0), name: 'Nothing runs without your yes', sub: 'Allow / Deny' },
    { obj: mac, local: new Vector3(-2.2, MY + 1.2, 0.2), name: 'Keychain', sub: '****a91f', minor: true, side: 'left', len: 40 },
  ];
  return {
    group,
    focus: new Vector3(0, 3.4, 0),
    callouts,
    mats: [s.mat, scr.mat, panelMat, domeM.mat, ringM.mat, bodyM.mat, shM.mat],
    update(ctx) {
      const r = ctx.rev;
      s.mat.uniforms.uReveal.value = r * 1.02;
      scr.mat.uniforms.uReveal.value = r * 1.02;
      panelMat.uniforms.uReveal.value = clamp(r * 1.3, 0, 1.02);
      const close = smoothstep(ctx.d, -0.5, -0.06);
      panelMat.uniforms.uOpacity.value = 0.3 + 0.7 * close;
      panels.forEach((h, k) => {
        const c = easeIO((close - k * 0.035) / (1 - 9 * 0.035));
        h.rotation.x = lerp(0.95, 0, c) + Math.sin(ctx.time * 1.4 + k) * 0.03 * (1 - c);
      });
      domeM.mat.uniforms.uReveal.value = clamp((close - 0.7) / 0.3, 0, 1.02);
      const rr = lerp(6.4, RC + 0.35, easeIO(close));
      ringM.m.scale.setScalar(rr);
      ringM.m.rotation.y += ctx.dt * (0.6 - close * 0.45);
      ringM.mat.uniforms.uReveal.value = r * 1.02;
      const sn = clamp((close - 0.88) / 0.12, 0, 1);
      // overshoot snap
      const back = 1 - Math.pow(1 - sn, 3) * Math.cos(sn * 6);
      shackle.position.y = 0.55 * (1 - clamp(back, 0, 1.1));
      shackle.rotation.y = (1 - sn) * 0.9;
      if (sn >= 1 && !snapped) {
        snapped = true;
        flash = 1;
      }
      if (sn < 0.5) snapped = false;
      flash = Math.max(0, flash - ctx.dt * 1.8);
      const boost = 1 + flash * 1.6;
      bodyM.mat.uniforms.uReveal.value = r * 1.02;
      shM.mat.uniforms.uReveal.value = r * 1.02;
      bodyM.mat.uniforms.uOpacity.value = boost;
      shM.mat.uniforms.uOpacity.value = boost;
      ringM.mat.uniforms.uOpacity.value = 0.8 + flash;
      lock.rotation.y = Math.sin(ctx.time * 0.8) * 0.12;
    },
  };
}

// ---------------------------------------------------------------- 06 TUNE
export function lmTune(accent) {
  const group = new Group();
  const rows = [9, 10, 9, 10, 9, 10, 9, 8]; // 74
  const sx = 1.06;
  const sy = 0.8;
  const H = rows.length * sy;
  const items = [];
  rows.forEach((n, r) => {
    for (let c = 0; c < n; c++) {
      const x = (c - (n - 1) / 2) * sx;
      const y = 0.9 + (rows.length - 1 - r) * sy;
      items.push({ x, y, n: (c + (10 - n) / 2) / 9, r });
    }
  });
  const wall = new Lines(mix3(accent, INK, 0.25));
  wall.jitter = 0.5;
  const W = 11.6;
  wall.xy(rrect(W, H + 1.6, 0.2, 4, 0, 0.9 + H / 2 - 0.1), 0);
  wall.xy(rrect(W + 0.3, H + 1.9, 0.26, 4, 0, 0.9 + H / 2 - 0.1), -0.3);
  wall.seg(-W / 2, 0.9 + H + 0.1, 0, W / 2, 0.9 + H + 0.1, 0);
  for (let i = 0; i < 6; i++) wall.seg(-W / 2 + 0.4 + i * 0.5, 0.9 + H + 0.35, 0, -W / 2 + 0.75 + i * 0.5, 0.9 + H + 0.35, 0);
  for (let i = 0; i < 12; i++) wall.seg(-W / 2, 0.3 + i * 0.62, -0.3, W / 2, 0.3 + i * 0.62, -0.3);
  wall.color(accent);
  for (const it of items) {
    wall.xy(rrect(0.74, 0.34, 0.17, 5, it.x, it.y), 0.02);
    wall.color(INK);
    wall.seg(it.x - 0.3, it.y - 0.3, 0.02, it.x - 0.3 + 0.18 + (Math.abs(it.x * 7 + it.y * 3) % 0.3 + 0.3) * 0.6, it.y - 0.3, 0.02);
    wall.color(accent);
  }
  // legs
  for (const x of [-W / 2 + 0.8, W / 2 - 0.8]) {
    wall.seg(x, 0.3 - 0.85, 0, x, 0, 0);
    wall.seg(x - 0.5, 0, 0.4, x + 0.5, 0, -0.4);
  }
  const wm = mesh(wall, { shimmer: 0.15 });
  group.add(wm.m);

  // knobs: one geometry, positions written each frame
  const K = new Lines(INK);
  const knob = ngon(12, 0.12);
  for (const it of items) K.xy(knob.map(([x, y]) => [it.x + x, it.y + y]), 0.04, 0);
  const km = mesh(K, { reveal: 1.02, shimmer: 0 });
  group.add(km.m);
  const kpos = km.m.geometry.getAttribute('position');
  const kcol = km.m.geometry.getAttribute('aCol');
  const basePos = Float32Array.from(kpos.array);
  const per = 24; // 12 segments x 2 vertices
  const rnd = rng(74);
  const start = items.map(() => rnd() < 0.4);
  const preset = items.map((_, i) => (i * 7) % 5 < 3);
  const cur = items.map((_, i) => (start[i] ? 1 : 0));
  const flick = items.map(() => 0);
  const on = mix3(accent, [1, 1, 1], 0.2);
  const off = INK.map((v) => v * 0.35);
  let ft = 0;
  const callouts = [
    { obj: group, local: new Vector3(W / 2 - 0.3, 0.9 + H + 0.4, 0), name: '74 switches · 1 preset', sub: 'the Lab' },
    { obj: group, local: new Vector3(W / 2 - 0.8, 0.5, 0.1), name: 'Recommended', sub: 'import / export', minor: true, len: 30 },
  ];
  return {
    group,
    count: items.length,
    focus: new Vector3(0, 0.9 + H / 2, 0),
    callouts,
    mats: [wm.mat, km.mat],
    update(ctx) {
      const r = ctx.rev;
      wm.mat.uniforms.uReveal.value = r * 1.02;
      km.mat.uniforms.uOpacity.value = clamp(r * 2 - 0.8, 0, 1);
      const wave = smoothstep(ctx.d, -0.42, 0.3) * 1.25;
      ft += ctx.dt;
      if (ft > 0.18 && !ctx.calm) {
        ft = 0;
        flick[Math.floor(rnd() * items.length)] = 0.7;
      }
      const k = 1 - Math.exp(-ctx.dt * 12);
      items.forEach((it, i) => {
        const passed = it.n * 0.9 + it.r * 0.015 < wave;
        let target = passed ? preset[i] : start[i];
        if (flick[i] > 0) {
          flick[i] -= ctx.dt;
          target = !target;
        }
        cur[i] += ((target ? 1 : 0) - cur[i]) * k;
        const dx = (cur[i] - 0.5) * 0.38;
        const c = mix3(off, on, cur[i]);
        for (let v = 0; v < per; v++) {
          const idx = i * per + v;
          kpos.array[idx * 3] = basePos[idx * 3] + dx;
          kcol.array[idx * 3] = c[0];
          kcol.array[idx * 3 + 1] = c[1];
          kcol.array[idx * 3 + 2] = c[2];
        }
      });
      kpos.needsUpdate = true;
      kcol.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- 07 GET
export function lmGet(accent) {
  const p = makePhone(accent, { chat: false });
  const { group, tilt } = p;
  const T = new Lines(lin('#FFFFFF'));
  T.keyFn = (x) => x;
  const z = PD / 2 + 0.04;
  for (const o of [-0.03, 0, 0.03]) {
    T.xy(
      [
        [-0.75, 0.35 + o],
        [-0.2, -0.25 + o],
        [0.85, 0.95 + o],
      ],
      z,
    );
  }
  const tick = mesh(T, { shimmer: 0 });
  tilt.add(tick.m);
  const ring = new Lines(accent);
  ring.keyFn = (x, y) => Math.atan2(y, x);
  ring.xy(arc(1.25, 64, 0, TAU, 0, 0.3), z);
  ring.xy(arc(1.32, 64, 0, TAU, 0, 0.3), z);
  ring.color(INK);
  for (let i = 0; i < 3; i++) ring.seg(-0.8 + i * 0.1, -1.6 - i * 0.22, z, 0.8 - i * 0.3, -1.6 - i * 0.22, z);
  const ringM = mesh(ring, { shimmer: 0 });
  tilt.add(ringM.m);
  // ripples on the plate
  const ripples = [];
  for (let i = 0; i < 3; i++) {
    const R = new Lines(accent);
    R.xz(arc(1, 72), 0);
    const m = mesh(R, { reveal: 1.02, shimmer: 0 });
    m.m.position.y = -PH / 2 - 1.05;
    tilt.add(m.m);
    ripples.push(m);
  }
  const callouts = [{ obj: tilt, local: new Vector3(PW / 2, 0.6, 0.2), name: 'Landed', sub: 'in your pocket' }];
  const screen = new Vector3(0, 0.3, z);
  return {
    group,
    tilt,
    screen,
    focus: new Vector3(0, PH / 2 + 1.1, 0),
    callouts,
    mats: [...p.mats, tick.mat, ringM.mat, ...ripples.map((r) => r.mat)],
    update(ctx) {
      const r = ctx.rev;
      p.mats[0].uniforms.uReveal.value = r * 1.02;
      p.ground.uniforms.uReveal.value = clamp(r * 1.3 - 0.1, 0, 1.02);
      const land = ctx.land;
      tick.mat.uniforms.uReveal.value = land * 1.02;
      tick.mat.uniforms.uOpacity.value = 1.6;
      ringM.mat.uniforms.uReveal.value = clamp(land * 1.4 - 0.2, 0, 1.02);
      ripples.forEach((m, i) => {
        const ph = (ctx.time * 0.45 + i / 3) % 1;
        m.m.scale.setScalar(1.5 + ph * 5.5);
        m.mat.uniforms.uOpacity.value = (1 - ph) * 0.8 * clamp(land * 2, 0, 1);
      });
      tilt.rotation.y = lerp(tilt.rotation.y, ctx.px * 0.3 * (1 - land), 0.06);
      tilt.rotation.x = lerp(tilt.rotation.x, -ctx.py * 0.12, 0.06);
      tilt.position.y = PH / 2 + 1.1 + Math.sin(ctx.time * 0.9) * 0.1 * (1 - land);
    },
  };
}

// Line count helper for the console report
export function countSegments(group) {
  let n = 0;
  group.traverse((o) => {
    if (o.isLineSegments) n += o.geometry.getAttribute('position').count / 2;
  });
  return n;
}
export { BufferAttribute };
