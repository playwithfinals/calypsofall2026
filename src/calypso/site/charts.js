// The seven graphs of a float's whole life: temperature against salinity,
// then each of temperature, salinity and density as a section (depth down,
// time across) and as every dive on top of the others. Same graphs as Euro-Argo's fleet
// monitoring site, from the same files, but in colour scales that don't
// invent edges (cmocean: Thyng et al. 2016, Oceanography 29(3)).
//
// A drawing is { title, caption, w, h, items } in plain shapes, so toSvg()
// here and toPdf() in pdf.js put the same picture on the page and on paper.
// Items: { lines: [[x, y, x, y, …]], fill?, stroke?, width?, box? } and
// { text, x, y, size, anchor?, turn? }. `box` cuts the lines off at the axes.

const INK = '#143f42';
// cmocean's thermal, haline and dense; for the dives its deep, without the
// palest part, which can't be seen on white.
const SCALES = {
  t: ['#042333', '#082e54', '#19337c', '#39339e', '#563b9c', '#6d4694', '#83508f', '#995889', '#b15f82', '#c96775', '#df7064', '#f07f50', '#f99341', '#fcac3c', '#f9c641', '#f2e14d', '#e8fa5b'],
  s: ['#2a186c', '#2e1d93', '#2034a2', '#0f4a98', '#0f5b90', '#1c6a8c', '#297789', '#338588', '#3c9387', '#44a284', '#50b07e', '#61bf74', '#7acb67', '#9ed65c', '#c4dd65', '#e3e67e', '#fdef9a'],
  d: ['#e6f1f1', '#cbe4e8', '#b1d6e3', '#9ac8e2', '#86b9e3', '#79a9e4', '#7397e4', '#7584df', '#7871d5', '#795ec5', '#784db2', '#753c9c', '#6e2d84', '#65216a', '#591750', '#481237', '#360e24'],
  dive: ['#66c2a4', '#58b3a4', '#50a4a2', '#4a959f', '#45869c', '#417799', '#3e6896', '#3e5992', '#414887', '#403b71', '#3a3058', '#322541', '#281a2c'],
};
const NEWEST = '#e66a54'; // the newest dive, on top of the others (from cmocean's matter)
const NAMES = {
  t: { name: 'Temperature', axis: 'temperature (°C)', unit: '°C', edge: 1 },
  s: { name: 'Salinity', axis: 'practical salinity (psu)', unit: 'psu', edge: 1 },
  d: { name: 'Density', axis: 'potential density anomaly (kg/m³)', unit: 'kg/m³', edge: 5 },
};
const GAP = 1500; // 150 dbar: wider gaps between readings are left blank
const SHADES = 64;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v) => Math.round(v * 10) / 10;

export function colour(scale, f) {
  const stops = SCALES[scale];
  const x = clamp(f, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const part = (hex, k) => parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
  return `#${[0, 1, 2].map((k) => Math.round(part(stops[i], k) + (x - i) * (part(stops[i + 1], k) - part(stops[i], k))).toString(16).padStart(2, '0')).join('')}`;
}

// Round numbers between a and b, about n of them.
export function ticks(a, b, n) {
  const raw = (b - a) / n;
  if (!(raw > 0)) return [a];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw * 0.999) * p;
  const out = [];
  for (let i = Math.ceil(a / step - 1e-9); i * step <= b + step * 1e-9; i++) out.push(Number((i * step).toFixed(6)));
  return out;
}
const label = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 3 });
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// Leaves out points that a straight line already passes through, to within
// 0.15 of a unit (Douglas and Peucker), so the drawing stays light.
export function simplify(pts, tol = 0.15) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const todo = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [ax, ay] = [pts[a * 2], pts[a * 2 + 1]];
    const [dx, dy] = [pts[b * 2] - ax, pts[b * 2 + 1] - ay];
    const len2 = dx * dx + dy * dy;
    let far = tol * tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [pts[i * 2] - ax, pts[i * 2 + 1] - ay];
      const f = len2 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0;
      const d = (px - f * dx) ** 2 + (py - f * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i >> 1]);
}

const W = 460;
const H = 340;
const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const text = (t, x, y, more) => ({ text: t, x, y, size: 11, ...more });

