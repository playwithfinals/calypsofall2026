import { fillYears, saveFloat } from './save.js';

// The pop-up on the data page that asks which file you want for a float: the
// report or its readings, from all its dives or one year. Labs get a link to
// Argo's own file, so nothing of ours stands between them and the data.
export function wireDownload() {
  const box = document.createElement('dialog');
  box.className = 'oa-save';
  box.setAttribute('aria-labelledby', 'oa-save-title');
  box.innerHTML = `
    <button type="button" class="oa-panel-close" aria-label="Close">×</button>
    <h2 id="oa-save-title"></h2>
    <select aria-label="Which dives"></select>
    <div class="oa-save-types">
      <button type="button" data-type="pdf"><b>PDF</b><span>A report on all these dives, to read</span></button>
      <button type="button" data-type="csv"><b>CSV</b><span></span></button>
    </div>
    <p class="oa-save-note" aria-live="polite"></p>
    <p class="oa-save-lab">For a lab or a paper, use <a target="_blank" rel="noopener">Argo’s original file</a> (NetCDF): every dive, with Argo’s own quality flags and error estimates.</p>`;
  document.body.appendChild(box);
  const years = box.querySelector('select');
  const note = box.querySelector('.oa-save-note');
  let float = null;
  let turn = 0; // a slow download must not hold up the next float

  const describe = () => {
    box.querySelector('[data-type=csv] span').textContent = `One dive: every reading of ${years.value ? `its last in ${years.value}` : 'its newest'}, for Excel or code`;
    note.textContent = '';
  };

  const lock = (on) => box.querySelectorAll('[data-type], select').forEach((b) => { b.disabled = on; });
  async function save(type) {
    const mine = turn;
    lock(true);
    await saveFloat(float, type, years.value, (t) => { if (mine === turn) note.textContent = t; });
    if (mine === turn) lock(false);
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    // A click on the dark area around the pop-up lands on the dialog itself.
    if (e.target === box || b?.className === 'oa-panel-close') box.close();
    else if (b) save(b.dataset.type);
  });
  years.addEventListener('change', describe);

  return {
    open(f) {
      float = f;
      turn++;
      lock(false);
      const full = document.fullscreenElement || document.webkitFullscreenElement;
      (full || document.body).appendChild(box);
      box.querySelector('h2').textContent = `Download float ${f.wmo}`;
      box.querySelector('.oa-save-lab a').href = `https://data-argo.ifremer.fr/dac/${f.dac}/${f.wmo}/${f.wmo}_prof.nc`;
      fillYears(years, f);
      describe();
      box.showModal();
    },
    dispose: () => box.remove(),
  };
}
