import { effect } from '@preact/signals-core';
import { selectedFloatId, dataVersion } from '../state/store.js';
import { getDatasetMeta, loadArgoFloats } from '../data/index.js';
import { openRideDown } from './rideDown.js';
import { openFullChart } from './fullChart.js';

// Where the data comes from:
// 1. "All sources" on the data line lists every server the script can
//    use and marks the one this data came from.
// 2. A line under the selected float names its server and data centre
//    and links to its raw readings.

export const SERVERS = [
  { source: 'live ERDDAP', name: 'Ifremer ERDDAP', what: 'Live query server, tried first', url: 'https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.html' },
  { source: 'live GDAC (S3)', name: 'Argo GDAC mirror on Amazon S3', what: 'Public copy of every float file', url: 'https://argo-gdac-sandbox.s3.amazonaws.com/pub/index.html' },
  { source: 'live GDAC (https direct)', name: 'Ifremer GDAC file server', what: 'The Global Data Assembly Centre itself', url: 'https://data-argo.ifremer.fr/' },
  { source: 'bundled reference sample', name: 'argopy reference sample', what: 'A fixed, verified set of older floats, last resort', url: 'https://github.com/euroargodev/argopy-data' },
];

// The eleven national Data Assembly Centres that process Argo data.
const DACS = {
  aoml: 'AOML, NOAA (USA)',
  bodc: 'BODC (UK)',
  coriolis: 'Coriolis, Ifremer (France)',
  csio: 'CSIO (China)',
  csiro: 'CSIRO (Australia)',
  incois: 'INCOIS (India)',
  jma: 'JMA (Japan)',
  kma: 'KMA (Korea)',
  kordi: 'KIOST (Korea)',
  meds: 'MEDS (Canada)',
  nmdis: 'NMDIS (China)',
};

// One float's latest-profile rows on Ifremer ERDDAP, for that UTC day.
export function rawReadingsUrl(f) {
  const day = f.time.slice(0, 10);
  const next = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  return `https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.htmlTable?platform_number,cycle_number,time,latitude,longitude,pres,temp,psal&platform_number=%22${f.wmo}%22&time%3E=${day}T00:00:00Z&time%3C${next}T00:00:00Z`;
}

const ext = (href, text) => {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = `${text} ↗`;
  return a;
};

// The list of servers, shown in the page flow under the data line.
function serverList(meta) {
  const box = document.createElement('div');
  box.className = 'oa-src-list';
  box.id = 'oa-src-list';
  box.hidden = true;
  const ol = document.createElement('ol');
  for (const s of SERVERS) {
    const li = document.createElement('li');
    if (s.source === meta.source) li.className = 'is-used';
    const what = document.createElement('span');
    what.textContent = s.source === meta.source ? `${s.what}. The data on this page came from here.` : `${s.what}.`;
    li.append(ext(s.url, s.name), what);
    ol.appendChild(li);
  }
  const foot = document.createElement('p');
  foot.className = 'oa-src-list-foot';
  foot.append('The script tries them in this order and writes down which one answered. The floats themselves belong to the ', ext('https://argo.ucsd.edu', 'Argo Program'), '.');
  box.append(ol, foot);
  // Short check code from the data's SHA-256 (full hash on hover).
  if (meta.sha256) {
    const fp = document.createElement('p');
    fp.className = 'oa-src-list-foot';
    const code = document.createElement('code');
    code.textContent = meta.sha256.slice(0, 8);
    code.title = `Full SHA-256: ${meta.sha256}`;
    fp.append('Data check code: ', code, '. If even one reading changed, this code would change. Anyone can recheck it with pipeline/fingerprint.py.');
    box.append(fp);
  }
  return box;
}

export function wireSources(floats, inspector) {
  const disposers = [];
  const meta = getDatasetMeta();
  const used = SERVERS.find((s) => s.source === meta.source);
  // Snapshot profile times, for the full chart's caption.
  const snapTimes = new Map(loadArgoFloats().map((f) => [f.wmo, f.time]));

  // 1. "All sources" at the end of the data line: opens the server list
  //    right underneath, and closes it again. Nothing floats over the page.
  const status = document.getElementById('oa-data-status');
  if (status) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'oa-src-toggle';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'oa-src-list');
    btn.innerHTML = 'All sources <span aria-hidden="true">▾</span>';
    const list = serverList(meta);
    status.append(' ', btn);
    status.after(list);
    btn.addEventListener('click', () => {
      const open = list.hidden;
      list.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    disposers.push(() => { btn.remove(); list.remove(); });
  }

  // 2. The line under the selected float.
  const panel = inspector?.querySelector('.oa-panel');
  if (panel) {
    const row = document.createElement('div');
    row.className = 'oa-src-row';
    row.hidden = true;
    panel.after(row);
    disposers.push(() => row.remove());

    disposers.push(effect(() => {
      dataVersion.value; // redraw after the map's Update button
      const f = floats.find((x) => x.wmo === selectedFloatId.value);
      row.replaceChildren();
      row.hidden = !f;
      if (!f) return;

      const ride = document.createElement('button');
      ride.type = 'button';
      ride.className = 'oa-pill oa-src-ride';
      ride.textContent = 'Ride it down ↓';
      ride.addEventListener('click', () => openRideDown(f));

      const chart = document.createElement('button');
      chart.type = 'button';
      chart.className = 'oa-pill oa-src-ride';
      chart.textContent = 'Full chart';
      chart.addEventListener('click', () => openFullChart(f, snapTimes.get(f.wmo)));

      const line = document.createElement('p');
      line.className = 'oa-src-line';
      line.append(f.liveServer ? `Source: ${f.liveServer}, live` : `Source: ${used ? used.name : meta.source}`);
      if (f.dac) line.append(`, processed by ${DACS[f.dac] || f.dac.toUpperCase()}`);
      line.append('. ');
      const links = [];
      if (meta.source === 'live ERDDAP') {
        links.push(ext(rawReadingsUrl(f), 'Raw measurements'));
      }
      if (f.dac) links.push(ext(`https://data-argo.ifremer.fr/dac/${f.dac}/${f.wmo}/`, 'Data files'));
      links.push(ext(`https://fleetmonitoring.euro-argo.eu/float/${f.wmo}`, 'Fleet page'));
      links.forEach((a, i) => { if (i) line.append(' · '); line.append(a); });
      row.append(ride, chart, line);
    }));
  }

  return () => disposers.forEach((d) => d());
}
