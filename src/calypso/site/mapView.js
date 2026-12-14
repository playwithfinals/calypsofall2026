// The map with its buttons (markup: MapParts.tsx), shared
// by the home page (boot.js) and the data page (dataPage.js), and the floats
// on it, kept up to date with Argo.
import { createMap } from '../render/map.js';
import { loadArgoFloats, getDatasetMeta, toFloat, useDataFile } from '../data/index.js';
import { fetchDataFile } from '../data/remote.js';
import { getNewerFloats } from '../ask/newFloats.functions';
import { wireFullscreen } from './fullscreen.js';
import { selectedFloatId } from '../state/store.js';
import { wireUpdated } from './updated.js';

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

// `onNewer(updated)` runs after Argo was asked for newer dives.
export function startMap(onNewer) {
  const disposers = [];
  const container = document.getElementById('map');
  const { generatedAt } = getDatasetMeta();
  const floats = loadArgoFloats();

  if (!floats.length) container.innerHTML = '<p class="oa-loading">Couldn’t load the Argo data, so there is nothing to show. Try again in a little while.</p>';

  let currentDispose = null;
  let drawnMap = null;
  let destroyed = false;
  let build = 0;

  disposers.push(wireFullscreen());

  const pick = (wmo) => { selectedFloatId.value = wmo; };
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
    if (destroyed || !floats.length || !container.clientWidth || container.clientWidth === builtWidth) return;
    const mine = ++build;
    builtWidth = container.clientWidth;
    currentDispose?.();
    currentDispose = null;
    drawnMap = null;
    container.querySelectorAll('svg, .oa-loading').forEach((el) => el.remove());

    const loading = document.createElement('div');
    loading.className = 'oa-loading';
    loading.textContent = 'Casting nets…';
    container.appendChild(loading);

    createMap(container, floats, pick).then((map) => {
      if (destroyed || mine !== build) { map.dispose(); return; }
      currentDispose = map.dispose;
      drawnMap = map;
      if (currentsOn) showCurrents();
      loading.remove();
    }).catch(() => {
      if (destroyed || mine !== build) return;
      builtWidth = 0;
      loading.textContent = 'Couldn’t load the map. ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Try again';
      retry.addEventListener('click', mountMap, { once: true });
      loading.appendChild(retry);
    });
  }

  // Asks Argo which of the floats have surfaced since their dive here, and
  // brings those up to date. Returns when Argo's list was read (ms), or null
  // if Argo doesn't answer; then the dives here stay.
  let last = { asked: 0, at: null };
  const oldNote = document.getElementById('oa-old-note');
  async function newest(round = 1) {
    if (Date.now() - last.asked < JUST_CHECKED) return last.at;
    const found = await getNewerFloats({ data: floats.map((f) => [f.wmo, f.time]) }).catch(() => null);
    if (destroyed) return null;
    const days = Math.floor((Date.now() - Date.parse(generatedAt)) / 86_400_000);
    oldNote.textContent = !found && !last.at && days > 3 ? `Argo isn’t answering right now, so these are the dives from ${days} days ago.` : '';
    if (!found) return null;
    const updated = [];
    for (const row of found.rows) {
      const f = floats.find((x) => x.wmo === row.wmo);
      const next = toFloat(row);
      if (next.time <= f.time) continue; // another check was quicker
      updated.push(Object.assign(f, next, { launched: f.launched, trajectory: [...f.trajectory, ...next.trajectory].slice(-15), live: true }));
    }
    if (updated.length) {
      drawnMap?.refresh(updated);
      onNewer(updated);
    }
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
    pick,
    hover: (wmo) => drawnMap?.hover(wmo),
    dispose: () => {
      destroyed = true;
      build++;
      clearTimeout(remountTimer);
      sizes.disconnect();
      currentDispose?.();
      disposers.forEach((d) => d?.());
      container?.replaceChildren();
    },
  };
}
