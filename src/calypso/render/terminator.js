import { getPosition } from 'suncalc';
import { theme } from '../theme.js';

const NS = 'http://www.w3.org/2000/svg';

// Binary search along a fixed longitude for the latitude where the
// real solar altitude (from SunCalc's actual position calculations)
// crosses zero -- that's the terminator at that longitude, right now.
function terminatorLatAt(date, lon) {
  const altAt = (lat) => getPosition(date, lat, lon).altitude;
  let lo = -89.9, hi = 89.9;
  let aLo = altAt(lo), aHi = altAt(hi);
  if (Math.sign(aLo) === Math.sign(aHi)) return null; // whole meridian is day or night (rare, near poles)
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const aMid = altAt(mid);
    if (Math.sign(aMid) === Math.sign(aLo)) { lo = mid; aLo = aMid; }
    else { hi = mid; }
  }
  return (lo + hi) / 2;
}

// Which pole is currently in full darkness -- checked once per
// update, real solar altitude at each pole, whichever is negative
// is the "night pole." Used to close the terminator curve into a
// fillable night-side shape (see below).
function nightPoleIsNorth(date) {
  return getPosition(date, 90, 0).altitude < getPosition(date, -90, 0).altitude;
}

// The real day/night line, and now the real night-side shading too --
// both computed from SunCalc's actual solar position math, not a
// stylized approximation. Returns an update() function; this module
// owns no timer of its own -- map.js decides the cadence and owns
// disposal, same pattern as everything else reactive here.
export function createTerminatorLayer(tile, projection) {
  const fill = document.createElementNS(NS, 'path');
  fill.setAttribute('fill', theme.ink);
  fill.setAttribute('fill-opacity', '0.12');
  fill.setAttribute('stroke', 'none');
  tile.appendChild(fill);

  const line = document.createElementNS(NS, 'path');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', theme.accent);
  line.setAttribute('stroke-width', '1.2');
  line.setAttribute('stroke-dasharray', '4 2');
  line.setAttribute('opacity', '0.75');
  tile.appendChild(line);

  return function update() {
    const now = new Date();
    const points = [];
    for (let lon = -180; lon <= 180; lon += 4) {
      const lat = terminatorLatAt(now, lon);
      if (lat !== null) points.push([lon, lat]);
    }
    if (!points.length) {
      fill.removeAttribute('d');
      line.removeAttribute('d');
      return;
    }

    // The crisp line -- just the terminator curve itself.
    const lineD = points
      .map(([lon, lat], i) => {
        const [x, y] = projection([lon, lat]);
        return `${i === 0 ? 'M' : 'L'}${x},${y}`;
      })
      .join(' ');
    line.setAttribute('d', lineD);

    // The night-side shading -- the same curve, closed into a
    // fillable shape by running back along the map's top or bottom
    // edge (whichever pole is currently dark). Equirectangular makes
    // this straightforward: closing along a flat edge at the dark
    // pole's y-coordinate is a correct closure, not an approximation,
    // because lat/lon map linearly to pixel space in this projection.
    const northIsNight = nightPoleIsNorth(now);
    const edgeY = northIsNight ? projection([0, 90])[1] : projection([0, -90])[1];
    const [xStart] = projection([points[0][0], points[0][1]]);
    const [xEnd] = projection([points[points.length - 1][0], points[points.length - 1][1]]);

    const fillD = lineD +
      ` L${xEnd},${edgeY} L${xStart},${edgeY} Z`;
    fill.setAttribute('d', fillD);
  };
}
