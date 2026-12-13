// Adds a "Listen" button to float notes and answers, read aloud with the
// browser's built-in voices (free, nothing to download).
const TARGETS = '.oa-field-note, .oa-ask-assistant:not(.oa-ask-pending)';

export function wireListen() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => {};
  const synth = window.speechSynthesis;
  let current = null;

  // Prefer the natural-sounding voices most browsers now ship, then
  // other good English voices, then whatever is there.
  const PREFERRED = [/natural|neural|online/i, /google (us|uk) english/i, /samantha|ava|allison|serena|daniel|karen|moira/i];
  function pickVoice() {
    const v = synth.getVoices().filter((x) => /^en/i.test(x.lang));
    for (const re of PREFERRED) {
      const hit = v.find((x) => re.test(x.name));
      if (hit) return hit;
    }
    return v.find((x) => x.default) || v[0] || null;
  }

  function stop() {
    synth.cancel();
    if (current) current.classList.remove('is-playing');
    current = null;
  }

  function attach(el) {
    if (el.dataset.listen) return;
    const text = el.textContent.trim();
    if (!text || text === '\u2026') return;
    el.dataset.listen = '1';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'oa-listen';
    b.innerHTML = '<span class="oa-listen-bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="oa-listen-label">Listen</span>';
    b.addEventListener('click', () => {
      if (current === b) { stop(); return; }
      stop();
      const u = new SpeechSynthesisUtterance(el.firstChild?.textContent || text);
      const voice = pickVoice(); if (voice) u.voice = voice;
      u.rate = 1; u.pitch = 1.05;
      u.onend = u.onerror = () => { if (current === b) stop(); };
      current = b; b.classList.add('is-playing');
      synth.speak(u);
    });
    el.appendChild(b);
  }

  const scan = () => document.querySelectorAll(TARGETS).forEach(attach);
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const host = t?.closest?.(TARGETS);
      if (host && host.dataset.listen && !host.querySelector('.oa-listen')) delete host.dataset.listen;
    }
    clearTimeout(mo._t); mo._t = setTimeout(scan, 250);
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  scan();
  window.addEventListener('calypso:view', stop); // quiet when you change page
  return () => { mo.disconnect(); window.removeEventListener('calypso:view', stop); stop(); };
}
