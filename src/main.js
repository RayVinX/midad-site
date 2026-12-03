import '@fontsource/outfit/200.css';
import '@fontsource/outfit/300.css';
import '@fontsource/outfit/400.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import Lenis from 'lenis';
import { initTheme } from './theme.js';
import { initCards } from './cards.js';
import { DEBUG, diag, initDiag } from './diag.js';

import { initFlatArt } from './flat.js';

initDiag();
const root = document.documentElement;
if (!root.classList.contains('motion') && !root.classList.contains('reduce')) root.classList.add('motion', 'flat', 'mode-full');
let LIVE = root.classList.contains('live');
const MOTION = root.classList.contains('motion');
const MODES = ['full', 'calm', 'off'];
let MODE = MODES.find((m) => root.classList.contains(`mode-${m}`)) || 'full';
const isCalm = () => MODE === 'calm';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (x, a, b) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const ACC = ['#F0C27A', '#C3A6F2', '#7CCFD6', '#A8D890', '#F08A7A', '#E8D27A', '#A9B8F0'];
const NAMES = ['Ask', 'Think', 'Travel', 'Work', 'Guard', 'Tune', 'Get'];
const GLYPHS = '.:-=+*#%@>_/01~<';
const ROUTES = ['Wi-Fi', 'Direct link', 'WireGuard', 'Bluetooth'];
const ROUTE_MS = [9, 4, 31, 140];

initTheme();
initCards();

const state = {
  t: -0.5,
  raw: -0.5,
  px: 0,
  py: 0,
  route: 0,
  introAt: 1e9,
  blotX: innerWidth / 2,
  blotY: innerHeight / 2,
  frameMs: 0,
  calm: MODE === 'calm',
};
diag.mode = MODE.toUpperCase();
diag.scene = LIVE ? 'loading' : MOTION ? 'flat (no WebGL2)' : 'off';
window.__midad = state; // read-only diagnostics for the screenshot script

// ------------------------------------------------------------ scroll
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (!location.hash) window.scrollTo(0, 0);

let lenis = null;
if (MOTION) {
  lenis = new Lenis({ autoRaf: false, lerp: 0.085, smoothWheel: true, syncTouch: false, wheelMultiplier: 0.9 });
}
const scrollToY = (y, dur) => {
  if (lenis) lenis.scrollTo(y, { duration: dur ?? 1.6, force: true });
  else window.scrollTo({ top: y, behavior: MOTION ? 'smooth' : 'auto' });
};

// scroll position -> trip time t
let anchors = [];
const hero = $('.hero');
const stops = $$('.stop');
const wipe = $('.wipe');
const features = $('#features');
const docTop = (el) => el.getBoundingClientRect().top + window.scrollY;
function measure() {
  const vh = window.innerHeight;
  anchors = [[0, -0.5]];
  stops.forEach((s, i) => {
    const y = LIVE ? docTop(s) + s.offsetHeight / 2 - vh / 2 : docTop(s) + s.offsetHeight / 2 - vh / 2;
    anchors.push([Math.max(y, anchors[anchors.length - 1][0] + 1), i + 0.5]);
  });
  const wt = docTop(wipe);
  const wh = wipe.offsetHeight;
  const last = anchors[anchors.length - 1][0];
  anchors.push([Math.max(wt, last + 2), 7.0]);
  anchors.push([Math.max(wt + wh - vh * 0.6, last + 3), 7.6]);
}
function tAt(y) {
  if (y <= anchors[0][0]) return anchors[0][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [ya, ta] = anchors[i];
    const [yb, tb] = anchors[i + 1];
    if (y <= yb) return ta + ((y - ya) / (yb - ya)) * (tb - ta);
  }
  return anchors[anchors.length - 1][1] + (y - anchors[anchors.length - 1][0]) / window.innerHeight;
}
// read-only helpers for the screenshot script
state.yAt = (t) => {
  for (let i = 0; i < anchors.length - 1; i++) {
    const [ya, ta] = anchors[i];
    const [yb, tb] = anchors[i + 1];
    if (t <= tb) return ya + ((t - ta) / (tb - ta)) * (yb - ya);
  }
  return anchors[anchors.length - 1][0];
};
function yForStop(i) {
  return anchors[i + 1] ? anchors[i + 1][0] : 0;
}
measure();
// debounced; iOS address-bar height changes do not re-measure the whole page
let mW = innerWidth;
let mH = innerHeight;
let mT = 0;
window.addEventListener('resize', () => {
  clearTimeout(mT);
  mT = setTimeout(() => {
    if (innerWidth === mW && Math.abs(innerHeight - mH) < 120) return;
    mW = innerWidth;
    mH = innerHeight;
    measure();
  }, 200);
});
document.fonts?.ready.then(measure);
window.addEventListener('load', measure);

