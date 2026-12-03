// Diagnostics the owner can read without tools: a footer line, and with
// ?debug a fixed overlay. Also a heartbeat that records main-thread blocks.
/* global __BUILD__ */
const params = new URLSearchParams(location.search);
export const DEBUG = params.has('debug');
export const diag = {
  build: typeof __BUILD__ === 'string' ? __BUILD__ : 'dev',
  mode: '',
  scene: 'loading',
  bloom: '-',
  fps: 0,
  gpu: '',
  error: '',
  createMs: 0,
  maxBlock: 0,
  blocks: [],
  t0: performance.now(),
};

// heartbeat: any gap well over the interval is a main-thread block
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const gap = now - last - 50;
  last = now;
  if (gap > 60) {
    diag.maxBlock = Math.max(diag.maxBlock, Math.round(gap));
    if (diag.blocks.length < 12) diag.blocks.push(`${Math.round(gap)}@${Math.round((now - diag.t0) / 100) / 10}s`);
  }
}, 50);

export function diagLine() {
  const parts = [`build ${diag.build}`, `mode ${diag.mode}`, `scene ${diag.scene}`, `bloom ${diag.bloom}`, `${diag.fps} fps`];
  if (diag.gpu) parts.push(diag.gpu);
  if (diag.error) parts.push(`error: ${diag.error}`);
  return parts.join(' · ');
}

let foot = null;
let over = null;
// any uncaught error or rejection shows up in the diagnostics line
window.addEventListener('error', (e) => {
  diag.error = String(e.message || e.error || 'error').slice(0, 140);
});
window.addEventListener('unhandledrejection', (e) => {
  diag.error = String(e.reason?.message || e.reason || 'rejection').slice(0, 140);
});

export function initDiag() {
  if (foot || over) return;
  foot = document.querySelector('[data-diag]');
  if (DEBUG) {
    over = document.createElement('div');
    over.className = 'diag-overlay';
    over.setAttribute('aria-hidden', 'true');
    document.body.appendChild(over);
  }
  const tick = () => {
    const line = diagLine();
    if (foot && foot.textContent !== line) foot.textContent = line;
    if (over) {
      over.textContent = `${line}\ncreate ${diag.createMs} ms · intro lifted ${diag.introMs || '-'} ms · max block ${diag.maxBlock} ms · t ${window.__midad ? window.__midad.t.toFixed(2) : '-'}\nblocks ${diag.blocks.join(' ')}\nsteps ${(diag.steps || []).join(' · ')}`;
    }
  };
  tick();
  setInterval(tick, 500);
}
