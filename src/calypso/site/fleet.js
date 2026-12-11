import { getFleetFloat } from '../fleet.functions';
import { selectedFloatId } from '../state/store.js';
import { fetchDataFile } from '../data/remote.js';

// The Argo fleet on the map: one float per 10-degree square, from the
// floats that surfaced in the last 7 days with readings flagged good
// (public/data/fleet.json, rebuilt every morning by scripts/build-fleet.ts).
// Rows are [wmo, lat, lon, day, file]. Tapping a dot opens that float's
// newest profile, read live from the Argo GDAC; `el` says so while it
// loads, or if it fails, and is empty otherwise.
//
// `floats` is the list the float log, drift replay and sources look floats
// up in; a tapped float is added to it. `onRows(rows)` hands the fleet to
// the map; `onUpdated(iso)` gets the time the data job made the file.
export function wireFleet(el, floats, onRows, onUpdated = () => {}) {
  let stopped = false;
  const files = new Map(); // wmo -> profile file
  const text = (state, msg) => {
    if (!el || stopped) return;
    el.dataset.state = state;
    el.innerHTML = '<span class="oa-live-dot" aria-hidden="true"></span><span class="oa-live-text" role="status"></span>';
    el.querySelector('.oa-live-text').textContent = msg;
  };
  const clear = () => { if (el && !stopped) el.textContent = ''; };

  fetchDataFile('public/data/fleet.json', { fallback: '/data/fleet.json' }).then((data) => {
    if (stopped || !Array.isArray(data?.floats)) return;
    for (const r of data.floats) files.set(r[0], r[4]);
    onRows(data.floats);
    onUpdated(data.generated_at);
  });

  let pending = 0;
  async function pick(wmo) {
    if (floats.some((f) => f.wmo === wmo)) {
      selectedFloatId.value = wmo;
      return;
    }
    const file = files.get(wmo);
    if (!file) return;
    const mine = ++pending;
    text('checking', `Opening float ${wmo}’s newest profile from the Argo GDAC…`);
    try {
      const res = await getFleetFloat({ data: { wmo, file } });
      if (stopped || mine !== pending) return;
      if ('error' in res) {
        text('down', res.error);
        return;
      }
      floats.push({ ...res.float, liveServer: 'Argo GDAC (Ifremer)' });
      selectedFloatId.value = wmo;
      clear();
    } catch {
      if (mine === pending) text('down', `Couldn’t open float ${wmo} right now. Try again in a moment.`);
    }
  }

  return {
    pick,
    dispose: () => {
      stopped = true;
      if (el) el.textContent = '';
    },
  };
}
