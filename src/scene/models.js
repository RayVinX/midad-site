// Procedural low-poly set pieces. Everything is greyscale: the brightness of a surface is
// how much "ink" the ASCII pass draws there. No model files.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Vector2,
  Vector3,
} from 'three';

const grey = (v) => new Color(v, v, v);
const lambert = (v) => new MeshLambertMaterial({ color: grey(v) });
const basic = (v, extra = {}) => new MeshBasicMaterial({ color: grey(v), ...extra });
const { clamp, lerp, smoothstep } = MathUtils;
const ease = (t) => t * t * (3 - 2 * t);
const seg = (x, a, b) => clamp((x - a) / (b - a), 0, 1);

// Thin square bars along line segments: lines that stay visible after cell sampling.
function barGeometry(segments, t = 0.035) {
  const positions = [];
  const index = [];
  const up = new Vector3();
  const side = new Vector3();
  const dir = new Vector3();
  let base = 0;
  for (const [a, b] of segments) {
    const A = new Vector3(...a);
    const B = new Vector3(...b);
    dir.subVectors(B, A).normalize();
    up.set(0, 1, 0);
    if (Math.abs(dir.y) > 0.95) up.set(1, 0, 0);
    side.crossVectors(dir, up).normalize().multiplyScalar(t / 2);
    up.crossVectors(side, dir).normalize().multiplyScalar(t / 2);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const P of [A, B]) {
      for (const [cx, cy] of corners) {
        positions.push(
          P.x + side.x * cx + up.x * cy,
          P.y + side.y * cx + up.y * cy,
          P.z + side.z * cx + up.z * cy,
        );
      }
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      index.push(base + i, base + j, base + 4 + j, base + i, base + 4 + j, base + 4 + i);
    }
    index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    index.push(base + 4, base + 5, base + 6, base + 4, base + 6, base + 7);
    base += 8;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}

function boxEdges(w, h, d, ox = 0, oy = 0, oz = 0) {
  const x = w / 2, y = h / 2, z = d / 2;
  const v = (sx, sy, sz) => [ox + sx * x, oy + sy * y, oz + sz * z];
  const s = [];
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) s.push([v(-1, sy, sz), v(1, sy, sz)]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.push([v(sx, -1, sz), v(sx, 1, sz)]);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) s.push([v(sx, sy, -1), v(sx, sy, 1)]);
  return s;
}

function rectEdges(w, h) {
  const x = w / 2, y = h / 2;
  return [
    [[-x, -y, 0], [x, -y, 0]],
    [[x, -y, 0], [x, y, 0]],
    [[x, y, 0], [-x, y, 0]],
    [[-x, y, 0], [-x, -y, 0]],
  ];
}

function polyRing(sides, radius, z, rot = 0) {
  const out = [];
  for (let i = 0; i < sides; i++) {
    const a0 = rot + (i / sides) * Math.PI * 2;
    const a1 = rot + ((i + 1) / sides) * Math.PI * 2;
    out.push([
      [Math.cos(a0) * radius, Math.sin(a0) * radius, z],
      [Math.cos(a1) * radius, Math.sin(a1) * radius, z],
    ]);
  }
  return out;
}

const bar = (w, h, d, v, x, y, z) => {
  const m = new Mesh(new BoxGeometry(w, h, d), basic(v));
  m.position.set(x, y, z);
  return m;
};

