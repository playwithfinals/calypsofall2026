// "Full chart" in the float log: the float's matplotlib figure
// (public/figures/floats/<wmo>.svg, drawn by pipeline/make_figures.py from
// the weekly snapshot) in a dialog: temperature, salinity and density
// against pressure, with the mixed layer marked.

let dialog = null;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'oa-ride oa-chart';
  document.body.appendChild(dialog);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('.oa-ride-close')) dialog.close();
  });
  return dialog;
}

const day = (iso) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// `snapshotTime` is the profile the chart was drawn from; if the float log
// now shows a newer live one, the dialog says so.
export function openFullChart(f, snapshotTime) {
  const d = ensureDialog();
  d.setAttribute('aria-label', `Full chart for float ${f.wmo}`);
  const newer = snapshotTime && f.time.slice(0, 10) !== snapshotTime.slice(0, 10);
  d.innerHTML = `
    <div class="oa-ride-head">
      <span class="oa-ride-title">Float ${f.wmo}, full profile</span>
      <button type="button" class="oa-ride-close" aria-label="Close">×</button>
    </div>
    <a class="oa-chart-link" href="/figures/floats/${f.wmo}.svg" target="_blank" rel="noopener" title="Open full size">
      <img class="oa-chart-img" alt="Temperature, salinity and density against pressure for float ${f.wmo}, with its mixed layer shaded" src="/figures/floats/${f.wmo}.svg" width="900" height="520">
    </a>
    <p class="oa-chart-tap">Tap the chart to open it full size.</p>
    <p class="oa-ride-foot">Drawn in Python (matplotlib, TEOS-10 with GSW) from the weekly snapshot${snapshotTime ? `, profile of ${day(snapshotTime)}` : ''}.${
      newer ? ` The float log shows a newer live profile, from ${day(f.time)}.` : ''
    } Redrawn every week by <code>pipeline/make_figures.py</code>.</p>`;
  const img = d.querySelector('img');
  img.addEventListener('error', () => {
    img.closest('a').replaceWith(Object.assign(document.createElement('p'), {
      className: 'oa-chart-missing',
      textContent: 'This float’s chart hasn’t been drawn yet. It will be after the next weekly data refresh.',
    }));
  });
  d.showModal();
}
