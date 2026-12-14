// The data page (markup: src/routes/data.tsx): the same map as the home page,
// and under it a table of the floats on it. Click a heading to sort, type to
// filter. Picking a float, on the map or in the table, brings up its download
// button; the button above the table saves all its floats.
import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { tempColor } from '../theme.js';
import { startMap, withData } from './mapView.js';
import { toCsv } from './csv.js';
import { wireDownload } from './download.js';
import { keep } from './save.js';
import { onFullscreenChange } from './fullscreen.js';

export const bootDataPage = () => withData(start);

const number = (v, digits) => v.toFixed(digits).replace('-', '−');

const date = (t, parts) => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC', ...parts });
const side = (v, plus, minus) => `${Math.abs(v).toFixed(1)}° ${v < 0 ? minus : plus}`;

// `value` is what to sort by and `text` what to show. `down` columns start with
// the highest. The saved table has more columns (onAll).
const COLUMNS = [
  { key: 'wmo', name: 'Float', value: (f) => f.wmo, text: (f) => String(f.wmo) },
  { key: 'lat', name: 'Where', down: true, value: (f) => f.lat, text: (f) => `${side(f.lat, 'N', 'S')}, ${side(f.lon, 'E', 'W')}` },
  { key: 'temp', name: 'Surface °C', down: true, value: (f) => f.surfaceTempC, text: (f) => number(f.surfaceTempC, 1) },
  { key: 'time', name: 'Came up', down: true, value: (f) => f.time, text: (f) => date(f.time, { day: 'numeric' }) },
  { key: 'launched', name: 'At sea since', down: true, value: (f) => f.launched ?? '', text: (f) => (f.launched ? date(f.launched) : '') },
];
const FEW = 10; // rows shown before "Show all"
const column = (key) => COLUMNS.find((c) => c.key === key);

// The floats whose number or data centre has `query` in it, sorted by one
// column; equal ones by float number.
export function arrange(floats, { key, down }, query = '') {
  const { value } = column(key);
  const q = query.trim().toLowerCase();
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return floats
    .filter((f) => String(f.wmo).includes(q) || (f.dac ?? '').includes(q))
    .sort((a, b) => (down ? -1 : 1) * order(value(a), value(b)) || a.wmo - b.wmo);
}

// A dive's temperature as a small line: the surface on the left, 2,000 dbar on
// the right, −2 to 32 °C from bottom to top. About a hundred of its readings.
const CURVE = { w: 120, h: 26 };
function curve(f) {
  const step = Math.max(1, Math.floor(f.depthProfile.length / 100));
  const points = f.depthProfile
    .filter((r, i, all) => i % step === 0 || i === all.length - 1)
    .map((r) => `${((Math.min(r.pressureDbar, 2000) / 2000) * CURVE.w).toFixed(1)},${(CURVE.h - ((r.temperatureC + 2) / 34) * CURVE.h).toFixed(1)}`);
  return `<svg viewBox="0 0 ${CURVE.w} ${CURVE.h}" width="${CURVE.w}" height="${CURVE.h}" aria-hidden="true"><polyline points="${points.join(' ')}"/></svg>`;
}

function cell(key) {
  const td = document.createElement('td');
  td.dataset.col = key;
  return td;
}

function row(f) {
  const tr = document.createElement('tr');
  tr.dataset.wmo = f.wmo;
  for (const c of COLUMNS) {
    const td = cell(c.key);
    if (c.key === 'wmo') {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.text(f);
      td.append(b);
    } else td.textContent = c.text(f);
    if (c.key === 'temp') td.style.setProperty('--dot', tempColor(f.surfaceTempC));
    tr.append(td);
  }
  const td = cell('curve');
  td.innerHTML = curve(f);
  tr.append(td);
  return tr;
}

