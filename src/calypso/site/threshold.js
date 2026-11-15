// The two "go deeper" buttons — threshold to orientation, orientation
// to the map itself. Plain smooth-scroll, no routing library needed
// for a single-page site this size.
export function wireThresholdNav() {
  const diveIn = document.getElementById('oa-dive-in');
  const seeFloats = document.getElementById('oa-see-floats');

  diveIn?.addEventListener('click', () => {
    document.getElementById('oa-orientation')?.scrollIntoView({ behavior: 'smooth' });
  });

  seeFloats?.addEventListener('click', () => {
    document.getElementById('oa-atlas')?.scrollIntoView({ behavior: 'smooth' });
  });
}
