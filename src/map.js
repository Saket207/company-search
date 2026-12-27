// The picture beside the search box: one dot per company, grouped by state.
// Companies that match the search light up, so the search is visible as it narrows.
import { el, number } from './dom.js';

const WIDTH = 520;
const HEIGHT = 400;
// Rough places of the states on the map of India, in the units above.
const PLACES = {
  Delhi: [215, 44], 'Uttar Pradesh': [345, 66], Rajasthan: [92, 88], 'West Bengal': [470, 146], Gujarat: [48, 202],
  Maharashtra: [176, 196], Telangana: [304, 206], Karnataka: [132, 312], Kerala: [250, 334], 'Tamil Nadu': [368, 314],
};
const COLOURS = { idle: '#c3a3db', lit: '#ffc24b', dim: '#5b3a74', chosen: '#ffffff' };
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function createMap(root, companies, onState) {
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const tip = el('p', { class: 'tip', 'aria-hidden': 'true', hidden: true });
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = new Map();
  const filled = new Map();

  const dots = companies.filter((company) => PLACES[company.state]).map((company) => {
    const [cx, cy] = PLACES[company.state];
    const i = filled.get(company.state) ?? 0;
    filled.set(company.state, i + 1);
    const reach = 4.35 * Math.sqrt(i + 0.5);
    const x = cx + reach * Math.cos(i * GOLDEN_ANGLE);
    const y = cy + reach * Math.sin(i * GOLDEN_ANGLE);
    // Dots start spread out and gather into their states.
    const far = still.matches ? 0 : 1;
    return { company, x, y, px: x + far * (Math.random() - 0.5) * 420, py: y + far * (Math.random() - 0.5) * 320, r: 2.4, size: far ? 0 : 2.4, colour: COLOURS.idle };
  });

  for (const [state, [x, y]] of Object.entries(PLACES)) {
    const count = el('span', {});
    const button = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => onState(state), style: `left:${(x / WIDTH) * 100}%;top:${(y / HEIGHT) * 100}%` },
      el('span', { class: 'place' }, state), ' ', count);
    buttons.set(state, { button, count });
  }
  root.replaceChildren(canvas, ...[...buttons.values()].map(({ button }) => button), tip);

  let scale = 1;
  let frame = 0;
  let lastDrawn = 0;
  const pen = canvas.getContext('2d');

  function draw() {
    frame = 0;
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    let moving = false;
    // Measured in time, not frames, so slow computers finish the movement just as soon.
    const now = performance.now();
    const passed = Math.min(now - lastDrawn, 400);
    lastDrawn = now;
    const ease = still.matches ? 1 : 1 - Math.exp(-passed / 120);
    for (const dot of dots) {
      dot.px += (dot.x - dot.px) * ease;
      dot.py += (dot.y - dot.py) * ease;
      dot.size += (dot.r - dot.size) * ease;
      if (Math.abs(dot.x - dot.px) + Math.abs(dot.y - dot.py) + Math.abs(dot.r - dot.size) > 0.05) moving = true;
      pen.fillStyle = dot.colour;
      pen.beginPath();
      pen.arc(dot.px, dot.py, Math.max(dot.size, 0), 0, 7);
      pen.fill();
    }
    const chosen = dots.find((dot) => dot.chosen);
    if (chosen) {
      pen.strokeStyle = COLOURS.chosen;
      pen.lineWidth = 1.75;
      pen.beginPath();
      pen.arc(chosen.px, chosen.py, chosen.size + 4, 0, 7);
      pen.stroke();
    }
    if (moving) redraw();
  }
  function redraw() {
    if (frame) return;
    if (performance.now() - lastDrawn > 400) lastDrawn = performance.now();
    frame = requestAnimationFrame(draw);
  }

  new ResizeObserver(() => {
    if (!root.clientWidth) return;
    scale = (root.clientWidth / WIDTH) * Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(WIDTH * scale);
    canvas.height = Math.round(HEIGHT * scale);
    draw();
  }).observe(root);

  root.addEventListener('pointermove', (event) => {
    const box = root.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    const y = ((event.clientY - box.top) / box.height) * HEIGHT;
    const near = dots.reduce((best, dot) => {
      const gap = Math.hypot(dot.x - x, dot.y - y);
      return gap < (best?.gap ?? 7) ? { dot, gap } : best;
    }, null);
    tip.hidden = !near;
    if (!near) return;
    tip.textContent = `${near.dot.company.name}, ${near.dot.company.status}`;
    tip.style.left = `${(near.dot.x / WIDTH) * 100}%`;
    tip.style.top = `${(near.dot.y / HEIGHT) * 100}%`;
  });
  root.addEventListener('pointerleave', () => { tip.hidden = true; });

  return {
    // matches: companies to light up. counts: matches per state. everything: true when nothing is being searched.
    show({ matches, counts, state, everything }) {
      const lit = new Set(matches);
      for (const dot of dots) {
        const on = lit.has(dot.company);
        dot.colour = everything ? COLOURS.idle : on ? COLOURS.lit : COLOURS.dim;
        dot.r = everything ? 2.4 : !on ? 1.7 : lit.size <= 12 ? 4.6 : 3;
      }
      dots.sort((a, b) => lit.has(a.company) - lit.has(b.company));
      for (const [name, { button, count }] of buttons) {
        count.textContent = number.format(counts.get(name) ?? 0);
        button.setAttribute('aria-pressed', name === state);
      }
      redraw();
    },
    choose(company) {
      for (const dot of dots) dot.chosen = dot.company === company;
      redraw();
    },
  };
}
