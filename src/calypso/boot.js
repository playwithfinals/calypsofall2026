// Starts everything on the page (markup is in src/routes/index.tsx).
// Returns a cleanup function that removes listeners and timers.
import { createMap } from './render/map.js';
import { createInfoPanel } from './render/panel.js';
import { loadArgoFloats, getDatasetMeta, useDataFile } from './data/index.js';
import { fetchDataFile } from './data/remote.js';
import { wireThresholdNav } from './site/threshold.js';
import { wireFullscreen, onFullscreenChange } from './site/fullscreen.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId } from './state/store.js';
import { wireAskFloat } from './site/askFloat.js';
import { wireDriftReplay } from './site/driftReplay.js';
import { wireListen } from './site/listen.js';
import { wireCycleAnim } from './site/cycleAnim.js';
import { wireSources } from './site/sources.js';
import { wireFleet } from './site/fleet.js';
import { wireUpdated } from './site/updated.js';
import { wireProfile } from './site/profile.js';
import { wireProvenance } from './site/provenance.js';

export function bootCalypso() {
  // First the newest data file from GitHub (if it answers within 3 s),
  // then everything else.
  let stop = null;
  let cancelled = false;
  fetchDataFile('src/calypso/data/argo_sample.json')
    .then((file) => file && useDataFile(file))
    .finally(() => { if (!cancelled) stop = start(); });
  return () => {
    cancelled = true;
    stop?.();
  };
}

function start() {
  const disposers = [];
  const appended = [];
  const mountInto = (id, el) => {
    const host = document.getElementById(id);
    if (host) { host.appendChild(el); appended.push(el); }
  };

  disposers.push(wireListen());

  // Two Argo Program videos. Nothing loads from YouTube until clicked.
  mountInto('oa-video-mount', createLiteYoutube('WGbanFvBX38', 'Argo Floats: How Do We Measure the Ocean?'));
  mountInto('oa-video-mount', createLiteYoutube('IIUk2_u6icY', 'Purkey Float'));

  // Status line: where this data came from, read from the data file.
  {
    const meta = getDatasetMeta();
    const statusEl = document.getElementById('oa-data-status');
    if (statusEl) {
      statusEl.textContent = `On this page: ${meta.floatCount} featured floats from ${meta.source}.`;
    }
  }

  wireThresholdNav();
  wireFullscreen();

  const container = document.getElementById('map');
  const uiLayer = document.getElementById('oa-map-ui');
  // The featured floats, with full profiles in the data file.
  const featured = loadArgoFloats();
  // Every float the float log can show: the featured ones, plus any
  // float from the fleet that someone clicks (site/fleet.js adds it).
  const floats = [...featured];
  let fleetRows = null;
  let setFleetOnMap = null;

  let currentDispose = null;
  let destroyed = false;

  // Builds the map for the container's current size. Runs on load and
  // whenever the size changes (fullscreen, resize).
  function mountMap() {
    currentDispose?.();
    currentDispose = null;
    container.querySelectorAll('svg, .oa-loading').forEach((el) => el.remove());

    const loading = document.createElement('div');
    loading.className = 'oa-loading';
    loading.textContent = 'Casting nets\u2026';
    container.appendChild(loading);

    createMap(container, featured, { onFleetPick: (wmo) => fleet.pick(wmo) }).then(({ dispose, setFleet }) => {
      if (destroyed) { dispose(); return; }
      currentDispose = dispose;
      setFleetOnMap = setFleet;
      if (fleetRows) setFleet(fleetRows);
      loading.remove();
    });
  }

  // The fleet's dots on the map (site/fleet.js).
  const fleet = wireFleet(document.getElementById('oa-live'), floats, (rows) => {
    fleetRows = rows;
    setFleetOnMap?.(rows);
  }, (iso) => disposers.push(wireUpdated(document.getElementById('oa-updated'), iso)));
  disposers.push(fleet.dispose);

  mountMap();
  renderStats(document.getElementById('oa-stats'), featured);
  // The float log sits under the map, and moves into the map only in
  // fullscreen.
  const inspector = document.getElementById('oa-inspector') || uiLayer;
  disposers.push(createInfoPanel(inspector, floats));
  const placePanel = () => {
    const panel = document.querySelector('.oa-panel');
    if (!panel) return;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    (fs ? uiLayer : inspector).appendChild(panel);
  };
  disposers.push(wireDriftReplay(document.getElementById('oa-inspector'), floats));
  disposers.push(wireAskFloat(document.getElementById('oa-inspector')));
  disposers.push(wireSources(floats, document.getElementById('oa-inspector')));
  disposers.push(wireProvenance(featured, floats));
  disposers.push(wireProfile());

  // The ten-day cycle animation (a general picture, not one float).
  disposers.push(wireCycleAnim(document.getElementById('oa-cycle-anim')));
  const offPanelFs = onFullscreenChange(placePanel);
  disposers.push(offPanelFs);


  // Debounced: resize events fire many times and a rebuild is ~270 elements.
  let remountTimer = null;
  function scheduleRemount() {
    clearTimeout(remountTimer);
    remountTimer = setTimeout(mountMap, 150);
  }
  window.addEventListener('resize', scheduleRemount);
  const offFullscreen = onFullscreenChange(scheduleRemount);

  return () => {
    destroyed = true;
    clearTimeout(remountTimer);
    window.removeEventListener('resize', scheduleRemount);
    offFullscreen();
    currentDispose?.();
    disposers.forEach((d) => d?.());
    selectedFloatId.value = null;
    appended.forEach((el) => el.remove());
    uiLayer?.replaceChildren();
    container?.replaceChildren();
  };
}

// The row of numbers above the map, all computed from the data.
function renderStats(el, floats) {
  if (!el || !floats.length) return;
  const deepest = Math.max(...floats.map((f) => f.maxDepthDbar));
  const temps = floats.map((f) => f.surfaceTempC).filter((t) => Number.isFinite(t));
  const readings = floats.reduce((n, f) => n + f.depthProfile.length, 0);
  const fixes = floats.reduce((n, f) => n + f.trajectory.length, 0);
  const stats = [
    [String(floats.length), 'Featured floats', 'floats'],
    [`${Math.round(deepest).toLocaleString('en-US')}`, 'Deepest reading (dbar)', 'deepest'],
    [`${Math.min(...temps).toFixed(1)} to ${Math.max(...temps).toFixed(1)}`, 'Surface temperature (°C)', 'surface'],
    [readings.toLocaleString('en-US'), 'Readings', 'readings'],
  ];
  if (fixes) stats.push([fixes.toLocaleString('en-US'), 'Surface positions', 'fixes']);
  // Each number is a button: "how do we know?" (see site/provenance.js).
  el.innerHTML = stats
    .map(([n, label, how]) => `<div><dt>${label}</dt><dd><button type="button" class="oa-how" data-how="${how}" aria-haspopup="dialog" aria-expanded="false">${n}</button></dd></div>`)
    .join('');
}
