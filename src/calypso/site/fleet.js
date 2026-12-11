import { getFleet, getFleetFloat, getRecords } from '../fleet.functions';
import { selectedFloatId } from '../state/store.js';

// The whole Argo fleet on the map: every float that surfaced in the last
// 7 days, from the Argo GDAC's own index (via fleet.functions.ts). The line
// under the map says how many there are. Clicking a dot loads that float's
// newest profile file from the GDAC and opens it in the float log, like
// the featured floats.
//
// `floats` is the list the float log, drift replay and sources look floats
// up in; a loaded fleet float is added to it. `onRows(rows)` hands the
// fleet to the map. `recordsEl` gets this week's robot records; tapping
// one calls `focus(lon, lat)` to zoom the map there and opens the float.
export function wireFleet(el, floats, onRows, { recordsEl = null, focus = () => {} } = {}) {
  let stopped = false;
  let count = 0;
  const text = (state, msg) => {
    if (!el || stopped) return;
    el.dataset.state = state;
    el.innerHTML = '<span class="oa-live-dot" aria-hidden="true"></span><span class="oa-live-text" role="status"></span>';
    el.querySelector('.oa-live-text').textContent = msg;
  };
  const idle = () =>
    text('ok', `${count.toLocaleString('en-US')} Argo floats surfaced in the last 7 days, live from the Argo GDAC. Tap any dot to read its newest profile.`);

  text('checking', 'Finding every Argo float that surfaced this week…');
  getFleet()
    .then((res) => {
      if (stopped) return;
      count = res.floats.length;
      onRows(res.floats);
      idle();
      // The records come second, so the dots never wait for them. If they
      // fail, the strip just stays empty.
      getRecords().then((r) => { if (!stopped) showRecords(r.records); }, () => {});
    })
    .catch(() => text('down', 'The Argo fleet index didn’t load right now. The featured floats below still work.'));

  let pending = 0;
  async function pick(wmo) {
    if (floats.some((f) => f.wmo === wmo)) {
      selectedFloatId.value = wmo;
      return;
    }
    const mine = ++pending;
    text('checking', `Reading float ${wmo}’s newest profile from the Argo GDAC…`);
    try {
      const res = await getFleetFloat({ data: { wmo } });
      if (stopped || mine !== pending) return;
      if ('error' in res) {
        text('down', res.error);
        return;
      }
      floats.push({ ...res.float, liveServer: 'Argo GDAC (Ifremer)' });
      selectedFloatId.value = wmo;
      idle();
    } catch {
      if (mine === pending) text('down', `Couldn’t load float ${wmo} right now. Try again in a moment.`);
    }
  }

  // Each record: { value, label, wmo, lat, lon }, from the server.
  function showRecords(records) {
    if (!recordsEl || !records?.length) return;
    const head = document.createElement('p');
    head.className = 'oa-records-head';
    head.textContent = 'This week\u2019s robot records';
    const list = document.createElement('div');
    list.className = 'oa-records-list';
    for (const { value, label, wmo, lat, lon } of records) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'oa-record';
      const v = document.createElement('span');
      v.className = 'oa-record-value';
      v.textContent = value;
      const l = document.createElement('span');
      l.className = 'oa-record-label';
      l.textContent = label;
      const w = document.createElement('span');
      w.className = 'oa-record-float';
      w.textContent = `Float ${wmo} \u2192`;
      b.append(v, l, w);
      b.addEventListener('click', () => {
        focus(lon, lat);
        pick(wmo);
      });
      list.appendChild(b);
    }
    recordsEl.replaceChildren(head, list);
  }

  return {
    pick,
    dispose: () => {
      stopped = true;
      if (el) el.textContent = '';
      if (recordsEl) recordsEl.textContent = '';
    },
  };
}