// The frame, its ticks and its axis names. `x` and `y` are { to: value → unit, at: [[value, text]], name }.
function frame(box, x, y) {
  const [x0, y0, x1, y1] = box;
  return [
    { lines: [rect(...box)], stroke: INK, width: 0.8, close: true },
    { lines: [...x.at.map(([v]) => [x.to(v), y1, x.to(v), y1 + 4]), ...y.at.map(([v]) => [x0 - 4, y.to(v), x0, y.to(v)])], stroke: INK, width: 0.8 },
    ...x.at.map(([v, t]) => text(t, x.to(v), y1 + 16, { anchor: 'middle' })),
    ...y.at.map(([v, t]) => text(t, x0 - 7, y.to(v) + 4, { anchor: 'end' })),
    text(x.name, (x0 + x1) / 2, y1 + 33, { anchor: 'middle' }),
    text(y.name, 13, (y0 + y1) / 2, { anchor: 'middle', turn: true }),
  ];
}

// The colour bar on the right. With `open`, its ends are points: values
// beyond them take the end colour.
function bar(box, scale, lo, hi, name, open) {
  const x = box[2] + 14;
  const [top, end] = open ? [box[1] + 12, box[3] - 12] : [box[1], box[3]];
  const y = (v) => end - ((v - lo) / (hi - lo || 1)) * (end - top);
  const h = (end - top) / SHADES;
  const items = [];
  for (let i = 0; i < SHADES; i++) items.push({ lines: [rect(x, end - (i + 1) * h - (i < SHADES - 1 ? 0.4 : 0), x + 11, end - i * h)], fill: colour(scale, (i + 0.5) / SHADES) });
  const edge = open ? [x, top, x + 5.5, top - 10, x + 11, top, x + 11, end, x + 5.5, end + 10, x, end] : rect(x, top, x + 11, end);
  if (open) {
    items.push({ lines: [[x, top, x + 5.5, top - 10, x + 11, top]], fill: colour(scale, 1) });
    items.push({ lines: [[x, end, x + 5.5, end + 10, x + 11, end]], fill: colour(scale, 0) });
  }
  items.push({ lines: [edge], stroke: INK, width: 0.6, close: true });
  for (const v of ticks(lo, hi, 6)) items.push(text(label(v), x + 15, y(v) + 4));
  items.push(text(name, W - 4, (box[1] + box[3]) / 2, { anchor: 'middle', turn: true }));
  return items;
}

const pressureAxis = (box, deepest) => {
  const max = Math.ceil(deepest / 1000) * 1000; // whole 100 dbar, in tenths
  return {
    to: (p) => box[1] + (p / max) * (box[3] - box[1]),
    at: ticks(0, max / 10, 8).map((v) => [v * 10, label(v)]),
    name: 'pressure (dbar)',
  };
};
const valueAxis = (box, r, name) => {
  const pad = (r.to - r.from) * 0.03 || 10;
  const [a, b] = [r.from - pad, r.to + pad];
  return {
    to: (v) => box[0] + ((v - a) / (b - a)) * (box[2] - box[0]),
    at: ticks(a / 1000, b / 1000, 5).map((v) => [v * 1000, label(v)]),
    name,
  };
};

// Says how many readings the axis leaves out, and how far out they are.
function offAxis(r) {
  if (!r.off) return '';
  const ends = [r.min < r.from && `lowest ${label(r.min / 1000)}`, r.max > r.to && `highest ${label(r.max / 1000)}`].filter(Boolean);
  return ` ${r.off} of ${r.n.toLocaleString('en-US')} readings ${r.off === 1 ? 'is' : 'are'} off this scale (${ends.join(', ')}); Argo flagged ${r.off === 1 ? 'it' : 'them'} good.`;
}

// Every dive as one line, coloured from the first to the last. `xy(dive, i)`
// gives a point, or null where the line has to break.
function everyDive(dives, xy, box) {
  const [first, last] = [0, dives.length - 1];
  return dives.map((d, n) => {
    const lines = [];
    let line = [];
    let before = null;
    for (let i = 0; i < d.p.length; i++) {
      const at = xy(d, i);
      if (!at) continue;
      if (before !== null && d.p[i] - before > GAP) { lines.push(line); line = []; }
      line.push(...at);
      before = d.p[i];
    }
    lines.push(line);
    const newest = n === last;
    return { lines: lines.filter((l) => l.length > 3).map((l) => simplify(l).map(round)), stroke: newest ? NEWEST : colour('dive', (n - first) / (last - first || 1)), width: newest ? 1.6 : 0.7, box };
  }).filter((x) => x.lines.length);
}

