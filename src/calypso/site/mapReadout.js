import { effect } from '@preact/signals-core';
import { selectedFloatId, hoveredFloatId, mapDepth } from '../state/store.js';
import { valueAt } from './profileFeatures.js';

// The depth slider under the map, and the small card that names the float
// you're pointing at. Between two readings the temperature is a straight
// line from one to the other, like in "Ride it down".

const deg = (t) => `${t.toFixed(1).replace('-', '−')}°C`;
const metres = (p) => (p === 0 ? 'the surface' : `${p.toLocaleString('en-US')} m`);
const fmtDay = (t) => new Date(t.slice(0, 10) + 'T00:00:00Z')
  .toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function wireMapReadout(floats) {
  const range = document.getElementById('oa-depth');
  const out = document.getElementById('oa-depth-out');
  const card = document.getElementById('oa-map-card');
  if (!range || !out || !card) return () => {};

  const onInput = () => { mapDepth.value = Number(range.value); };
  const onReset = () => { mapDepth.value = 0; };
  range.addEventListener('input', onInput);
  window.addEventListener('calypso:map-reset', onReset);

  const stopDepth = effect(() => {
    const depth = mapDepth.value;
    const temps = floats.map((f) => valueAt(f.depthProfile, 'temperatureC', depth));
    range.value = String(depth);
    range.setAttribute('aria-valuetext', metres(depth));
    out.innerHTML = `<b>${depth === 0 ? 'Surface' : metres(depth)}</b> <span>${deg(Math.min(...temps)).slice(0, -2)} to ${deg(Math.max(...temps))}</span>`;
  });

  const stopCard = effect(() => {
    const selected = selectedFloatId.value;
    const f = floats.find((x) => x.wmo === (hoveredFloatId.value ?? selected));
    if (!f) {
      card.textContent = window.innerWidth <= 720
        ? 'Tap a float, or pinch to zoom in and see every number.'
        : 'Pick any float to open its readings.';
      return;
    }
    const t = deg(valueAt(f.depthProfile, 'temperatureC', mapDepth.value));
    card.innerHTML = `<b>Float ${f.wmo}</b> ${t} at ${metres(mapDepth.value)}, ${fmtDay(f.time)}`;
    if (f.wmo !== selected) return;
    const more = document.createElement('button');
    more.type = 'button';
    more.textContent = 'See its readings ↓';
    more.addEventListener('click', () => document.getElementById('oa-inspector')?.scrollIntoView({ behavior: 'smooth' }));
    card.append(' ', more);
  });

  return () => {
    stopDepth();
    stopCard();
    range.removeEventListener('input', onInput);
    window.removeEventListener('calypso:map-reset', onReset);
    mapDepth.value = 0;
  };
}
