import { checkArgoServer } from '../serverStatus.functions';
import { getDatasetMeta } from '../data/index.js';

// The status line under the map: whether the Argo server that live answers
// use is reachable, and how old the map's snapshot is. Re-checks every 5
// minutes while the tab is visible.
export function wireLiveStatus(el) {
  if (!el) return () => {};
  const meta = getDatasetMeta();
  const day = meta.generatedAt
    ? new Date(`${meta.generatedAt}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    : null;
  const snapshot = day ? `map data from ${day}, refreshed weekly` : 'map data refreshed weekly';
  let stopped = false;

  function render(state, text) {
    el.dataset.state = state;
    el.innerHTML = '<span class="oa-live-dot" aria-hidden="true"></span>';
    el.append(text);
  }

  async function check() {
    if (stopped || document.hidden) return;
    try {
      const s = await checkArgoServer();
      if (stopped) return;
      if (s.ok) render('ok', `Argo server (Ifremer ERDDAP) connected · answers use the latest readings · ${snapshot}`);
      else render('down', `Argo server not answering right now · answers use the ${snapshot.replace(', refreshed weekly', '')}`);
    } catch {
      if (!stopped) render('down', `Status unavailable · ${snapshot}`);
    }
  }

  render('checking', `Checking the Argo server… · ${snapshot}`);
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
