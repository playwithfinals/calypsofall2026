import { signal } from '@preact/signals-core';

// Single source of truth — every view reads from here. Nothing else
// holds float-selection or filter state locally; that's what makes
// "change one signal, every view updates" actually true instead of
// aspirational.

// Which float is selected, or null. Drives the map's highlight ring
// and the info panel — two independent views, one signal.
export const selectedFloatId = signal(null);

// Floats deeper than this are hidden. Seeded to the dataset's real
// max depth once main.js loads the data, so nothing is hidden before
// that — starts open, not restrictive.
export const maxDepthFilter = signal(Infinity);
