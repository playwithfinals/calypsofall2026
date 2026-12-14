// The "Open the map" button in the intro: a plain smooth scroll down to
// the map. No routing library needed for a single-page site this size.
export function wireThresholdNav() {
  const button = document.getElementById('oa-dive-in');
  const onClick = () => {
    document.getElementById('oa-atlas')?.scrollIntoView({ behavior: 'smooth' });
  };
  button?.addEventListener('click', onClick);
  return () => button?.removeEventListener('click', onClick);
}
