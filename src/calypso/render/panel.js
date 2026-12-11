import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { theme, tempColor } from '../theme.js';
import { getFieldNote } from '../notes/fieldNoteSource.js';
import { getFleetStatus } from '../notes/fleetHealth.js';
import { getDatasetMeta, snapshotDate } from '../data/index.js';
import { temperatureDepthChart, temperatureSalinityChart } from '../site/profileCharts.js';

// float.time goes into innerHTML below, so escape it to be safe.
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The float log under the map. Reads only the store and the float list.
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
  let selectionToken = 0; // bumped on each selection so a late note is ignored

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
    // The fallback sample is old (some floats from 2013), so skip the
    // "gone quiet" status for it.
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
      <div class="oa-field-note" id="oa-field-note">\u2026</div>
      <div class="oa-note-source" id="oa-note-source"></div>
    `;


    drawInLines(panel);

    getFieldNote(float).then(({ text, source }) => {
      if (myToken !== selectionToken) return; // a different float is selected now
      const noteEl = panel.querySelector('#oa-field-note');
      if (noteEl) typeTimer = typewrite(noteEl, text);
      const sourceEl = panel.querySelector('#oa-note-source');
      if (sourceEl) {
        sourceEl.textContent = source === 'live' ? 'Written by AI' : 'Written by simple rules';
        sourceEl.title = 'Uses only this float\u2019s own numbers.';
      }
    });
  });
}

// Types the note out a few characters at a time. Restarted on every
// selection so fast clicking never leaves timers running.
function typewrite(el, text) {
  let i = 0;
  const id = setInterval(() => {
    i += 2;
    el.textContent = text.slice(0, i);
    if (i >= text.length) clearInterval(id);
  }, 12);
  return id;
}

// The charts are in site/profileCharts.js.

// Chart lines draw in once when a float is picked. Skipped for reduced
// motion or where SVG geometry isn't available.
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
