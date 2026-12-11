import { getFleet, getFleetFloat } from '../fleet.functions';
import { selectedFloatId } from '../state/store.js';

// The whole Argo fleet on the map: every float that surfaced in the last
// 7 days, from the Argo GDAC's own index (via fleet.functions.ts). The line
// under the map says how many there are. Clicking a dot loads that float's
// newest profile file from the GDAC and opens it in the float log, like
// the featured floats.
//
// `floats` is the list the float log, drift replay and sources look floats
// up in; a loaded fleet float is added to it. `onRows(rows)` hands the
// fleet to the map.
export function wireFleet(el, floats, onRows) {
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

  return {
    pick,
    dispose: () => {
      stopped = true;
      if (el) el.textContent = '';
    },
  };
}
