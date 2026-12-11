import { geoEquirectangular, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom';
import { effect } from '@preact/signals-core';
import { theme, tempColor } from '../theme.js';
import { selectedFloatId, maxDepthFilter } from '../state/store.js';
import { createTerminatorLayer } from './terminator.js';
import { bobFor, splash } from '../site/floatLife.js';
import { getDatasetMeta, snapshotDate } from '../data/index.js';

const NS = 'http://www.w3.org/2000/svg';

// `onFleetPick(wmo)` is called when someone clicks one of the fleet dots
// (every float that surfaced this week; see setFleet below).
export async function createMap(container, floats, { onFleetPick } = {}) {
  const width = container.clientWidth || 960;
  const height = width / 2;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // 'slice' fills the box and crops a little, so fullscreen never shows
  // black bars when the screen isn't exactly 2:1.
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  container.appendChild(svg);

  const projection = geoEquirectangular().fitSize([width, height], { type: 'Sphere' });
  const path = geoPath(projection);

  const ocean = document.createElementNS(NS, 'rect');
  ocean.setAttribute('width', width);
  ocean.setAttribute('height', height);
  ocean.setAttribute('fill', theme.water);
  svg.appendChild(ocean);

  const [land, lines, marine] = await Promise.all([
    fetch('/data/world-land-110m.geojson').then((r) => r.json()),
    fetch('/data/geographic-lines.geojson').then((r) => r.json()),
    fetch('/data/marine-labels.geojson').then((r) => r.json()),
  ]);

  const world = document.createElementNS(NS, 'g');
  world.setAttribute('id', 'oa-world');
  svg.appendChild(world);

  // Land, lines, labels and float markers are built once per tile. The
  // effect below only changes marker opacity and the selection ring, so
  // the depth filter fades instead of cutting.
  const labelEls = [];
  const isLive = getDatasetMeta().source.startsWith('live');
  const markersByWmo = []; // one Map<wmo, {g, ring}> per tile
  const terminatorUpdaters = [];
  const trajectoryPaths = []; // one per tile: the selected float's drift track
  const fleetPaths = []; // one per tile: all fleet dots in a single path
  const fleetRings = []; // one per tile: the ring around a picked fleet float
  for (const offset of [-width, 0, width]) {
    const tile = document.createElementNS(NS, 'g');
    tile.setAttribute('transform', `translate(${offset},0)`);
    drawLand(tile, path, land);
    drawGeographicLines(tile, path, lines, offset);
    labelEls.push(...drawMarineLabels(tile, projection, marine));
    terminatorUpdaters.push(createTerminatorLayer(tile, projection));

    // Drawn before the floats so the track sits under the markers.
    const trajectoryPath = document.createElementNS(NS, 'path');
    trajectoryPath.setAttribute('class', 'oa-trajectory');
    trajectoryPath.setAttribute('fill', 'none');
    trajectoryPath.setAttribute('stroke', theme.ink);
    trajectoryPath.setAttribute('stroke-width', '1');
    trajectoryPath.setAttribute('opacity', '0');
    tile.appendChild(trajectoryPath);
    trajectoryPaths.push(trajectoryPath);

    // The whole fleet as small dots, under the featured floats. One path
    // per tile keeps thousands of dots cheap to draw.
    const fleetPath = document.createElementNS(NS, 'path');
    fleetPath.setAttribute('class', 'oa-fleet');
    tile.appendChild(fleetPath);
    fleetPaths.push(fleetPath);
    const fleetRing = document.createElementNS(NS, 'circle');
    fleetRing.setAttribute('class', 'oa-fleet-ring');
    fleetRing.setAttribute('r', '4');
    fleetRing.style.display = 'none';
    tile.appendChild(fleetRing);
    fleetRings.push(fleetRing);

    const floatsGroup = document.createElementNS(NS, 'g');
    const tileMarkers = new Map();
    floats.forEach((f, i) => {
      const [x, y] = projection([f.lon, f.lat]);
      const g = makeFloatMarker(x, y, f, bobFor(f, isLive, snapshotDate()));
      // Entrance animation, staggered per float. Uses transform because the
      // depth filter already controls opacity.
      g.classList.add('oa-marker-spawn');
      g.style.animationDelay = `${i * 12}ms`;
      floatsGroup.appendChild(g);
      tileMarkers.set(f.wmo, { g, x, y, ring: null });
    });
    tile.appendChild(floatsGroup);
    markersByWmo.push(tileMarkers);

    world.appendChild(tile);
  }

  // Recompute the day/night line once a minute, starting now.
  for (const update of terminatorUpdaters) update();
  const terminatorTimer = setInterval(() => {
    for (const update of terminatorUpdaters) update();
  }, 60_000);

  const zoomBehavior = wireZoom(svg, world, width, height, labelEls);
  // The reset button: back to the whole world, no float selected.
  const onResetView = () => {
    select(svg).call(zoomBehavior.transform, zoomIdentity);
    selectedFloatId.value = null;
  };
  window.addEventListener('calypso:map-reset', onResetView);

  // The fleet: [wmo, lat, lon, day] rows. Featured floats already have a
  // marker, so they're left out.
  const featured = new Set(floats.map((f) => f.wmo));
  let fleetXY = []; // [wmo, x, y]
  function setFleet(rows) {
    fleetXY = rows
      .filter(([wmo]) => !featured.has(wmo))
      .map(([wmo, lat, lon]) => {
        const [x, y] = projection([lon, lat]);
        return [wmo, x, y];
      });
    const d = fleetXY.map(([, x, y]) => `M${x.toFixed(1)},${y.toFixed(1)}h0`).join('');
    for (const p of fleetPaths) p.setAttribute('d', d);
    drawRing(selectedFloatId.peek());
  }
  function drawRing(wmo) {
    const hit = fleetXY.find(([w]) => w === wmo);
    for (const ring of fleetRings) {
      ring.style.display = hit ? '' : 'none';
      if (hit) { ring.setAttribute('cx', hit[1]); ring.setAttribute('cy', hit[2]); }
    }
  }

  // A click that isn't on a featured float picks the nearest fleet dot,
  // if there's one within a few pixels. (A drag doesn't count as a click.)
  const onClick = (event) => {
    if (!fleetXY.length || event.target.closest?.('.float-marker')) return;
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(world.getScreenCTM().inverse());
    const x = ((pt.x % width) + width) % width;
    const k = zoomTransform(svg).k;
    const reach = (window.matchMedia('(pointer: coarse)').matches ? 14 : 8) / k;
    let best = null;
    let bestD = reach * reach;
    for (const f of fleetXY) {
      const dd = (f[1] - x) ** 2 + (f[2] - pt.y) ** 2;
      if (dd < bestD) { bestD = dd; best = f; }
    }
    if (best) onFleetPick?.(best[0]);
  };
  svg.addEventListener('click', onClick);

  // Runs when the depth filter or the selected float changes. Returns a
  // disposer so a remount can clean up first.
  const dispose = effect(() => {
    const depthLimit = maxDepthFilter.value;
    const selected = selectedFloatId.value;

    // Only the selected float's drift track is drawn.
    const selectedFloat = floats.find((f) => f.wmo === selected);
    const points = selectedFloat?.trajectory || [];
    const trajD = points.length > 1
      ? points.map((p, i) => {
          const [x, y] = projection([p.lon, p.lat]);
          return `${i === 0 ? 'M' : 'L'}${x},${y}`;
        }).join(' ')
      : '';
    for (const trajPath of trajectoryPaths) {
      trajPath.setAttribute('d', trajD);
      trajPath.style.opacity = trajD ? '0.5' : '0';
    }

    drawRing(selected);

    for (const f of floats) {
      const visible = f.maxDepthDbar <= depthLimit;
      for (const tileMarkers of markersByWmo) {
        const entry = tileMarkers.get(f.wmo);
        if (!entry) continue; // a fleet float picked from the dots
        entry.g.style.opacity = visible ? '1' : '0';
        entry.g.style.pointerEvents = visible ? 'auto' : 'none';

        const shouldRing = visible && f.wmo === selected;
        // The picked float wobbles on the water (CSS: .is-selected).
        if (shouldRing && !entry.ring) {
          entry.ring = true;
          entry.g.classList.add('is-selected');
          splash(entry.g, entry.x, entry.y);
        } else if (!shouldRing && entry.ring) {
          entry.ring = null;
          entry.g.classList.remove('is-selected');
        }
      }
    }
  });

  // Zooms to a spot (used by the robot records), keeping it in view.
  function focus(lon, lat) {
    const [x, y] = projection([lon, lat]);
    const k = 4;
    select(svg).call(zoomBehavior.transform, zoomIdentity.translate(width / 2 - k * x, height / 2 - k * y).scale(k));
  }

  return {
    svg,
    setFleet,
    focus,
    dispose: () => {
      dispose();
      clearInterval(terminatorTimer);
      window.removeEventListener('calypso:map-reset', onResetView);
      svg.removeEventListener('click', onClick);
    },
  };
}

function drawLand(tile, path, land) {
  const g = document.createElementNS(NS, 'g');
  for (const feature of land.features) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', path(feature));
    p.setAttribute('fill', theme.paper);
    p.setAttribute('stroke', theme.ink);
    p.setAttribute('stroke-width', '0.6');
    g.appendChild(p);
  }
  tile.appendChild(g);
}

