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
const browser = await chromium.launch();
const report = [];

try {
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
