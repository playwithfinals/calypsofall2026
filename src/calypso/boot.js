// Wires up the whole calypso experience on the already-rendered page
// markup (see src/routes/index.tsx). Ported from the original
// src/main.js; the only difference is that everything runs inside
// bootCalypso() and a cleanup function is returned, so the page can
// unmount cleanly instead of leaking listeners and timers.
import { createMap } from './render/map.js';
import { createDepthControl } from './render/controls.js';
import { createInfoPanel } from './render/panel.js';
import { loadArgoFloats, getDatasetMeta } from './data/index.js';
import { wireThresholdNav } from './site/threshold.js';
import { wireFullscreen, onFullscreenChange } from './site/fullscreen.js';
import { createGuidedTour } from './site/tour.js';
import { wireSessionObserver } from './notes/sessionObserver.js';
import { wireInsight } from './site/insight.js';
import { createDiveBadge } from './site/diveBadge.js';
import { wireSoundToggle } from './site/sound.js';
import { createPipelineDiagram } from './site/pipelineDiagram.js';
import { wireScrollReveal } from './site/scrollReveal.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId } from './state/store.js';

export function bootCalypso() {
  const disposers = [];
  const appended = [];
  const mountInto = (id, el) => {
    const host = document.getElementById(id);
    if (host) { host.appendChild(el); appended.push(el); }
  };

  mountInto('oa-dive-badge-mount', createDiveBadge());
  mountInto('oa-pipeline-diagram-mount', createPipelineDiagram());
  wireScrollReveal();

  // Two real videos from the Argo Program itself, click to load so
  // nothing from YouTube loads until the visitor actually wants it.
  mountInto('oa-video-mount', createLiteYoutube('WGbanFvBX38', 'Argo Floats: How Do We Measure the Ocean?'));
  mountInto('oa-video-mount', createLiteYoutube('IIUk2_u6icY', 'Purkey Float'));

  // An honest, one-line status of where THIS session's data actually
  // came from — real metadata the pipeline writes itself, never guessed.
  {
    const meta = getDatasetMeta();
    const statusEl = document.getElementById('oa-data-status');
    if (statusEl) {
      const dateStr = meta.generatedAt ? ` (generated ${meta.generatedAt})` : '';
      statusEl.textContent = `This session: ${meta.floatCount} floats from ${meta.source}${dateStr}.`;
    }
  }

  wireThresholdNav();
  wireFullscreen();
  wireSoundToggle();

  const container = document.getElementById('map');
  const uiLayer = document.getElementById('oa-map-ui');
  const floats = loadArgoFloats();

  let currentDispose = null;
  let destroyed = false;

  // (Re)builds the map to match the container's current size. Needed
  // on first load, and again whenever the container's actual pixel
  // size changes (fullscreen, window resize), since the SVG's viewBox
  // is computed once from the container's width at build time.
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
  // Controls, panel, tour, and insight are UI chrome, not map content —
  // they live in the separate, non-clipped overlay layer.
  createDepthControl(uiLayer, floats);
  disposers.push(createInfoPanel(uiLayer, floats));
  disposers.push(wireSessionObserver(floats));
  disposers.push(wireInsight(uiLayer));

  const tour = createGuidedTour(document.querySelector('.oa-map-window'), uiLayer);
  document.getElementById('oa-tour-launch')?.addEventListener('click', () => tour.start());

  // The orientation section's tour button needs to scroll to the map
  // first — same tour, same instance, different entry point.
  document.getElementById('oa-tour-launch-orientation')?.addEventListener('click', () => {
    document.getElementById('oa-atlas')?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => tour.start(), 500);
  });

  // Debounced — resize/fullscreen-change fire many times in quick
  // succession, and remounting rebuilds ~270 SVG elements.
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
    tour.stop();
    currentDispose?.();
    disposers.forEach((d) => d?.());
    selectedFloatId.value = null;
    appended.forEach((el) => el.remove());
    uiLayer?.replaceChildren();
    container?.replaceChildren();
  };
}
