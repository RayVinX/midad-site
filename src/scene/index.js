// The journey world. Loaded lazily after first paint; drives one camera
// along the ink rail from the shared scroll state.
//
// Built in small steps that yield to the browser, so the page never freezes:
// the hero (rail, grid, phone, glyphs, bead) renders first and the other
// landmarks are added in the background.
import { Color, HalfFloatType, MathUtils, PerspectiveCamera, Scene, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { lin } from './lines.js';
import {
  ACCENTS,
  SPAN,
  accentAt,
  bead,
  bokeh,
  glyphAtlas,
  glyphField,
  glyphPackets,
  glyphSwirl,
  makeCurve,
  railAtZ,
  railX,
  streaks,
  worldLines,
} from './fx.js';
import { TUNNEL_GAP, TUNNEL_LEN, countSegments, lmAsk, lmGet, lmGuard, lmThink, lmTravel, lmTune, lmWork } from './landmarks.js';

const { clamp, lerp, smoothstep } = MathUtils;
const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const pause = () => new Promise((r) => setTimeout(r, 0));

// scroll time t -> camera rail position r (dwell at each stop)
const KEYS = [
  [-0.5, -0.24],
  [0.5, 0],
  [1.5, 1],
  [2.5, 2],
  [3.5, 3],
  [4.5, 4],
  [5.5, 5],
  [6.5, 6],
  [7.0, 6.13],
  [7.6, 6.19],
];
function railPos(t) {
  if (t <= KEYS[0][0]) return KEYS[0][1];
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [ta, ra] = KEYS[i];
    const [tb, rb] = KEYS[i + 1];
    if (t <= tb) {
      const f = (t - ta) / (tb - ta);
      return ra + (rb - ra) * (0.16 * f + 0.84 * easeIO(f));
    }
  }
  return KEYS[KEYS.length - 1][1];
}

const OFF = [5.6, 6.8, 0, 7.4, 7.6, 8.4, 0];
const AHEAD = [0.2, 0.2, 0.2, 0.2, 0.2, 0.21, 0.3];
const ZMOUTH = -2.2 * SPAN;

