// Starts everything on the page (markup is in src/routes/index.tsx).
// Returns a cleanup function that removes listeners and timers.
import { createMap } from './render/map.js';
import { createDepthControl } from './render/controls.js';
import { createInfoPanel } from './render/panel.js';
import { loadArgoFloats, getDatasetMeta, applyLiveFloats } from './data/index.js';
import { wireThresholdNav } from './site/threshold.js';
import { wireFullscreen, onFullscreenChange } from './site/fullscreen.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId, dataVersion } from './state/store.js';
import { wireAskFloat } from './site/askFloat.js';
import { wireDriftReplay } from './site/driftReplay.js';
import { wireListen } from './site/listen.js';
import { wireCycleAnim } from './site/cycleAnim.js';
import { wireSources } from './site/sources.js';
import { wireLiveStatus } from './site/liveStatus.js';
import { wireProfile } from './site/profile.js';
import { wireProvenance } from './site/provenance.js';

export function bootCalypso() {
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
      const dateStr = meta.generatedAt ? ` (generated ${meta.generatedAt})` : '';
      statusEl.textContent = `On this page: ${meta.floatCount} floats from ${meta.source}${dateStr}.`;
    }
  }

  wireThresholdNav();
  wireFullscreen();

  const container = document.getElementById('map');
  const uiLayer = document.getElementById('oa-map-ui');
  const floats = loadArgoFloats();
  // The weekly data file as shipped, so the server bar can go back to it.
  const snapshot = structuredClone(floats);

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

    createMap(container, floats).then(({ dispose }) => {
      if (destroyed) { dispose(); return; }
      currentDispose = dispose;
      loading.remove();
    });
  }

  mountMap();
  renderStats(document.getElementById('oa-stats'), floats);
  // Controls and the float log go in the overlay layer, not the map.
  let depthControl = createDepthControl(uiLayer, floats);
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
  // The server bar under the map. New profiles go onto the same float
  // objects every view holds, then the map, numbers and slider are redrawn.
  disposers.push(wireLiveStatus(document.getElementById('oa-live'), {
    onData(updated, checkedAt) {
      if (destroyed) return;
      applyLiveFloats(floats, snapshot, updated, checkedAt);
      mountMap();
      renderStats(document.getElementById('oa-stats'), floats);
      depthControl?.remove();
      depthControl = createDepthControl(uiLayer, floats);
      dataVersion.value++;
    },
  }));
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
    [String(floats.length), 'Floats on this map', 'floats'],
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
