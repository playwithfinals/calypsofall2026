import { checkArgoServers } from '../serverStatus.functions';
import { getDatasetMeta } from '../data/index.js';

// The status line under the map. Click it to open the "Data servers" panel:
// the three public Argo servers with whether each answers right now, and a
// switch for which one live answers use (saved in this browser). Re-checks
// every 5 minutes while the tab is visible.

const CHOICES = [
  ['auto', 'Automatic'],
  ['erddap', 'ERDDAP'],
  ['gdac', 'GDAC'],
  ['s3', 'S3 mirror'],
  ['snapshot', 'Snapshot only'],
];

export function getServerChoice() {
  try {
    const v = localStorage.getItem('oa-server');
    return CHOICES.some(([id]) => id === v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function wireLiveStatus(el) {
  if (!el) return () => {};
  const meta = getDatasetMeta();
  const day = meta.generatedAt
    ? new Date(`${meta.generatedAt}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    : null;
  const snapshot = day ? `map data from ${day}, refreshed weekly` : 'map data refreshed weekly';

  el.innerHTML = `
    <button type="button" class="oa-live-line" aria-expanded="false" aria-controls="oa-servers">
      <span class="oa-live-dot" aria-hidden="true"></span><span class="oa-live-text">Checking the Argo servers…</span>
      <span class="oa-live-more">Servers <span aria-hidden="true">▾</span></span>
    </button>
    <div id="oa-servers" class="oa-servers" hidden>
      <ul class="oa-servers-list"></ul>
      <fieldset class="oa-servers-pick">
        <legend>Live answers use</legend>
        ${CHOICES.map(([id, label]) => `<label><input type="radio" name="oa-server" value="${id}"> ${label}</label>`).join('')}
      </fieldset>
      <p class="oa-servers-note">All three serve the same Argo data. ERDDAP answers queries; the GDAC holds the original files; the S3 mirror is a copy of the GDAC and can run a cycle or two behind. Automatic tries them in that order. Checked every 5 minutes.</p>
    </div>`;
  const line = el.querySelector('.oa-live-line');
  const text = el.querySelector('.oa-live-text');
  const panel = el.querySelector('.oa-servers');
  const list = el.querySelector('.oa-servers-list');
  const radios = [...el.querySelectorAll('input[name="oa-server"]')];
  let servers = null;
  let stopped = false;

  function render() {
    const choice = getServerChoice();
    radios.forEach((r) => { r.checked = r.value === choice; });
    if (!servers) return;
    const inUse = choice === 'snapshot' ? null
      : choice === 'auto' ? servers.find((s) => s.ok) || null
      : servers.find((s) => s.id === choice);
    list.innerHTML = '';
    for (const s of servers) {
      const li = document.createElement('li');
      li.dataset.state = s.ok ? 'ok' : 'down';
      li.innerHTML = '<span class="oa-live-dot" aria-hidden="true"></span>';
      const name = document.createElement('span');
      name.className = 'oa-servers-name';
      name.textContent = s.name;
      const state = document.createElement('span');
      state.className = 'oa-servers-state';
      state.textContent = s.ok ? `connected · ${(s.ms / 1000).toFixed(1)} s` : 'not answering';
      li.append(name, state);
      if (inUse && s.id === inUse.id) {
        const tag = document.createElement('span');
        tag.className = 'oa-servers-inuse';
        tag.textContent = 'in use';
        li.append(tag);
      }
      list.append(li);
    }
    if (choice === 'snapshot') {
      el.dataset.state = 'idle';
      text.textContent = `Snapshot only · answers use the ${snapshot.replace(', refreshed weekly', '')}`;
    } else if (inUse && inUse.ok) {
      el.dataset.state = 'ok';
      text.textContent = `Connected to ${inUse.name} · answers use the latest readings · ${snapshot}`;
    } else {
      el.dataset.state = 'down';
      text.textContent = `${inUse ? inUse.name : 'Argo servers'} not answering · answers use the ${snapshot.replace(', refreshed weekly', '')}`;
    }
  }

  async function check() {
    if (stopped || document.hidden) return;
    try {
      const res = await checkArgoServers();
      if (stopped) return;
      servers = res.servers;
    } catch {
      if (stopped) return;
      servers = servers || [];
      el.dataset.state = 'down';
      text.textContent = `Status unavailable · ${snapshot}`;
      return;
    }
    render();
  }

  const onLine = () => {
    panel.hidden = !panel.hidden;
    line.setAttribute('aria-expanded', String(!panel.hidden));
  };
  const onPick = (e) => {
    if (e.target.name !== 'oa-server') return;
    try { localStorage.setItem('oa-server', e.target.value); } catch { /* storage off */ }
    render();
  };
  line.addEventListener('click', onLine);
  panel.addEventListener('change', onPick);
  el.dataset.state = 'checking';
  render();
  check();
  const timer = setInterval(check, 5 * 60 * 1000);
  const onVisible = () => { if (!document.hidden) check(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    el.textContent = '';
  };
}
