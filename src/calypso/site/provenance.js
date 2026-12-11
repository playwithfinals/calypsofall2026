import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { getDatasetMeta, snapshotDate } from '../data/index.js';
import { getFleetStatus } from '../notes/fleetHealth.js';
import { SERVERS, rawReadingsUrl } from './sources.js';
import { onFullscreenChange } from './fullscreen.js';

// "How do we know?" Every number drawn from the data (the strip above
// the map and the selected float's log) is a small button. Clicking it
// says where that exact number came from, using the dataset's own
// values, so the answer is as checkable as the number.
//
// explain() is plain data in, plain text out, so it can be tested
// without a page. wireProvenance() does the clicking and placing.

const num = (v, digits = 1) => Number(v).toLocaleString('en-US', { maximumFractionDigits: digits });
const metres = (dbar) => Math.round(dbar).toLocaleString('en-US');
const utcDay = (t) => {
  const d = new Date(String(t).slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(d.getTime())
    ? String(t).slice(0, 10)
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const utcClock = (t) => String(t).slice(11, 16);
const shallowest = (f) => f.depthProfile[0]?.pressureDbar;
const extreme = (floats, key, pick) => floats.reduce((a, b) => (pick(b[key], a[key]) ? b : a));

// Returns { lines: string[], link?: { href, text } } for one number.
export function explain(key, { floats, meta, float, now = new Date() }) {
  const n = floats.length;
  const isErddap = meta.source === 'live ERDDAP';
  const isGdac = meta.source.startsWith('live GDAC');

  switch (key) {
    case 'floats': {
      const lines = [`${n} floats, counted straight from the dataset file the pipeline saved${meta.generatedAt ? ` on ${utcDay(meta.generatedAt)}` : ''}. Each one is shown by its latest profile.`];
      if (isErddap) lines.push('The pipeline asks for floats that reported in the last 30 days, at most three from each of six ocean regions and two from the Arctic, so the map covers the whole planet instead of one patch.');
      else if (isGdac) lines.push('On this run the pipeline read a short, fixed list of floats, one per ocean basin, file by file.');
      else if (meta.source === 'bundled reference sample') lines.push('This is the bundled reference sample: real floats, but older ones, used only when no live server answers.');
      return { lines };
    }
    case 'deepest': {
      const f = extreme(floats, 'maxDepthDbar', (a, b) => a > b);
      const lines = [
        `${num(f.maxDepthDbar)} dbar, the deepest reading in any of the ${n} profiles. It came from float ${f.wmo} on ${utcDay(f.time)}.`,
        `Floats measure pressure, not depth. One decibar is about one metre of seawater, so that is roughly ${metres(f.maxDepthDbar)} m down.`,
      ];
      if (isErddap) lines.push('The pipeline only asks for readings from 0 to 2,000 dbar, the depth a standard Argo float profiles to.');
      return { lines };
    }
    case 'surface': {
      const withT = floats.filter((f) => Number.isFinite(f.surfaceTempC));
      const cold = extreme(withT, 'surfaceTempC', (a, b) => a < b);
      const warm = extreme(withT, 'surfaceTempC', (a, b) => a > b);
      const tops = withT.map(shallowest).filter(Number.isFinite);
      return {
        lines: [
          `A float's “surface” temperature is the shallowest reading in its profile. The coldest here is ${num(cold.surfaceTempC)}°C from float ${cold.wmo}, the warmest ${num(warm.surfaceTempC)}°C from float ${warm.wmo}.`,
          `Those shallowest readings were taken between ${num(Math.min(...tops))} and ${num(Math.max(...tops))} dbar down, depending on the float, so “surface” means near the top, not right at it.`,
        ],
      };
    }
    case 'readings': {
      const counts = floats.map((f) => f.depthProfile.length);
      const total = counts.reduce((a, b) => a + b, 0);
      return {
        lines: [
          `Every level in every profile where the float logged pressure, temperature and salinity together: ${total.toLocaleString('en-US')} in all, ${Math.min(...counts).toLocaleString('en-US')} to ${Math.max(...counts).toLocaleString('en-US')} per float.`,
          'The pipeline drops any level that is missing one of the three, so no gap is filled in with a guess.',
        ],
      };
    }
    case 'fixes': {
      const total = floats.reduce((a, f) => a + f.trajectory.length, 0);
      return {
        lines: [
          `Where each float was every time it came up, one position per cycle, for up to its last 15 cycles (about 150 days of drifting, at one cycle every 10 days).`,
          `${total.toLocaleString('en-US')} positions across ${n} floats. They are what the drift replay draws.`,
        ],
      };
    }
    case 'temp': {
      const p = shallowest(float);
      return {
        lines: [
          `The shallowest of this profile's ${float.depthProfile.length.toLocaleString('en-US')} readings, taken ${num(p)} dbar down (about ${metres(p)} m) on ${utcDay(float.time)}.`,
          'Argo temperature sensors are accurate to about ±0.002°C.',
        ],
        link: { href: 'https://argo.ucsd.edu/data/data-faq/', text: 'Argo data FAQ' },
      };
    }
    case 'depth':
      return {
        lines: [
          `The deepest of this profile's ${float.depthProfile.length.toLocaleString('en-US')} readings. Floats measure pressure, not depth: one decibar is about one metre of seawater, so this is roughly ${metres(float.maxDepthDbar)} m down.`,
          'Argo pressure sensors are accurate to about ±2.4 dbar.',
        ],
        link: { href: 'https://argo.ucsd.edu/data/data-faq/', text: 'Argo data FAQ' },
      };
    case 'time':
      return {
        lines: [
          `The profile's own timestamp on the server: ${utcDay(float.time)}, ${utcClock(float.time)} UTC.`,
          'The log shows the UTC date, so it reads the same wherever you are.',
        ],
      };
    case 'age': {
      const { daysSince } = getFleetStatus(float, now);
      const passed = daysSince < 1 ? 'Less than a day passed'
        : `${daysSince} whole ${daysSince === 1 ? 'day' : 'days'} passed`;
      if (float.liveServer) {
        return {
          lines: [
            `${passed} between this profile, at ${utcClock(float.time)} UTC on ${utcDay(float.time)}, and now. It was read live from the float's newest file on the ${float.liveServer}.`,
            'A float comes up about every 10 days, so up to 15 days counts as on schedule, up to 30 as overdue, and anything longer as gone quiet.',
          ],
        };
      }
      return {
        lines: [
          `${passed} between this profile, at ${utcClock(float.time)} UTC on ${utcDay(float.time)}, and the moment the data on this page was collected${meta.generatedAt ? ` (${utcDay(meta.generatedAt)})` : ''}.`,
          'A float comes up about every 10 days, so up to 15 days counts as on schedule, up to 30 as overdue, and anything longer as gone quiet. It is measured from the data snapshot, not today, so it stays true.',
        ],
      };
    }
    default:
      return null;
  }
}

const FLOAT_KEYS = new Set(['temp', 'depth', 'time', 'age']);

// `floats` are the featured floats (the numbers above the map); `lookup`
// also has any fleet float opened from the map.
export function wireProvenance(floats, lookup = floats) {
  const meta = getDatasetMeta();
  const used = SERVERS.find((s) => s.source === meta.source);

  const pop = document.createElement('div');
  pop.className = 'oa-src-pop oa-how-pop';
  pop.id = 'oa-how-pop';
  pop.hidden = true;
  pop.tabIndex = -1;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'How we know this number');

  let openBtn = null;

  const place = () => {
    if (!openBtn) return;
    const r = openBtn.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const gap = 8;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    const below = r.bottom + gap;
    // Below the number unless it would run off the bottom and there's
    // room above that stays clear of the sticky top bar.
    const top = below + h > window.innerHeight - 12 && r.top - gap - h > 64 ? r.top - gap - h : below;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  };

  const close = (refocus) => {
    if (!openBtn) return;
    openBtn.setAttribute('aria-expanded', 'false');
    if (refocus) openBtn.focus();
    openBtn = null;
    pop.hidden = true;
  };

  const open = (btn, viaKeyboard) => {
    const key = btn.dataset.how;
    const float = FLOAT_KEYS.has(key) ? lookup.find((f) => f.wmo === selectedFloatId.value) : null;
    if (FLOAT_KEYS.has(key) && !float) return;
    const said = explain(key, { floats, meta, float, now: float?.liveServer ? new Date() : snapshotDate() });
    if (!said) return;

    close(false);
    const title = document.createElement('p');
    title.className = 'oa-src-pop-title';
    title.textContent = 'How do we know?';
    const body = said.lines.map((t) => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    });
    const foot = document.createElement('p');
    foot.className = 'oa-how-pop-foot';
    foot.append(`From ${used ? used.name : meta.source}${meta.generatedAt ? `, saved ${utcDay(meta.generatedAt)}` : ''}.`);
    const links = [];
    if (float && meta.source === 'live ERDDAP') links.push({ href: rawReadingsUrl(float), text: 'Raw readings' });
    if (said.link) links.push(said.link);
    links.forEach((link, i) => {
      const a = document.createElement('a');
      a.href = link.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = `${link.text} ↗`;
      foot.append(i ? ' · ' : ' ', a);
    });
    pop.replaceChildren(title, ...body, foot);

    // In fullscreen only the map window is drawn, so the popover goes there.
    const host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    if (pop.parentNode !== host) host.appendChild(pop);
    openBtn = btn;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', pop.id);
    pop.hidden = false;
    place();
    if (viaKeyboard) pop.focus();
  };

  const onClick = (e) => {
    const btn = e.target.closest?.('.oa-how');
    if (btn) {
      e.stopPropagation();
      if (btn === openBtn) close(false);
      else open(btn, e.detail === 0);
      return;
    }
    if (openBtn && !pop.contains(e.target)) close(false);
  };
  const onKey = (e) => { if (e.key === 'Escape' && openBtn) close(true); };
  let frame = 0;
  const onMove = () => {
    if (!openBtn) return;
    if (!openBtn.isConnected) { close(false); return; }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };

  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('scroll', onMove, { passive: true, capture: true });
  window.addEventListener('resize', onMove);
  const offFs = onFullscreenChange(() => close(false));
  // A new float redraws the log, so an open note about the old one goes.
  const offSel = effect(() => {
    selectedFloatId.value;
    if (openBtn && FLOAT_KEYS.has(openBtn.dataset.how)) close(false);
  });

  return () => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', onMove, { capture: true });
    window.removeEventListener('resize', onMove);
    cancelAnimationFrame(frame);
    offFs();
    offSel();
    pop.remove();
  };
}
