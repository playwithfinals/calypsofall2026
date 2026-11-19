// The "Open the map" button in the intro: a plain smooth scroll down to
// the map. No routing library needed for a single-page site this size.
export function wireThresholdNav() {
  document.getElementById('oa-dive-in')?.addEventListener('click', () => {
    document.getElementById('oa-atlas')?.scrollIntoView({ behavior: 'smooth' });
  });
}