function drawGeographicLines(tile, path, lines, offset) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('opacity', '0.55');
  lines.features.forEach((feature, i) => {
    const id = `oa-geoline-${offset}-${i}`;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('id', id);
    p.setAttribute('d', path(feature));
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', theme.ink);
    p.setAttribute('stroke-width', '0.6');
    p.setAttribute('stroke-dasharray', '1 3');
    g.appendChild(p);

    // The label follows its own path. For the Date Line, which is split
    // into several pieces, it uses the longest piece; one piece is tiny
    // and would bunch the text up.
    const labelId = `${id}-label`;
    const labelPath = document.createElementNS(NS, 'path');
    labelPath.setAttribute('id', labelId);
    labelPath.setAttribute('d', longestSegmentPath(path, feature));
    labelPath.setAttribute('fill', 'none');
    labelPath.setAttribute('stroke', 'none'); // invisible, only for the label to follow
    g.appendChild(labelPath);

    // No label on the Date Line: it zigzags around islands.
    if (feature.geometry.type === 'MultiLineString') return;
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('font-size', '8');
    text.setAttribute('font-family', 'inherit');
    text.setAttribute('letter-spacing', '0.04em');
    text.setAttribute('fill', theme.ink);
    const textPath = document.createElementNS(NS, 'textPath');
    textPath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `#${labelId}`);
    // Spread labels along their lines so they don't stack at the left edge.
    const isVertical = feature.geometry.type === 'MultiLineString';
    textPath.setAttribute('startOffset', isVertical ? '30%' : `${4 + (i % 5) * 17}%`);
    textPath.textContent = feature.properties.name;
    text.appendChild(textPath);
    g.appendChild(text);
  });
  tile.appendChild(g);
}

