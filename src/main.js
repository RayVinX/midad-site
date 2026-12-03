import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import { initTheme } from './theme.js';
import { initStrip } from './strip.js';
import { initCards } from './cards.js';

document.documentElement.classList.replace('no-js', 'js');

initTheme();
initStrip();
initCards();

// Progressive enhancement: the 3D journey loads only when it can work well.
function canUseScene() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function loadScene() {
  import('./scene/index.js')
    .then((mod) => mod.startScene())
    .catch(() => {
      document.documentElement.classList.remove('has-scene');
    });
}

if (canUseScene()) {
  // Wait until the hero has painted, then until the browser is idle.
  requestAnimationFrame(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
    idle(loadScene, { timeout: 1500 });
  });
}
