import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { requestFloatAnswer } from '../ask/askFloat.functions';
import { sessionTag, loadName } from './profile.js';

const SUGGESTIONS = [
  'What is this curve telling me?',
  'Why does it get colder so fast?',
  'Is this water salty or fresh?',
];

// "Ask this float": a small conversation box under the float log.
// Reads the selection signal, never writes it. History resets every
// time a different float is picked.
export function wireAskFloat(host, floats) {
  if (!host) return () => {};
  const box = document.createElement('section');
  box.className = 'oa-ask';
  box.hidden = true;
  box.innerHTML = `
    <div class="oa-ask-head">
      <span class="oa-ask-title">Ask this float</span>
      <button type="button" class="oa-ask-reset" hidden>Reset</button>
      <span class="oa-ask-hint">Answers use only what it recorded, checked live with the Argo servers. Questions are saved for this research project.</span>
    </div>
    <ol class="oa-ask-log" aria-live="polite"></ol>
    <div class="oa-ask-chips"></div>
    <form class="oa-ask-form">
      <input class="oa-ask-input" name="q" maxlength="400" autocomplete="off"
        placeholder="Why is the surface so warm here?" aria-label="Ask a question about this float" />
      <button class="oa-ask-send" type="submit">Ask</button>
    </form>
  `;
  host.appendChild(box);
  const log = box.querySelector('.oa-ask-log');
  const chips = box.querySelector('.oa-ask-chips');
  const form = box.querySelector('.oa-ask-form');
  const input = box.querySelector('.oa-ask-input');
  const send = box.querySelector('.oa-ask-send');
  const reset = box.querySelector('.oa-ask-reset');

  let history = [];
  let token = 0;
  let busy = false;

  function addTurn(role, text, cls = '') {
    const li = document.createElement('li');
    li.className = `oa-ask-turn oa-ask-${role} ${cls}`.trim();
    li.textContent = text;
    log.appendChild(li);
    li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return li;
  }

  async function ask(question) {
    const q = question.trim();
    if (!q || busy || selectedFloatId.value == null) return;
    busy = true;
    send.disabled = true;
    input.value = '';
    chips.hidden = true;
    const myToken = token;
    addTurn('user', q);
    reset.hidden = false;
    const pending = addTurn('assistant', 'Thinking about it…', 'oa-ask-pending');
    try {
      const res = await requestFloatAnswer({
        // The server writes its own field note from the dataset, so the
        // page's copy isn't sent.
        data: { wmo: selectedFloatId.value, question: q, history, session: sessionTag(), name: loadName() },
      });
      if (myToken !== token) return;
      pending.classList.remove('oa-ask-pending');
      if ('answer' in res) {
        pending.textContent = res.answer;
        history = [...history, { role: 'user', text: q }, { role: 'assistant', text: res.answer }].slice(-6);
      } else {
        pending.textContent = res.error;
        pending.classList.add('oa-ask-error');
      }
    } catch {
      if (myToken !== token) return;
      pending.classList.remove('oa-ask-pending');
      pending.classList.add('oa-ask-error');
      pending.textContent = 'Could not reach the server. Try again in a bit.';
    } finally {
      if (myToken === token) {
        busy = false;
        send.disabled = false;
      }
    }
  }

  chips.innerHTML = SUGGESTIONS.map((s) => `<button type="button" class="oa-ask-chip">${s}</button>`).join('');
  const onChip = (e) => {
    const b = e.target.closest('.oa-ask-chip');
    if (b) ask(b.textContent);
  };
  const onSubmit = (e) => { e.preventDefault(); ask(input.value); };
  chips.addEventListener('click', onChip);
  form.addEventListener('submit', onSubmit);

  // Start the conversation over: used by Reset, and whenever a different
  // float is picked. A reply still on its way is ignored (token changes).
  const clear = () => {
    token++;
    history = [];
    busy = false;
    send.disabled = false;
    log.replaceChildren();
    chips.hidden = false;
    reset.hidden = true;
    input.value = '';
  };
  const onReset = () => { clear(); input.focus(); };
  reset.addEventListener('click', onReset);

  const stop = effect(() => {
    const id = selectedFloatId.value;
    clear();
    // Answers use a float's newest dive, so there's no asking about the past.
    box.hidden = id == null || !!floats.find((f) => f.wmo === id)?.past;
  });

  return () => {
    stop();
    chips.removeEventListener('click', onChip);
    reset.removeEventListener('click', onReset);
    form.removeEventListener('submit', onSubmit);
    box.remove();
  };
}
