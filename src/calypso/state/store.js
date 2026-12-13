import { signal } from '@preact/signals-core';

// Shared state. Every view reads the selection from here.

// The selected float, or null. The map and the float log both use it.
export const selectedFloatId = signal(null);

// The float under the pointer on the map, or null.
export const hoveredFloatId = signal(null);

// How deep the map is looking, in dbar (about metres). 0 is the surface.
export const mapDepth = signal(0);