// in-page links: smooth, through the journey
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  if (!id) return;
  const station = a.closest('.stations');
  let y;
  if (station) {
    const i = $$('.stations a').indexOf(a);
    y = yForStop(i);
  } else if (id === 'top') y = 0;
  else {
    const m = /^stop-0(\d)$/.exec(id);
    if (m) y = yForStop(+m[1] - 1);
    else {
      const el = document.getElementById(id);
      if (!el) return;
      y = docTop(el);
    }
  }
  e.preventDefault();
  const dist = Math.abs(y - window.scrollY) / window.innerHeight;
  scrollToY(y, Math.min(3.2, 0.9 + dist * 0.12));
  const target = document.getElementById(id);
  if (target && !station && !/^stop-/.test(id)) {
    setTimeout(() => {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }, 600);
  }
  history.replaceState(null, '', `#${id}`);
});

// ------------------------------------------------------------ panes (live)
const panes = $$('.pane').map((el) => {
  const idx = +el.dataset.pane;
  const parts = [];
  const add = (node, kind) => node && parts.push({ node, kind, last: -1 });
  add($('.slip', el), 'slip');
  add($('.eyebrow', el), 'fade');
  add($('.eyebrow2', el), 'fade');
  $$('.ln > span', el).forEach((n) => add(n, 'line'));
  add($('.body', el), 'fade');
  $$('.tags li', el).forEach((n) => add(n, 'tag'));
  add($('.cta', el), 'fade');
  add($('.cue', el), 'fade');
  return { el, idx, parts, e: 0, vis: false };
});

function paneTarget(p, t) {
  const c = p.idx + 0.5;
  const d = t - c;
  if (p.idx === -1) return d < 0 ? 1 : 1 - sstep(d, 0.1, 0.32);
  return 1 - sstep(Math.abs(d), 0.19, 0.34);
}

function updatePanes(dt, t) {
  const calmNow = isCalm();
  const k = 1 - Math.exp(-dt * (calmNow ? 4 : 6.5));
  for (const p of panes) {
    let target = paneTarget(p, t);
    if (!introDone) target = 0;
    p.e += (target - p.e) * k;
    if (Math.abs(target - p.e) < 0.001) p.e = target;
    const dir = t > p.idx + 0.5 ? -1 : 1; // leaving goes up, arriving comes from below
    const on = p.e > 0.004;
    if (on !== p.vis) {
      p.vis = on;
      p.el.classList.toggle('vis', on);
    }
    if (!on && p.parts[0].last === 0) continue;
    const n = p.parts.length;
    const stag = Math.min(0.07, 0.5 / n);
    p.parts.forEach((part, j) => {
      const v = clamp((p.e - j * stag) / (1 - (n - 1) * stag));
      const q = Math.round(v * 1000) / 1000;
      if (q === part.last) return;
      part.last = q;
      const s = part.node.style;
      const ev = easeOut(v);
      if (calmNow) {
        s.transform = `translate3d(0, ${((1 - ev) * 8 * dir).toFixed(1)}px, 0)`;
        s.opacity = v.toFixed(3);
        s.filter = 'none';
      } else if (part.kind === 'line') {
        s.transform = `translate3d(0, ${((1 - ev) * 108 * dir).toFixed(2)}%, 0)`;
        s.opacity = (0.2 + 0.8 * v).toFixed(3);
        s.filter = v > 0.995 ? 'none' : `blur(${((1 - v) * 10).toFixed(1)}px)`;
      } else {
        const dy = part.kind === 'tag' ? 18 : part.kind === 'slip' ? 40 : 26;
        s.transform = `translate3d(0, ${((1 - ev) * dy * dir).toFixed(1)}px, 0)`;
        s.opacity = v.toFixed(3);
        s.filter = v > 0.995 || part.kind === 'slip' ? 'none' : `blur(${((1 - v) * 6).toFixed(1)}px)`;
      }
    });
  }
}

