import { getFleetStatus } from '../notes/fleetHealth.js';

// Floats with a bit of life. Two small things, both on the map:
//
// 1. Every float bobs on the water, each out of step with its
//    neighbours. How lively it bobs is real: a float that reported in
//    the last 15 days bobs briskly, an overdue one slows down, and one
//    that has gone quiet barely stirs, as if it were asleep. (Same
//    thresholds as the float log, see notes/fleetHealth.js.) For the
//    historical reference sample "how recently" means nothing, so
//    there every float bobs the same.
// 2. Picking a float: it perks up on hover, squashes on press, then
//    dips under and pops back up with two ripples (anticipation,
//    squash and stretch, follow through). The motion itself is CSS,
//    see "floats with life" at the end of calypso.css.
//
// Nothing here touches the DOM at import time.

const NS = 'http://www.w3.org/2000/svg';

export const BOB = {
  'reporting on schedule': { dur: 2.8, amp: 1.1 },
  overdue: { dur: 4.6, amp: 0.75 },
  'gone quiet': { dur: 8, amp: 0.4 },
};
const STEADY = { dur: 4, amp: 0.8 };

// Duration (s), height (map units) and phase for one float's bob.
export function bobFor(float, isLive, now = new Date()) {
  const status = isLive ? getFleetStatus(float, now).status : null;
  const { dur, amp } = status ? BOB[status] : STEADY;
  // A steady phase from the WMO number, so neighbours never bob in step
  // and a float keeps its rhythm when the map is redrawn.
  const delay = -((float.wmo % 997) / 997) * dur;
  return { dur, amp, delay, status };
}

// Ripples plus the dip, on one marker. Ripples sit under the dot and
// are removed once they have faded.
export function splash(marker, x, y) {
  const body = marker.querySelector('.oa-float-body');
  if (body) {
    body.classList.remove('oa-dive');
    body.getBoundingClientRect(); // restart the animation if it was mid-way
    body.classList.add('oa-dive');
    body.addEventListener('animationend', () => body.classList.remove('oa-dive'), { once: true });
  }
  for (const lag of [0, 160]) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('class', 'oa-splash');
    c.setAttribute('cx', x);
    c.setAttribute('cy', y);
    c.setAttribute('r', 5);
    c.style.animationDelay = `${lag}ms`;
    marker.insertBefore(c, marker.firstChild);
    setTimeout(() => c.remove(), 1100 + lag);
  }
}
