import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';

// "Drift replay": scrub through the selected float's real satellite
// fixes, oldest to newest. Reads the selection signal, never writes it,
// and draws its own small chart, so the map itself is untouched.
const W = 320;
const H = 200;
const PAD = 16;

function haversineKm(a, b) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Unwraps longitudes so a track crossing the date line stays continuous.
function unwrap(points) {
  const out = [];
  let prev = null;
  for (const p of points) {
    let lon = p.lon;
    if (prev != null) {
      while (lon - prev > 180) lon -= 360;
      while (lon - prev < -180) lon += 360;
    }
    out.push({ ...p, lon });
    prev = lon;
  }
  return out;
}

function project(points) {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const k = Math.cos((midLat * Math.PI) / 180) || 1;
  const xs = lons.map((l) => l * k);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...lats), yMax = Math.max(...lats);
  const span = Math.max(xMax - xMin, yMax - yMin, 0.05);
  const scale = Math.min((W - 2 * PAD) / span, (H - 2 * PAD) / span);
  const cx = (xMin + xMax) / 2, cy = (yMin + yMax) / 2;
  return points.map((p, i) => ({
    x: W / 2 + (xs[i] - cx) * scale,
    y: H / 2 - (p.lat - cy) * scale,
  }));
}

const fmtDate = (t) => String(t).slice(0, 10);

export function wireDriftReplay(host, floats) {
  if (!host) return () => {};
  const box = document.createElement('section');
  box.className = 'oa-drift';
  box.hidden = true;
  host.appendChild(box);

  let timer = null;
  const stopPlay = () => { clearInterval(timer); timer = null; };

  const stop = effect(() => {
    stopPlay();
    const float = floats.find((f) => f.wmo === selectedFloatId.value);
    const raw = float?.trajectory || [];
    if (raw.length < 2) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;

    const pts = unwrap(raw);
    const xy = project(pts);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));
    const t0 = Date.parse(raw[0].time);
    const d = xy.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const last = pts.length - 1;

    box.innerHTML = `
      <div class="oa-drift-head">
        <span class="oa-drift-title">drift replay</span>
        <span class="oa-drift-hint">${pts.length} real satellite fixes, ${fmtDate(raw[0].time)} to ${fmtDate(raw[last].time)}</span>
      </div>
      <div class="oa-drift-body">
        <svg class="oa-drift-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Drift track of float ${float.wmo}">
          <path class="oa-drift-ghost" d="${d}" />
          <path class="oa-drift-trail" d="${d}" />
          ${xy.map((p) => `<circle class="oa-drift-fix" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.6" />`).join('')}
          <circle class="oa-drift-start" cx="${xy[0].x.toFixed(1)}" cy="${xy[0].y.toFixed(1)}" r="3" />
          <circle class="oa-drift-ring" r="9" />
          <circle class="oa-drift-dot" r="4" />
        </svg>
        <dl class="oa-drift-read">
          <div><dt>date</dt><dd data-k="date"></dd></div>
          <div><dt>days drifting</dt><dd data-k="days"></dd></div>
          <div><dt>km travelled</dt><dd data-k="km"></dd></div>
          <div><dt>position</dt><dd data-k="pos"></dd></div>
        </dl>
      </div>
      <div class="oa-drift-controls">
        <button type="button" class="oa-drift-play" aria-label="Play drift replay">play</button>
        <input type="range" class="oa-drift-range" min="0" max="${last}" step="1" value="${last}" aria-label="Satellite fix" />
        <span class="oa-drift-count" data-k="count"></span>
      </div>
    `;

    const trail = box.querySelector('.oa-drift-trail');
    const dot = box.querySelector('.oa-drift-dot');
    const ring = box.querySelector('.oa-drift-ring');
    const range = box.querySelector('.oa-drift-range');
    const play = box.querySelector('.oa-drift-play');
    const out = (k) => box.querySelector(`[data-k="${k}"]`);

    // Per-segment path lengths, so the trail can stop exactly at a fix.
    let segLen = [0];
    try {
      for (let i = 1; i < xy.length; i++) {
        segLen.push(segLen[i - 1] + Math.hypot(xy[i].x - xy[i - 1].x, xy[i].y - xy[i - 1].y));
      }
      trail.style.strokeDasharray = String(segLen[last] || 1);
    } catch { segLen = null; }

    function show(i) {
      const p = xy[i];
      const r = raw[i];
      dot.setAttribute('cx', p.x.toFixed(1)); dot.setAttribute('cy', p.y.toFixed(1));
      ring.setAttribute('cx', p.x.toFixed(1)); ring.setAttribute('cy', p.y.toFixed(1));
      ring.classList.remove('oa-drift-ring-on'); void ring.getBoundingClientRect(); ring.classList.add('oa-drift-ring-on');
      if (segLen) trail.style.strokeDashoffset = String(segLen[last] - segLen[i]);
      const days = Math.round((Date.parse(r.time) - t0) / 86400000);
      out('date').textContent = fmtDate(r.time);
      out('days').textContent = String(days);
      out('km').textContent = Math.round(cum[i]).toLocaleString('en-US');
      out('pos').textContent = `${Math.abs(r.lat).toFixed(2)}\u00b0${r.lat >= 0 ? 'N' : 'S'}, ${Math.abs(raw[i].lon).toFixed(2)}\u00b0${raw[i].lon >= 0 ? 'E' : 'W'}`;
      out('count').textContent = `fix ${i + 1} of ${pts.length}`;
      range.value = String(i);
    }

    range.addEventListener('input', () => { stopPlay(); play.textContent = 'play'; show(Number(range.value)); });
    play.addEventListener('click', () => {
      if (timer) { stopPlay(); play.textContent = 'play'; return; }
      let i = Number(range.value) >= last ? 0 : Number(range.value);
      play.textContent = 'pause';
      show(i);
      timer = setInterval(() => {
        i++;
        if (i > last) { stopPlay(); play.textContent = 'replay'; return; }
        show(i);
      }, 260);
    });

    // Opens by drawing the whole real track in, then rests on the newest fix.
    show(0);
    requestAnimationFrame(() => {
      trail.classList.add('oa-drift-trail-anim');
      show(last);
    });
  });

  return () => { stopPlay(); stop(); box.remove(); };
}