function start() {
  const root = document.getElementById('oa-data');
  const table = root.querySelector('table');
  const body = root.querySelector('tbody');
  const find = root.querySelector('input');
  const all = root.querySelector('.oa-data-all');
  const more = root.querySelector('.oa-data-more');
  const bar = document.getElementById('oa-picked');
  const home = bar.parentElement;

  let sort = { key: 'time', down: true };
  let shown = [];
  let open = false; // all rows, or the first few

  const { floats, pick, hover, dispose } = startMap(() => render());
  const download = wireDownload();

  const heading = (c) => `<th scope="col" data-col="${c.key}"><button type="button" data-key="${c.key}">${c.name}<i aria-hidden="true"></i></button></th>`;
  table.querySelector('thead').innerHTML = `<tr>${COLUMNS.map(heading).join('')}<th scope="col" data-col="curve">Temperature going down</th></tr>`;

  function render() {
    shown = arrange(floats, sort, find.value);
    for (const th of table.querySelectorAll('th')) {
      if (th.dataset.col === sort.key) th.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
    }
    body.replaceChildren(...(open ? shown : shown.slice(0, FEW)).map(row));
    more.hidden = shown.length <= FEW;
    more.textContent = open ? 'Show fewer' : `Show all ${shown.length} floats`;
    markPicked();
    all.disabled = !shown.length;
    root.querySelector('.oa-data-none').hidden = !!shown.length || !floats.length;
  }

  function markPicked() {
    for (const tr of body.children) tr.classList.toggle('is-picked', Number(tr.dataset.wmo) === selectedFloatId.value);
  }

  function showPicked() {
    const f = floats.find((x) => x.wmo === selectedFloatId.value);
    markPicked();
    bar.hidden = !f;
    if (!f) return;
    bar.querySelector('b').textContent = `Float ${f.wmo}`;
    bar.querySelector('span').textContent = `${number(f.surfaceTempC, 1)} °C at the surface, ${f.time.slice(0, 10)}`;
  }

  const wmoAt = (e) => Number(e.target.closest('tr[data-wmo]')?.dataset.wmo) || null;
  const onTable = (e) => {
    const key = e.target.closest('[data-key]')?.dataset.key;
    if (key) {
      // The same heading again turns the order around.
      sort = { key, down: sort.key === key ? !sort.down : !!column(key).down };
      render();
      return;
    }
    const wmo = wmoAt(e);
    if (wmo) pick(selectedFloatId.value === wmo ? null : wmo);
  };
  const onOver = (e) => hover(wmoAt(e));
  const onLeave = () => hover(null);
  const onMore = () => { open = !open; render(); };
  // Every float that matches, in the table's order, with more columns.
  const onAll = () => {
    const day = new Date().toISOString().slice(0, 10);
    keep(new Blob([toCsv({
      notes: [
        `calypso: the newest complete dive of ${shown.length} Argo floats, ${day}`,
        'Data: Argo (2000). Argo float data and metadata from Global Data Assembly Centre (Argo GDAC). SEANOE. https://doi.org/10.17882/42182 License: CC BY 4.0',
        'These data were collected and made freely available by the International Argo Program and the national programs that contribute to it.',
        'Made for learning and exploring, with no guarantee. Not for navigation, safety or any decision where someone could get hurt.',
        `Prepared by calypso: ${window.location.origin}`,
      ],
      columns: ['float', 'deployed', 'came_up_utc', 'surface_temperature_degC', 'latitude', 'longitude', 'deepest_dbar', 'readings', 'data_centre', 'argo_file'],
      rows: shown.map((f) => [f.wmo, f.launched, f.time, f.surfaceTempC, f.lat, f.lon, f.maxDepthDbar, f.depthProfile.length, f.dac, f.file]),
    })], { type: 'text/csv' }), `calypso-argo-${shown.length}-floats-${day}.csv`);
  };
  const onBar = (e) => {
    const b = e.target.closest('button');
    if (b?.className === 'oa-panel-close') selectedFloatId.value = null;
    else if (b) download.open(floats.find((f) => f.wmo === selectedFloatId.value));
  };
  table.addEventListener('click', onTable);
  table.addEventListener('pointerover', onOver);
  table.addEventListener('pointerleave', onLeave);
  find.addEventListener('input', render);
  all.addEventListener('click', onAll);
  more.addEventListener('click', onMore);
  bar.addEventListener('click', onBar);

  if (floats.length) render();
  const stop = effect(showPicked);
  // In fullscreen only what's inside the map window can be seen.
  const offFullscreen = onFullscreenChange(() => {
    const full = document.fullscreenElement || document.webkitFullscreenElement;
    (full ? document.getElementById('oa-map-ui') : home).appendChild(bar);
  });

  return () => {
    stop();
    offFullscreen();
    home.appendChild(bar);
    bar.hidden = true;
    table.removeEventListener('click', onTable);
    table.removeEventListener('pointerover', onOver);
    table.removeEventListener('pointerleave', onLeave);
    find.removeEventListener('input', render);
    all.removeEventListener('click', onAll);
    more.removeEventListener('click', onMore);
    bar.removeEventListener('click', onBar);
    download.dispose();
    dispose();
    selectedFloatId.value = null;
    body.replaceChildren();
  };
}