export async function createScene({ canvas, state, onFirstFrame, plain = false }) {
  const steps = [];
  let stepT = performance.now();
  const mark = (name) => {
    const now = performance.now();
    steps.push(`${name} ${Math.round(now - stepT)}`);
    stepT = now;
  };
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 700 || window.matchMedia('(pointer: coarse)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: !mobile && !plain, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext();
  let gpu = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    /* unknown */
  }
  state.gpu = gpu.replace(/^ANGLE \(|\)$/g, '').slice(0, 48);

  // pixel ratio: 2 desktop, 1.5 phone, 1.25 if a phone canvas gets large; 1 in plain mode
  const pickDpr = () => {
    if (plain) return 1;
    let d = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    if (mobile && window.innerWidth * window.innerHeight * d * d > 1.6e6) d = Math.min(d, 1.25);
    return d;
  };
  let dpr = pickDpr();
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  // background in working space; a clear colour gets encoded twice through the composer
  scene.background = new Color('#141210');
  const camera = new PerspectiveCamera(48, 1, 0.1, 420);

  let composer = null;
  let bloom = null;
  if (!plain) {
    const ext = renderer.extensions;
    const floatOK = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: floatOK ? HalfFloatType : UnsignedByteType, samples: mobile ? 0 : 4 }));
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new Vector2(256, 256), mobile ? 0.75 : 0.9, 0.32, 0.18);
    composer.addPass(bloom);
    if (!floatOK) bloom.enabled = false;
    composer.addPass(new OutputPass());
  }
  state.bloom = bloom && bloom.enabled ? 'on' : 'off';
  mark('renderer');

  // fonts for the glyph atlas (never waits long)
  try {
    await Promise.race([document.fonts.load('500 64px "IBM Plex Mono"'), new Promise((r) => setTimeout(r, 600))]);
  } catch {
    /* fall back to the system mono */
  }
  stepT = performance.now();

  const { at } = makeCurve();
  const rail = railAtZ;
  const acc = ACCENTS.map((h) => lin(h));
  const tmp = new Vector3();
  const camAt = new Vector3();
  const lms = [null, null, null, null, null, null, null];
  const allLineMats = [];
  const worldMats = [];
  const collect = (o) =>
    o.traverse((c) => {
      if ((c.isLineSegments || c.isLine) && c.material.uniforms?.uTime && !allLineMats.includes(c.material)) allLineMats.push(c.material);
    });
  const add = (o) => {
    scene.add(o);
    collect(o);
  };

  // where each landmark stands (known before it is built)
  const zones = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ z: i === 2 ? ZMOUTH - 20 : -(i + AHEAD[i]) * SPAN, side: 1 }));

  // ---- callouts (HTML, projected from 3D)
  const layer = document.querySelector('.callouts');
  const callouts = [];
  const addCallouts = (lm, i) => {
    lm.callouts.forEach((c) => {
      const el = document.createElement('div');
      el.className = `callout${c.side === 'left' ? ' left' : ''}${c.minor ? ' minor' : ''}`;
      const col = c.c !== undefined ? lm.tints[c.c] : acc[i];
      el.style.setProperty('--c', `rgb(${col.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})`);
      el.style.setProperty('--len', `${c.len || 56}px`);
      el.innerHTML = '<i class="c-dot"></i><i class="c-line"></i><span class="c-label"><b></b><span></span></span>';
      el.querySelector('b').textContent = c.name;
      el.querySelector('.c-label > span').textContent = c.sub;
      layer.appendChild(el);
      callouts.push({ c, el, stop: i, op: 0, last: '' });
    });
  };

  const BUILDERS = [
    () => lmAsk(acc[0]),
    () => lmThink(acc[1]),
    () => lmTravel(acc[2], rail, ZMOUTH),
    () => lmWork(acc[3]),
    () => lmGuard(acc[4]),
    () => lmTune(acc[5]),
    () => lmGet(acc[6]),
  ];
  const placeLandmark = (i) => {
    const lm = BUILDERS[i]();
    if (!lm.world) {
      const r = i + AHEAD[i];
      lm.group.position.set(railX(r) + OFF[i], 0, -r * SPAN);
      at(i, camAt);
      const ang = Math.atan2(camAt.x - lm.group.position.x, camAt.z - lm.group.position.z);
      lm.group.rotation.y = i === 6 ? 0 : ang * 0.62;
    }
    lm.group.updateMatrixWorld(true);
    lm.focusW = new Vector3();
    lm.focusW.copy(lm.focus);
    if (!lm.world) lm.group.localToWorld(lm.focusW);
    add(lm.group);
    addCallouts(lm, i);
    lms[i] = lm;
  };

  // ---- step 1: hero basics
  const world = worldLines(rail, zones, ['grid', 'guides', 'rail']);
  add(world.grid);
  add(world.guides);
  add(world.rail);
  worldMats.push(world.grid.material, world.guides.material);
  mark('world');
  await pause();
  stepT = performance.now();
  placeLandmark(0);
  mark('lm0');
  await pause();
  stepT = performance.now();
  const atlas = glyphAtlas();
  const fieldCount = mobile ? 900 : 1600;
  const field = glyphField(atlas, fieldCount, mobile);
  const swirl = glyphSwirl(atlas, mobile ? 260 : 480);
  const streak = streaks(mobile ? 260 : 520);
  const ink = bead();
  add(field);
  add(swirl);
  add(streak);
  add(ink.group);
  add(ink.trail);
  let orbs = null;
  let packets = null;
  mark('fx');

  // ---- sizing (debounced; ignores small height-only changes from the iOS address bar)
  let W = 1;
  let H = 1;
  let portrait = false;
  const resize = () => {
    W = window.innerWidth;
    H = window.innerHeight;
    portrait = H > W * 1.05;
    dpr = Math.min(dpr, pickDpr());
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(W, H);
    }
    camera.fov = portrait ? 64 : 48;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  };
  resize();
  let rzT = 0;
  const onResize = () => {
    clearTimeout(rzT);
    rzT = setTimeout(() => {
      if (window.innerWidth === W && Math.abs(window.innerHeight - H) < 120) return;
      resize();
    }, 180);
  };
  window.addEventListener('resize', onResize);

  // compile shaders without blocking where the browser supports it
  if (renderer.compileAsync) {
    stepT = performance.now();
    try {
      await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* compile on first render instead */
    }
    mark('compile');
  }

  // ---- context loss (iOS drops contexts under memory pressure)
  let lost = false;
  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    state.onContextLost?.();
  };
  const onRestored = () => {
    lost = false;
    resize();
    state.onContextRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);

  // ---- step 2: everything else, in the background
  let disposed = false;
  const background = (async () => {
    const order = [1, 2, 3, 4, 5, 6];
    await pause();
    const rest = worldLines(rail, zones, ['gates', 'slips']);
    add(rest.gates);
    add(rest.slips);
    worldMats.push(rest.gates.material, rest.slips.material);
    orbs = bokeh(rail, mobile ? 30 : 48);
    add(orbs.group);
    for (const i of order) {
      await pause();
      if (disposed) return;
      const s = performance.now();
      placeLandmark(i);
      steps.push(`lm${i} ${Math.round(performance.now() - s)}`);
      if (i === 2) {
        packets = glyphPackets(atlas, ZMOUTH, TUNNEL_LEN, TUNNEL_GAP, lms[2].tints);
        add(packets);
      }
    }
    if (renderer.compileAsync) {
      try {
        await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 2500))]);
      } catch {
        /* fine */
      }
    }
    state.segments = lms.map((lm) => countSegments(lm.group));
    state.switches = lms[5].count;
  })();

  // ---- quality ladder: never removes the scene
  let level = 0;
  let accMs = 0;
  let frames = 0;
  let lastStep = performance.now();
  const startAt = performance.now();
  const ladder = (ms, now) => {
    if (now < 3000 + startAt || document.hidden) return;
    accMs += ms;
    frames++;
    if (frames < 60) return;
    const avg = accMs / frames;
    accMs = 0;
    frames = 0;
    state.frameMs = avg;
    if (avg > 34 && now - lastStep > 2500 && level < 4) {
      level++;
      lastStep = now;
      if (level === 1) {
        dpr = Math.min(dpr, 1);
        resize();
      } else if (level === 2 && bloom) {
        bloom.enabled = false;
        state.bloom = 'off';
      } else if (level === 3) {
        field.geometry.setDrawRange(0, Math.floor(fieldCount / 2));
        streak.geometry.setDrawRange(0, streak.geometry.getAttribute('position').count / 2);
      } else if (level === 4) {
        dpr = 0.75;
        resize();
      }
      state.quality = level;
    }
  };

  // ---- per frame
  const look = new Vector3();
  const lookT = new Vector3();
  const pos = new Vector3();
  const beadPos = new Vector3();
  const beadTarget = new Vector3();
  const head = new Vector3();
  const tintC = new Color();
  const proj = new Vector3();
  let px = 0;
  let py = 0;
  let prevR = null;
  let speed = 0;
  let wSm = 0;
  let clock = 0;
  let frameN = 0;
  const ctx = { time: 0, dt: 0, rev: 0, d: 0, w: 0, px: 0, py: 0, route: -1, land: 0, calm: false };

  function frame(dtReal) {
    if (lost || disposed) return;
    const calm = !!state.calm;
    const idle = calm ? 0.45 : 1;
    const dt = dtReal * idle;
    clock += dt;
    const time = clock;
    const t = state.t;
    const r = railPos(t);
    px = lerp(px, calm ? 0 : state.px, 1 - Math.exp(-dtReal * 3));
    py = lerp(py, calm ? 0 : state.py, 1 - Math.exp(-dtReal * 3));
    if (prevR === null) prevR = r;
    const v = Math.abs(r - prevR) / Math.max(dtReal, 1e-3);
    prevR = r;
    speed = lerp(speed, v, 1 - Math.exp(-dtReal * 5));

    // which stop are we near
    const i = clamp(Math.round(t - 0.5), 0, 6);
    const d = t - (i + 0.5);
    let wl = 1 - smoothstep(Math.abs(d), 0.2, 0.5);
    if (i === 0 && d < 0) wl = 1;
    if (t > 6.9) wl = 1;
    const lm = lms[i];
    if (!lm) wl = 0; // not built yet: look down the rail
    wSm = lerp(wSm, wl, 1 - Math.exp(-dtReal * 6));

    // camera
    at(r, pos);
    at(r + 0.14, lookT);
    lookT.y -= 0.45;
    look.copy(lookT);
    if (lm) look.lerp(lm.focusW, wSm);
    if (portrait) {
      const fit = 1 + wSm * 0.55;
      pos.sub(look).multiplyScalar(fit).add(look);
    }
    pos.x += px * 0.8 + Math.sin(time * 0.37) * 0.12;
    pos.y += -py * 0.45 + Math.sin(time * 0.5) * 0.08;
    camera.position.copy(pos);
    camera.lookAt(look);
    const heroK = i === 0 ? smoothstep(-d, 0.45, 0.9) : 0;
    if (portrait) camera.setViewOffset(W, H, 0, wSm * (0.27 - 0.25 * heroK) * H, W, H);
    else camera.setViewOffset(W, H, -wSm * 0.17 * W, 0, W, H);

    // tints follow the trip
    const a = accentAt(clamp(t - 0.5, 0, 6));
    tintC.setRGB(0.55 + a[0] * 0.45, 0.55 + a[1] * 0.45, 0.55 + a[2] * 0.45);
    for (const m of worldMats) m.uniforms.uTint.value.copy(tintC);
    for (const m of allLineMats) m.uniforms.uTime.value = time;

    // follow-the-camera furniture
    world.grid.position.set(Math.round(pos.x / 2.5) * 2.5, 0, Math.round(pos.z / 2.5) * 2.5);
    world.guides.position.set(0, 0, Math.round(pos.z / 10) * 10);
    const scale = (H * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const fu = field.material.uniforms;
    fu.uTime.value = time;
    fu.uCamZ.value = pos.z;
    fu.uScale.value = scale;
    fu.uRate.value = calm ? 0.15 : 0.6 + speed * 6;
    fu.uAccent.value.setRGB(a[0], a[1], a[2]);
    const su = streak.material.uniforms;
    su.uCamZ.value = pos.z;
    su.uStretch.value = Math.min(calm ? 3 : 9, speed * (calm ? 8 : 22));
    su.uOpacity.value = Math.min(calm ? 0.3 : 0.9, (0.12 + speed * 1.6) * (calm ? 0.35 : 1));
    su.uColor.value.setRGB(a[0], a[1], a[2]);
    orbs?.update(time, pos);

    // landmarks
    ctx.time = time;
    ctx.dt = dt;
    ctx.px = px;
    ctx.py = py;
    ctx.calm = calm;
    ctx.route = state.route;
    for (let k = 0; k < 7; k++) {
      const L = lms[k];
      if (!L) continue;
      const dk = t - (k + 0.5);
      const visible = r > k - 1.7 && r < k + (k === 2 ? 0.98 : k === 6 ? 2 : 0.5);
      L.group.visible = visible;
      if (!visible) continue;
      let rev = clamp((dk + 0.78) / 0.55, 0, 1);
      if (k === 0) rev = Math.max(rev, clamp((performance.now() / 1000 - state.introAt) / 2.6, 0, 1));
      ctx.rev = rev;
      ctx.d = dk;
      ctx.land = k === 6 ? smoothstep(t, 6.62, 6.84) : 0;
      L.update(ctx);
    }

    // swirl around the active landmark
    const sw = swirl.material.uniforms;
    sw.uTime.value = time;
    sw.uScale.value = scale;
    if (lm) sw.uCenter.value.lerp(lm.focusW, 1 - Math.exp(-dtReal * 4));
    sw.uSpread.value = i === 2 ? 1.5 : 1;
    sw.uOpacity.value = lerp(sw.uOpacity.value, wl * (i === 2 ? 0.4 : calm ? 0.5 : 0.85), 1 - Math.exp(-dtReal * 3));
    sw.uColor.value.setRGB(...acc[i]);
    if (packets) {
      const pk = packets.material.uniforms;
      pk.uTime.value = time;
      pk.uScale.value = scale;
      pk.uOpacity.value = lms[2].group.visible ? clamp((t - 1.85) * 3, 0, 1) : 0;
    }

    // ink bead rides ahead on the rail, pulled to some stops
    const rb = r + 0.11;
    at(rb, beadPos);
    beadPos.y -= 0.35 + Math.sin(time * 2.2) * 0.08;
    beadPos.x += Math.sin(time * 1.3) * 0.12;
    let pull = 0;
    if (lm) {
      if (i === 0 || i === 2 || i === 5) {
        pull = wl * 0.28;
        beadTarget.copy(lm.focusW);
      } else if (i === 1) {
        pull = wl * 0.92;
        beadTarget.copy(lm.focusW);
      } else if (i === 3) {
        pull = wl * 0.55;
        beadTarget.set(0, 4.2, 0.3);
        lm.group.localToWorld(beadTarget);
      } else if (i === 4) {
        pull = wl * 0.5;
        beadTarget.set(0, 3.1, 5.6);
        lm.group.localToWorld(beadTarget);
      }
    }
    if (t > 6.2 && lms[6]) {
      pull = smoothstep(t, 6.3, 6.72);
      beadTarget.copy(lms[6].screen);
      lms[6].tilt.localToWorld(beadTarget);
    }
    beadPos.lerp(beadTarget, pull);
    ink.group.position.copy(beadPos);
    ink.wire.rotation.x += dt * 1.1;
    ink.wire.rotation.y += dt * 1.7;
    ink.halo.material.color.setRGB(a[0], a[1], a[2]);
    const fade = 1 - smoothstep(t, 6.8, 7.05);
    ink.halo.material.opacity = 0.22 * fade * (0.8 + 0.2 * Math.sin(time * 4));
    ink.core.material.opacity = 0.5 * fade;
    ink.group.visible = fade > 0.01;
    ink.trail.visible = fade > 0.01;
    const tp = ink.trail.geometry.getAttribute('position');
    const tc = ink.trail.geometry.getAttribute('aCol');
    at(rb, head);
    for (let k = 0; k < ink.N; k++) {
      at(rb - k * 0.0028, tmp);
      tmp.sub(head).multiplyScalar(1 - pull).add(beadPos);
      tmp.y += Math.sin(time * 3 - k * 0.35) * 0.04 * k * 0.1;
      tp.setXYZ(k, tmp.x, tmp.y, tmp.z);
      const f = Math.pow(1 - k / ink.N, 1.6) * fade;
      tc.setXYZ(k, a[0] * f, a[1] * f, a[2] * f);
    }
    tp.needsUpdate = true;
    tc.needsUpdate = true;

    // render (the composer also does the sRGB output step; plain mode encodes in the shaders)
    if (composer) composer.render(dtReal);
    else renderer.render(scene, camera);

    // the first frames must really draw: surface framebuffer problems so the caller can fall back
    if (frameN < 3) {
      const err = gl.getError();
      if (gl.isContextLost()) throw new Error('WebGL context lost on start');
      if (err === gl.INVALID_FRAMEBUFFER_OPERATION || err === gl.OUT_OF_MEMORY) throw new Error(`WebGL error ${err} on first frames`);
    }
    frameN++;

    // callouts follow their anchors
    camera.updateMatrixWorld();
    const kk = 1 - Math.exp(-dtReal * 5);
    for (const co of callouts) {
      const k = co.stop;
      const dk = t - (k + 0.5);
      let target = (1 - smoothstep(Math.abs(dk), 0.16, 0.36)) * (lms[k].group.visible ? 1 : 0);
      if (k === 0 && dk < 0) target = clamp((performance.now() / 1000 - state.introAt - 1.6) / 0.8, 0, 1) * (t < 0.2 ? 1 : 0);
      if (k === 6) target *= smoothstep(t, 6.55, 6.75);
      if (co.c.changed) {
        co.c.changed = false;
        co.lw = 0;
        co.el.querySelector('b').textContent = co.c.name;
        co.el.querySelector('.c-label > span').textContent = co.c.sub;
      }
      co.op += (target - co.op) * kk;
      if (co.op < 0.005) {
        if (co.last !== 'off') {
          co.el.style.opacity = '0';
          co.last = 'off';
        }
        continue;
      }
      proj.copy(co.c.local);
      co.c.obj.localToWorld(proj);
      proj.project(camera);
      const x = ((proj.x + 1) / 2) * W;
      const y = ((1 - proj.y) / 2) * H;
      // keep labels clear of the top bar (the label sits ~len px above the anchor)
      const topLimit = (portrait ? 190 : 140) + (co.c.len || 56);
      const vis = proj.z < 1 && Math.abs(proj.x) < 1.2 && y > topLimit && y < H - 60 ? 1 : 0;
      if (!co.lw) co.lw = co.el.querySelector('.c-label').offsetWidth || 160;
      const wantLeft = co.c.side === 'left' ? x - co.lw - 24 > 0 : x + co.lw + 24 > W;
      if (wantLeft !== co.isLeft) {
        co.isLeft = wantLeft;
        co.el.classList.toggle('left', wantLeft);
      }
      co.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      co.el.style.opacity = (co.op * vis).toFixed(3);
      co.el.style.setProperty('--draw', co.op.toFixed(3));
      co.last = 'on';
    }

    // blot origin: the phone screen at the end of the trip
    if (t > 6.3 && lms[6]) {
      proj.copy(lms[6].screen);
      lms[6].tilt.localToWorld(proj);
      proj.project(camera);
      state.blotX = ((proj.x + 1) / 2) * W;
      state.blotY = ((1 - proj.y) / 2) * H;
    }

    if (frameN === 1) onFirstFrame?.();
    ladder(dtReal * 1000, performance.now());
    state.speed = speed;
  }

  function dispose() {
    disposed = true;
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    callouts.forEach((co) => co.el.remove());
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    atlas.dispose();
    composer?.dispose?.();
    renderer.dispose();
  }

  return {
    frame,
    resize,
    dispose,
    steps,
    background,
    plain,
    get lost() {
      return lost;
    },
    get quality() {
      return { level, dpr, bloom: !!bloom?.enabled };
    },
  };
}
