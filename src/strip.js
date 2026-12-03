// Bottom stop strip: visible while a stop is on screen, marks the stop in the middle band.
export function initStrip() {
  const strip = document.querySelector('.strip');
  if (!strip) return;

  const stops = [...document.querySelectorAll('.stop')];
  const marks = [...strip.querySelectorAll('.marks a')];
  const count = strip.querySelector('[data-count]');
  const onScreen = new Set();

  const setCurrent = (index) => {
    marks.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
    if (count) count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(stops.length).padStart(2, '0')}`;
  };

  // Visible at all: any stop intersecting the viewport.
  const visibility = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) onScreen.add(entry.target);
        else onScreen.delete(entry.target);
      }
      strip.classList.toggle('is-visible', onScreen.size > 0);
    },
    { threshold: 0 },
  );

  // Current stop: the one crossing the middle band of the viewport.
  const current = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setCurrent(stops.indexOf(entry.target));
      }
    },
    { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
  );

  stops.forEach((stop) => {
    visibility.observe(stop);
    current.observe(stop);
  });
  setCurrent(0);
}