// ---------------------------------------------------------------- phone
export function makePhone({ interactive = true, chat = true } = {}) {
  const group = new Group();
  const tilt = new Group();
  group.add(tilt);
  tilt.add(new Mesh(new BoxGeometry(1.8, 3.6, 0.16), lambert(0.3)));
  tilt.add(new Mesh(barGeometry(boxEdges(1.8, 3.6, 0.16), 0.045), basic(1)));
  const screen = new Mesh(new PlaneGeometry(1.58, 3.3), basic(0.04));
  screen.position.z = 0.085;
  tilt.add(screen);
  tilt.add(bar(0.5, 0.06, 0.02, 0.8, 0, 1.52, 0.1));

  const bubbles = [
    bar(1.0, 0.26, 0.02, 0.85, -0.25, 1.0, 0.1),
    bar(0.8, 0.26, 0.02, 0.7, 0.3, 0.6, 0.1),
    bar(1.1, 0.26, 0.02, 0.85, -0.2, 0.05, 0.1),
    bar(0.6, 0.26, 0.02, 0.7, 0.4, -0.35, 0.1),
  ];
  bubbles.forEach((b) => {
    b.visible = chat;
    tilt.add(b);
  });
  // the line being typed
  const typed = bar(1, 0.1, 0.02, 1, 0, -1.35, 0.1);
  typed.visible = chat;
  tilt.add(typed);
  tilt.add(new Mesh(barGeometry(rectEdges(1.4, 0.34).map(([a, b]) => [[a[0], a[1] - 1.35, 0.1], [b[0], b[1] - 1.35, 0.1]]), 0.03), basic(0.9)));

  const tick = new Group();
  tick.add(
    new Mesh(
      barGeometry([
        [[-0.5, 0.0, 0], [-0.15, -0.38, 0]],
        [[-0.15, -0.38, 0], [0.55, 0.45, 0]],
      ], 0.3),
      basic(1),
    ),
  );
  tick.userData.base = 1.35;
  tick.position.z = 0.12;
  tick.scale.setScalar(0.0001);
  tilt.add(tick);

  const state = { tilt: 0 };
  return {
    group,
    tick,
    screen,
    update(ctx, local) {
      if (!chat) screen.material.color.setScalar(0.04 + 0.03 * seg(local, 0.55, 0.85));
      const idle = Math.sin(ctx.time * 0.6) * 0.06;
      const px = interactive ? ctx.pointer.x : 0;
      const py = interactive ? ctx.pointer.y : 0;
      tilt.rotation.y = lerp(tilt.rotation.y, px * 0.6 - 0.35 + idle, 0.1);
      tilt.rotation.x = lerp(tilt.rotation.x, -py * 0.3 + 0.08, 0.1);
      state.tilt = local;
      typed.scale.x = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(ctx.time * 1.7));
      typed.position.x = -0.7 + typed.scale.x * 0.5;
      if (chat) bubbles.forEach((b, i) => {
        b.visible = i < 1 + Math.floor(seg(local, 0.1, 0.6) * 3.99);
      });
    },
  };
}

// ---------------------------------------------------------------- ink drop
export function makeDrop() {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const th = -Math.PI / 2 + (i / 14) * (Math.PI * 0.62);
    pts.push(new Vector2(Math.max(Math.cos(th) * 0.5, 0.0001), Math.sin(th) * 0.5));
  }
  pts.push(new Vector2(0.28, 0.46), new Vector2(0.12, 0.8), new Vector2(0.0001, 1.15));
  const geo = new LatheGeometry(pts, 12);
  const mat = new MeshLambertMaterial({ color: grey(1), emissive: grey(0.45) });
  const body = new Mesh(geo, mat);
  const group = new Group();
  group.add(body);
  const orbs = new Group();
  const orbGeo = new IcosahedronGeometry(0.2, 1);
  const orbMat = new MeshLambertMaterial({ color: grey(1), emissive: grey(0.4) });
  const orbList = [];
  for (let i = 0; i < 7; i++) {
    const m = new Mesh(orbGeo, orbMat);
    orbs.add(m);
    orbList.push(m);
  }
  group.add(orbs);
  return {
    group,
    body,
    orbs,
    orbList,
    // spread 0..1: orbs leave the drop and orbit
    update(ctx, spread) {
      orbs.visible = spread > 0.01;
      orbList.forEach((m, i) => {
        const a = ctx.time * (0.5 + (i % 3) * 0.15) + (i / orbList.length) * Math.PI * 2;
        const r = 2.6 * spread * (0.7 + (i % 2) * 0.35);
        m.position.set(Math.cos(a) * r, Math.sin(a * 0.8) * r * 0.45, Math.sin(a) * r * 0.7);
        m.scale.setScalar(0.5 + spread * 0.9);
      });
      body.scale.setScalar(lerp(1, 0.6, spread));
    },
  };
}

// ---------------------------------------------------------------- ring tunnels
export const RING_Z = [0, -8, -16, -24];