// keyboard: focusing into a hidden stop brings it on screen
document.addEventListener('focusin', (e) => {
  if (!LIVE) return;
  const pane = e.target.closest?.('.pane');
  if (!pane) return;
  const idx = +pane.dataset.pane;
  if (Math.abs(state.t - (idx + 0.5)) > 0.15) scrollToY(idx < 0 ? 0 : yForStop(idx), 1.2);
});

// ------------------------------------------------------------ rail + HUD
const rail = $('.rail');
const railInner = $('.rail-inner');
const stationsLi = $$('.stations li');
const railNum = $('[data-rail-num]');
const railName = $('[data-rail-name]');
const hop = $('[data-hop]');
const msEl = $('[data-ms]');
const routeEl = $('[data-route]');
let lastRail = '';
let lastCur = -2;
let msClock = 0;
let lastRoute = '';
function hexMix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}
let lastAccent = '';
let paper = false;
function updateChrome(dt, t) {
  const rp = clamp((t - 0.5) / 6);
  const key = rp.toFixed(4);
  if (key !== lastRail) {
    lastRail = key;
    railInner.style.setProperty('--rp', key);
  }
  const cur = clamp(Math.round(t - 0.5), 0, 6);
  if (cur !== lastCur) {
    lastCur = cur;
    stationsLi.forEach((li, i) => {
      li.classList.toggle('current', i === cur);
      const a = li.querySelector('a');
      if (i === cur) a.setAttribute('aria-current', 'step');
      else a.removeAttribute('aria-current');
    });
    railNum.textContent = `0${cur + 1}`;
    railName.textContent = NAMES[cur];
  }
  stationsLi.forEach((li, i) => li.classList.toggle('passed', t >= i + 0.45));

  // accent blends between stops
  if (!paper) {
    const f = clamp(t - 0.5, 0, 6);
    const i = Math.min(5, Math.floor(f));
    const ft = f - i;
    const col = hexMix(ACC[i], ACC[i + 1], sstep(ft, 0.3, 0.7));
    if (col !== lastAccent) {
      lastAccent = col;
      root.style.setProperty('--accent', col);
    }
  }

  hop.textContent = clamp(t / 7).toFixed(2);
  // route: cycles through the four tunnels while at stop 03
  let route = 0;
  const d3 = t - 2.5;
  if (d3 > -0.32 && d3 < 0.45) route = clamp(Math.floor(((d3 + 0.32) / 0.6) * 4), 0, 3);
  state.route = d3 > -0.32 && d3 < 0.45 ? route : -1;
  const name = t >= 6.9 ? 'Delivered' : ROUTES[route];
  if (name !== lastRoute) {
    lastRoute = name;
    routeEl.textContent = name;
    scramble(routeEl, name, 380);
  }
  msClock -= dt;
  if (msClock <= 0) {
    msClock = 0.16;
    const base = ROUTE_MS[route];
    msEl.textContent = String(Math.max(1, Math.round(base * (0.8 + Math.random() * 0.4))));
  }

  // paper
  const isPaper = LIVE ? t >= 7.44 : features.getBoundingClientRect().top < window.innerHeight * 0.45;
  if (isPaper !== paper) {
    paper = isPaper;
    root.classList.toggle('is-paper', paper);
    if (paper) root.style.removeProperty('--accent');
    else lastAccent = '';
    $('meta[name="theme-color"]').setAttribute('content', paper ? '#F6F1E7' : '#141210');
  }
}

// ------------------------------------------------------------ blot
const blot = $('.blot');
const SATS = 16;
const blotInk = [];
const blotPaper = [];
const NS = 'http://www.w3.org/2000/svg';
const satDef = [...Array(SATS)].map((_, i) => ({ a: (i / SATS) * Math.PI * 2 + Math.sin(i * 7) * 0.3, d: 1.03 + ((i * 37) % 10) / 90, s: 0.006 + ((i * 53) % 10) / 450 }));
for (let i = 0; i <= SATS; i++) {
  const c1 = document.createElementNS(NS, 'circle');
  const c2 = document.createElementNS(NS, 'circle');
  $('.blot-ink').appendChild(c1);
  $('.blot-paper').appendChild(c2);
  blotInk.push(c1);
  blotPaper.push(c2);
}
let blotOn = false;
function updateBlot(t) {
  if (!LIVE) return;
  const b = clamp((t - 7.0) / 0.5);
  const on = b > 0 && t < 7.62;
  if (on !== blotOn) {
    blotOn = on;
    blot.classList.toggle('on', on);
  }
  if (!on) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const ox = state.blotX;
  const oy = state.blotY;
  const far = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
  const e = b < 0.5 ? 4 * b * b * b : 1 - Math.pow(-2 * b + 2, 3) / 2;
  const R = e * far * 1.08;
  const set = (c, x, y, r) => {
    c.setAttribute('cx', x.toFixed(1));
    c.setAttribute('cy', y.toFixed(1));
    c.setAttribute('r', Math.max(0, r).toFixed(1));
  };
  set(blotInk[0], ox, oy, R + 2 + R * 0.025);
  set(blotPaper[0], ox, oy, R);
  satDef.forEach((s, i) => {
    const wob = 1 + 0.05 * Math.sin(t * 30 + i * 2);
    const x = ox + Math.cos(s.a + t * 0.6) * R * s.d * wob;
    const y = oy + Math.sin(s.a + t * 0.6) * R * s.d * wob;
    const r = R * s.s * (1.4 - e * 0.6);
    set(blotInk[i + 1], x, y, r + 1);
    set(blotPaper[i + 1], x, y, 0);
  });
}

