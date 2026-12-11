// The two charts in the float log: temperature and salinity against
// pressure, the standard pair on Argo's own float pages. Plain plots in
// the default style of plotting tools: white panel, black frame, light
// grey grid, one line, no markers and no animation. Pressure (dbar, about
// 1 m each) increases downward, from the surface at the top. Pointing at a
// chart (or tabbing to it and using the arrow keys) shows the reading at
// that depth.
//
// Line colours are from the fishualize R package's palette for the blue
// tang, Paracanthurus hepatus (Schiettekatte, Brandl & Casey, CRAN
// "fishualize"; data/fishcolors.csv): #782e00 and #2e3bf8.
const COLOURS = { temperature: '#782e00', salinity: '#2e3bf8' };

const W = 300;
const H = 216;
const PAD = { l: 42, r: 10, t: 8, b: 34 };
const X0 = PAD.l;
const X1 = W - PAD.r;
const Y0 = PAD.t;
const Y1 = H - PAD.b;

// Axis range and ticks the way plotting tools do it by default: the data's
// own range plus a small margin, with round tick values inside it.
function axis(lo, hi, { margin = 0.05, from = null, want = 4 } = {}) {
  const span = hi - lo || 1;
  const a = from ?? lo - span * margin;
  const b = hi + span * margin;
  const raw = (b - a) / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const values = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-6; v += step) values.push(+v.toFixed(6));
  return { values, step, lo: a, hi: b };
}

const fmt = (v, step) => (step < 0.1 ? v.toFixed(2) : step < 1 ? v.toFixed(1) : String(Math.round(v))).replace('-', '−');

const SERIES = {
  temperatureC: { name: 'Temperature', unit: '°C', digits: 2 },
  salinityPsu: { name: 'Salinity', unit: 'PSU', digits: 2 },
};
const usable = (profile, key) =>
  profile.filter((r) => Number.isFinite(r[key]) && Number.isFinite(r.pressureDbar)).sort((a, b) => a.pressureDbar - b.pressureDbar);
const reading = (key, r) => `${r[key].toFixed(SERIES[key].digits).replace('-', '−')} ${SERIES[key].unit}`;
const dbar = (r) => `${Math.round(r.pressureDbar).toLocaleString('en-US')} dbar`;

function profileChart(profile, key, label, colour) {
  const rows = usable(profile, key);
  if (rows.length < 2) return '';
  const xs = axis(Math.min(...rows.map((r) => r[key])), Math.max(...rows.map((r) => r[key])));
  // Pressure starts at the sea surface, 0 dbar.
  const ys = axis(0, Math.max(...rows.map((r) => r.pressureDbar)), { from: 0, margin: 0.03 });
  const x = (v) => X0 + ((v - xs.lo) / (xs.hi - xs.lo || 1)) * (X1 - X0);
  const y = (p) => Y0 + ((p - ys.lo) / (ys.hi - ys.lo || 1)) * (Y1 - Y0);
  const grid = [
    ...xs.values.map((v) => `<line class="oa-pc-grid" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${Y0}" y2="${Y1}" />`),
    ...ys.values.map((v) => `<line class="oa-pc-grid" x1="${X0}" x2="${X1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" />`),
  ].join('');
  const tickLabels = [
    ...xs.values.map((v) => `<text class="oa-pc-tick" x="${x(v).toFixed(1)}" y="${Y1 + 13}" text-anchor="middle">${fmt(v, xs.step)}</text>`),
    ...ys.values.map((v) => `<text class="oa-pc-tick" x="${X0 - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${fmt(v, ys.step)}</text>`),
  ].join('');
  const pts = rows.map((r) => `${x(r[key]).toFixed(1)},${y(r.pressureDbar).toFixed(1)}`).join(' ');
  const first = rows[0];
  const last = rows[rows.length - 1];
  const aria = `${SERIES[key].name} against pressure: ${reading(key, first)} at ${dbar(first)}, ${reading(key, last)} at ${dbar(last)}, ${rows.length} readings. Use the up and down arrow keys to read each depth.`;
  return `
    <svg class="oa-chart oa-pc" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${aria}"
      data-key="${key}" data-x="${xs.lo} ${xs.hi}" data-y="${ys.lo} ${ys.hi}">
      <rect class="oa-pc-bg" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
      ${grid}
      <polyline class="oa-pc-line" points="${pts}" style="stroke: ${colour}" />
      <rect class="oa-pc-frame" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
      ${tickLabels}
      <text class="oa-pc-axlabel" x="${(X0 + X1) / 2}" y="${H - 4}" text-anchor="middle">${label}</text>
      <text class="oa-pc-axlabel" transform="translate(11 ${(Y0 + Y1) / 2}) rotate(-90)" text-anchor="middle">Pressure (dbar)</text>
      <g class="oa-pc-hover" style="display: none">
        <line class="oa-pc-cross" x1="${X0}" x2="${X1}" />
        <circle class="oa-pc-dot" r="3" style="fill: ${colour}" />
        <text class="oa-pc-read"><tspan class="oa-pc-val"></tspan><tspan class="oa-pc-at" dx="4"></tspan></text>
      </g>
    </svg>`;
}

