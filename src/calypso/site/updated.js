// The clock at the top of the page: how long ago the daily data job ran
// (`iso`, from public/data/fleet.json), e.g. "Data updated 3 hours ago".
// Ticks every minute; the exact time is in the tooltip.
export function wireUpdated(el, iso) {
  const at = new Date(iso);
  if (!el || Number.isNaN(at.getTime())) return () => {};
  const tick = () => {
    const min = Math.max(0, Math.round((Date.now() - at) / 60000));
    const ago = min < 1 ? 'just now'
      : min < 60 ? `${min} min ago`
      : min < 48 * 60 ? `${Math.round(min / 60)} ${Math.round(min / 60) === 1 ? 'hour' : 'hours'} ago`
      : `${Math.round(min / 1440)} days ago`;
    el.textContent = `Data updated ${ago}`;
  };
  el.title = `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC. Updated every day by a GitHub workflow.`;
  tick();
  const id = setInterval(tick, 60_000);
  return () => { clearInterval(id); el.textContent = ''; };
}
