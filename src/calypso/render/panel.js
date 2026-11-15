import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { theme } from '../theme.js';
import { getFieldNote } from '../notes/fieldNoteSource.js';
import { getFleetStatus } from '../notes/fleetHealth.js';
import { getDatasetMeta } from '../data/index.js';

// Defense in depth: float.time is the one string field from the data
// pipeline that lands in innerHTML below unescaped. In practice it's
// always a real Argo timestamp, never attacker-controllable — but
// escaping it costs nothing and means this template can never become
// an injection point even if that assumption is ever wrong.
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// A second view of the same data the map already has — proves the
// "one signal, every view updates" claim rather than just asserting
// it. Reads only from the signal + the float list; never touches the
// map's DOM or internals.
export function createInfoPanel(container, floats) {
  const panel = document.createElement('div');
  panel.className = 'oa-panel';
  panel.hidden = true;
  container.appendChild(panel);

  let typeTimer = null;
  let selectionToken = 0; // bumped every selection change, guards against a slow/live-API response landing after the user has already moved on

  return effect(() => {
    const float = floats.find((f) => f.wmo === selectedFloatId.value);
    clearInterval(typeTimer);
    selectionToken++;
    const myToken = selectionToken;

    if (!float) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const { daysSince, status } = getFleetStatus(float);
    const isLiveDataset = getDatasetMeta().source.startsWith('live');
    const statusColor = status === 'reporting on schedule' ? theme.cold
      : status === 'overdue' ? theme.accent
      : theme.warm;
    // The bundled reference sample is real but historical (some
    // floats date to 2013) -- "gone quiet" would be technically true
    // for every one of them but reads as broken, not as "this is old
    // demo data." Live-tracking language only makes sense for a
    // dataset that's actually live.
    const statusLine = isLiveDataset
      ? `<div class="oa-panel-row" style="color: ${statusColor}">${daysSince}d ago \u2014 ${status}</div>`
      : `<div class="oa-panel-row" style="opacity: 0.6">historical reference profile</div>`;
    panel.innerHTML = `
      <div class="oa-panel-title">Float ${float.wmo}</div>
      <div class="oa-panel-row">Surface temp: ${float.surfaceTempC}\u00b0C</div>
      <div class="oa-panel-row">Max depth: ${float.maxDepthDbar} dbar</div>
      <div class="oa-panel-row">Recorded: ${escapeHtml(float.time.slice(0, 10))}</div>
      ${statusLine}
      <div class="oa-panel-chart-label">Temp by depth</div>
      ${depthChart(float.depthProfile)}
      <div class="oa-panel-chart-label">T-S diagram (water mass fingerprint)</div>
      ${tsChart(float.depthProfile)}
      <div class="oa-field-note" id="oa-field-note">\u2026</div>
      <div class="oa-note-source" id="oa-note-source"></div>
    `;

    animateChartLines(panel);

    getFieldNote(float).then(({ text, source }) => {
      if (myToken !== selectionToken) return; // selection (or mode) moved on while this was in flight — drop it
      const noteEl = panel.querySelector('#oa-field-note');
      if (noteEl) typeTimer = typewrite(noteEl, text);
      const sourceEl = panel.querySelector('#oa-note-source');
      if (sourceEl) {
        sourceEl.textContent = source === 'live' ? 'generated live' : 'written offline';
        sourceEl.title = source === 'live'
          ? 'This note was written by a real model call, from this float\u2019s real numbers.'
          : 'This note was written by a small local rule set, from this float\u2019s real numbers \u2014 no live model call.';
      }
    });
  });
}

// Types the field note in a few characters at a time — the one
// motion tying this panel back to the hand-drawn ring on the map.
// Cleared and restarted on every selection change so a fast click
// through several floats never leaves stale timers running.
function typewrite(el, text) {
  let i = 0;
  const id = setInterval(() => {
    i += 2;
    el.textContent = text.slice(0, i);
    if (i >= text.length) clearInterval(id);
  }, 12);
  return id;
}