export function makeTunnel() {
  const group = new Group();
  const rings = [];
  const sides = [6, 4, 8, 5];
  RING_Z.forEach((z, i) => {
    const mat = basic(0.75);
    const outer = new Mesh(barGeometry(polyRing(sides[i], 3.2, z, i * 0.4), 0.09), mat);
    const inner = new Mesh(barGeometry(polyRing(sides[i], 2.7, z, i * 0.4), 0.05), mat);
    const r = new Group();
    r.add(outer, inner);
    group.add(r);
    rings.push({ group: r, mat });
  });
  // long rails joining the rings
  const rails = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    rails.push([[Math.cos(a) * 3.2, Math.sin(a) * 3.2, 14], [Math.cos(a) * 3.2, Math.sin(a) * 3.2, -40]]);
  }
  group.add(new Mesh(barGeometry(rails, 0.035), basic(0.3)));
  // packets flowing through
  const packets = [];
  for (let i = 0; i < 16; i++) {
    const m = new Mesh(new BoxGeometry(0.28, 0.28, 0.5), basic(1));
    group.add(m);
    packets.push({ m, a: (i / 16) * Math.PI * 2 * 3, speed: 5 + (i % 4) * 1.6, off: i * 3.1 });
  }
  return {
    group,
    rings,
    update(ctx, active) {
      rings.forEach((r, i) => {
        const on = i === active;
        r.mat.color.setScalar(on ? 1 : 0.55);
        r.group.scale.setScalar(on ? 1 + Math.sin(ctx.time * 5) * 0.015 : 1);
      });
      packets.forEach((p) => {
        const z = 14 - ((p.off + ctx.time * p.speed) % 54);
        p.m.position.set(Math.cos(p.a) * 1.6, Math.sin(p.a) * 1.6, z);
      });
    },
  };
}

// ---------------------------------------------------------------- laptop
export function makeMac() {
  const group = new Group();
  const base = new Mesh(new BoxGeometry(3.8, 0.14, 2.6), lambert(0.3));
  base.position.y = -1.1;
  group.add(base);
  const be = new Mesh(barGeometry(boxEdges(3.8, 0.14, 2.6, 0, -1.1, 0), 0.04), basic(0.95));
  group.add(be);
  // keyboard rows
  const keys = [];
  for (let r = 0; r < 4; r++) keys.push([[-1.55, -1.02, -0.5 + r * 0.38], [1.55, -1.02, -0.5 + r * 0.38]]);
  group.add(new Mesh(barGeometry(keys, 0.05), basic(0.6)));
  group.add(new Mesh(barGeometry([[[-0.5, -1.02, 0.98], [0.5, -1.02, 0.98]]], 0.05), basic(0.6)));

  const hinge = new Group();
  hinge.position.set(0, -1.03, -1.3);
  hinge.rotation.x = -1.75;
  group.add(hinge);
  const lid = new Mesh(new BoxGeometry(3.8, 0.1, 2.5), lambert(0.3));
  lid.position.z = 1.25;
  hinge.add(lid);
  hinge.add(new Mesh(barGeometry(boxEdges(3.8, 0.1, 2.5, 0, 0, 1.25), 0.045), basic(1)));
  const scr = new Mesh(new PlaneGeometry(3.4, 2.1), basic(0.04));
  scr.rotation.x = Math.PI / 2;
  scr.position.set(0, -0.056, 1.25);
  hinge.add(scr);
  // text lines on the screen
  const lines = [];
  for (let i = 0; i < 6; i++) {
    const w = 1.0 + ((i * 37) % 10) * 0.18;
    const m = bar(w, 0.02, 0.07, 0.75, -1.6 + w / 2, -0.07, 0.35 + i * 0.3);
    hinge.add(m);
    lines.push(m);
  }
  // agents: small cursors moving over the screen
  const cursors = [];
  for (let i = 0; i < 3; i++) {
    const m = bar(0.2, 0.03, 0.2, 1, 0, -0.08, 1.2);
    hinge.add(m);
    cursors.push(m);
  }
  return {
    group,
    hinge,
    update(ctx) {
      cursors.forEach((c, i) => {
        const t = ctx.time * (0.6 + i * 0.25) + i * 2.1;
        c.position.x = Math.sin(t * 1.3) * 1.35;
        c.position.z = 1.2 + Math.cos(t * 0.9 + i) * 0.8;
      });
      lines.forEach((l, i) => {
        l.visible = Math.sin(ctx.time * 1.1 + i * 1.9) > -0.7;
      });
    },
  };
}

