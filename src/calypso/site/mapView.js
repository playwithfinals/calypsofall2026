// The map with its buttons and the date button (markup: MapParts.tsx), shared
// by the home page (boot.js) and the data page (dataPage.js), and the floats
// on it, kept up to date with Argo.
import { createMap } from '../render/map.js';
import { loadArgoFloats, getDatasetMeta, toFloat, useDataFile } from '../data/index.js';
import { fetchDataFile } from '../data/remote.js';
import { getNewerFloats } from '../ask/newFloats.functions';
import { wireFullscreen } from './fullscreen.js';
import { wireTimeMachine } from './timeMachine.js';
import { wireUpdated } from './updated.js';
import { forgetLife } from './lifeCharts.js';

const CHECK_EVERY = 30 * 60_000; // while the page is open
const JUST_CHECKED = 5 * 60_000; // no need to ask again so soon

// Loads the newest data file from GitHub, or the copy built into the site if
// GitHub is slow or down, then runs `start`. Returns a cleanup function.
export function withData(start) {
  let stop = null;
  let cancelled = false;
  fetchDataFile('src/calypso/data/argo_sample.json')
    .then((file) => useDataFile(file) || getDatasetMeta().floatCount || import('../data/bundled.js').then((m) => m.loadBundled()))
    .finally(() => { if (!cancelled) stop = start(); });
  return () => {
    cancelled = true;
    stop?.();
  };
}

// `onMonth(inPast)` runs when the date changes, `onNewer(updated, at)` after
// Argo was asked for newer dives, and `isBusy(wmo)` says which float to leave
// alone then.
export function startMap({ onMonth, onNewer, isBusy = () => false }) {
  const disposers = [];
  const container = document.getElementById('map');
  const { generatedAt } = getDatasetMeta();
  const floats = loadArgoFloats();

  if (!floats.length) container.innerHTML = '<p class="oa-loading">Couldn’t load the Argo data, so there is nothing to show. Try again in a little while.</p>';

  let currentDispose = null;
  let drawnMap = null;
  let destroyed = false;

  wireFullscreen();

  // The time machine changes what's in `floats`.
  const today = [...floats];
  const machine = wireTimeMachine(document.getElementById('oa-time'), floats, (inPast) => {
    drawnMap?.redraw();
    onMonth(inPast);
  });
  disposers.push(machine.dispose);
  let stopClock = wireUpdated(document.getElementById('oa-updated'), generatedAt);
  disposers.push(() => stopClock());

  // The currents button on the map. The flow is read once, the first time.
  const flowBtn = document.getElementById('oa-currents-btn');
  const flowNote = document.getElementById('oa-currents-note');
  let currentsOn = false;
  let flow = null;
  async function showCurrents() {
    flow ??= await fetch('/data/currents.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (destroyed) return;
    if (!flow) currentsOn = false;
    flowBtn.setAttribute('aria-pressed', String(currentsOn));
    flowNote.hidden = !currentsOn;
    drawnMap?.currents(currentsOn ? flow : null);
  }
  const onFlow = () => { currentsOn = !currentsOn; showCurrents(); };
  flowBtn?.addEventListener('click', onFlow);
  disposers.push(() => flowBtn?.removeEventListener('click', onFlow));

  // Builds the map for the container's current size: once at the start, and
  // whenever the map changes size after that (fullscreen, resize).
  let builtWidth = 0;
  function mountMap() {
    if (!floats.length || !container.clientWidth || container.clientWidth === builtWidth) return;
    builtWidth = container.clientWidth;
    currentDispose?.();
    currentDispose = null;
    container.querySelectorAll('svg, .oa-loading').forEach((el) => el.remove());

    const loading = document.createElement('div');
    loading.className = 'oa-loading';
    loading.textContent = 'Casting nets…';
    container.appendChild(loading);

    createMap(container, floats, machine.pick).then((map) => {
      if (destroyed) { map.dispose(); return; }
      currentDispose = map.dispose;
      drawnMap = map;
      if (currentsOn) showCurrents();
      loading.remove();
    });
  }

  // Asks Argo which of today's floats have surfaced since their dive here, and
  // brings those up to date. Returns when Argo's list was read (ms), or null
  // if Argo doesn't answer; then the dives here stay.
  let last = { asked: 0, at: null };
  const oldNote = document.getElementById('oa-old-note');
  async function newest(round = 1) {
    if (Date.now() - last.asked < JUST_CHECKED) return last.at;
    const found = await getNewerFloats({ data: today.map((f) => [f.wmo, f.time]) }).catch(() => null);
    if (destroyed) return null;
    const days = Math.floor((Date.now() - Date.parse(generatedAt)) / 86_400_000);
    oldNote.textContent = !found && !last.at && days > 3 ? `Argo isn’t answering right now, so these are the dives from ${days} days ago.` : '';
    if (!found) return null;
    const updated = [];
    for (const row of found.rows) {
      const f = today.find((x) => x.wmo === row.wmo);
      if (isBusy(row.wmo)) continue;
      const next = toFloat(row);
      if (next.time <= f.time) continue; // another check was quicker
      updated.push(Object.assign(f, next, { trajectory: [...f.trajectory, ...next.trajectory].slice(-15), live: true }));
      forgetLife(row.wmo);
    }
    if (updated.length && !floats[0].past) drawnMap?.refresh(updated);
    onNewer(updated, found.at);
    // One answer brings up to 40 floats. If the daily job has been down for
    // a while there are more.
    if (updated.length >= 30 && round < 3) return newest(round + 1);
    last = { asked: Date.now(), at: found.at };
    stopClock();
    stopClock = wireUpdated(document.getElementById('oa-updated'), found.at, 'Checked with Argo');
    return found.at;
  }
  if (floats.length) {
    newest();
    const timer = setInterval(() => { if (!document.hidden) newest(); }, CHECK_EVERY);
    disposers.push(() => clearInterval(timer));
  }

  // Debounced, because a resize fires many times.
  let remountTimer = null;
  const sizes = new ResizeObserver(() => {
    clearTimeout(remountTimer);
    remountTimer = setTimeout(mountMap, builtWidth ? 150 : 0);
  });
  sizes.observe(container);

  return {
    floats,
    today,
    machine,
    newest,
    hover: (wmo) => drawnMap?.hover(wmo),
    dispose: () => {
      destroyed = true;
      clearTimeout(remountTimer);
      sizes.disconnect();
      currentDispose?.();
      disposers.forEach((d) => d?.());
      container?.replaceChildren();
    },
  };
}
