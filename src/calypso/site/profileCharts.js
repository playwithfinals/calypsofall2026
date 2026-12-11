// The two profile charts in the float log: plain plots, one ink line
// each, on simple axes. No colour coding, no animation.
// - Temperature by pressure.
// - Temperature against salinity, with its two ends labelled (surface
//   and the deepest reading) so you can tell which way is down.
// The vertical axis is sea pressure in dbar, as Argo reports it (1 dbar is
// about 1 m of depth).

const W = 300;
const H = 216;
const PAD = { l: 40, r: 10, t: 10, b: 34 };
const X0 = PAD.l;
const X1 = W - PAD.r;
const Y0 = PAD.t;
const Y1 = H - PAD.b;

// Round, readable tick values between lo and hi.
function ticks(lo, hi, want = 4) {
  const span = hi - lo || 1;
  const raw = span / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return { values: out, step };
}

const fmt = (v, step) => (step < 0.1 ? v.toFixed(2) : step < 1 ? v.toFixed(1) : String(Math.round(v))).replace('-', '−');

function frame(xT, yT, xLab, yLab, x, y) {
  const grid = [
    ...xT.values.map((v) => `<line class="oa-pc-grid" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${Y0}" y2="${Y1}" />`),
    ...yT.values.map((v) => `<line class="oa-pc-grid" x1="${X0}" x2="${X1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" />`),
  ].join('');
  const labels = [
    ...xT.values.map((v) => `<text class="oa-pc-tick" x="${x(v).toFixed(1)}" y="${Y1 + 13}" text-anchor="middle">${fmt(v, xT.step)}</text>`),
    ...yT.values.map((v) => `<text class="oa-pc-tick" x="${X0 - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${fmt(v, yT.step)}</text>`),
  ].join('');
  return `<rect class="oa-pc-bg" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
    ${grid}
    <rect class="oa-pc-frame" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" />
    ${labels}
    <text class="oa-pc-axlabel" x="${(X0 + X1) / 2}" y="${H - 4}" text-anchor="middle">${xLab}</text>
    <text class="oa-pc-axlabel" transform="translate(11 ${(Y0 + Y1) / 2}) rotate(-90)" text-anchor="middle">${yLab}</text>`;
}

// `color` (optional) is the float's own map colour, used for the line only.
export function temperatureDepthChart(profile, color) {
  if (profile.length < 2) return '';
  const temps = profile.map((p) => p.temperatureC);
  const tMin = Math.floor(Math.min(...temps));
  const tMax = Math.ceil(Math.max(...temps));
  const dMax = Math.max(...profile.map((p) => p.pressureDbar));
  const x = (t) => X0 + ((t - tMin) / (tMax - tMin || 1)) * (X1 - X0);
  const y = (d) => Y0 + (d / (dMax || 1)) * (Y1 - Y0);
  const pts = profile.map((p) => `${x(p.temperatureC).toFixed(1)},${y(p.pressureDbar).toFixed(1)}`).join(' ');
  return `
    <svg class="oa-chart oa-pc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperature against pressure for this float">
      ${frame(ticks(tMin, tMax), ticks(0, dMax), 'Temperature (°C)', 'Pressure (dbar)', x, y)}
      <polyline class="oa-pc-line" points="${pts}"${color ? ` style="stroke: ${color}"` : ''} />
      <circle class="oa-pc-start" cx="${x(temps[0]).toFixed(1)}" cy="${y(profile[0].pressureDbar).toFixed(1)}" r="3.2" />
      <circle class="oa-pc-endmark" cx="${x(temps[temps.length - 1]).toFixed(1)}" cy="${y(profile[profile.length - 1].pressureDbar).toFixed(1)}" r="2.4" />
    </svg>`;
}

export function temperatureSalinityChart(profile) {
  const rows = profile.filter((p) => Number.isFinite(p.salinityPsu) && Number.isFinite(p.temperatureC));
  if (rows.length < 2) return '';
  const sals = rows.map((p) => p.salinityPsu);
  const temps = rows.map((p) => p.temperatureC);
  const sT = ticks(Math.min(...sals), Math.max(...sals), 4);
  const tT = ticks(Math.min(...temps), Math.max(...temps), 4);
  const sLo = Math.min(sT.values[0] ?? Math.min(...sals), Math.min(...sals));
  const sHi = Math.max(...sals, sT.values.at(-1) ?? Math.max(...sals));
  const tLo = Math.min(tT.values[0] ?? Math.min(...temps), Math.min(...temps));
  const tHi = Math.max(...temps, tT.values.at(-1) ?? Math.max(...temps));
  const x = (s) => X0 + ((s - sLo) / (sHi - sLo || 1)) * (X1 - X0);
  const y = (t) => Y1 - ((t - tLo) / (tHi - tLo || 1)) * (Y1 - Y0);
  const pts = rows.map((p) => `${x(p.salinityPsu).toFixed(1)},${y(p.temperatureC).toFixed(1)}`).join(' ');
  const top = rows[0];
  const deep = rows[rows.length - 1];
  const tag = (p, text, cls) => {
    const px = x(p.salinityPsu), py = y(p.temperatureC);
    const left = px > (X0 + X1) / 2;
    return `<circle class="${cls}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${cls === 'oa-pc-start' ? 3.2 : 2.4}" />
      <text class="oa-pc-tag" x="${(left ? px - 5 : px + 5).toFixed(1)}" y="${(py + 3).toFixed(1)}" text-anchor="${left ? 'end' : 'start'}">${text}</text>`;
  };
  return `
    <svg class="oa-chart oa-pc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperature against salinity for this float, from the surface to its deepest reading">
      ${frame(
        { values: sT.values.filter((v) => v >= sLo && v <= sHi), step: sT.step },
        { values: tT.values.filter((v) => v >= tLo && v <= tHi), step: tT.step },
        'Salinity (psu)', 'Temperature (°C)', x, y,
      )}
      <polyline class="oa-pc-line" points="${pts}" />
      ${tag(top, 'surface', 'oa-pc-start')}
      ${tag(deep, `${Math.round(deep.pressureDbar).toLocaleString('en-US')} m`, 'oa-pc-endmark')}
    </svg>`;
}
