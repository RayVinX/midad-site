// Builds nothing: serves dist/ with vite preview, drives the journey in
// Chromium and writes screenshots plus a JSON report to shots/journey/.
//   node scripts/shots.mjs            all passes
//   node scripts/shots.mjs quick      desktop pass only
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = join(here, '..');
const outDir = join(siteDir, 'shots', 'journey');
const quick = process.argv[2] === 'quick';
// node scripts/shots.mjs only 0.5,1.5 [w] [h]  -> just those trip positions
const only = process.argv[2] === 'only' ? process.argv[3].split(',').map(Number) : null;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

if (process.argv[2] !== 'only') await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const port = await freePort();
const server = await preview({ root: siteDir, preview: { host: '127.0.0.1', port, strictPort: true }, logLevel: 'warn' });
const url = `http://127.0.0.1:${port}/`;
const report = { gpu: null, passes: [] };

// GPU first, SwiftShader if that does not give WebGL2
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'];
const SW_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
async function probe(args) {
  const b = await chromium.launch({ headless: true, args });
  const p = await b.newPage();
  const info = await p.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await p.close();
  return { b, info };
}
let browser;
{
  const g = await probe(GPU_ARGS).catch(() => null);
  if (g && g.info && !/swiftshader|llvmpipe/i.test(g.info)) {
    browser = g.b;
    report.gpu = { mode: 'metal', renderer: g.info };
  } else {
    await g?.b.close();
    const s = await probe(SW_ARGS);
    browser = s.b;
    report.gpu = { mode: 'swiftshader', renderer: s.info, gpuProbe: g?.info ?? 'failed' };
  }
}
console.log('GPU', JSON.stringify(report.gpu));

const T_LIST = [
  ['01-hero', -0.5],
  ['02-stop01', 0.5],
  ['03-travel-01-02', 1.0],
  ['04-stop02', 1.5],
  ['05-travel-02-03', 2.05],
  ['06-stop03', 2.5],
  ['07-in-tunnel', 2.88],
  ['08-stop04', 3.5],
  ['09-travel-04-05', 4.0],
  ['10-stop05', 4.5],
  ['11-travel-05-06', 5.02],
  ['12-stop06', 5.5],
  ['13-travel-06-07', 6.05],
  ['14-stop07', 6.5],
  ['15-tick', 6.82],
  ['16-wipe-a', 7.18],
  ['17-wipe-b', 7.4],
  ['18-features', 7.9],
];

async function go(page, t, wait = 1500) {
  await page.evaluate((t) => window.scrollTo(0, window.__midad.yAt(t)), t);
  await page.waitForTimeout(wait);
}
async function goEl(page, sel, wait = 1400) {
  await page.evaluate((sel) => window.scrollTo(0, document.querySelector(sel).getBoundingClientRect().top + window.scrollY - 80), sel);
  await page.waitForTimeout(wait);
}
async function diff(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const load = (s) =>
        new Promise((res) => {
          const i = new Image();
          i.onload = () => res(i);
          i.src = 'data:image/png;base64,' + s;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const c = document.createElement('canvas');
      c.width = ia.width;
      c.height = ia.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(ia, 0, 0);
      const da = g.getImageData(0, 0, c.width, c.height).data;
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(ib, 0, 0);
      const db = g.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++;
      return +((n / (da.length / 4)) * 100).toFixed(2);
    },
    [a.toString('base64'), b.toString('base64')],
  );
}
const stateOf = (page) =>
  page.evaluate(() => {
    const s = window.__midad;
    const r = document.documentElement;
    return {
      t: +s.t.toFixed(3),
      cls: r.className,
      frameMs: +(s.frameMs || 0).toFixed(1),
      quality: s.quality || 0,
      visPanes: [...document.querySelectorAll('.pane.vis')].map((p) => p.dataset.pane).join(','),
      overflow: r.scrollWidth - r.clientWidth,
    };
  });

