import { fillYears, saveFloat } from './save.js';

// The pop-up on the data page that asks which file you want for a float: the
// report or its readings, from all its dives or one year.
export function wireDownload() {
  const box = document.createElement('dialog');
  box.className = 'oa-save';
  box.setAttribute('aria-labelledby', 'oa-save-title');
  box.innerHTML = `
    <button type="button" class="oa-panel-close" aria-label="Close">×</button>
    <h2 id="oa-save-title"></h2>
    <select aria-label="Which dives"></select>
    <div class="oa-save-types">
      <button type="button" data-type="pdf"><b>PDF</b><span>A report with its graphs, to read</span></button>
      <button type="button" data-type="csv"><b>CSV</b><span></span></button>
    </div>
    <p class="oa-save-note" aria-live="polite"></p>`;
  document.body.appendChild(box);
  const years = box.querySelector('select');
  const note = box.querySelector('.oa-save-note');
  let float = null;

  const describe = () => {
    box.querySelector('[data-type=csv] span').textContent = `Every reading of its ${years.value ? `last dive of ${years.value}` : 'newest dive'}, for Excel or code`;
    note.textContent = '';
  };

  async function save(type) {
    const controls = box.querySelectorAll('[data-type], select');
    controls.forEach((b) => { b.disabled = true; });
    const f = float;
    await saveFloat(f, type, years.value, (t) => { if (f === float) note.textContent = t; });
    controls.forEach((b) => { b.disabled = false; });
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
      const full = document.fullscreenElement || document.webkitFullscreenElement;
      (full || document.body).appendChild(box);
      box.querySelector('h2').textContent = `Download float ${f.wmo}`;
      fillYears(years, f);
      describe();
      box.showModal();
    },
    dispose: () => box.remove(),
  };
}
