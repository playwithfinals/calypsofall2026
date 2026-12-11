import { checkArgoServers } from '../serverStatus.functions';
import { refreshFloats } from '../liveData.functions';
import { getDatasetMeta } from '../data/index.js';

// The server bar under the map: pick an Argo server and press Update to
// load every float's latest profile from it. The page does one update on
// load with the saved choice, so the map shows today's data. "Weekly
// snapshot" goes back to the data file. The choice is also used by "Ask
// this float", and is saved in this browser.

const CHOICES = [
  ['auto', 'Automatic'],
  ['erddap', 'Ifremer ERDDAP'],
  ['gdac', 'Argo GDAC'],
  ['s3', 'GDAC mirror (S3)'],
  ['snapshot', 'Weekly snapshot'],
];

export function getServerChoice() {
  try {
    const v = localStorage.getItem('oa-server');
    return CHOICES.some(([id]) => id === v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

const shortDay = (iso) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const clock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

// onData(updated, checkedAt) gets the floats a server had newer profiles
// for ([] means back to the snapshot).
export function wireLiveStatus(el, { onData } = {}) {
  if (!el) return () => {};
  const meta = getDatasetMeta();
  const snap = meta.generatedAt ? `the ${shortDay(meta.generatedAt)} snapshot` : 'the snapshot';

  el.innerHTML = `
    <span class="oa-live-dot" aria-hidden="true"></span>
    <span class="oa-live-text" role="status">Checking the Argo servers…</span>
    <span class="oa-live-controls">
      <label class="oa-live-label" for="oa-server-pick">Data from</label>
      <select id="oa-server-pick" class="oa-live-select">
        ${CHOICES.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
      </select>
      <button type="button" class="oa-pill oa-live-update">Update</button>
    </span>`;
  const text = el.querySelector('.oa-live-text');
  const select = el.querySelector('select');
  const button = el.querySelector('.oa-live-update');
  const labels = Object.fromEntries(CHOICES);
  let stopped = false;
  let busy = false;
  select.value = getServerChoice();

  const show = (state, msg) => {
    el.dataset.state = state;
    text.textContent = msg;
  };

  // Marks each server in the list as answering or not, with its speed.
  async function annotate() {
    try {
      const { servers } = await checkArgoServers();
      if (stopped) return;
      for (const s of servers) {
        const opt = select.querySelector(`option[value="${s.id}"]`);
        if (opt) opt.textContent = `${labels[s.id]} · ${s.ok ? `${(s.ms / 1000).toFixed(1)} s` : 'not answering'}`;
      }
    } catch {
      /* the list just stays without speeds */
    }
  }

  async function update() {
    if (busy || stopped) return;
    const choice = select.value;
    try { localStorage.setItem('oa-server', choice); } catch { /* storage off */ }
    if (choice === 'snapshot') {
      onData?.([], null);
      show('idle', `Showing ${snap}, the data file the site ships with.`);
      return;
    }
    busy = true;
    button.disabled = true;
    show('checking', `Asking ${choice === 'auto' ? 'the Argo servers' : labels[choice]} for every float’s latest profile…`);
    try {
      const res = await refreshFloats({ data: { source: choice } });
      if (stopped) return;
      if ('error' in res) {
        show('down', res.error);
        return;
      }
      onData?.(res.updated, res.checkedAt);
      const at = clock(new Date(res.checkedAt));
      const n = res.updated.length;
      const who = choice === 'auto' ? 'The Argo servers' : labels[choice];
      if (res.unreachable === res.checked) {
        show('down', `${who} didn’t answer · showing ${snap} · try another server`);
      } else if (!n) {
        show('ok', `${choice === 'auto' ? 'Argo servers' : labels[choice]}: no profiles newer than ${snap} yet · checked ${at}`);
      } else {
        const names = [...new Set(res.updated.map((u) => u.server))].join(', ');
        const newest = res.updated.map((u) => u.time).sort().at(-1);
        const missed = res.unreachable ? ` · ${res.unreachable} not reached` : '';
        show('ok', `Live from ${names} · ${n} of ${res.checked} floats have a newer profile, latest ${shortDay(newest)}${missed} · checked ${at}`);
      }
    } catch {
      if (!stopped) show('down', `Couldn’t reach the server · showing ${snap}`);
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  button.addEventListener('click', update);
  annotate();
  update();
  return () => {
    stopped = true;
    el.textContent = '';
  };
}
