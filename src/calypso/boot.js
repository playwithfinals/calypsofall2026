// Starts everything on the home page (markup is in src/routes/index.tsx).
// Returns a cleanup function that removes listeners and timers.
import { createInfoPanel } from './render/panel.js';
import { startMap, withData } from './site/mapView.js';
import { wireThresholdNav } from './site/threshold.js';
import { onFullscreenChange } from './site/fullscreen.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId } from './state/store.js';
import { wireLifeCharts } from './site/lifeCharts.js';
import { wireAskFloat } from './site/askFloat.js';
import { wireDriftReplay } from './site/driftReplay.js';
import { wireListen } from './site/listen.js';
import { wireCycleAnim } from './site/cycleAnim.js';
import { wireSources } from './site/sources.js';
import { wireProfile } from './site/profile.js';
import { wireProvenance } from './site/provenance.js';

export const bootCalypso = () => withData(start);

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

  wireThresholdNav();

  // The numbers under the map are about today's floats, so they step aside
  // for a past month. The float someone is reading is left alone when a newer
  // dive comes in.
  const stats = document.getElementById('oa-stats');
  const view = startMap({
    onMonth: (inPast) => { stats.hidden = inPast; },
    onNewer: (updated) => { if (updated.length) renderStats(stats, view.today); },
    isBusy: (wmo) => wmo === selectedFloatId.value,
  });
  const { floats } = view;
  renderStats(stats, floats);

  // The float log sits under the map, and moves into the map only in
  // fullscreen.
  const uiLayer = document.getElementById('oa-map-ui');
  const inspector = document.getElementById('oa-inspector') || uiLayer;
  disposers.push(createInfoPanel(inspector, floats));
  const placePanel = () => {
    const panel = document.querySelector('.oa-panel');
    if (!panel) return;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    (fs ? uiLayer : inspector).appendChild(panel);
  };
  disposers.push(wireDriftReplay(document.getElementById('oa-inspector'), floats));
  disposers.push(wireLifeCharts(document.getElementById('oa-inspector'), floats));
  disposers.push(wireAskFloat(document.getElementById('oa-inspector'), floats));
  disposers.push(wireSources(floats, document.getElementById('oa-inspector')));
  disposers.push(wireProvenance(floats));
  disposers.push(wireProfile());

  // The ten-day cycle animation (its curves are one float's real readings).
  disposers.push(wireCycleAnim(document.getElementById('oa-cycle-anim'), floats[0]));
  disposers.push(onFullscreenChange(placePanel));

  return () => {
    view.dispose();
    disposers.forEach((d) => d?.());
    selectedFloatId.value = null;
    appended.forEach((el) => el.remove());
    uiLayer?.replaceChildren();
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
