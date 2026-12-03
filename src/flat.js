// Flat page (no WebGL): each stop gets an SVG line drawing that draws itself
// when it scrolls in, plus a travelling ink dash that keeps it alive.
// Only paths are used, with pathLength="1", so the draw works in every Safari.
const NS = 'http://www.w3.org/2000/svg';

const P = {
  rect(x, y, w, h, r = 0) {
    r = Math.min(r, w / 2, h / 2);
    return `M${x + r} ${y}H${x + w - r}${r ? `A${r} ${r} 0 0 1 ${x + w} ${y + r}` : ''}V${y + h - r}${r ? `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` : ''}H${x + r}${r ? `A${r} ${r} 0 0 1 ${x} ${y + h - r}` : ''}V${y + r}${r ? `A${r} ${r} 0 0 1 ${x + r} ${y}` : ''}Z`;
  },
  circle(cx, cy, r) {
    return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;
  },
  ellipse(cx, cy, rx, ry) {
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
  },
  line(x1, y1, x2, y2) {
    return `M${x1} ${y1}L${x2} ${y2}`;
  },
};

function phone(out, x, y, tick) {
  out.push(P.rect(x, y, 120, 236, 20), P.rect(x + 7, y + 7, 106, 222, 15), P.rect(x + 42, y + 14, 36, 8, 4));
  if (tick) {
    out.push(P.circle(x + 60, y + 100, 36), 'M' + (x + 42) + ' ' + (y + 100) + 'L' + (x + 55) + ' ' + (y + 114) + 'L' + (x + 80) + ' ' + (y + 86));
  } else {
    out.push(P.rect(x + 50, y + 34, 54, 20, 8), P.rect(x + 16, y + 62, 70, 30, 8), P.rect(x + 60, y + 100, 44, 16, 7), P.rect(x + 16, y + 124, 84, 34, 8));
    for (let i = 0; i < 3; i++) out.push(P.line(x + 24, y + 70 + i * 8, x + 74 - i * 12, y + 70 + i * 8));
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8 - r; c++) out.push(P.rect(x + 14 + r * 6 + c * 12, y + 172 + r * 14, 9, 10, 2));
  out.push(P.ellipse(x + 60, y + 262, 90, 14), P.ellipse(x + 60, y + 262, 60, 9));
}

const ART = [
  (o) => phone(o, 140, 20),
  (o) => {
    o.push(P.circle(200, 150, 42), P.ellipse(200, 150, 42, 14), P.ellipse(200, 150, 14, 42), P.ellipse(200, 150, 150, 52), P.ellipse(200, 150, 170, 60));
    [0, 1, 2, 3, 4].forEach((k) => {
      const a = (k / 5) * Math.PI * 2 + 0.4;
      const x = 200 + Math.cos(a) * 150;
      const y = 150 + Math.sin(a) * 52;
      o.push(P.circle(x, y, 13 + (k % 3) * 3), P.ellipse(x, y, 13 + (k % 3) * 3, 5), P.line(200, 150, x, y));
    });
  },
  (o) => {
    for (let j = 0; j < 4; j++) {
      const cy = 60 + j * 62;
      for (let k = 0; k < 9; k++) {
        const s = 1 - k * 0.09;
        const x = 70 + k * 34;
        o.push(j % 2 ? P.rect(x - 4 * s, cy - 22 * s, 8 * s + 2, 44 * s, 3) : P.ellipse(x, cy, 8 * s, 22 * s));
      }
      o.push(P.line(70, cy - 22, 342, cy - 4), P.line(70, cy + 22, 342, cy + 4));
    }
  },
  (o) => {
    o.push(P.rect(70, 30, 260, 164, 10), P.rect(80, 40, 240, 132, 4), P.line(70, 178, 330, 178), 'M178 194L170 240H230L222 194', P.rect(140, 240, 120, 8, 4));
    o.push(P.rect(90, 52, 130, 108, 4), P.rect(228, 52, 84, 112, 4));
    for (let i = 0; i < 8; i++) o.push(P.line(98, 70 + i * 11, 98 + 30 + ((i * 37) % 80), 70 + i * 11));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) o.push(P.rect(84 + c * 17, 262 + r * 11, 13, 8, 2));
  },
  (o) => {
    o.push(P.ellipse(200, 250, 130, 24), P.ellipse(200, 60, 130, 24), 'M70 60A130 60 0 0 1 330 60');
    for (let i = 0; i <= 12; i++) {
      const x = 70 + (i * 260) / 12;
      o.push(P.line(x, 60, x, 250));
    }
    o.push(P.rect(160, 120, 80, 56, 8), 'M175 120V100A25 25 0 0 1 225 100V120', P.circle(200, 142, 7), P.line(200, 149, 200, 162));
  },
  (o) => {
    const rows = [9, 10, 9, 10, 9, 10, 9, 8];
    o.push(P.rect(40, 24, 320, 262, 10));
    rows.forEach((n, r) => {
      for (let c = 0; c < n; c++) {
        const x = 200 + (c - (n - 1) / 2) * 32 - 11;
        const y = 44 + r * 30;
        o.push(P.rect(x, y, 22, 11, 5.5));
      }
    });
  },
  (o) => {
    phone(o, 140, 20, true);
    o.push(P.ellipse(200, 282, 150, 18));
  },
];

const FLOW = [
  'M0 250C80 250 120 150 200 150',
  'M0 260C120 260 140 150 200 150',
  'M0 60H360M0 122H360M0 184H360M0 246H360',
  'M0 280C90 280 120 110 160 110',
  'M0 280C100 280 150 148 200 148',
  'M0 290C120 290 160 100 200 100',
  'M0 280C100 280 150 120 200 120',
];

function build(i) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 310');
  svg.setAttribute('class', 'art');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const d = [];
  ART[i](d);
  d.forEach((path, k) => {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', path);
    el.setAttribute('pathLength', '1');
    el.style.setProperty('--k', String(Math.min(k, 60)));
    svg.appendChild(el);
  });
  const flow = document.createElementNS(NS, 'path');
  flow.setAttribute('d', FLOW[i]);
  flow.setAttribute('pathLength', '1');
  flow.setAttribute('class', 'flow');
  svg.appendChild(flow);
  return svg;
}

let done = false;
export function initFlatArt() {
  if (done) return;
  done = true;
  document.querySelectorAll('.pane[data-pane]').forEach((pane) => {
    const i = +pane.dataset.pane;
    if (i < 0 || i > 6) return;
    const still = pane.querySelector('.still');
    const svg = build(i);
    if (still) still.before(svg);
    else pane.appendChild(svg);
    pane.classList.add('has-art');
  });
}
