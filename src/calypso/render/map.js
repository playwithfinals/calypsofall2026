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

export async function createMap(container, floats) {
  const width = container.clientWidth || 960;
  const height = width / 2;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // 'meet' (the default) shows the WHOLE viewBox letterboxed inside
  // the available box whenever the aspect ratios don't match exactly
  // -- that's the actual cause of the black bar in fullscreen (a real
  // screen is rarely exactly 2:1). 'slice' fills the box completely
  // instead, cropping a little content on one axis rather than
  // leaving a gap. Since the map's own content (ocean rect, land,
  // floats) already fills its viewBox edge-to-edge, a small crop is
  // invisible; a black gap isn't.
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

  // Static content (land, geographic lines, marine labels) is built once
  // per tile and never touched again. Float markers are also built once
  // — the reactive layer below only ever toggles their opacity and the
  // selection ring, never tears them down. That's what makes the depth
  // filter fade instead of hard-cut: CSS transitions the opacity change.
  const labelEls = [];
  const isLive = getDatasetMeta().source.startsWith('live');
  const markersByWmo = []; // one Map<wmo, {g, ring}> per tile
  const terminatorUpdaters = [];
  const trajectoryPaths = []; // one path per tile, shows the selected float's real drift history
  for (const offset of [-width, 0, width]) {
    const tile = document.createElementNS(NS, 'g');
    tile.setAttribute('transform', `translate(${offset},0)`);
    drawLand(tile, path, land);
    drawGeographicLines(tile, path, lines, offset);
    labelEls.push(...drawMarineLabels(tile, projection, marine));
    terminatorUpdaters.push(createTerminatorLayer(tile, projection));

    // Drawn before the floats group so the trajectory line sits
    // underneath the markers, not on top of them.
    const trajectoryPath = document.createElementNS(NS, 'path');
    trajectoryPath.setAttribute('class', 'oa-trajectory');
    trajectoryPath.setAttribute('fill', 'none');
    trajectoryPath.setAttribute('stroke', theme.ink);
    trajectoryPath.setAttribute('stroke-width', '1');
    trajectoryPath.setAttribute('opacity', '0');
    tile.appendChild(trajectoryPath);
    trajectoryPaths.push(trajectoryPath);

    const floatsGroup = document.createElementNS(NS, 'g');
    const tileMarkers = new Map();
    floats.forEach((f, i) => {
      const [x, y] = projection([f.lon, f.lat]);
      const g = makeFloatMarker(x, y, f, bobFor(f, isLive, snapshotDate()));
      // A one-time "materializing" entrance on map (re)build, staggered
      // per float. Deliberately animates transform, not opacity --
      // the depth filter already owns opacity via inline styles, and
      // fighting that with a second animated property would be
      // fragile. Transform is a completely separate channel, so
      // there's no conflict to reason about at all.
      g.classList.add('oa-marker-spawn');
      g.style.animationDelay = `${i * 12}ms`;
      floatsGroup.appendChild(g);
      tileMarkers.set(f.wmo, { g, x, y, ring: null });
    });
    tile.appendChild(floatsGroup);
    markersByWmo.push(tileMarkers);

    world.appendChild(tile);
  }

  // Real time, not animation trickery: recompute the actual solar
  // terminator once a minute. Immediate first call so it's correct
  // on load, not blank for 60 seconds.
  for (const update of terminatorUpdaters) update();
  const terminatorTimer = setInterval(() => {
    for (const update of terminatorUpdaters) update();
  }, 60_000);

  const zoomBehavior = wireZoom(svg, world, width, height, labelEls);
  // The reset button under the fullscreen button sends this event: back to
  // the whole world, and no float selected (which closes the float log).
  const onResetView = () => {
    select(svg).call(zoomBehavior.transform, zoomIdentity);
    selectedFloatId.value = null;
  };
  window.addEventListener('calypso:map-reset', onResetView);

  // The one reactive layer: re-runs whenever maxDepthFilter or
  // selectedFloatId changes. It never rebuilds markers — just toggles
  // visibility (which CSS fades) and the one selection ring. The
  // dispose function is returned so a caller that remounts the map
  // (e.g. on resize) can clean this up first rather than leaking it.
  const dispose = effect(() => {
    const depthLimit = maxDepthFilter.value;
    const selected = selectedFloatId.value;

    // The real drift path -- only for whichever float is currently
    // selected, so it reads as "this float's story" rather than a
    // busy tangle of every float's history at once. Simplicity over
    // showing everything at once, on purpose.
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

    for (const f of floats) {
      const visible = f.maxDepthDbar <= depthLimit;
      for (const tileMarkers of markersByWmo) {
        const entry = tileMarkers.get(f.wmo);
        entry.g.style.opacity = visible ? '1' : '0';
        entry.g.style.pointerEvents = visible ? 'auto' : 'none';

        const shouldRing = visible && f.wmo === selected;
        // The picked float wobbles gently on the water (CSS: .is-selected).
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

  return { svg, dispose: () => { dispose(); clearInterval(terminatorTimer); window.removeEventListener('calypso:map-reset', onResetView); } };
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

    // The label needs its OWN path to follow, separate from the
    // visible line above. For a simple line (Equator, tropics, the
    // circles) that's the same geometry either way. The International
    // Date Line is the one exception: real Argo-style geographic data
    // splits it into several disconnected segments crossing the
    // antimeridian, and one of those segments is a near-zero-length
    // sliver. A <textPath> following the FULL multi-segment path
    // would start the label right on that degenerate sliver, making
    // it render bunched-up and illegible. Labeling a single clean
    // segment instead — the longest one — fixes that without changing
    // how the line itself is drawn.
    const labelId = `${id}-label`;
    const labelPath = document.createElementNS(NS, 'path');
    labelPath.setAttribute('id', labelId);
    labelPath.setAttribute('d', longestSegmentPath(path, feature));
    labelPath.setAttribute('fill', 'none');
    labelPath.setAttribute('stroke', 'none'); // invisible — exists only for textPath to follow
    g.appendChild(labelPath);

    // The Date Line wiggles around island groups, so text along it
    // turns into a scribble. Its dotted line is self-explanatory.
    if (feature.geometry.type === 'MultiLineString') return;
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('font-size', '8');
    text.setAttribute('font-family', 'inherit');
    text.setAttribute('letter-spacing', '0.04em');
    text.setAttribute('fill', theme.ink);
    const textPath = document.createElementNS(NS, 'textPath');
    textPath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `#${labelId}`);
    // Stagger labels along their lines so they never stack at the
    // left edge; the vertical Date Line label sits mid-ocean instead.
    const isVertical = feature.geometry.type === 'MultiLineString';
    textPath.setAttribute('startOffset', isVertical ? '30%' : `${4 + (i % 5) * 17}%`);
    textPath.textContent = feature.properties.name;
    text.appendChild(textPath);
    g.appendChild(text);
  });
  tile.appendChild(g);
}

// Returns the `d` string for a feature's longest single segment. For
// an ordinary LineString this is just the normal projected path. For
// a MultiLineString (only the International Date Line, in practice)
// it picks the segment with the most coordinate points — a simple,
// cheap proxy for "longest" that's accurate enough here, since the
// real segments in this data differ by 4-8x in point count, not by
// a close margin.
function longestSegmentPath(pathGen, feature) {
  if (feature.geometry.type !== 'MultiLineString') {
    // Some lines (the polar circles) are stored east-to-west, which
    // renders their labels upside down. Run them west-to-east instead.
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

// Two zoom tiers, not full collision detection: the 7 major oceans
// always show; the other 22 seas/gulfs/bays only appear once zoomed
// in enough that the map is no longer crowded.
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

// Direct manipulation — wheel, drag, or pinch — plus horizontal wrap:
// once the pan drifts past one tile-width, snap it back by exactly one
// tile-width. Since the three tiles are identical, that snap is
// invisible, and the map effectively scrolls forever.
//
// Vertically there's no wrap — the map has real top and bottom edges
// (the poles) — so translateExtent is locked tight to the map's own
// content height. Horizontally it stays unconstrained on purpose; the
// wrap-snap above is what makes it feel infinite instead of the zoom
// behavior's own bounds.
function wireZoom(svg, world, width, height, labelEls) {
  const behavior = zoom()
    .scaleExtent([1, 8])
    .translateExtent([[-Infinity, 0], [Infinity, height]])
    .filter((event) => {
      // A plain vertical wheel/trackpad scroll still zooms, same as
      // before. A horizontal component means a two-finger sideways
      // swipe — that gets handled as a pan by the listener below
      // instead, so it behaves like normal trackpad scrolling rather
      // than zooming sideways.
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

  // Horizontal trackpad swipe (or any wheel event with a horizontal
  // component) pans instead of zooming. Goes through the same zoom
  // behavior via translateBy, so it still respects translateExtent
  // and still triggers the wrap-snap logic above — one code path,
  // not a second parallel implementation.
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

  // An invisible, larger circle around the dot so it's easy to hit,
  // especially with a finger (fingers need ~40 px; the dot is 8 px).
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const hit = document.createElementNS(NS, 'circle');
  hit.setAttribute('class', 'oa-float-hit');
  hit.setAttribute('cx', x);
  hit.setAttribute('cy', y);
  hit.setAttribute('r', coarse ? 16 : 9);
  g.appendChild(hit);

  // body takes the hover/press/dip; the dot inside it bobs (site/floatLife.js).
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

  // Selection lives in the shared signal, not local state — that's
  // what lets the info panel react to the same click. The ring itself
  // is added/removed by the effect in createMap, not here — this
  // marker is built once and never rebuilt.
  g.addEventListener('click', () => {
    const wasSelected = selectedFloatId.value === f.wmo;
    selectedFloatId.value = wasSelected ? null : f.wmo;
  });

  const title = document.createElementNS(NS, 'title');
  title.textContent = `Float ${f.wmo} \u2014 ${f.surfaceTempC}\u00b0C at surface${life.status ? `, ${life.status}` : ''}`;
  g.appendChild(title);

  return g;
}

// A hand-drawn-feeling circle, not a perfect one — the one doodle touch,
// used only on demand, never as decoration.
