// The map itself stays restrained, paper, ink, water, that
// restraint is what makes the coastlines read cleanly. Color now
// gets spent deliberately in two places: a real gradient for what
// the data actually means (temperature), and one accent for the UI
// chrome layer (panel, slider, field note) so that layer reads as
// "the app's voice" distinct from "the map itself."
export const theme = {
  paper: '#FAF7F0',  // page background, warm soft cream, not stark white
  ink: '#123C3A',    // structure, coastlines, text, labels, a real deep ocean teal
  water: '#A8D0D6',  // shelf water fill, brighter and friendlier than a flat grey blue

  // Temperature gradient endpoints, cold water reads blue, warm
  // water reads coral. Real encoding, not decoration: this is the
  // one place color carries information a high schooler can read
  // at a glance without opening the panel.
  cold: '#2E6F95',
  warm: '#E2764F',

  // Accent, used on UI chrome (panel border and divider, slider
  // thumb, links) and now also on real content moments across the
  // site. Keeps "map = restrained" and "app UI = has real
  // personality" as two legible zones.
  accent: '#E08E45',
};

// Linear interpolation between the cold and warm hex endpoints.
function lerpColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

// Shared temperature scale for float markers, same 5 to 30 degree
// range as before, a real gradient instead of a hard split.
export function tempColor(tempC) {
  const t = Math.max(0, Math.min(1, (tempC - 5) / 25));
  return lerpColor(theme.cold, theme.warm, t);
}
