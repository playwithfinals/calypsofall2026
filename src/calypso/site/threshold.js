// The "Open the map" button in the intro: scrolls until the whole map is in
// the window, with as much of its heading above it as fits.
const BAR = 64; // the menu at the top, which is there by then
const ROOM = 18; // under the map

export function wireThresholdNav() {
  const button = document.getElementById('oa-dive-in');
  const onClick = () => {
    const section = document.getElementById('oa-atlas').getBoundingClientRect();
    const map = document.querySelector('#oa-atlas .oa-map-window').getBoundingClientRect();
    const whole = Math.max(section.top - BAR, map.bottom + ROOM - window.innerHeight);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: window.scrollY + Math.min(whole, map.top - BAR), behavior: calm ? 'auto' : 'smooth' });
  };
  button?.addEventListener('click', onClick);
  return () => button?.removeEventListener('click', onClick);
}