// Along one dive, the value at each step of depth: a straight line between
// the readings above and below, or null outside them and across a gap.
export function atDepths(dive, key, step, rows) {
  const v = dive[key];
  const idx = v.map((x, i) => (x === null ? -1 : i)).filter((i) => i >= 0);
  const out = new Array(rows).fill(null);
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const p = (r + 0.5) * step;
    while (k < idx.length && dive.p[idx[k]] < p) k++;
    if (k === idx.length) break;
    const b = idx[k];
    if (k === 0) { if (dive.p[b] - p <= step / 2) out[r] = v[b]; continue; }
    const a = idx[k - 1];
    const gap = dive.p[b] - dive.p[a];
    if (gap <= GAP) out[r] = v[a] + ((p - dive.p[a]) / gap) * (v[b] - v[a]);
  }
  return out;
}

// Lines of equal value through a grid (marching squares): cols[i][r] at xs[i], ys[r].
export function contour(cols, xs, ys, level, joined = () => true) {
  const out = [];
  for (let i = 0; i + 1 < cols.length; i++) {
    if (!joined(i)) continue;
    for (let r = 0; r + 1 < ys.length; r++) {
      const c = [cols[i][r], cols[i + 1][r], cols[i + 1][r + 1], cols[i][r + 1]];
      if (c.some((v) => v === null)) continue;
      const P = [[xs[i], ys[r]], [xs[i + 1], ys[r]], [xs[i + 1], ys[r + 1]], [xs[i], ys[r + 1]]];
      const cut = [];
      for (let e = 0; e < 4; e++) {
        const [a, b] = [c[e], c[(e + 1) % 4]];
        if (a < level === b < level) continue;
        const f = (level - a) / (b - a);
        const [p, q] = [P[e], P[(e + 1) % 4]];
        cut.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]);
      }
      // Four cuts is a saddle: the middle value says which corners belong together.
      if (cut.length === 4 && (c[0] + c[1] + c[2] + c[3]) / 4 < level === c[0] < level) cut.push(cut.shift());
      for (let k = 0; k + 1 < cut.length; k += 2) out.push([...cut[k], ...cut[k + 1]].map(round));
    }
  }
  return out;
}

const monthOf = (t) => `${t.slice(5, 7)}-${t.slice(0, 4)}`;