// Path for a feature's longest piece (the one with the most points).
// Only the Date Line has more than one piece.
function longestSegmentPath(pathGen, feature) {
  if (feature.geometry.type !== 'MultiLineString') {
    // The polar circles are stored east to west, which flips their labels.
    const c = feature.geometry.coordinates;
    if (c.length > 1 && c[0][0] > c[c.length - 1][0]) {
      return pathGen({ type: 'LineString', coordinates: [...c].reverse() });
    }
    return pathGen(feature);
  }
  let best = null;
  let bestPointCount = -1;
  for (const coords of feature.geometry.coordinates) {
    if (coords.length > bestPointCount) {
      bestPointCount = coords.length;
      best = pathGen({ type: 'LineString', coordinates: coords });
    }
  }
  return best;
}

// The 7 oceans always show; the 22 smaller seas appear once zoomed in.
function drawMarineLabels(tile, projection, marine) {
  const els = [];
  for (const feature of marine.features) {
    const [x, y] = projection(feature.geometry.coordinates);
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('x', x);
    text.setAttribute('y', y);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('font-size', '10');
    text.setAttribute('font-family', 'system-ui, sans-serif');
    text.setAttribute('font-style', 'italic');
    text.setAttribute('fill', theme.ink);
    text.dataset.scalerank = feature.properties.scalerank;
    text.textContent = feature.properties.name;
    text.style.opacity = feature.properties.scalerank === 0 ? '0.6' : '0';
    tile.appendChild(text);
    els.push(text);
  }
  return els;
}

