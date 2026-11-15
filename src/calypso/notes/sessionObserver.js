import { effect, signal } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';

// One earned callback, once, from real session behavior — not a
// running commentary. In-memory only, on purpose: this is about
// noticing something true about the last few minutes, not building a
// persistent profile of the visitor. Same transparent, threshold-
// based philosophy as fieldNotes.js — real logic, readable, no
// hidden model call for this piece.
export const sessionInsight = signal(null); // string | null

const TEMP_BAND = (tempC) => (tempC < 15 ? 'cold' : tempC > 22 ? 'warm' : 'mid');

let clicks = []; // [{ wmo, band }]
let spoken = false;

function maybeSpeak(floats) {
  if (spoken || clicks.length < 3) return;

  const distinctWmos = new Set(clicks.map((c) => c.wmo));
  const bands = clicks.map((c) => c.band);
  const bandCounts = bands.reduce((acc, b) => ({ ...acc, [b]: (acc[b] || 0) + 1 }), {});
  const dominantBand = Object.entries(bandCounts).sort((a, b) => b[1] - a[1])[0];

  let insight = null;

  if (distinctWmos.size < clicks.length) {
    // clicked the same float more than once — genuine returning interest
    insight = 'You keep coming back to the same float. Something about that one is holding your attention.';
  } else if (dominantBand && dominantBand[1] >= 3 && dominantBand[0] !== 'mid') {
    insight = dominantBand[0] === 'cold'
      ? 'You\u2019ve been drawn to the cold-water floats. Worth asking yourself why.'
      : 'You\u2019ve been drawn to the warm-water floats. Worth asking yourself why.';
  } else if (distinctWmos.size >= Math.min(6, floats.length)) {
    insight = 'You\u2019ve worked through a real spread of these. That\u2019s a researcher\u2019s habit, not a browser\u2019s.';
  }

  if (insight) {
    sessionInsight.value = insight;
    spoken = true;
  }
}

export function wireSessionObserver(floats) {
  return effect(() => {
    const wmo = selectedFloatId.value;
    if (wmo == null) return;
    const float = floats.find((f) => f.wmo === wmo);
    if (!float) return;
    clicks.push({ wmo, band: TEMP_BAND(float.surfaceTempC) });
    maybeSpeak(floats);
  });
}