// Real profile data, not decoration — this is the same depthProfile
// array build_dataset.py exported, just never had anywhere to show up
// before. One polyline, no axis chrome: depth increases downward,
// exactly how the ocean itself reads.
function depthChart(profile) {
  if (!profile.length) return '';

  const w = 150;
  const h = 90;
  const pad = 8;
  const temps = profile.map((p) => p.temperatureC);
  const tMin = Math.min(...temps);
  const tMax = Math.max(...temps);
  const dMax = Math.max(...profile.map((p) => p.pressureDbar));

  const x = (t) => pad + ((t - tMin) / (tMax - tMin || 1)) * (w - 2 * pad);
  const y = (d) => pad + (d / (dMax || 1)) * (h - 2 * pad);

  const points = profile.map((p) => `${x(p.temperatureC).toFixed(1)},${y(p.pressureDbar).toFixed(1)}`).join(' ');

  return `
    <svg class="oa-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
      <polyline points="${points}" fill="none" stroke="${theme.ink}" stroke-width="1.5" stroke-linejoin="round" />
    </svg>
  `;
}

// A real temperature-salinity (T-S) diagram, the actual tool
// oceanographers use to identify water masses -- not decoration.
// Real convention: salinity on the x-axis, temperature on the y-axis
// (see e.g. the Wikipedia entry on temperature-salinity diagrams).
// Because temperature and salinity are conservative properties (they
// only change via mixing or contact with the atmosphere, not
// biology), the shape this curve traces is a genuine fingerprint of
// which water masses this float's profile passed through. The two
// endpoints are marked -- warm for the shallow end, cold for the
// deep end -- so the direction the curve travels is legible without
// needing an arrow or a legend.
function tsChart(profile) {
  if (!profile.length) return '';

  const w = 150;
  const h = 90;
  const pad = 8;
  const sals = profile.map((p) => p.salinityPsu);
  const temps = profile.map((p) => p.temperatureC);
  const sMin = Math.min(...sals);
  const sMax = Math.max(...sals);
  const tMin = Math.min(...temps);
  const tMax = Math.max(...temps);

  const x = (s) => pad + ((s - sMin) / (sMax - sMin || 1)) * (w - 2 * pad);
  // Temperature increases upward, the real convention -- SVG y grows
  // downward, so this is inverted relative to the depth chart above.
  const y = (t) => pad + (1 - (t - tMin) / (tMax - tMin || 1)) * (h - 2 * pad);

  const points = profile.map((p) => `${x(p.salinityPsu).toFixed(1)},${y(p.temperatureC).toFixed(1)}`).join(' ');

  const shallow = profile[0];
  const deep = profile[profile.length - 1];

  return `
    <svg class="oa-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
      <polyline points="${points}" fill="none" stroke="${theme.ink}" stroke-width="1.2" stroke-linejoin="round" opacity="0.7" />
      <circle cx="${x(shallow.salinityPsu).toFixed(1)}" cy="${y(shallow.temperatureC).toFixed(1)}" r="2.5" fill="${theme.warm}" />
      <circle cx="${x(deep.salinityPsu).toFixed(1)}" cy="${y(deep.temperatureC).toFixed(1)}" r="2.5" fill="${theme.cold}" />
    </svg>
  `;
}

// Makes each chart's line genuinely draw itself in, using the
// polyline's real measured length (getTotalLength() — an actual SVG
// geometry API, not a fixed guessed value) so the animation always
// matches the real line exactly, whatever shape that float's real
// data happens to produce. Wrapped defensively: some environments
// (older browsers, some headless test runners) don't implement SVG
// geometry queries at all — in that case this quietly leaves the
// line fully drawn and static instead of throwing.
function animateChartLines(panel) {
  const polylines = panel.querySelectorAll('.oa-chart polyline');
  for (const poly of polylines) {
    try {
      const length = poly.getTotalLength();
      poly.style.strokeDasharray = String(length);
      poly.style.strokeDashoffset = String(length);
      poly.getBoundingClientRect(); // force a reflow so the next style change actually transitions, not jumps
      poly.style.transition = 'stroke-dashoffset 700ms ease';
      requestAnimationFrame(() => {
        poly.style.strokeDashoffset = '0';
      });
    } catch {
      // SVG geometry queries unsupported here — leave the line as-is
    }
  }
}
