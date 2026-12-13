// The average current at about 1,000 m, drawn as streamlines: lines that
// follow the flow everywhere along their length. The flow is ANDRO's, worked
// out from how far Argo floats drift between dives (pipeline/make_currents.py).

const STRIDE = 0.5; // degrees per step along a line
const APART = 3.2; // degrees between lines
const SHORTEST = 6; // degrees; shorter ones are left out
const LONGEST = 80;
// Upper ends of the two slower classes, in mm/s.
const CLASSES = [10, 40];

const key = (x, y) => `${Math.floor((((x % 360) + 360) % 360) / APART)},${Math.floor(y / APART)}`;

// The flow at any place, straight-line between the four values around it
// (bilinear). Null beside land or where too few floats have been.
export function flowAt({ lat0, lon0, step, u, v }, lon, lat) {
  const n = u[0].length;
  const x = ((((lon - lon0) / step) % n) + n) % n;
  const y = (lat - lat0) / step;
  const [i, j] = [Math.floor(x), Math.floor(y)];
  if (j < 0 || j + 1 >= u.length) return null;
  const [fx, fy] = [x - i, y - j];
  const at = (g) => {
    const c = [g[j][i], g[j][(i + 1) % n], g[j + 1][i], g[j + 1][(i + 1) % n]];
    if (c.some((q) => q === null)) return null;
    return (1 - fy) * ((1 - fx) * c[0] + fx * c[1]) + fy * ((1 - fx) * c[2] + fx * c[3]);
  };
  const [a, b] = [at(u), at(v)];
  return a === null || b === null ? null : [a, b];
}

// Evenly spaced streamlines (after Jobard and Lefer 1997). Each is a list of
// [lon, lat, speed]; longitude runs on past 180 so that lines stay whole.
export function streamlines(field) {
  const taken = new Map(); // cell → the points already drawn in it
  const near = (x, y, dist) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const [px, py] of taken.get(key(x + a * APART, y + b * APART)) ?? []) {
        const dx = Math.abs((((x - px) % 360) + 540) % 360 - 180);
        if (Math.hypot(dx, y - py) < dist) return true;
      }
    }
    return false;
  };
  // The direction on this map, where a degree east is as wide as one north.
  const heading = (x, y) => {
    const f = flowAt(field, x, y);
    if (!f) return null;
    const speed = Math.hypot(...f);
    const dx = f[0] / Math.cos((y * Math.PI) / 180);
    const len = Math.hypot(dx, f[1]);
    return len < 1 ? null : [dx / len, f[1] / len, speed];
  };
  // Fourth-order Runge-Kutta steps from one place, with or against the flow.
  const follow = (x, y, sign) => {
    const out = [];
    const h = STRIDE * sign;
    while (out.length * STRIDE < LONGEST / 2) {
      const a = heading(x, y);
      const b = a && heading(x + (h / 2) * a[0], y + (h / 2) * a[1]);
      const c = b && heading(x + (h / 2) * b[0], y + (h / 2) * b[1]);
      const d = c && heading(x + h * c[0], y + h * c[1]);
      if (!d) break;
      x += (h / 6) * (a[0] + 2 * b[0] + 2 * c[0] + d[0]);
      y += (h / 6) * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
      const here = heading(x, y);
      if (!here || near(x, y, APART / 2)) break;
      // An eddy: the line has come back to where it has been.
      if (out.slice(0, -Math.ceil(APART / STRIDE)).some((p) => Math.hypot(p[0] - x, p[1] - y) < APART / 4)) break;
      out.push([x, y, here[2]]);
    }
    return out;
  };

  const lines = [];
  for (let lat = -75; lat <= 79; lat += APART) {
    for (let lon = -179; lon < 180; lon += APART) {
      const start = heading(lon, lat);
      if (!start || near(lon, lat, APART)) continue;
      const line = [...follow(lon, lat, -1).reverse(), [lon, lat, start[2]], ...follow(lon, lat, 1)];
      if (line.length * STRIDE < SHORTEST) continue;
      for (const [x, y] of line) {
        const k = key(x, y);
        if (!taken.has(k)) taken.set(k, []);
        taken.get(k).push([x, y]);
      }
      lines.push(line);
    }
  }
  return lines;
}

export const speedClass = (speed) => (speed < CLASSES[0] ? 0 : speed < CLASSES[1] ? 1 : 2);

// SVG path data for a map `width` units wide: one path for each speed class,
// and an arrowhead on every line.
export function currentPaths(field, width) {
  const k = width / 360;
  const px = ([lon, lat]) => `${((lon + 180) * k).toFixed(1)} ${((90 - lat) * k).toFixed(1)}`;
  const flows = ['', '', ''];
  let heads = '';
  for (const line of streamlines(field)) {
    let from = 0;
    for (let i = 1; i < line.length; i++) {
      const c = speedClass(line[from][2]);
      if (i < line.length - 1 && speedClass(line[i][2]) === c) continue;
      flows[c] += `M${line.slice(from, i + 1).map(px).join('L')}`;
      from = i;
    }
    const m = line.length >> 1;
    const [a, b] = [line[m - 1], line[m]];
    const turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const tip = (r, t) => `${((b[0] + 180) * k + r * Math.cos(turn + t)).toFixed(1)} ${((90 - b[1]) * k + r * Math.sin(turn + t)).toFixed(1)}`;
    heads += `M${tip(2.6, 0)}L${tip(2.2, 2.5)}L${tip(2.2, -2.5)}Z`;
  }
  return { flows, heads };
}
