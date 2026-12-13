import { tempColor } from '../theme.js';
import { getLife, lifeSpan } from './lifeCharts.js';

// The pop-up on the data page that asks which file you want: PDF, CSV, Excel or
// text, for one float or for a list of them in the order they have in the
// table. Just before a file is made, Argo is asked for newer dives. The files
// hold the same numbers the page shows, each with the Argo file it came from.
// A PDF shows the data instead of listing it: one float's is a report with all
// its graphs, and a list's is a map and one line each.

const GDAC = 'https://data-argo.ifremer.fr/dac/';
export const MODES = {
  R: 'R (real time, automatic checks only)',
  A: 'A (real time, with a correction applied)',
  D: 'D (checked by an expert)',
};
const day = (iso) => iso.slice(0, 10);

// Every reading of the dives these floats are on.
export function readingsTable(floats) {
  const one = floats.length === 1 ? floats[0] : null;
  const level = (r) => [r.pressureDbar, r.temperatureC, r.salinityPsu];
  return {
    title: one ? `Argo float ${one.wmo}: the dive of ${day(one.time)}` : `${floats.length} Argo floats: every reading of their dives`,
    notes: one ? [
      `Came up at ${one.time} at latitude ${one.lat}, longitude ${one.lon}. Data mode: ${MODES[one.mode] ?? 'not stated'}.`,
      `Original file: ${one.file ? GDAC + one.file : 'see the Argo GDAC'}`,
      `At the surface: ${one.surfaceTempC} °C. Deepest reading: ${one.maxDepthDbar} dbar. Good readings on this dive: ${one.depthProfile.length.toLocaleString('en-US')}.`,
    ] : [],
    columns: ['float', 'time_utc', 'latitude', 'longitude', 'data_mode', 'pressure_dbar', 'temperature_c', 'salinity_psu', 'argo_file'],
    rows: floats.flatMap((f) => f.depthProfile.map((r) => [f.wmo, f.time, f.lat, f.lon, f.mode, ...level(r), f.file])),
  };
}

// One line per float: where it was and how warm the surface.
export function summaryTable(floats, title) {
  return {
    title,
    notes: [],
    columns: ['float', 'dive', 'time_utc', 'latitude', 'longitude', 'surface_temperature_c', 'data_centre'],
    rows: floats.map((f) => [f.wmo, f.cycle ?? diveOf(f.file), f.time, f.lat, f.lon, f.surfaceTempC, f.dac]),
  };
}
const diveOf = (file) => Number(/_(\d+)\.nc$/.exec(file ?? '')?.[1]) || null;

const NOTES = [
  'Readings are exactly as Argo published them (its corrected values where there are any), only those flagged good or probably good, rounded to 0.1 dbar, 0.001 °C and 0.001 psu. Pressure in dbar is about depth in metres.',
  'Source: Argo GDAC (https://data-argo.ifremer.fr) and, for earlier months, Ifremer ERDDAP (https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.html). Argo (2000). Argo float data and metadata from Global Data Assembly Centre (Argo GDAC). SEANOE. https://doi.org/10.17882/42182',
  'These data were collected and made freely available by the International Argo Program and the national programs that contribute to it.',
];

const GRAPHS = 'The graphs show every dive the float has made. Density is potential density from TEOS-10, the international standard. The mixed layer ends where the water is 0.03 kg/m³ denser than at 10 dbar (de Boyer Montégut et al. 2004). Colour scales: cmocean (Thyng et al. 2016).';

