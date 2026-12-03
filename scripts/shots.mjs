// Serves dist/ with vite preview on a free port, takes full-page screenshots
// at 390, 820 and 1440 px in light and night, reports horizontal overflow, then stops.
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = join(here, '..');
const outDir = join(siteDir, 'shots');

const WIDTHS = [390, 820, 1440];
const THEMES = ['light', 'night'];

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

await mkdir(outDir, { recursive: true });

const port = await freePort();
const server = await preview({
  root: siteDir,
  preview: { host: '127.0.0.1', port, strictPort: true },
  logLevel: 'warn',
});

const url = `http://127.0.0.1:${port}/`;
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const only = process.argv[2]; // 'journey' runs only the scroll-journey shots
const browser = await chromium.launch({ args: GL_ARGS });
const report = [];

async function journey() {
  const dir = join(outDir, 'journey');
  await mkdir(dir, { recursive: true });
  const SIZES = [
    ['d', 1440, 900],
    ['m', 390, 844],
  ];
  const LIGHT_U = [0.5, 1.0, 1.5, 1.9, 2.5, 3.5, 4.5, 5.0, 5.15, 5.5, 6.5, 6.75, 6.95];
  const NIGHT_U = [0.5, 3.5];
  const jump = async (page, u) => {
    await page.evaluate((u) => {
      const stops = [...document.querySelectorAll('.stop')];
      const i = Math.min(6, Math.max(0, Math.floor(u)));
      const r = stops[i].getBoundingClientRect();
      const top = r.top + window.scrollY;
      window.scrollTo(0, top + r.height * (u - i) - window.innerHeight / 2);
    }, u);
    await page.waitForTimeout(900);
  };
  const state = (page) =>
    page.evaluate(() => {
      const r = document.documentElement;
      const op = [...document.querySelectorAll('.stop-text')].map((e) => +(+e.style.opacity || 0).toFixed(2));
      const strip = document.querySelector('.strip');
      return {
        scene: r.classList.contains('has-scene'),
        ink: r.classList.contains('ink-dark'),
        canvasOff: document.getElementById('scene').classList.contains('is-off'),
        strip: strip.classList.contains('is-visible'),
        count: document.querySelector('[data-count]').textContent,
        op,
        overflow: r.scrollWidth - r.clientWidth,
      };
    });
  const rows = [];
  for (const [tag, w, h] of SIZES) {
    for (const theme of ['light', 'night']) {
      const context = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme === 'night' ? 'dark' : 'light', deviceScaleFactor: 1 });
      await context.addInitScript(() => {
        window.__MIDAD_NO_LADDER = true;
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.documentElement.classList.contains('has-scene'), null, { timeout: 15000 }).catch(() => {});
      const list = theme === 'light' ? LIGHT_U : NIGHT_U;
      for (const u of list) {
        await jump(page, u);
        const file = join(dir, `${tag}-${theme}-u${u.toFixed(2)}.png`);
        await page.screenshot({ path: file });
        rows.push({ shot: file, ...(await state(page)) });
      }
      if (theme === 'light') {
        // backwards pass: the same positions must give the same states
        for (const u of [6.5, 5.5, 2.5, 0.5]) {
          await jump(page, u);
          rows.push({ back: u, ...(await state(page)) });
        }
        await page.screenshot({ path: join(dir, `${tag}-back-u0.50.png`) });
      }
      rows.push({ tag, theme, errors });
      await context.close();
    }
  }
  // reduced motion: the static page must show, no scene
  const rm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rmPage = await rm.newPage();
  await rmPage.goto(url, { waitUntil: 'networkidle' });
  await rmPage.waitForTimeout(1500);
  await rmPage.evaluate(() => document.getElementById('stop-03').scrollIntoView());
  await rmPage.waitForTimeout(400);
  await rmPage.screenshot({ path: join(dir, 'reduced-motion.png') });
  rows.push({ reduced: await state(rmPage) });
  await rm.close();
  for (const r of rows) console.log(JSON.stringify(r));
}

if (only === 'journey') {
  try {
    await journey();
  } finally {
    await browser.close();
    await server.close();
  }
  process.exit(0);
}

try {
  await journey();
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: theme === 'night' ? 'dark' : 'light',
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        theme: document.documentElement.getAttribute('data-theme'),
        font: document.fonts.check('16px "IBM Plex Mono"'),
      }));
      const file = join(outDir, `${theme}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });
      report.push({
        shot: file,
        theme: metrics.theme,
        overflowPx: metrics.scrollWidth - metrics.clientWidth,
        monoFontReady: metrics.font,
        errors,
      });
      await context.close();
    }
  }

  // JS-off pass at phone width: the page must still read in full.
  const noJs = await browser.newContext({ viewport: { width: 390, height: 900 }, javaScriptEnabled: false });
  const page = await noJs.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  const file = join(outDir, 'nojs-390.png');
  await page.screenshot({ path: file, fullPage: true });
  report.push({ shot: file, overflowPx: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) });
  await noJs.close();
} finally {
  await browser.close();
  await server.close();
}

for (const row of report) {
  console.log(JSON.stringify(row));
}