// ---------------------------------------------------------------- glass cage
export function makeCage() {
  const group = new Group();
  const mac = makeMac();
  group.add(mac.group);
  const W = 5.6, H = 4.4, D = 4.2;
  const faces = [];
  const defs = [
    { n: [1, 0, 0], w: D, h: H, ry: Math.PI / 2, p: [W / 2, 0, 0] },
    { n: [-1, 0, 0], w: D, h: H, ry: -Math.PI / 2, p: [-W / 2, 0, 0] },
    { n: [0, 1, 0], w: W, h: D, rx: -Math.PI / 2, p: [0, H / 2 - 0.5, 0] },
    { n: [0, -1, 0], w: W, h: D, rx: Math.PI / 2, p: [0, -H / 2 - 0.5, 0] },
    { n: [0, 0, 1], w: W, h: H, p: [0, -0.5, D / 2] },
    { n: [0, 0, -1], w: W, h: H, ry: Math.PI, p: [0, -0.5, -D / 2] },
  ];
  for (const f of defs) {
    const g = new Group();
    const pane = new Mesh(new PlaneGeometry(f.w, f.h), basic(0.05, { side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    g.add(pane);
    g.add(new Mesh(barGeometry(rectEdges(f.w, f.h), 0.07), basic(0.95)));
    // a few glints
    g.add(new Mesh(barGeometry([[[-f.w * 0.3, f.h * 0.25, 0], [-f.w * 0.1, f.h * 0.4, 0]], [[-f.w * 0.2, f.h * 0.1, 0], [f.w * 0.05, f.h * 0.4, 0]]], 0.04), basic(0.6)));
    g.rotation.set(f.rx || 0, f.ry || 0, 0);
    g.userData = { n: new Vector3(...f.n), p: new Vector3(...f.p) };
    group.add(g);
    faces.push(g);
  }
  return {
    group,
    mac,
    update(ctx, closed) {
      mac.update(ctx);
      faces.forEach((g, i) => {
        const k = ease(seg(closed, i * 0.06, 0.6 + i * 0.06));
        g.position.copy(g.userData.p).addScaledVector(g.userData.n, (1 - k) * 4.5);
        g.visible = k > 0.001;
      });
    },
  };
}

// ---------------------------------------------------------------- switch wall
export const SWITCH_COUNT = 74;
export function makeWall() {
  const cols = 10, rows = 8, gap = 0.62;
  const group = new Group();
  const w = cols * gap + 0.4, h = rows * gap + 0.4;
  const back = new Mesh(new PlaneGeometry(w, h), lambert(0.07));
  back.position.z = -0.08;
  group.add(back);
  group.add(new Mesh(barGeometry(rectEdges(w, h), 0.07), basic(0.9)));

  const frames = new InstancedMesh(new BoxGeometry(0.46, 0.5, 0.08), lambert(0.4), SWITCH_COUNT);
  const levers = new InstancedMesh(new BoxGeometry(0.15, 0.3, 0.1), new MeshBasicMaterial({ color: 0xffffff }), SWITCH_COUNT);
  group.add(frames, levers);
  const dummy = new Object3D();
  const items = [];
  const white = grey(1), dim = grey(0.4);
  for (let k = 0; k < SWITCH_COUNT; k++) {
    const c = k % cols, r = Math.floor(k / cols);
    const x = (c - (cols - 1) / 2) * gap;
    const y = ((rows - 1) / 2 - r) * gap;
    dummy.position.set(x, y, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    frames.setMatrixAt(k, dummy.matrix);
    const start = ((k * 7) % 5) < 2 ? 0.55 : -0.55;
    items.push({ x, y, phase: (c + r * 0.7) / (cols + rows * 0.7), a0: start, on: null });
    levers.setColorAt(k, dim);
  }
  frames.instanceMatrix.needsUpdate = true;
  return {
    group,
    frames,
    levers,
    update(ctx, p) {
      // p 0..1: the flip wave sweeps across the wall
      const wave = lerp(-0.2, 1.35, p);
      let colorDirty = false;
      for (let k = 0; k < SWITCH_COUNT; k++) {
        const it = items[k];
        const f = smoothstep(wave, it.phase - 0.1, it.phase + 0.1);
        const a = lerp(it.a0, -it.a0, f);
        dummy.position.set(it.x, it.y, 0.1);
        dummy.rotation.set(a, 0, 0);
        dummy.updateMatrix();
        levers.setMatrixAt(k, dummy.matrix);
        const on = a > 0;
        if (on !== it.on) {
          it.on = on;
          levers.setColorAt(k, on ? white : dim);
          colorDirty = true;
        }
      }
      levers.instanceMatrix.needsUpdate = true;
      if (colorDirty && levers.instanceColor) levers.instanceColor.needsUpdate = true;
    },
  };
}

export { barGeometry, ease, seg };
