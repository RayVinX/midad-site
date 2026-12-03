// Paper theme for the sections after the trip: light paper by default,
// night paper on request. The choice is remembered.
const KEY = 'midad-theme';

function readStored() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'night' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function writeStored(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* storage blocked: the choice still applies for this visit */
  }
}

export function initTheme() {
  const root = document.documentElement;
  const button = document.getElementById('theme-toggle');

  const apply = (theme) => {
    root.setAttribute('data-theme', theme);
    if (button) button.textContent = theme === 'night' ? 'Light mode' : 'Dark mode';
  };

  apply(readStored() || 'light');

  if (button) {
    button.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'night' ? 'light' : 'night';
      writeStored(next);
      apply(next);
    });
  }
}
