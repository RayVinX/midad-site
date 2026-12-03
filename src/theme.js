// Light / night theme. Saved choice wins; otherwise follow the system preference.
const KEY = 'midad-theme';
const THEMES = ['light', 'night'];

function readStored() {
  try {
    const value = localStorage.getItem(KEY);
    return THEMES.includes(value) ? value : null;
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
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  const systemTheme = () => (systemDark.matches ? 'night' : 'light');

  const apply = (theme) => {
    root.setAttribute('data-theme', theme);
    if (button) {
      // The label names the action the button will perform.
      button.textContent = theme === 'night' ? 'Light mode' : 'Dark mode';
    }
  };

  apply(readStored() || systemTheme());

  if (button) {
    button.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'night' ? 'light' : 'night';
      writeStored(next);
      apply(next);
    });
  }

  // Follow system changes only while the visitor has not chosen a theme.
  systemDark.addEventListener('change', () => {
    if (!readStored()) apply(systemTheme());
  });
}
