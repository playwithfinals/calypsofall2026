import { selectedFloatId } from '../state/store.js';

// A real "show, don't tell" guided tour: a dark scrim over the map
// with a soft spotlight hole over whatever's being introduced right
// now, plus a short caption. Purely button-triggered -- no auto-show,
// no persisted "already seen" flag, so there's no stuck state to get
// vanished or glitched in.
//
// The step-1 float is auto-selected partway through the first step
// (if the visitor hasn't already clicked something themselves) --
// the tour doesn't just point at the float and describe what would
// happen, it actually makes it happen, so by step 2 there's a real
// populated panel to spotlight instead of an empty one.
const STEPS = [
  {
    caption: 'this is a real float, watching\u2026',
    findTarget: (mapWindowEl) => findVisibleMarker(mapWindowEl),
    onEnter: (target) => {
      // Give the spotlight a beat to land, then trigger the real
      // click handler -- same code path a real click takes, not a
      // faked shortcut. Skipped if the visitor already clicked
      // something themselves during that beat.
      return setTimeout(() => {
        if (selectedFloatId.value == null) {
          target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
      }, 900);
    },
  },
  {
    caption: 'real depth, real temperature, real salinity: a genuine field note, written from those numbers',
    findTarget: () => {
      const panel = document.querySelector('.oa-panel');
      // Wait for it to actually be visible, not just present in the
      // DOM -- it starts hidden and only appears once a float is
      // selected (either by the visitor or step 1's auto-select).
      // Returning null here makes the tour retry until it's ready,
      // instead of spotlighting an invisible, zero-size box.
      return panel && !panel.hidden ? panel : null;
    },
  },
  {
    caption: 'drag me. floats fade out and back in for real',
    findTarget: () => document.querySelector('.oa-slider'),
  },
  {
    caption: 'hit this for the big view',
    findTarget: () => document.getElementById('oa-fullscreen-btn'),
  },
];

// The map wraps into 3 horizontal tiles for the infinite-scroll
// effect, so a plain `.float-marker` selector could pick one sitting
// off to the side, out of view. This picks the first marker whose
// bounding box is actually inside the visible map window.
function findVisibleMarker(mapWindowEl) {
  const windowRect = mapWindowEl.getBoundingClientRect();
  const markers = document.querySelectorAll('.float-marker');
  for (const m of markers) {
    const r = m.getBoundingClientRect();
    if (r.width > 0 && r.left >= windowRect.left && r.right <= windowRect.right &&
        r.top >= windowRect.top && r.bottom <= windowRect.bottom) {
      return m;
    }
  }
  return markers[0] || null;
}

export function createGuidedTour(mapWindowEl, uiLayerEl) {
  let active = false;
  let stepIndex = 0;
  let scrim = null;
  let hole = null;
  let caption = null;
  let retryTimer = null;
  let enterTimer = null;

  function buildDom() {
    scrim = document.createElement('div');
    scrim.className = 'oa-tour-scrim';
    hole = document.createElement('div');
    hole.className = 'oa-spotlight-hole oa-spotlight-enter';
    scrim.appendChild(hole);

    caption = document.createElement('div');
    caption.className = 'oa-tour-caption';

    uiLayerEl.appendChild(scrim);
    uiLayerEl.appendChild(caption);
  }

  function teardownDom() {
    clearTimeout(retryTimer);
    clearTimeout(enterTimer);
    scrim?.remove();
    caption?.remove();
    scrim = hole = caption = null;
  }

  function positionHole(target) {
    const targetRect = target.getBoundingClientRect();
    const windowRect = mapWindowEl.getBoundingClientRect();
    const pad = 6;
    hole.style.left = `${targetRect.left - windowRect.left - pad}px`;
    hole.style.top = `${targetRect.top - windowRect.top - pad}px`;
    hole.style.width = `${targetRect.width + pad * 2}px`;
    hole.style.height = `${targetRect.height + pad * 2}px`;
  }

  function renderStep() {
    const step = STEPS[stepIndex];
    const target = step.findTarget(mapWindowEl);

    if (!target) {
      // Target not in the DOM yet (e.g. the panel hasn't appeared
      // because step 1's auto-select is still pending) -- try again
      // shortly instead of getting stuck pointing at nothing.
      retryTimer = setTimeout(() => { if (active) renderStep(); }, 300);
      return;
    }
    positionHole(target);
    clearTimeout(enterTimer);
    if (step.onEnter) enterTimer = step.onEnter(target);

    const isFirst = stepIndex === 0;
    const isLast = stepIndex === STEPS.length - 1;
    caption.innerHTML = `
      <div class="oa-tour-caption-text">${step.caption}</div>
      <div class="oa-tour-caption-row">
        <span class="oa-tour-progress">${stepIndex + 1} / ${STEPS.length}</span>
        <div class="oa-tour-actions">
          ${isFirst ? '' : '<button class="oa-tour-back">back</button>'}
          <button class="oa-tour-next">${isLast ? 'got it' : 'next'}</button>
          <button class="oa-tour-skip">skip</button>
        </div>
      </div>
    `;
    caption.querySelector('.oa-tour-next').addEventListener('click', () => {
      if (isLast) finish();
      else { stepIndex++; renderStep(); }
    });
    caption.querySelector('.oa-tour-back')?.addEventListener('click', () => {
      stepIndex--;
      renderStep();
    });
    caption.querySelector('.oa-tour-skip').addEventListener('click', stop);
  }

  // A brief, genuine sign-off instead of the scrim just vanishing --
  // one beat of "you actually did that" before it closes.
  function finish() {
    if (!caption) return;
    caption.innerHTML = `<div class="oa-tour-caption-text">that's the whole map. go poke around for real now</div>`;
    hole?.remove();
    hole = null;
    setTimeout(stop, 1400);
  }

  function start() {
    if (active) return;
    active = true;
    stepIndex = 0;
    buildDom();
    renderStep();
  }

  function stop() {
    active = false;
    teardownDom();
  }

  return { start, stop };
}
