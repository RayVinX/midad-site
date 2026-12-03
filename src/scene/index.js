// The 3D journey. Loaded lazily; everything here is optional enhancement.
import {
  AmbientLight,
  ColorManagement,
  DirectionalLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { makeAtlas, makePost } from './post.js';
import { RING_Z, ease, makeCage, makeDrop, makeMac, makePhone, makeTunnel, makeWall, seg } from './models.js';

const { clamp, lerp, smoothstep } = MathUtils;
const ZS = [0, -26, -52, -78, -104, -130, -156];
const N = 7;

// ---- camera and drop paths, keyed by scroll position u (stop i spans u in [i, i+1]) ----
const rel = (i, x, y, z) => [x, y, ZS[i] + z];
const v3 = (a) => new Vector3(a[0], a[1], a[2]);

const FIT_MOBILE = [1.1, 1.15, 1.15, 1.25, 1.3, 1.6, 1.1];

function cameraKeys() {
  const k = [];
  const add = (u, p, l, linear, stop) => k.push({ u, p: v3(p), l: v3(l), linear, f: FIT_MOBILE[stop] });
  const dwell = (i, p0, p1, look) => {
    add(i + 0.22, rel(i, ...p0), rel(i, ...look), true, i);
    add(i + 0.78, rel(i, ...p1), rel(i, ...look), false, i);
  };
  dwell(0, [0.3, 0.3, 13], [-0.6, 0.5, 12.2], [0, 0, 0]);
  dwell(1, [0, 0.6, 15], [1.2, 1.2, 14], [0, 0, 0]);
  // tunnel: fly straight through four rings, looking ahead
  add(2.22, rel(2, 0, 0, 12), rel(2, 0, 0, 0), true, 2);
  add(2.78, rel(2, 0, 0, -30), rel(2, 0, 0, -42), false, 2);
  dwell(3, [3.4, 1.8, 14.5], [-1.4, 1.3, 14], [0, -0.2, 0]);
  dwell(4, [4.2, 2.6, 19.5], [-3.2, 1.6, 19], [0, -0.4, 0]);
  dwell(5, [0, 0, 17.5], [1.6, 0.5, 16.5], [0, 0, 0]);
  dwell(6, [0.2, 0.3, 13], [0.4, 0.2, 12], [0, 0, 0]);
  return k;
}

function dropKeys(cam) {
  const k = [];
  const add = (u, p, s) => k.push({ u, p: v3(p), s, linear: false });
  add(0.22, rel(0, -1.7, 1.5, 0.9), 0.6);
  add(0.78, rel(0, -1.7, 0.3, 0.8), 0.6);
  add(1.22, rel(1, 0, 0, 0), 0.85);
  add(1.78, rel(1, 0, 0.1, 0), 0.85);
  // inside the tunnel the drop leads the camera
  add(2.22, [0, -0.4, cam[4].p.z - 6.5], 0.55);
  add(2.78, [0, -0.4, cam[5].p.z - 6.5], 0.55);
  add(3.22, rel(3, -0.9, 2.5, 0.8), 0.6);
  add(3.78, rel(3, 0.9, 2.5, 0.8), 0.6);
  add(4.22, rel(4, -1.2, 1.3, 1.0), 0.6);
  add(4.78, rel(4, -1.2, 1.5, 1.0), 0.6);
  add(5.22, rel(5, -3.3, 2.6, 1.0), 0.7);
  add(5.78, rel(5, 3.3, -2.6, 1.0), 0.7);
  add(6.22, rel(6, 0, 3.0, 1.6), 0.7);
  add(6.62, rel(6, 0, 0.1, 0.5), 0.2);
  add(6.78, rel(6, 0, 0.0, 0.3), 0.0);
  return k;
}

const fitOut = { v: 1 };
function sample(keys, u, outP, outL, outS) {
  let a = keys[0];
  let b = keys[0];
  let t = 0;
  if (u >= keys[keys.length - 1].u) {
    a = b = keys[keys.length - 1];
  } else if (u > keys[0].u) {
    let i = 0;
    while (keys[i + 1].u <= u) i++;
    a = keys[i];
    b = keys[i + 1];
    t = (u - a.u) / (b.u - a.u);
    if (!a.linear) t = ease(t);
  }
  outP.lerpVectors(a.p, b.p, t);
  if (a.f) fitOut.v = lerp(a.f, b.f, t);
  if (outL && a.l) outL.lerpVectors(a.l, b.l, t);
  if (outS) return lerp(a.s ?? 1, b.s ?? 1, t);
  return 0;
}

const hexToVec = (hex) => {
  const h = hex.trim().replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

function readPalette() {
  const probe = (theme) => {
    const el = document.createElement('div');
    el.setAttribute('data-theme', theme);
    el.style.display = 'none';
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const out = { paper: hexToVec(cs.getPropertyValue('--paper')), ink: hexToVec(cs.getPropertyValue('--ink')) };
    el.remove();
    return out;
  };
  return { light: probe('light'), night: probe('night') };
}

export async function startScene() {
  const root = document.documentElement;
  const canvas = document.getElementById('scene');
  const stops = [...document.querySelectorAll('.stop')];
  if (!canvas || stops.length !== N) throw new Error('scene: markup missing');

  ColorManagement.enabled = false;

  // The mono font is the glyph source: wait for it so the atlas is not drawn in a fallback.
  if (document.fonts?.load) {
    await Promise.race([
      document.fonts.load('500 40px "IBM Plex Mono"'),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }

  const noLadder = !!window.__MIDAD_NO_LADDER;
  const isPhone = () => window.innerWidth < 820;

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 140);
  scene.add(new AmbientLight(0xffffff, 1.9));
  const sun = new DirectionalLight(0xffffff, 3.2);
  sun.position.set(3, 5, 7);
  scene.add(sun);

  const atlas = makeAtlas('"IBM Plex Mono", ui-monospace, Menlo, monospace');
  const post = makePost(atlas);
  const postScene = new Scene();
  postScene.add(post.mesh);
  const postCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let rt = null;

  // ---- set pieces ----
  const phone = makePhone();
  const phoneEnd = makePhone({ interactive: false, chat: false });
  const drop = makeDrop();
  const tunnel = makeTunnel();
  const mac = makeMac();
  const cage = makeCage();
  const wall = makeWall();
  // drop is not a station: it travels on its own; stop 2 is the orb ring around it
  const stationGroups = [phone.group, null, tunnel.group, mac.group, cage.group, wall.group, phoneEnd.group];
  stationGroups.forEach((g, i) => {
    if (g) {
      g.position.set(0, 0, ZS[i]);
      scene.add(g);
    }
  });
  tunnel.group.position.z = ZS[2];
  scene.add(drop.group);

  const camKeys = cameraKeys();
  const dKeys = dropKeys(camKeys);

  // ---- state ----
  const ctx = { time: 0, pointer: { x: 0, y: 0 } };
  const target = { x: 0, y: 0 };
  const camP = new Vector3();
  const camL = new Vector3();
  const dropP = new Vector3();
  let tops = [];
  let heights = [];
  let palette = readPalette();
  let quality = { cell: 1, dpr: 1 };
  let journeyActive = false;
  let disposed = false;
  let lastFrame = 0;
  let frames = 0;
  let sumDt = 0;
  let ladderStage = 0;
  let textDark = false;
  let routeShown = -1;
  let routeStamp = 0;
  const cache = stops.map(() => ({ o: -1, y: 0, k: 0 }));
  const textEls = stops.map((s) => s.querySelector('.stop-text'));
  const headEls = stops.map((s) => s.querySelector('h2'));
  const routeItems = [...document.querySelectorAll('.routes li')];
  const nightStops = stops.filter((s) => s.getAttribute('data-theme') === 'night');

  // ---- sizing ----
  function applySize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const phoneMode = isPhone();
    const dprCap = (phoneMode ? 1.5 : 2) * quality.dpr;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const cellW = (phoneMode ? 10 : 9) * quality.cell;
    const cellH = cellW * (48 / 28);
    const k = Math.min(dpr, 1.5) * 0.5;
    if (rt) rt.dispose();
    rt = new WebGLRenderTarget(Math.round(w * k), Math.round(h * k), {
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      depthBuffer: true,
    });
    const u = post.uniforms;
    u.tScene.value = rt.texture;
    u.uRes.value.set(w, h);
    u.uCell.value.set(cellW, cellH);
    u.uLod.value = Math.max(0, Math.log2(cellW * k));
    u.uPortrait.value = phoneMode ? 1 : 0;
    camera.aspect = w / h;
    // push the object to the free side: right on desktop, upper part on phones
    if (phoneMode) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    camera.updateProjectionMatrix();
    measure();
  }

  function measure() {
    const sy = window.scrollY;
    tops = stops.map((s) => s.getBoundingClientRect().top + sy);
    heights = stops.map((s) => s.offsetHeight);
  }

  function computeU() {
    const y = window.scrollY + window.innerHeight / 2;
    let i = 0;
    for (let j = 0; j < N; j++) if (tops[j] <= y) i = j;
    return i + (y - tops[i]) / heights[i];
  }

  // ---- palette / theme ----
  function setPalette() {
    palette = readPalette();
    const base = root.getAttribute('data-theme') === 'night' ? palette.night : palette.light;
    const u = post.uniforms;
    u.uPaperA.value.set(...base.paper);
    u.uInkA.value.set(...base.ink);
    u.uPaperB.value.set(...palette.night.paper);
    u.uInkB.value.set(...palette.night.ink);
  }
  const themeObserver = new MutationObserver(setPalette);
  themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  // ---- wipe ----
  function wipeFor(u) {
    if (u < 1.55) return { out: 0, inn: 0, t: 0 };
    if (u < 2.25) return { out: 0, inn: 1, t: ease((u - 1.55) / 0.7) };
    if (u < 4.75) return { out: 1, inn: 1, t: 0 };
    if (u < 5.45) return { out: 1, inn: 0, t: ease((u - 4.75) / 0.7) };
    return { out: 0, inn: 0, t: 0 };
  }

  // ---- per-frame work ----
  const proj = new Vector3();
  function update(u, now) {
    ctx.time = now / 1000;
    ctx.pointer.x = lerp(ctx.pointer.x, target.x, 0.08);
    ctx.pointer.y = lerp(ctx.pointer.y, target.y, 0.08);

    sample(camKeys, u, camP, camL);
    const fit = isPhone() ? fitOut.v : 1;
    camP.sub(camL).multiplyScalar(fit).add(camL);
    camera.position.copy(camP);
    camera.lookAt(camL);
    camera.updateMatrixWorld();

    // which set piece is on stage
    const dropScale = sample(dKeys, u, dropP, null, true);
    stationGroups.forEach((g, i) => {
      if (g) g.visible = Math.abs(u - (i + 0.5)) < 0.62;
    });
    const spread = smoothstep(u, 1.12, 1.4) * (1 - smoothstep(u, 1.7, 1.95));
    drop.group.position.copy(dropP);
    drop.group.position.y += Math.sin(ctx.time * 2) * 0.07;
    drop.group.scale.setScalar(Math.max(dropScale, 0.0001));
    drop.group.visible = dropScale > 0.01;
    drop.update(ctx, spread);

    phone.update(ctx, u - 0);
    phoneEnd.update(ctx, u - 6);
    // the tick pops in as the drop lands, with a small overshoot
    const landed = seg(u, 6.58, 6.85);
    phoneEnd.tick.scale.setScalar(landed <= 0 ? 0.0001 : 1.8 * ease(landed) * (1 + 0.18 * Math.sin(landed * Math.PI)));

    // tunnel: count rings already passed (camera is looking down -z)
    const camZ = camP.z - ZS[2];
    let passed = 0;
    RING_Z.forEach((z) => {
      if (camZ < z) passed++;
    });
    const active = Math.min(3, passed);
    tunnel.update(ctx, active);
    mac.update(ctx);
    cage.update(ctx, seg(u, 4.05, 4.5));
    wall.update(ctx, seg(u, 5.22, 5.78));

    // ---- shader state ----
    const U = post.uniforms;
    U.uTime.value = ctx.time;
    const nearest = Math.round(u);
    const dist = Math.abs(u - nearest);
    let dissolve = 1 - smoothstep(dist, 0.0, 0.2);
    const fade = smoothstep(u, 0.0, 0.3) * (1 - smoothstep(u, 6.8, 7.0));
    dissolve = Math.max(dissolve, 1 - smoothstep(u, 0.0, 0.3), smoothstep(u, 6.8, 7.0));
    U.uDissolve.value = clamp(dissolve, 0, 1);
    U.uFade.value = fade;

    const w = wipeFor(u);
    U.uWipe.value = w.t;
    U.uOutDark.value = w.out;
    U.uInDark.value = w.inn;
    // blot grows from the ink drop
    proj.copy(drop.group.position).project(camera);
    const cx = clamp(proj.x * 0.5 + 0.5, 0.05, 0.95);
    const cy = clamp(proj.y * 0.5 + 0.5, 0.05, 0.95);
    const aspect = canvas.clientWidth / canvas.clientHeight;
    if (w.t === 0) {
      // keep the previous centre while idle
    } else {
      U.uWipeC.value.set(cx, cy);
    }
    const cc = U.uWipeC.value;
    const far = Math.hypot(Math.max(cc.x, 1 - cc.x) * aspect, Math.max(cc.y, 1 - cc.y));
    U.uMaxR.value = far + 0.15;
    // HTML words flip colour when the blot reaches them
    const textX = isPhone() ? 0.5 : 0.22;
    const textY = isPhone() ? 0.2 : 0.5;
    const tStar = Math.hypot((textX - cc.x) * aspect, textY - cc.y) / U.uMaxR.value;
    let dark;
    if (u < 1.55) dark = false;
    else if (u < 2.25) dark = w.t >= tStar;
    else if (u < 4.75) dark = true;
    else if (u < 5.45) dark = w.t < tStar;
    else dark = false;
    if (dark !== textDark) {
      textDark = dark;
      root.classList.toggle('ink-dark', dark);
    }

    updateText(u);
    updateRoutes(u, active, now);
  }

  function updateText(u) {
    for (let i = 0; i < N; i++) {
      const s = u - i;
      const el = textEls[i];
      const c = cache[i];
      if (!el) continue;
      if (s < -0.3 || s > 1.3) {
        if (c.o !== 0) {
          el.style.opacity = '0';
          c.o = 0;
        }
        continue;
      }
      const inn = smoothstep(s, 0.18, 0.36);
      const out = i === N - 1 ? 0 : smoothstep(s, 0.64, 0.82);
      const o = inn * (1 - out);
      const y = (1 - inn) * 26 - out * 26;
      // depth scroll: the headline rushes in from far away and passes through at the end
      const k = s < 0.5 ? 0.86 + 0.14 * smoothstep(s, 0.1, 0.36) : 1 + (i === N - 1 ? 0 : 0.16 * smoothstep(s, 0.64, 0.92));
      if (Math.abs(o - c.o) > 0.004 || Math.abs(y - c.y) > 0.2 || Math.abs(k - c.k) > 0.002) {
        el.style.opacity = o.toFixed(3);
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        headEls[i].style.transform = `scale(${k.toFixed(3)})`;
        c.o = o;
        c.y = y;
        c.k = k;
      }
    }
  }

  const LATENCY = [12, 18, 41, 76];
  function updateRoutes(u, active, now) {
    if (!routeItems.length) return;
    const on = u > 1.9 && u < 3.1;
    if (!on) return;
    if (active !== routeShown) {
      routeShown = active;
      routeItems.forEach((li, i) => li.classList.toggle('is-active', i === active));
    }
    if (now - routeStamp > 140) {
      routeStamp = now;
      const jitter = Math.round(Math.sin(now / 230) * 1.4 + Math.sin(now / 97) * 0.8);
      routeItems.forEach((item, i) => {
        const b = item.querySelector('[data-ms]');
        if (!b) return;
        b.textContent = i === active ? `${LATENCY[i] + jitter} ms` : `${LATENCY[i]} ms`;
      });
    }
  }

  // ---- render loop ----
  function render() {
    if (disposed) return;
    const now = performance.now();
    if (lastFrame) {
      const dt = now - lastFrame;
      if (dt < 500) {
        frames++;
        if (frames > 6) sumDt += dt;
        evaluateLadder();
      }
    }
    lastFrame = now;
    const u = computeU();
    update(u, now);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  let ladderStart = 0;
  let ladderCount = 0;
  function evaluateLadder() {
    if (noLadder || ladderStage > 2) return;
    if (!ladderStart && frames > 6) ladderStart = performance.now();
    if (!ladderStart) return;
    ladderCount++;
    if (performance.now() - ladderStart < 2000) return;
    const avg = sumDt / Math.max(1, ladderCount);
    ladderStart = 0;
    ladderCount = 0;
    sumDt = 0;
    frames = 0;
    if (avg <= 40) {
      ladderStage = 3; // good: stop measuring
      return;
    }
    ladderStage++;
    if (ladderStage === 1) {
      quality = { cell: 1.45, dpr: 0.7 };
      applySize();
    } else {
      fail();
    }
  }

  function fail() {
    teardown();
  }

  const tick = () => render();
  function setActive(on) {
    if (on === journeyActive || disposed) return;
    journeyActive = on;
    canvas.classList.toggle('is-off', !on);
    if (on && !document.hidden) {
      lastFrame = 0;
      gsap.ticker.add(tick);
    } else {
      gsap.ticker.remove(tick);
    }
    if (!on) {
      textDark = false;
      root.classList.remove('ink-dark');
    }
  }
  const onVisibility = () => {
    if (!journeyActive) return;
    if (document.hidden) gsap.ticker.remove(tick);
    else {
      lastFrame = 0;
      gsap.ticker.add(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  // ---- input ----
  const onPointer = (e) => {
    target.x = (e.clientX / window.innerWidth) * 2 - 1;
    target.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      applySize();
      ScrollTrigger.refresh();
    }, 120);
  };
  window.addEventListener('resize', onResize);

  const onGoto = (e) => {
    const i = e.detail.index;
    e.preventDefault();
    measure();
    const y = tops[i] + heights[i] * 0.5 - window.innerHeight / 2;
    if (lenis) lenis.scrollTo(y, { duration: 1.5 });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };
  document.addEventListener('midad:goto', onGoto);

  // ---- smooth scroll + scroll triggers ----
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ anchors: true, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  const lenisTick = (t) => lenis.raf(t * 1000);
  gsap.ticker.add(lenisTick);
  gsap.ticker.lagSmoothing(0);

  // ---- go ----
  const saved = nightStops.map((s) => s.getAttribute('data-theme'));
  let trigger = null;
  function teardown() {
    if (disposed) return;
    disposed = true;
    gsap.ticker.remove(tick);
    gsap.ticker.remove(lenisTick);
    trigger?.kill();
    ScrollTrigger.getAll().forEach((t) => t.kill());
    lenis.destroy();
    themeObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('midad:goto', onGoto);
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('resize', onResize);
    clearTimeout(resizeTimer);
    root.classList.remove('has-scene', 'ink-dark');
    nightStops.forEach((s, i) => s.setAttribute('data-theme', saved[i]));
    textEls.forEach((el, i) => {
      if (el) {
        el.style.opacity = '';
        el.style.transform = '';
      }
      if (headEls[i]) headEls[i].style.transform = '';
    });
    scene.traverse((o) => {
      o.geometry?.dispose?.();
      const m = o.material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    });
    post.material.dispose();
    post.geo.dispose();
    atlas.dispose();
    rt?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  try {
    measure();
    setPalette();
    applySize();
    // first paint must work before we commit to the scene
    update(computeU(), performance.now());
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    if (renderer.getContext().isContextLost()) throw new Error('scene: context lost');

    nightStops.forEach((s) => s.removeAttribute('data-theme'));
    canvas.classList.add('is-off');
    root.classList.add('has-scene');
    root.classList.add('lenis');
    // layout changed (tall stops): measure again
    measure();
    trigger = ScrollTrigger.create({
      trigger: stops[0],
      start: 'top bottom',
      endTrigger: stops[N - 1],
      end: 'bottom top',
      onToggle: (self) => setActive(self.isActive),
    });
    setActive(trigger.isActive);
    if (document.fonts?.ready) document.fonts.ready.then(() => !disposed && (measure(), ScrollTrigger.refresh()));
  } catch (err) {
    teardown();
    throw err;
  }
  return teardown;
}
