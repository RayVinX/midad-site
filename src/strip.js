// Bottom stop strip: visible while a stop is on screen, marks the stop in the middle band.
export function initStrip() {
  const strip = document.querySelector('.strip');
  if (!strip) return;

  const stops = [...document.querySelectorAll('.stop')];
  const marks = [...strip.querySelectorAll('.marks a')];
  const count = strip.querySelector('[data-count]');

  const setCurrent = (index) => {
    marks.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
    if (count) count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(stops.length).padStart(2, '0')}`;
  };

  // Visible only inside the journey: hidden while the hero is on screen and after the last stop.
  const hero = document.querySelector('.hero');
  const lastStop = stops[stops.length - 1];
  let queued = false;
  const checkVisible = () => {
    queued = false;
    const vh = window.innerHeight;
    const heroGone = !hero || hero.getBoundingClientRect().bottom <= vh * 0.2;
    const notEnded = lastStop.getBoundingClientRect().bottom > vh * 0.55;
    strip.classList.toggle('is-visible', heroGone && notEnded);
  };
  const queueCheck = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(checkVisible);
  };
  window.addEventListener('scroll', queueCheck, { passive: true });
  window.addEventListener('resize', queueCheck);
  checkVisible();

  // Clicking a marker: the scene (if running) smooth-scrolls to the middle of that stop.
  marks.forEach((link, i) => {
    link.addEventListener('click', (event) => {
      const goto = new CustomEvent('midad:goto', { cancelable: true, detail: { index: i } });
      if (!document.dispatchEvent(goto)) event.preventDefault();
    });
  });

  // Current stop: the one crossing the middle band of the viewport.
  const current = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setCurrent(stops.indexOf(entry.target));
      }
    },
    { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
  );

  stops.forEach((stop) => current.observe(stop));
  setCurrent(0);
}
