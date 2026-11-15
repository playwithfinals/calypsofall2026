import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { requestFloatAnswer } from '../ask/askFloat.functions';

const SUGGESTIONS = [
  'what is this curve telling me?',
  'why does it get colder so fast?',
  'is this water salty or fresh?',
];

// "Ask this float": a small conversation box under the float log.
// Reads the selection signal, never writes it. History resets every
// time a different float is picked.
export function wireAskFloat(host) {
  if (!host) return () => {};
  const box = document.createElement('section');
  box.className = 'oa-ask';
  box.hidden = true;
  box.innerHTML = `
    <div class="oa-ask-head">
      <span class="oa-ask-title">ask this float</span>
      <span class="oa-ask-hint">answers use only what it recorded, and land in the public question log below</span>
    </div>
    <ol class="oa-ask-log" aria-live="polite"></ol>
    <div class="oa-ask-chips"></div>
    <form class="oa-ask-form">
      <input class="oa-ask-input" name="q" maxlength="400" autocomplete="off"
        placeholder="why is the surface so warm here?" aria-label="Ask a question about this float" />
      <button class="oa-ask-send" type="submit">ask</button>
    </form>
  `;
  host.appendChild(box);
  const log = box.querySelector('.oa-ask-log');
  const chips = box.querySelector('.oa-ask-chips');
  const form = box.querySelector('.oa-ask-form');
  const input = box.querySelector('.oa-ask-input');
  const send = box.querySelector('.oa-ask-send');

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
    const pending = addTurn('assistant', 'thinking about it', 'oa-ask-pending');
    const note = document.getElementById('oa-field-note')?.textContent || '';
    try {
      const res = await requestFloatAnswer({
        data: { wmo: selectedFloatId.value, question: q, note, history },
      });
      if (myToken !== token) return;
      pending.classList.remove('oa-ask-pending');
      if ('answer' in res) {
        pending.textContent = res.answer;
        if (res.saved) window.dispatchEvent(new CustomEvent('calypso:asked'));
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

  const stop = effect(() => {
    const id = selectedFloatId.value;
    token++;
    history = [];
    busy = false;
    send.disabled = false;
    log.replaceChildren();
    chips.hidden = false;
    box.hidden = id == null;
  });

  return () => {
    stop();
    chips.removeEventListener('click', onChip);
    form.removeEventListener('submit', onSubmit);
    box.remove();
  };
}
