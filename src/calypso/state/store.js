import { signal } from '@preact/signals-core';

// Shared state. Every view reads selection and filters from here.

// The selected float, or null. The map and the float log both use it.
export const selectedFloatId = signal(null);

// Floats deeper than this are hidden. Set to the deepest float once the
// data loads, so nothing starts hidden.
export const maxDepthFilter = signal(Infinity);

