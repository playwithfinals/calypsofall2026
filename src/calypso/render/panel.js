import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { theme, tempColor } from '../theme.js';
import { getFieldNote } from '../notes/fieldNoteSource.js';
import { getFleetStatus } from '../notes/fleetHealth.js';
import { getDatasetMeta, snapshotDate } from '../data/index.js';
import { temperatureDepthChart, temperatureSalinityChart } from '../site/profileCharts.js';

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
  // The × in the header closes the log (deselects the float).
  panel.addEventListener('click', (e) => {
    if (e.target.closest('.oa-panel-close')) selectedFloatId.value = null;
  });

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
    const snap = snapshotDate();
    const { daysSince, status } = getFleetStatus(float, snap);
    // One format for each number everywhere on the page: 6.2°C, 1,176 dbar, Nov 12, 2026.
    const depth = Math.round(float.maxDepthDbar).toLocaleString('en-US');
    const day = new Date(float.time.slice(0, 10) + 'T00:00:00Z');
    const dayText = Number.isNaN(day.getTime())
      ? escapeHtml(float.time.slice(0, 10))
      : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const daysText = `${daysSince} ${daysSince === 1 ? 'day' : 'days'}`;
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
      ? `<div class="oa-panel-row" style="color: ${statusColor}"><button type="button" class="oa-how" data-how="age" aria-haspopup="dialog" aria-expanded="false">${daysText} before the data was collected</button> · ${status}</div>`
      : `<div class="oa-panel-row" style="opacity: 0.6">Historical reference profile</div>`;
    panel.innerHTML = `
      <div class="oa-panel-title">Float ${float.wmo}<button type="button" class="oa-panel-close" aria-label="Close the float log" title="Close">×</button></div>
      <div class="oa-panel-row">Surface temperature: <button type="button" class="oa-how" data-how="temp" aria-haspopup="dialog" aria-expanded="false">${Number(float.surfaceTempC).toFixed(1)}\u00b0C</button></div>
      <div class="oa-panel-row">Deepest reading: <button type="button" class="oa-how" data-how="depth" aria-haspopup="dialog" aria-expanded="false">${depth} dbar</button> <span class="oa-panel-aside">(about ${depth} m)</span></div>
      <div class="oa-panel-row">Measured on: <button type="button" class="oa-how" data-how="time" aria-haspopup="dialog" aria-expanded="false">${dayText}</button></div>
      ${statusLine}
      <div class="oa-panel-chart-label">Temperature by depth</div>
      ${temperatureDepthChart(float.depthProfile, tempColor(float.surfaceTempC))}
      <div class="oa-panel-chart-label">Temperature vs salinity <span class="oa-panel-chart-note">psu: about grams of salt per kg of water</span></div>
      ${temperatureSalinityChart(float.depthProfile)}
      <div class="oa-panel-chart-label">Notes from the deep</div>
      <div class="oa-field-note" id="oa-field-note">\u2026</div>
      <div class="oa-note-source" id="oa-note-source"></div>
    `;


    drawInLines(panel);

    getFieldNote(float).then(({ text, source }) => {
      if (myToken !== selectionToken) return; // selection (or mode) moved on while this was in flight — drop it
      const noteEl = panel.querySelector('#oa-field-note');
      if (noteEl) typeTimer = typewrite(noteEl, text);
      const sourceEl = panel.querySelector('#oa-note-source');
      if (sourceEl) {
        sourceEl.textContent = source === 'live'
          ? 'Written by AI from this float\u2019s own numbers'
          : 'Written by simple rules from this float\u2019s own numbers';
        sourceEl.title = source === 'live'
          ? 'Lovable AI wrote this from this float\u2019s real readings, nothing else.'
          : 'A small built-in rule set wrote this from this float\u2019s real readings, with no AI call.';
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

// The two charts themselves live in site/profileCharts.js (plain ink plots).

// The chart lines draw themselves in once, when a float is picked, along
// their real measured length. Skipped for reduced motion, and quietly
// skipped where SVG geometry isn't available.
function drawInLines(panel) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  for (const line of panel.querySelectorAll('.oa-chart polyline')) {
    try {
      const length = line.getTotalLength();
      line.style.strokeDasharray = String(length);
      line.style.strokeDashoffset = String(length);
      line.getBoundingClientRect();
      line.style.transition = 'stroke-dashoffset 700ms ease';
      requestAnimationFrame(() => { line.style.strokeDashoffset = '0'; });
    } catch {
      // leave the line drawn as is
    }
  }
}