function section(life, key) {
  const { dives } = life;
  const r = life[key];
  const { name, axis, unit, edge } = NAMES[key];
  const box = [62, 34, W - 78, H - 42];
  const y = pressureAxis(box, deepestOf(dives));
  const times = dives.map((d) => Date.parse(d.time));
  // Each dive fills the time halfway to its neighbours, but never more than
  // three quarters of the usual wait, so a silence shows as a blank.
  const waits = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const usual = waits[waits.length >> 1] || 864e6;
  const half = (i, j) => Math.min(Math.abs((times[j] ?? Infinity) - times[i]) / 2, usual * 0.75);
  const [t0, t1] = [times[0] - half(0, 1), times.at(-1) + half(times.length - 1, times.length - 2)];
  const x = (t) => box[0] + ((t - t0) / (t1 - t0)) * (box[2] - box[0]);

  const rows = 200;
  const step = (y.at.length && (box[3] - box[1]) / (y.to(1) - box[1])) / rows; // tenths of a dbar per row
  const cols = dives.map((d) => atDepths(d, key, step, rows));
  const shade = (v) => clamp(Math.floor(((v - r.low) / (r.high - r.low || 1)) * SHADES), 0, SHADES - 1);
  const byShade = Array.from({ length: SHADES }, () => []);
  cols.forEach((col, i) => {
    const [xa, xb] = [x(times[i] - half(i, i - 1)), x(times[i] + half(i, i + 1))];
    for (let a = 0; a < rows;) {
      if (col[a] === null) { a++; continue; }
      const s = shade(col[a]);
      let b = a + 1;
      while (b < rows && col[b] !== null && shade(col[b]) === s) b++;
      // A hair of overlap, so no background shows between the blocks.
      byShade[s].push(rect(xa, y.to(a * step), Math.min(box[2], xb + 0.3), Math.min(box[3], y.to(b * step) + 0.3)).map((v) => Math.round(v * 100) / 100));
      a = b;
    }
  });
  const items = byShade.map((lines, s) => ({ lines, fill: colour(key, (s + 0.5) / SHADES), crisp: true })).filter((i) => i.lines.length);

  const levels = ticks(r.low / 1000, r.high / 1000, 4).filter((v) => v * 1000 > r.low && v * 1000 < r.high);
  const xs = times.map(x);
  const ys = Array.from({ length: rows }, (_, k) => y.to((k + 0.5) * step));
  const joined = (i) => times[i + 1] - times[i] <= usual * 1.5;
  items.push({ lines: levels.flatMap((v) => contour(cols, xs, ys, v * 1000, joined)), stroke: '#000000', width: 0.6, box });

  let mixed = '';
  if (key === 'd') {
    const lost = dives.filter((d) => d.s.some((v) => v !== null) && d.d.every((v) => v === null)).length;
    if (lost) mixed = ` Blank for ${lost} ${lost === 1 ? 'dive' : 'dives'} with no measured position, often under sea ice: density depends on the place too.`;
    const lines = [];
    let line = [];
    dives.forEach((d, i) => {
      if (d.mixed === null || (i && !joined(i - 1))) { lines.push(line); line = []; }
      if (d.mixed !== null) line.push(round(xs[i]), round(y.to(d.mixed * 10)));
    });
    lines.push(line);
    const drawn = lines.filter((l) => l.length > 3);
    const depths = dives.map((d) => d.mixed).filter((v) => v !== null);
    if (drawn.length) {
      items.push({ lines: drawn, stroke: '#f08a24', width: 1.4, box });
      mixed += ` Orange line: the bottom of the mixed layer, the water that wind and cold keep stirred (from ${label(Math.min(...depths))} to ${label(Math.max(...depths))} dbar deep here).`;
    }
  }

  // Up to six dives, spread evenly in time: number on top, month below.
  const at = [...new Set([0, 1, 2, 3, 4, 5].map((k) => {
    const t = times[0] + (k / 5) * (times.at(-1) - times[0]);
    return times.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(times[best] - t) ? i : best), 0);
  }))].filter((i, k, all) => !k || xs[i] - xs[all[k - 1]] > 48);
  items.push(...frame(box, { to: x, at: at.map((i) => [times[i], monthOf(dives[i].time)]), name: 'month' }, y));
  items.push({ lines: at.map((i) => [xs[i], box[1] - 4, xs[i], box[1]]), stroke: INK, width: 0.8 });
  for (const i of at) items.push(text(String(dives[i].cycle), xs[i], box[1] - 8, { anchor: 'middle' }));
  items.push(text('dive', box[0] - 7, box[1] - 8, { anchor: 'end' }));
  items.push(...bar(box, key, r.low / 1000, r.high / 1000, axis, true));
  return {
    title: `${name} through time`,
    caption: `Black lines: ${list(levels.map(label))} ${unit}. Colours run from the ${edge === 1 ? '1st to the 99th' : '5th to the 95th'} percentile; all readings lie between ${label(r.min / 1000)} and ${label(r.max / 1000)}.${mixed}`,
    w: W, h: H, items,
  };
}

const deepestOf = (dives) => dives.reduce((m, d) => Math.max(m, d.p.at(-1)), 0);
const diveBar = (box, dives) => (dives.length > 1 ? bar(box, 'dive', dives[0].cycle, dives.at(-1).cycle, 'dive number', false) : []);

function overlaid(life, key) {
  const { dives } = life;
  const { name, axis } = NAMES[key];
  const box = [62, 14, W - 78, H - 42];
  const x = valueAxis(box, life[key], axis);
  const y = pressureAxis(box, deepestOf(dives));
  return {
    title: `${name}, every dive`,
    caption: `One line per dive, from green (first) to dark (latest). Coral: the last one.${offAxis(life[key])}`,
    w: W, h: H,
    items: [...everyDive(dives, (d, i) => (d[key][i] === null ? null : [x.to(d[key][i]), y.to(d.p[i])]), box), ...frame(box, x, y), ...diveBar(box, dives)],
  };
}

