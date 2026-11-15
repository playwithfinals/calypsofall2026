import screenfull from 'screenfull';

// Real fullscreen, not a fake CSS-only "expand" — screenfull handles
// the cross-browser prefix mess so we don't have to hand-roll it.
export function wireFullscreen() {
  const btn = document.getElementById('oa-fullscreen-btn');
  const target = document.querySelector('.oa-map-window');
  if (!btn || !target || !screenfull.isEnabled) return;

  btn.addEventListener('click', () => {
    screenfull.toggle(target);
  });
}

// Lets main.js know when fullscreen is entered/exited, so the map
// can remount at its new real size — CSS alone can stretch the box,
// but the SVG's own internal viewBox needs a real rebuild to match.
export function onFullscreenChange(callback) {
  if (screenfull.isEnabled) {
    screenfull.on('change', callback);
    return () => screenfull.off('change', callback);
  }
  return () => {};
}
