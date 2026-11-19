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
    insight = 'You came back to the same float. \u201cRide it down\u201d under its log steps through its profile one depth at a time.';
  } else if (dominantBand && dominantBand[1] >= 3 && dominantBand[0] !== 'mid') {
    insight = dominantBand[0] === 'cold'
      ? 'You have looked at several cold-water floats. Try a warm one next and compare the two temperature curves.'
      : 'You have looked at several warm-water floats. Try a cold one next and compare the two temperature curves.';
  } else if (distinctWmos.size >= Math.min(6, floats.length)) {
    insight = `You have opened ${distinctWmos.size} different floats. Compare their temperature curves: tropical and polar water look very different.`;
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
