import { selectedFloatId } from '../state/store.js';
import { fetchDataFile } from '../data/remote.js';
import { toFloat } from '../data/index.js';
import { getPastDive } from '../ask/pastDive.functions';

// The date button at the top right, the only place on the page to change the
// date. It shows where today's 100 floats were in earlier months: one stop
// per month since the first of them was launched, and today at the end. It
// puts that month's dives in `floats`, the one list the whole page reads, and
// `onChange` redraws the map. Positions and surface temperatures are in
// public/data/history.json (scripts/build-history.ts); the rest of a dive is
// read from the Argo archive when someone picks the float.

const named = (month) => new Date(`${month}-01T00:00:00Z`)
  .toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const past = ([wmo, cycle, dac, time, lat, lon, temp]) => ({
  wmo, cycle, dac, time, lat, lon,
  surfaceTempC: temp,
  past: true,
  depthProfile: null, // not read yet
  trajectory: [],
});

export function wireTimeMachine(box, floats, onChange) {
  if (!box || !floats.length) return { pick: (wmo) => { selectedFloatId.value = wmo; }, dispose: () => {} };
  const range = box.querySelector('input');
  const out = box.querySelector('output');
  const back = box.querySelector('.oa-time-back');
  const btn = box.querySelector('.oa-time-btn');
  const card = box.querySelector('.oa-time-card');
  const note = document.getElementById('oa-time-note');
  const today = [...floats];
  let months = [];
  let shown = -1;
  let wanted = null; // the past float being read

  function show(i) {
    if (i === shown) return;
    shown = i;
    wanted = null;
    selectedFloatId.value = null;
    const m = months[i];
    floats.splice(0, floats.length, ...(m ? m.floats.map(past) : today));
    out.textContent = m ? named(m.month) : 'Today';
    btn.querySelector('span').textContent = out.textContent;
    btn.classList.toggle('is-past', !!m);
    range.setAttribute('aria-valuetext', out.textContent);
    note.textContent = m
      ? `${named(m.month)}: where ${m.floats.length} of today’s ${today.length} floats came up. ${m.floats.length < today.length ? 'The rest weren’t launched yet, or have no good reading for that month.' : ''}`.trim()
      : '';
    back.hidden = !m;
    onChange(!!m);
    // Changed from further up or down the page: go and see it.
    const map = document.getElementById('map');
    const { top, bottom } = map.getBoundingClientRect();
    if (top > window.innerHeight - 200 || bottom < 200) map.scrollIntoView({ block: 'center' });
  }

  // Reads a past float's whole dive, if it isn't here yet. False if Argo
  // doesn't answer.
  async function read(f) {
    if (f.depthProfile) return true;
    const row = await getPastDive({ data: { wmo: f.wmo, cycle: f.cycle, dac: f.dac } }).catch(() => null);
    if (row) Object.assign(f, toFloat(row), { lat: f.lat, lon: f.lon });
    return !!row;
  }

  // Opens a float; a past one is read from the archive first.
  async function pick(wmo, scroll = true) {
    const f = floats.find((x) => x.wmo === wmo);
    wanted = f ?? null;
    if (f && !f.depthProfile) {
      const was = note.textContent;
      note.textContent = `Reading float ${wmo}’s dive from the Argo archive…`;
      const ok = await read(f);
      if (wanted !== f) return; // moved on to another float or month
      if (!ok) { note.textContent = `Couldn’t read float ${wmo}’s dive from the Argo archive. Try again in a moment.`; return; }
      note.textContent = was;
    }
    selectedFloatId.value = f ? wmo : null;
    // Go straight to what it measured (in fullscreen the log is on the map).
    if (f && scroll && !document.fullscreenElement) document.getElementById('oa-inspector')?.scrollIntoView();
  }

  const onInput = () => show(Number(range.value));
  const open = (yes) => {
    card.hidden = !yes;
    btn.setAttribute('aria-expanded', String(yes));
    if (yes) range.focus();
  };
  const onClick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === btn) { open(card.hidden); return; }
    range.value = b === back ? range.max : String(Number(range.value) + Number(b.dataset.step));
    if (b === back) range.focus(); // the button is about to disappear
    onInput();
  };
  const onDoc = (e) => { if (!box.contains(e.target)) open(false); };
  const onKey = (e) => { if (e.key === 'Escape' && !card.hidden) { open(false); btn.focus(); } };
  range.addEventListener('input', onInput);
  box.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDoc);
  document.addEventListener('keydown', onKey);

  let gone = false;
  fetchDataFile('public/data/history.json', { fallback: '/data/history.json' }).then((file) => {
    if (gone || !Array.isArray(file) || !file.length) return;
    // Only the floats on today's map.
    const on = new Set(today.map((f) => f.wmo));
    months = file.map((m) => ({ ...m, floats: m.floats.filter(([wmo]) => on.has(wmo)) })).filter((m) => m.floats.length);
    if (!months.length) return;
    box.querySelector('label').textContent = `Where these floats were, back to ${named(months[0].month)}`;
    range.max = String(months.length);
    range.value = range.max;
    shown = months.length;
    box.hidden = false;
  });

  return {
    pick,
    read,
    label: () => out.textContent,
    // Every month's dives, of one float or (null) of all.
    months: (wmo) => months.flatMap((m) => m.floats.map(past)).filter((f) => !wmo || f.wmo === wmo).sort((a, b) => a.wmo - b.wmo),
    dispose: () => {
      gone = true;
      wanted = null;
      box.hidden = true;
      range.removeEventListener('input', onInput);
      box.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    },
  };
}