// Wheel, drag and pinch zoom. Panning wraps sideways: past one tile
// width it snaps back by exactly one tile, which you can't see because
// the tiles are identical. No vertical wrap; the poles are the edges.
function wireZoom(svg, world, width, height, labelEls) {
  const behavior = zoom()
    .scaleExtent([1, 8])
    .translateExtent([[-Infinity, 0], [Infinity, height]])
    .filter((event) => {
      // Vertical scroll zooms; sideways swipes pan (handled below).
      if (event.type === 'wheel') return event.deltaX === 0;
      return !event.button;
    })
    .on('zoom', (event) => {
      let { x, y, k } = event.transform;
      const worldPx = width * k;
      if (x > worldPx / 2 || x < -worldPx / 2) {
        x -= Math.round(x / worldPx) * worldPx;
        select(svg).call(behavior.transform, zoomIdentity.translate(x, y).scale(k));
        return;
      }
      world.setAttribute('transform', `translate(${x},${y}) scale(${k})`);

      const showMinor = k > 2.5 ? '0.6' : '0';
      for (const el of labelEls) {
        if (el.dataset.scalerank === '1') el.style.opacity = showMinor;
      }
    });
  select(svg).call(behavior);

  // Sideways swipes pan through the zoom behavior, so the limits and
  // the wrap still apply.
  select(svg).on('wheel', (event) => {
    if (event.deltaX === 0) return; // zoom behavior's own filter handles this case
    event.preventDefault();
    const k = zoomTransform(svg).k;
    behavior.translateBy(select(svg), -event.deltaX / k, -event.deltaY / k);
  });
  return behavior;
}

function makeFloatMarker(x, y, f, life) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'float-marker');
  g.style.cursor = 'pointer';

  // A bigger invisible circle so the 8 px dot is easy to tap.
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const hit = document.createElementNS(NS, 'circle');
  hit.setAttribute('class', 'oa-float-hit');
  hit.setAttribute('cx', x);
  hit.setAttribute('cy', y);
  hit.setAttribute('r', coarse ? 16 : 9);
  g.appendChild(hit);

  // The body takes hover and press; the dot inside bobs (site/floatLife.js).
  const body = document.createElementNS(NS, 'g');
  body.setAttribute('class', 'oa-float-body');
  const dot = document.createElementNS(NS, 'circle');
  dot.setAttribute('class', 'oa-float-dot');
  dot.setAttribute('cx', x);
  dot.setAttribute('cy', y);
  dot.setAttribute('r', 4);
  dot.setAttribute('fill', tempColor(f.surfaceTempC));
  dot.setAttribute('stroke', theme.ink);
  dot.setAttribute('stroke-width', '1');
  dot.style.setProperty('--oa-bob-dur', `${life.dur}s`);
  dot.style.setProperty('--oa-bob-amp', String(life.amp));
  dot.style.animationDelay = `${life.delay.toFixed(2)}s`;
  body.appendChild(dot);
  g.appendChild(body);

  // Selection goes in the shared store so the float log reacts too. The
  // ring is added by the effect in createMap.
  g.addEventListener('click', () => {
    const wasSelected = selectedFloatId.value === f.wmo;
    selectedFloatId.value = wasSelected ? null : f.wmo;
  });

  const title = document.createElementNS(NS, 'title');
  title.textContent = `Float ${f.wmo} \u2014 ${f.surfaceTempC}\u00b0C at surface${life.status ? `, ${life.status}` : ''}`;
  g.appendChild(title);

  return g;
}

// A slightly wobbly hand-drawn circle for the selected float.
