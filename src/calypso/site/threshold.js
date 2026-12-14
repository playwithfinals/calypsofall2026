// The "Open the map" button in the intro: scrolls to the map's heading, so it,
// its text and the map under them are read from the top.
const ABOVE = 84; // the menu at the top, which is there by then, and some air

export function wireThresholdNav() {
  const button = document.getElementById('oa-dive-in');
  const onClick = () => {
    const head = document.querySelector('#oa-atlas .oa-atlas-head').getBoundingClientRect();
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: window.scrollY + head.top - ABOVE, behavior: calm ? 'auto' : 'smooth' });
  };
  button?.addEventListener('click', onClick);
  return () => button?.removeEventListener('click', onClick);
}