// The reading under the pointer: a hairline across the chart at that
// pressure, a dot on the line, and the value next to it. Keyboard: focus
// the chart, then up/down arrows (Page Up/Down jump 10, Home/End).
// Returns a disposer.
export function wireProfileCharts(root, profile) {
  // One screen-reader line for both charts, at the very end of the float
  // log, where it can't shift the log's grid (placed by child position).
  const live = document.createElement('span');
  live.className = 'oa-sr';
  live.setAttribute('aria-live', 'polite');
  root.appendChild(live);
  const offs = [() => live.remove()];
  for (const svg of root.querySelectorAll('svg.oa-pc[data-key]')) {
    const key = svg.dataset.key;
    const rows = usable(profile, key);
    if (rows.length < 2) continue;
    const [xlo, xhi] = svg.dataset.x.split(' ').map(Number);
    const [ylo, yhi] = svg.dataset.y.split(' ').map(Number);
    const x = (v) => X0 + ((v - xlo) / (xhi - xlo || 1)) * (X1 - X0);
    const y = (p) => Y0 + ((p - ylo) / (yhi - ylo || 1)) * (Y1 - Y0);
    const g = svg.querySelector('.oa-pc-hover');
    const cross = g.querySelector('.oa-pc-cross');
    const dot = g.querySelector('.oa-pc-dot');
    const text = g.querySelector('.oa-pc-read');
    let at = -1;

    function show(i) {
      at = Math.max(0, Math.min(rows.length - 1, i));
      const r = rows[at];
      const px = x(r[key]);
      const py = y(r.pressureDbar);
      g.style.display = '';
      cross.setAttribute('y1', py.toFixed(1));
      cross.setAttribute('y2', py.toFixed(1));
      dot.setAttribute('cx', px.toFixed(1));
      dot.setAttribute('cy', py.toFixed(1));
      // The label sits on the side of the dot with more room.
      const left = px > (X0 + X1) / 2;
      text.setAttribute('x', (px + (left ? -7 : 7)).toFixed(1));
      text.setAttribute('y', Math.max(Y0 + 10, Math.min(Y1 - 4, py - 5)).toFixed(1));
      text.setAttribute('text-anchor', left ? 'end' : 'start');
      text.firstElementChild.textContent = reading(key, r);
      text.lastElementChild.textContent = `at ${dbar(r)}`;
      live.textContent = `${reading(key, r)} at ${dbar(r)}`;
    }
    const hide = () => { g.style.display = 'none'; at = -1; };
    // A finger lifting counts as leaving; keep a tapped reading showing
    // until the next tap or a tap elsewhere.
    const onLeave = (e) => { if (e.pointerType !== 'touch') hide(); };
    let pointedAt = 0;
    // Nearest reading by pressure to where the pointer is.
    function onPointer(e) {
      pointedAt = Date.now();
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = ylo + ((new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()).y - Y0) / (Y1 - Y0)) * (yhi - ylo);
      let best = 0;
      for (let i = 1; i < rows.length; i++) {
        if (Math.abs(rows[i].pressureDbar - p) < Math.abs(rows[best].pressureDbar - p)) best = i;
      }
      show(best);
    }
    const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
    function onKey(e) {
      if (e.key in steps) show((at < 0 ? 0 : at) + steps[e.key]);
      else if (e.key === 'Home') show(0);
      else if (e.key === 'End') show(rows.length - 1);
      else if (e.key === 'Escape') hide();
      else return;
      e.preventDefault();
    }
    // Focus from the keyboard starts at the surface; focus from a click or
    // tap keeps the reading that was pointed at.
    const onFocus = () => { if (at < 0 && Date.now() - pointedAt > 1000) show(0); };
    svg.addEventListener('pointermove', onPointer);
    svg.addEventListener('pointerdown', onPointer);
    svg.addEventListener('pointerleave', onLeave);
    svg.addEventListener('keydown', onKey);
    svg.addEventListener('focus', onFocus);
    svg.addEventListener('blur', hide);
    offs.push(() => {
      svg.removeEventListener('pointermove', onPointer);
      svg.removeEventListener('pointerdown', onPointer);
      svg.removeEventListener('pointerleave', onLeave);
      svg.removeEventListener('keydown', onKey);
      svg.removeEventListener('focus', onFocus);
      svg.removeEventListener('blur', hide);
    });
  }
  return () => offs.forEach((off) => off());
}

export function temperatureChart(profile) {
  return profileChart(profile, 'temperatureC', 'Temperature (°C)', COLOURS.temperature);
}

export function salinityChart(profile) {
  return profileChart(profile, 'salinityPsu', 'Salinity (PSU)', COLOURS.salinity);
}
