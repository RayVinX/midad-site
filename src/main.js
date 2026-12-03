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

// scene: import('./scene/index.js') goes here