async function journey(tag, opts) {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${m.type()}: ${m.text()}`));
  const rows = [];
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(outDir, `${tag}-00-intro.png`) });
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro-on'), null, { timeout: 15000 }).catch(() => rows.push({ warn: 'intro did not lift' }));
  await page.waitForTimeout(2600);
  // average frame time over 2 s of idle rendering
  const ft = await page.evaluate(
    () =>
      new Promise((res) => {
        const times = [];
        let last = performance.now();
        const t0 = last;
        const f = (now) => {
          times.push(now - last);
          last = now;
          if (now - t0 < 2000) requestAnimationFrame(f);
          else res(times.reduce((a, b) => a + b, 0) / times.length);
        };
        requestAnimationFrame(f);
      }),
  );
  rows.push({ avgFrameMs: +ft.toFixed(1), segments: await page.evaluate(() => window.__midad.segments), switches: await page.evaluate(() => window.__midad.switches) });
  for (const [name, t] of T_LIST) {
    await go(page, t);
    await page.screenshot({ path: join(outDir, `${tag}-${name}.png`) });
    rows.push({ name, ...(await stateOf(page)) });
  }
  for (const sel of ['#fits', '.notes', '#get']) {
    await goEl(page, sel);
    await page.screenshot({ path: join(outDir, `${tag}-19-paper-${sel.replace(/[#.]/g, '')}.png`) });
  }
  // scroll back up into the trip
  await go(page, 4.5, 2200);
  await page.screenshot({ path: join(outDir, `${tag}-20-back-stop05.png`) });
  rows.push({ name: 'back-stop05', ...(await stateOf(page)) });
  await go(page, 0.5, 2600);
  await page.screenshot({ path: join(outDir, `${tag}-21-back-stop01.png`) });
  rows.push({ name: 'back-stop01', ...(await stateOf(page)) });

  // motion proof: idle frames 700 ms apart must differ
  const idle = [];
  for (const [name, t] of [
    ['hero', -0.5],
    ['stop02', 1.5],
    ['stop04', 3.5],
    ['stop06', 5.5],
  ]) {
    await go(page, t, 1600);
    const a = await page.screenshot();
    await page.waitForTimeout(700);
    const b = await page.screenshot({ path: join(outDir, `${tag}-idle-${name}.png`) });
    idle.push({ name, changedPct: await diff(page, a, b) });
  }
  rows.push({ idle });
  // six frames across the stop 03 -> 04 transition
  if (tag === 'd') {
    await go(page, 2.6, 1500);
    for (let k = 0; k < 6; k++) {
      await page.evaluate((t) => window.scrollTo(0, window.__midad.yAt(t)), 2.65 + k * 0.14);
      await page.waitForTimeout(450);
      await page.screenshot({ path: join(outDir, `${tag}-trans-${k}.png`) });
    }
  }
  rows.push({ errors });
  await context.close();
  report.passes.push({ tag, rows });
  console.log(tag, JSON.stringify(rows, null, 0));
}

async function flatPass(tag, opts, init) {
  const context = await browser.newContext(opts);
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  const cls = await page.evaluate(() => document.documentElement.className);
  await page.screenshot({ path: join(outDir, `${tag}-hero.png`) });
  for (const sel of ['#stop-03', '#stop-05', '#features', '#get']) {
    await goEl(page, sel, 1500);
    await page.screenshot({ path: join(outDir, `${tag}-${sel.replace(/[#.]/g, '')}.png`) });
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // idle motion check on a stop
  await goEl(page, '#stop-04', 2200);
  const a = await page.screenshot();
  await page.waitForTimeout(700);
  const b = await page.screenshot({ path: join(outDir, `${tag}-stop-04.png`) });
  const idlePct = await diff(page, a, b);
  const line = await page.evaluate(() => document.querySelector('[data-diag]')?.textContent);
  report.passes.push({ tag, cls, overflow, idlePct, line, errors });
  console.log(tag, cls, 'overflow', overflow, 'idle%', idlePct, line, errors);
  await context.close();
}

if (only) {
  const [w, h] = [+(process.argv[4] || 1440), +(process.argv[5] || 900)];
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1, isMobile: w < 600, hasTouch: w < 600 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log('console', m.text()));
  await page.goto(url);
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro-on'), null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  for (const t of only) {
    await go(page, t, 1600);
    await page.screenshot({ path: join(outDir, `only-${w}-${t}.png`) });
  }
  await browser.close();
  await server.close();
  process.exit(0);
}

try {
  await journey('d', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  if (!quick) {
    await journey('m', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    // OS reduced motion -> CALM: the scene still runs
    await flatPass('calm', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    // motion OFF chosen in the HUD -> static flat page
    await flatPass('off', { viewport: { width: 1440, height: 900 } }, () => localStorage.setItem('midad-motion', 'off'));
    await flatPass('nogl', { viewport: { width: 1440, height: 900 } }, () => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        if (/webgl/i.test(type)) return null;
        return orig.call(this, type, ...rest);
      };
    });
    await flatPass('nogl-m', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, () => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        if (/webgl/i.test(type)) return null;
        return orig.call(this, type, ...rest);
      };
    });
  }
} finally {
  await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
