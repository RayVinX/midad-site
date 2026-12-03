import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

// Build id shown in the footer: date + git short hash, so a stale cache is easy to spot.
function buildId() {
  const d = new Date().toISOString().slice(0, 10);
  let h = 'dev';
  try {
    h = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (dirty) h += '+';
  } catch {
    /* no git: keep 'dev' */
  }
  return `${d}.${h}`;
}

// Served from a sub-path, so every asset URL is relative.
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(buildId()) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
  },
});