// The graphs for a PDF: one float's whole life, or all the floats on a map.
async function drawingsFor(floats, f, when) {
  const charts = await import('./charts.js');
  if (f) {
    const life = await getLife(f);
    if (!life) throw new Error('not read');
    return {
      drawings: charts.lifeCharts(life),
      notes: [`Its whole life: ${lifeSpan(life)}, ${life.readings.toLocaleString('en-US')} good readings. File: ${GDAC}${life.file}`, GRAPHS],
    };
  }
  const land = await fetch('/data/world-land-110m.geojson').then((r) => r.json());
  const hex = (c) => `#${tempColor(c).match(/\d+/g).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return { drawings: [charts.worldMap(floats, land, hex, `${floats.length} floats (${when}). Blue dots found cold water at the surface, 5 °C or less at the bluest; orange ones warm, 30 °C or more at the most orange.`)], notes: [] };
}

const TYPES = { txt: 'text/plain;charset=utf-8', pdf: 'application/pdf', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

const KINDS = [['pdf', 'PDF'], ['csv', 'CSV'], ['xlsx', 'Excel'], ['txt', 'TXT']];

// What each file would hold, in a few words.
function holds(type, one, months, past) {
  if (months) return type === 'pdf' && one ? 'One line per month, and its graphs' : 'One line per month';
  if (type === 'pdf') return one ? 'A report with its seven graphs' : 'A map and one line per float';
  return one || !past ? 'Every reading' : 'One line per float';
}

// Returns open(wmos), which asks what to save and then saves it.
export function wireDownload({ floats, machine, newest }) {
  const box = document.createElement('dialog');
  box.className = 'oa-save';
  box.setAttribute('aria-labelledby', 'oa-save-title');
  box.innerHTML = `
    <button type="button" class="oa-panel-close" aria-label="Close">×</button>
    <h2 id="oa-save-title"></h2>
    <p class="oa-save-about"></p>
    <div class="oa-save-what" role="radiogroup" aria-label="Which data">
      <label><input type="radio" name="oa-save-what" value="dive" checked><span></span></label>
      <label><input type="radio" name="oa-save-what" value="months"><span>Every month since launch</span></label>
    </div>
    <div class="oa-save-types">${KINDS.map(([type, name]) => `<button type="button" data-type="${type}"><b>${name}</b><span></span></button>`).join('')}</div>
    <p class="oa-save-note" aria-live="polite"></p>`;
  document.body.appendChild(box);
  const note = box.querySelector('.oa-save-note');
  let wmos = [];

  const chosen = () => wmos.map((wmo) => floats.find((f) => f.wmo === wmo)).filter(Boolean);
  const byMonth = () => box.querySelector('input:checked').value === 'months';
  // A saved file can't say "today": it says which day that was.
  const date = () => (floats[0].past ? machine.label() : new Date().toISOString().slice(0, 10));

  function describe() {
    const list = chosen();
    const one = list.length === 1 ? list[0] : null;
    const past = !!floats[0].past;
    box.querySelector('h2').textContent = one ? `Download float ${one.wmo}` : `Download ${list.length} floats`;
    box.querySelector('.oa-save-about').textContent = one
      ? `Came up ${one.time.slice(0, 16).replace('T', ' ')} UTC`
      : 'In the order they have in the table';
    box.querySelector('.oa-save-what span').textContent = past ? `The ${one ? 'dive' : 'dives'} of ${machine.label()}`
      : one ? 'Its latest dive' : 'Their latest dives';
    for (const b of box.querySelectorAll('[data-type]')) b.querySelector('span').textContent = holds(b.dataset.type, !!one, byMonth(), past);
  }

  // The rows of the file, and its name.
  async function table(type, list, one) {
    const name = one ? `float-${one.wmo}` : `${list.length}-floats`;
    if (byMonth()) {
      const rows = list.flatMap((f) => machine.months(f.wmo));
      if (!rows.length) return null;
      return [summaryTable(rows, one ? `Argo float ${one.wmo}: its first dive of every month` : `${list.length} Argo floats: their first dive of every month`), `${name}-by-month`];
    }
    if (one) return (await machine.read(one)) ? [readingsTable([one]), `${name}-${day(one.time)}`] : null;
    const when = date();
    if (floats[0].past || type === 'pdf') return [summaryTable(list, `${list.length} Argo floats: their ${floats[0].past ? 'first dive of' : 'latest dives as of'} ${when}`), `${name}-${when.toLowerCase().replace(' ', '-')}`];
    return [readingsTable(list), `${name}-${when}`];
  }

  async function save(type) {
    const controls = box.querySelectorAll('[data-type], input');
    controls.forEach((b) => { b.disabled = true; });
    try {
      // The newest dives first. A past month doesn't change.
      let late = false;
      if (!floats[0].past) {
        note.textContent = 'Checking Argo for newer dives…';
        late = !(await newest());
        describe();
      }
      note.textContent = 'Making your file…';
      const list = chosen();
      const one = list.length === 1 ? list[0] : null;
      const made = await table(type, list, one);
      if (!made) throw new Error('not read');
      const [t, name] = made;
      t.notes = [...t.notes, ...NOTES];
      if (type === 'pdf' && (one || !byMonth())) {
        const { drawings, notes } = await drawingsFor(list, one, date());
        t.drawings = drawings;
        t.notes.splice(-NOTES.length, 0, ...notes);
        // One float's readings are in the graphs, not in a list.
        if (one && !byMonth()) {
          t.title = `Argo float ${one.wmo}`;
          t.notes.splice(0, 1, `The dive of ${day(one.time)}: ${t.notes[0][0].toLowerCase()}${t.notes[0].slice(1)}`);
          t.columns = [];
          t.notes.push('The readings themselves are in the CSV, Excel and TXT downloads.');
        }
      }
      const { toCsv, toXlsx, toTxt, toPdf } = await import('./files.js');
      const bytes = { csv: toCsv, xlsx: toXlsx, txt: toTxt, pdf: toPdf }[type](t);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: TYPES[type] }));
      a.download = `calypso-argo-${name}.${type}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      note.textContent = `Saved ${a.download} (${t.columns.length ? `${t.rows.length.toLocaleString('en-US')} rows` : `${t.drawings.length} graphs`}).${late ? ' Argo didn’t answer the check for newer dives, so one may be missing.' : ''}`;
    } catch {
      note.textContent = 'Couldn’t get that data from Argo. Try again in a moment.';
    }
    controls.forEach((b) => { b.disabled = false; });
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    // A click on the dark area around the pop-up lands on the dialog itself.
    if (e.target === box || b?.className === 'oa-panel-close') box.close();
    else if (b?.dataset.type) save(b.dataset.type);
  });
  box.addEventListener('change', describe);

  return {
    open(list) {
      wmos = list;
      note.textContent = 'Only readings Argo flagged good or probably good.';
      describe();
      box.showModal();
    },
    dispose: () => box.remove(),
  };
}
