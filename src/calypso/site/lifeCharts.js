import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { getWholeLife } from '../ask/wholeLife.functions';

// "Its whole life": the graphs of every dive the picked float has made
// (charts.js), under its details. The server reads them from the float's
// Argo file when someone picks it.

const kept = new Map(); // wmo → promise; the PDF uses the same readings

export function getLife(f) {
  if (!kept.has(f.wmo)) {
    const asked = getWholeLife({ data: { wmo: f.wmo, dac: f.dac } }).catch(() => null);
    kept.set(f.wmo, asked);
    asked.then((life) => { if (!life) kept.delete(f.wmo); }); // try again next time
    if (kept.size > 8) kept.delete(kept.keys().next().value);
  }
  return kept.get(f.wmo);
}

// After a float has surfaced again, its graphs are read again.
export const forgetLife = (wmo) => kept.delete(wmo);

const month = (t) => new Date(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const lifeSpan = ({ dives }) => `${dives.length} ${dives.length === 1 ? 'dive' : 'dives'}, ${month(dives[0].time)} to ${month(dives.at(-1).time)}`;

export function wireLifeCharts(inspector, floats) {
  if (!inspector) return () => {};
  const box = document.createElement('section');
  box.className = 'oa-drift oa-life';
  box.hidden = true;
  box.innerHTML = `
    <div class="oa-drift-head"><span class="oa-drift-title">Its whole life</span><span class="oa-drift-hint"></span></div>
    <div class="oa-life-charts"></div>
    <p class="oa-src-line"></p>`;
  inspector.appendChild(box);
  const hint = box.querySelector('.oa-drift-hint');
  const grid = box.querySelector('.oa-life-charts');
  const foot = box.querySelector('.oa-src-line');

  let wanted = null;
  async function show(f) {
    hint.textContent = 'Reading every dive from the Argo archive… (a few seconds, up to half a minute for the biggest files)';
    grid.replaceChildren();
    foot.replaceChildren();
    // Going from float to float with the arrow keys reads only the last one.
    await new Promise((done) => setTimeout(done, 400));
    if (wanted !== f.wmo) return; // moved on to another float
    const life = await getLife(f);
    if (wanted !== f.wmo) return;
    if (!life) {
      hint.textContent = 'Couldn’t read this float’s dives from the Argo archive. ';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'oa-pill';
      again.textContent = 'Try again';
      again.addEventListener('click', () => show(f));
      hint.append(again);
      return;
    }
    const { lifeCharts, toSvg } = await import('./charts.js');
    if (wanted !== f.wmo) return;
    hint.textContent = lifeSpan(life);
    for (const d of lifeCharts(life)) {
      const fig = document.createElement('figure');
      const h = document.createElement('h3');
      h.textContent = d.title;
      const cap = document.createElement('figcaption');
      cap.textContent = d.caption;
      fig.innerHTML = toSvg(d); // our own shapes and numbers
      fig.prepend(h);
      fig.append(cap);
      grid.append(fig);
    }
    const a = document.createElement('a');
    a.href = `https://data-argo.ifremer.fr/dac/${life.file}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'one Argo file ↗';
    const down = life.dives.filter((d) => d.down).length;
    foot.append(`Worked out from ${life.readings.toLocaleString('en-US')} readings in `, a, ', only those flagged good or probably good. Density is computed with TEOS-10, the international standard. Where readings are more than 150 dbar apart, the graph is left blank.', down ? ` ${down} of the dives ${down === 1 ? 'was' : 'were'} measured on the way down, because ${down === 1 ? 'it has' : 'they have'} no good readings from the way up.` : '');
  }

  const stop = effect(() => {
    const f = floats.find((x) => x.wmo === selectedFloatId.value);
    box.hidden = !f;
    if (f?.wmo === wanted) return;
    wanted = f?.wmo ?? null;
    grid.replaceChildren();
    if (f) show(f);
  });
  return () => { wanted = null; stop(); box.remove(); };
}