// ------------------------------------------------------------ text scramble
function scramble(el, finalText, ms = 500) {
  if (!MOTION) {
    el.textContent = finalText;
    return;
  }
  const start = performance.now();
  const len = finalText.length;
  cancelAnimationFrame(el.__scr || 0);
  const step = (now) => {
    const p = clamp((now - start) / ms);
    let s = '';
    for (let i = 0; i < len; i++) {
      const settle = i / len;
      if (finalText[i] === ' ' || p > settle * 0.7 + 0.3) s += finalText[i];
      else s += GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.textContent = s;
    if (p < 1) el.__scr = requestAnimationFrame(step);
  };
  el.__scr = requestAnimationFrame(step);
}
$$('[data-scramble]').forEach((a) => {
  const node = [...a.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  if (!node) return;
  const text = node.textContent;
  const span = document.createElement('span');
  span.textContent = text;
  a.replaceChild(span, node);
  a.setAttribute('aria-label', a.textContent.replace(/[↓→↑]/g, '').trim());
  a.addEventListener('mouseenter', () => !isCalm() && scramble(span, text, 420));
});

// ------------------------------------------------------------ message slip
const clockEl = $('[data-clock]');
function tickClock() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  clockEl.textContent = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  clockEl.setAttribute('datetime', d.toISOString());
}
tickClock();
setInterval(tickClock, 1000);

function flap(dd, text, delay = 0, width = 11) {
  // split-flap: every cell runs through glyphs, then settles left to right
  if (!dd.__cells) {
    dd.textContent = '';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    dd.append(sr, vis);
    dd.__sr = sr;
    dd.__vis = vis;
    dd.__cells = [];
  }
  const padded = text.padEnd(width, ' ');
  dd.__sr.textContent = text;
  while (dd.__cells.length < width) {
    const c = document.createElement('span');
    c.className = 'ch';
    dd.__vis.appendChild(c);
    dd.__cells.push(c);
  }
  const start = performance.now() + delay;
  if (!MOTION) {
    dd.__cells.forEach((c, i) => (c.textContent = padded[i]));
    return;
  }
  cancelAnimationFrame(dd.__raf || 0);
  const step = (now) => {
    let done = true;
    dd.__cells.forEach((c, i) => {
      const settleAt = start + 260 + i * 75;
      if (now >= settleAt) {
        if (c.textContent !== padded[i]) c.textContent = padded[i];
        c.classList.remove('hot');
      } else {
        done = false;
        if (now >= start - 1 && Math.random() < 0.6) {
          c.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0];
          c.classList.add('hot');
        }
      }
    });
    if (!done) dd.__raf = requestAnimationFrame(step);
  };
  dd.__raf = requestAnimationFrame(step);
}
const flaps = $$('[data-flap]');
const via = $('[data-via]');
const VIA = ['Wi-Fi', 'direct link', 'WireGuard', 'Bluetooth'];
let viaI = 0;
function startSlip() {
  flaps.forEach((dd, i) => flap(dd, dd.dataset.flap, i * 220, dd.dataset.flap.length + 1));
  flap(via, VIA[0], 520);
  if (MOTION)
    setInterval(() => {
      if (isCalm()) return;
      viaI = (viaI + 1) % VIA.length;
      flap(via, VIA[viaI]);
    }, 3400);
}

