// The two charts in the float log: temperature and salinity against
// pressure, the standard pair on Argo's own float pages. Plain plots in
// the default style of plotting tools: white panel, black frame, light
// grey grid, one line, no markers and no animation. Pressure (dbar, about
// 1 m each) increases downward, from the surface at the top.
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

function profileChart(profile, key, label, colour, ariaLabel) {
  const rows = profile.filter((r) => Number.isFinite(r[key]) && Number.isFinite(r.pressureDbar));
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
  return `
    <svg class="oa-chart oa-pc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${ariaLabel}">
      <rect class="oa-pc-bg" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
      ${grid}
      <polyline class="oa-pc-line" points="${pts}" style="stroke: ${colour}" />
      <rect class="oa-pc-frame" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
      ${tickLabels}
      <text class="oa-pc-axlabel" x="${(X0 + X1) / 2}" y="${H - 4}" text-anchor="middle">${label}</text>
      <text class="oa-pc-axlabel" transform="translate(11 ${(Y0 + Y1) / 2}) rotate(-90)" text-anchor="middle">Pressure (dbar)</text>
    </svg>`;
}

export function temperatureChart(profile) {
  return profileChart(profile, 'temperatureC', 'Temperature (°C)', COLOURS.temperature, 'Temperature against pressure for this float');
}

export function salinityChart(profile) {
  return profileChart(profile, 'salinityPsu', 'Salinity (PSU)', COLOURS.salinity, 'Salinity against pressure for this float');
}
