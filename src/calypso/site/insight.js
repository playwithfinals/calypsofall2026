import { effect } from '@preact/signals-core';
import { sessionInsight } from '../notes/sessionObserver.js';

// Renders the one earned callback from sessionObserver.js, once,
// quietly. Doesn't reappear, doesn't accumulate — the whole point is
// that it says one true thing and then goes back to silence.
export function wireInsight(container) {
  let el = null;

  return effect(() => {
    const insight = sessionInsight.value;
    if (!insight) return;

    if (!el) {
      el = document.createElement('div');
      el.className = 'oa-insight';
      container.appendChild(el);
      // fade in on next frame, not instantly, so it reads as noticed rather than injected
      requestAnimationFrame(() => el.classList.add('oa-insight-visible'));
    }
    el.textContent = insight;
  });
}