function temperatureSalinity(life) {
  const { dives, s, t } = life;
  const box = [62, 14, W - 78, H - 42];
  const x = valueAxis(box, s, NAMES.s.axis);
  const up = valueAxis([box[3], 0, box[1], 0], t, NAMES.t.axis); // warm at the top
  return {
    title: 'Temperature and salinity',
    caption: `Each kind of seawater has its own place on this graph. One line per dive, from green (first) to dark (latest). Coral: the last one.${offAxis(s)}`,
    w: W, h: H,
    items: [...everyDive(dives, (d, i) => (d.s[i] === null ? null : [x.to(d.s[i]), up.to(d.t[i])]), box), ...frame(box, x, up), ...diveBar(box, dives)],
  };
}

// All the graphs this float has the readings for, in Euro-Argo's order.
export function lifeCharts(life) {
  const has = ['t', 's', 'd'].filter((k) => life[k]);
  return [...(life.s ? [temperatureSalinity(life)] : []), ...has.map((k) => section(life, k)), ...has.map((k) => overlaid(life, k))];
}

// For newcomers: one dive, from the top down, with depth instead of pressure.
export function oneDive(dive, key) {
  const v = dive[key].filter((x) => x !== null);
  if (v.length < 2) return null;
  const { name, unit } = { t: { name: 'How warm', unit: '°C' }, s: { name: 'How salty', unit: 'g of salt per kg of water, about' } }[key];
  const box = [62, 14, W - 20, H - 42];
  const x = valueAxis(box, { from: Math.min(...v), to: Math.max(...v) }, unit);
  const y = { ...pressureAxis(box, dive.p.at(-1)), name: 'metres down, about' };
  const drawn = everyDive([dive], (d, i) => (d[key][i] === null ? null : [x.to(d[key][i]), y.to(d.p[i])]), box);
  return {
    title: `${name} the water is on the way down`,
    caption: `Read it from the top: ${(v[0] / 1000).toFixed(1)} near the surface, ${(v.at(-1) / 1000).toFixed(1)} at the deepest reading.`,
    w: W, h: H,
    items: [...drawn.map((l) => ({ ...l, stroke: NEWEST, width: 2 })), ...frame(box, x, y)],
  };
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let clips = 0;

// With `whole`, a picture that stands on its own: white ground, a title on top
// and the credit below.
export function toSvg({ title, caption, w, h, items }, whole) {
  const id = `oa-cut-${++clips}`;
  const box = items.find((i) => i.box)?.box;
  const path = (i) => i.lines.map((l) => {
    let d = `M${l[0]} ${l[1]}`;
    for (let k = 2; k < l.length; k += 2) d += `L${l[k]} ${l[k + 1]}`;
    return i.fill || i.close ? `${d}Z` : d;
  }).join('');
  const body = items.map((i) => (i.lines
    ? `<path d="${path(i)}" fill="${i.fill ?? 'none'}"${i.stroke ? ` stroke="${i.stroke}" stroke-width="${i.width}" stroke-linejoin="round"` : ''}${i.crisp ? ' shape-rendering="crispEdges"' : ''}${i.box ? ` clip-path="url(#${id})"` : ''}/>`
    : `<text ${i.turn ? `transform="translate(${round(i.x)} ${round(i.y)}) rotate(-90)"` : `x="${round(i.x)}" y="${round(i.y)}"`} font-size="${i.size}"${i.anchor ? ` text-anchor="${i.anchor}"` : ''}>${esc(i.text)}</text>`)).join('');
  const [over, under] = whole ? [30, 20] : [0, 0];
  const [height, width] = [h + over + under, w + (whole ? 12 : 0)];
  const size = whole ? ` width="${width * 2}" height="${height * 2}" font-family="Commissioner, 'Segoe UI', Helvetica, Arial, sans-serif"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-over} ${width} ${height}"${size} role="img" aria-label="${esc(`${title}. ${caption}`)}" fill="${INK}">${whole ? `<rect y="${-over}" width="${width}" height="${height}" fill="#fff"/><text x="13" y="-11" font-size="14" font-weight="600">${esc(whole.title)}</text><text x="13" y="${h + 11}" font-size="9" opacity="0.7">${esc(whole.credit)}</text>` : ''}${box ? `<clipPath id="${id}"><path d="M${box[0]} ${box[1]}H${box[2]}V${box[3]}H${box[0]}Z"/></clipPath>` : ''}${body}</svg>`;
}
