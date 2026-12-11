// The small round profile button in the top-right corner. Click it to set
// an optional name; the card also shows this visit's tag. Both are saved
// with questions asked in "Ask this float". Nothing else uses them.

// A tag for this visit (kept until the tab closes), e.g. "blue-otter-42",
// so saved questions from one visit can be grouped. Not linked to anything.
const WORDS_A = ['blue', 'deep', 'salty', 'calm', 'cold', 'warm', 'quiet', 'bright', 'misty', 'tidal'];
const WORDS_B = ['otter', 'kelp', 'squid', 'gull', 'reef', 'whale', 'shell', 'crab', 'wave', 'seal'];
export function sessionTag() {
  try {
    let tag = sessionStorage.getItem('oa-session');
    if (!tag) {
      const r = (n) => Math.floor(Math.random() * n);
      tag = `${WORDS_A[r(10)]}-${WORDS_B[r(10)]}-${String(r(100)).padStart(2, '0')}`;
      sessionStorage.setItem('oa-session', tag);
    }
    return tag;
  } catch {
    return null;
  }
}

// The optional name is remembered on this device only.
export function loadName() {
  try { return localStorage.getItem('oa-name') || ''; } catch { return ''; }
}
function saveName(name) {
  try { name ? localStorage.setItem('oa-name', name) : localStorage.removeItem('oa-name'); } catch { /* storage off */ }
}

const PERSON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.4-3.2 4-4.8 7-4.8s5.6 1.6 7 4.8"/></svg>';

export function wireProfile() {
  if (typeof document === 'undefined') return () => {};
  const root = document.createElement('div');
  root.className = 'oa-profile';
  root.innerHTML = `
    <button type="button" class="oa-profile-btn" aria-haspopup="dialog" aria-expanded="false"></button>
    <div class="oa-profile-card" role="dialog" aria-label="Your profile" hidden>
      <label class="oa-profile-label" for="oa-profile-name">Your name <span>(optional)</span></label>
      <input id="oa-profile-name" class="oa-profile-name" maxlength="40" autocomplete="given-name" placeholder="Add your name" />
      <p class="oa-profile-tag">This visit: <code></code></p>
      <p class="oa-profile-note">Saved with the questions you ask, nothing else. Kept on this device.</p>
    </div>`;
  document.body.appendChild(root);
  const btn = root.querySelector('.oa-profile-btn');
  const card = root.querySelector('.oa-profile-card');
  const input = root.querySelector('.oa-profile-name');
  root.querySelector('code').textContent = sessionTag() || 'unavailable';

  function paint() {
    const name = input.value.trim();
    if (name) btn.textContent = name[0].toUpperCase();
    else btn.innerHTML = PERSON;
    btn.setAttribute('aria-label', name ? `Profile: ${name}` : 'Profile');
    btn.title = name || 'Profile';
  }
  function open(show) {
    card.hidden = !show;
    btn.setAttribute('aria-expanded', String(show));
    if (show) input.focus();
  }
  input.value = loadName();
  paint();

  const onBtn = () => open(card.hidden);
  const onInput = () => { saveName(input.value.trim()); paint(); };
  const onDoc = (e) => { if (!card.hidden && !root.contains(e.target)) open(false); };
  const onKey = (e) => { if (e.key === 'Escape' && !card.hidden) { open(false); btn.focus(); } };
  btn.addEventListener('click', onBtn);
  input.addEventListener('input', onInput);
  document.addEventListener('pointerdown', onDoc);
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('pointerdown', onDoc);
    document.removeEventListener('keydown', onKey);
    root.remove();
  };
}
