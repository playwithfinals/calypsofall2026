// Starts everything on the page (markup is in src/routes/_site.tsx).
// Returns a cleanup function that removes listeners and timers.
import { createMap } from './render/map.js';
import { createInfoPanel } from './render/panel.js';
import { loadArgoFloats, getDatasetMeta, useDataFile } from './data/index.js';
import { fetchDataFile } from './data/remote.js';
import { wireFullscreen, onFullscreenChange } from './site/fullscreen.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId } from './state/store.js';
import { wireAskFloat } from './site/askFloat.js';
import { wireDriftReplay } from './site/driftReplay.js';
import { wireListen } from './site/listen.js';
import { wireCycleAnim } from './site/cycleAnim.js';
import { wireSources } from './site/sources.js';
import { wireMapReadout } from './site/mapReadout.js';
import { wireUpdated } from './site/updated.js';
import { wireProfile } from './site/profile.js';
import { wireProvenance } from './site/provenance.js';

export function bootCalypso() {
  // First the newest data file from GitHub, or the copy built into the
  // site if GitHub is slow or down; then everything else.
  let stop = null;
  let cancelled = false;
  fetchDataFile('src/calypso/data/argo_sample.json')
    .then((file) => useDataFile(file) || import('./data/bundled.js').then((m) => m.loadBundled()))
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
      statusEl.textContent = `On the map: ${meta.floatCount} floats, collected ${String(meta.generatedAt).slice(0, 16).replace('T', ' ')} UTC.`;
    }
  }

  wireFullscreen();

  const container = document.getElementById('map');
  const uiLayer = document.getElementById('oa-map-ui');
  const floats = loadArgoFloats();

  let currentDispose = null;
  let destroyed = false;

  // Builds the map for the container's current size. Runs the first time
  // the map page is open, and whenever the map changes size after that
  // (fullscreen, resize). Going to another page and back keeps the map.
  let builtWidth = 0;
  function mountMap() {
    if (!container.clientWidth || container.clientWidth === builtWidth) return;
    builtWidth = container.clientWidth;
    currentDispose?.();
    currentDispose = null;
    container.querySelectorAll('svg, .oa-loading').forEach((el) => el.remove());

    const loading = document.createElement('div');
    loading.className = 'oa-loading';
    loading.textContent = 'Casting nets\u2026';
    container.appendChild(loading);

    createMap(container, floats).then(({ dispose }) => {
      if (destroyed) { dispose(); return; }
      currentDispose = dispose;
      loading.remove();
    });
  }

  disposers.push(wireUpdated(document.getElementById('oa-updated'), getDatasetMeta().generatedAt));
  disposers.push(wireMapReadout(floats));
  renderStats(document.getElementById('oa-stats'), floats);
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
  disposers.push(wireProvenance(floats));
  disposers.push(wireProfile());

  // The ten-day cycle animation (a general picture, not one float).
  disposers.push(wireCycleAnim(document.getElementById('oa-cycle-anim')));
  const offPanelFs = onFullscreenChange(placePanel);
  disposers.push(offPanelFs);

  // Debounced, because a resize fires many times.
  let remountTimer = null;
  const sizes = new ResizeObserver(() => {
    clearTimeout(remountTimer);
    remountTimer = setTimeout(mountMap, builtWidth ? 150 : 0);
  });
  sizes.observe(container);

  return () => {
    destroyed = true;
    clearTimeout(remountTimer);
    sizes.disconnect();
    currentDispose?.();
    disposers.forEach((d) => d?.());
    selectedFloatId.value = null;
    appended.forEach((el) => el.remove());
    uiLayer?.replaceChildren();
    container?.replaceChildren();
  };
}

// The row of numbers under the map, all computed from the data.
function renderStats(el, floats) {
  if (!el || !floats.length) return;
  const deepest = Math.max(...floats.map((f) => f.maxDepthDbar));
  const temps = floats.map((f) => f.surfaceTempC).filter((t) => Number.isFinite(t));
  const readings = floats.reduce((n, f) => n + f.depthProfile.length, 0);
  const fixes = floats.reduce((n, f) => n + f.trajectory.length, 0);
  const stats = [
    [String(floats.length), 'Floats', 'floats'],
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