// ------------------------------------------------------------ reveals (paper + flat)
const io = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('in');
      io.unobserve(en.target);
      if (en.target.matches('.sec-head')) countUp(en.target);
    }
  },
  { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
);
$$('[data-reveal]').forEach((el) => {
  const sib = [...el.parentElement.children].filter((n) => n.hasAttribute('data-reveal'));
  el.style.setProperty('--d', `${Math.min(sib.indexOf(el), 8) * 0.08}s`);
  io.observe(el);
});
$$('.diagram').forEach((el) => io.observe(el));
if (!LIVE) $$('.pane').forEach((el) => io.observe(el));

function countUp(scope) {
  $$('[data-count]', scope).forEach((b) => {
    const to = +b.dataset.count;
    if (!MOTION) return;
    const t0 = performance.now();
    const step = (now) => {
      const p = clamp((now - t0) / 1400);
      b.textContent = String(Math.round(to * easeOut(p)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// diagram: an ink dot loops phone > bridge > Mac > phone
const dPath = $('#d-loop');
const dDot = $('.d-dot');
const dLen = dPath ? dPath.getTotalLength() : 0;

// ------------------------------------------------------------ pointer + glow
const glow = $('.glow');
let gx = innerWidth / 2;
let gy = innerHeight / 2;
let tx = gx;
let ty = gy;
window.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType !== 'mouse' || isCalm()) return;
    tx = e.clientX;
    ty = e.clientY;
    state.px = (e.clientX / innerWidth) * 2 - 1;
    state.py = (e.clientY / innerHeight) * 2 - 1;
    glow.classList.add('on');
  },
  { passive: true },
);
document.addEventListener('mouseleave', () => glow.classList.remove('on'));

// ------------------------------------------------------------ intro
// The bar and dot run as CSS animations (compositor), so they keep moving
// even while the scene is being built. JS only decides when to lift, on timers.
const intro = $('.intro');
let introDone = !root.classList.contains('intro-on');
const ready = { hero: LIVE ? 0 : 1 };
const introStart = performance.now();
const introPct = $('[data-pct]');
const INTRO_MS = isCalm() ? 1200 : 2300;
const INTRO_MAX = isCalm() ? 2600 : 3800;
function liftIntro() {
  if (introDone) return;
  introDone = true;
  intro.classList.add('is-out');
  state.introAt = performance.now() / 1000;
  diag.introMs = Math.round(performance.now() - diag.t0);
  lenis?.start();
  setTimeout(() => {
    root.classList.remove('intro-on');
    intro.remove();
    measure();
  }, 1100);
  startSlip();
}
if (introDone) {
  state.introAt = performance.now() / 1000 - 3;
  intro?.remove();
  startSlip();
} else {
  lenis?.stop();
  const skip = () => {
    if (performance.now() - introStart > 250) liftIntro();
  };
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, skip, { once: true, passive: true }));
  const poll = setInterval(() => {
    const el = performance.now() - introStart;
    // percent: time-based, held at 92 until the hero scene is ready
    const pct = Math.min(el / INTRO_MS, ready.hero ? 1 : 0.92);
    if (introPct) introPct.textContent = String(Math.round(pct * 100)).padStart(2, '0');
    if ((el >= INTRO_MS && ready.hero) || el >= INTRO_MAX) {
      clearInterval(poll);
      if (introPct) introPct.textContent = '100';
      setTimeout(liftIntro, 120);
    }
  }, 100);
}

// ------------------------------------------------------------ scene
// FULL start -> on failure retry once plain (no bloom, DPR 1) on a fresh canvas -> flat.
let scene = null;
let plainTried = false;
let canvas = $('#scene');
function toFlat(reason) {
  LIVE = false;
  scene?.dispose?.();
  scene = null;
  root.classList.remove('live', 'scene-on');
  root.classList.add('flat');
  ready.hero = 1;
  diag.scene = 'flat (fallback)';
  if (reason) diag.error = String(reason).slice(0, 120);
  $$('.pane').forEach((el) => {
    el.removeAttribute('style');
    $$('*', el).forEach((n) => n.removeAttribute('style'));
    io.observe(el);
  });
  initFlatArt();
  requestAnimationFrame(measure);
}
function freshCanvas() {
  const c = canvas.cloneNode(false);
  canvas.replaceWith(c);
  canvas = c;
  return c;
}
let lostTimer = 0;
state.onContextLost = () => {
  diag.scene = 'context lost';
  clearTimeout(lostTimer);
  // iOS usually restores; if not, rebuild on a new canvas
  lostTimer = setTimeout(() => {
    if (scene && scene.lost) restart('context not restored', true);
  }, 3000);
};
state.onContextRestored = () => {
  clearTimeout(lostTimer);
  diag.scene = scene?.plain ? 'live (plain)' : 'live';
};
async function startScene(plain) {
  const c0 = performance.now();
  diag.scene = plain ? 'loading (plain)' : 'loading';
  const mod = await import('./scene/index.js');
  const s = await mod.createScene({
    canvas: plain ? freshCanvas() : canvas,
    state,
    plain,
    onFirstFrame: () => {
      ready.hero = 1;
      root.classList.add('scene-on');
    },
  });
  diag.createMs = Math.round(performance.now() - c0);
  diag.steps = s.steps;
  diag.scene = plain ? 'live (plain)' : 'live';
  diag.gpu = state.gpu || '';
  scene = s;
}
function restart(reason, forcePlain) {
  console.warn('3D scene problem:', reason);
  diag.error = String(reason).slice(0, 120);
  scene?.dispose?.();
  scene = null;
  if (!plainTried || forcePlain) {
    plainTried = true;
    startScene(true).catch((err) => toFlat(err?.message || err));
  } else toFlat(reason);
}
if (LIVE) {
  startScene(false).catch((err) => restart(err?.message || err));
}
if (!LIVE) initFlatArt();

// ------------------------------------------------------------ motion mode control
const modeBtn = $('[data-mode-btn]');
const modeLabel = $('[data-mode]');
function showMode() {
  if (modeLabel) modeLabel.textContent = MODE;
  modeBtn?.setAttribute('aria-label', `Motion: ${MODE}. Change motion mode`);
  diag.mode = MODE.toUpperCase();
}
showMode();
modeBtn?.addEventListener('click', () => {
  const next = MODES[(MODES.indexOf(MODE) + 1) % MODES.length];
  try {
    localStorage.setItem('midad-motion', next);
  } catch {
    /* not saved, still applies now */
  }
  if (next === 'off' || MODE === 'off') {
    location.reload();
    return;
  }
  MODE = next;
  state.calm = MODE === 'calm';
  root.classList.remove('mode-full', 'mode-calm');
  root.classList.add(`mode-${MODE}`);
  root.classList.toggle('calm', MODE === 'calm');
  if (MODE === 'calm') {
    state.px = 0;
    state.py = 0;
  }
  showMode();
});

// ?debug&t=0.37 jumps to that point of the trip (0 = start, 1 = arrival)
const jumpT = DEBUG ? parseFloat(new URLSearchParams(location.search).get('t')) : NaN;
if (!Number.isNaN(jumpT)) {
  const go = () => {
    measure();
    window.scrollTo(0, jumpT > 1.05 ? document.documentElement.scrollHeight : state.yAt(jumpT * 7));
    lenis?.resize?.();
  };
  setTimeout(go, 300);
  window.addEventListener('load', () => setTimeout(go, 200));
}

// ------------------------------------------------------------ main loop
let last = performance.now();
let fpsN = 0;
let fpsT = performance.now();
function loop(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
  last = now;
  lenis?.raf(now);
  const raw = tAt(window.scrollY);
  state.raw = raw;
  state.t += (raw - state.t) * (1 - Math.exp(-dt * 9));
  if (Math.abs(raw - state.t) < 1e-4) state.t = raw;
  const t = state.t;

  fpsN++;
  if (now - fpsT > 1000) {
    diag.fps = Math.round((fpsN * 1000) / (now - fpsT));
    fpsN = 0;
    fpsT = now;
    diag.bloom = state.bloom || '-';
    diag.gpu = state.gpu || diag.gpu;
  }
  if (LIVE) {
    updatePanes(dt, t);
    updateBlot(t);
  }
  updateChrome(dt, LIVE ? t : raw);

  gx += (tx - gx) * (1 - Math.exp(-dt * 8));
  gy += (ty - gy) * (1 - Math.exp(-dt * 8));
  glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0)`;

  if (dLen && MOTION && dPath.closest('.diagram').classList.contains('in')) {
    const p = dPath.getPointAtLength(((now / 4200) % 1) * dLen);
    dDot.setAttribute('cx', p.x);
    dDot.setAttribute('cy', p.y);
    dDot.style.opacity = '1';
  }

  if (scene && LIVE && !document.hidden && !paper) {
    try {
      scene.frame(dt);
    } catch (err) {
      restart(`frame: ${err?.message || err}`);
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
