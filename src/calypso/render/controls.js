import { maxDepthFilter } from '../state/store.js';

// One native range input, styled to match the theme rather than
// custom-built — a slider already has full keyboard/touch/a11y
// support, no reason to reinvent it.
export function createDepthControl(container, floats) {
  const depths = floats.map((f) => f.maxDepthDbar);
  const min = 0;
  const max = Math.ceil(Math.max(...depths) / 100) * 100;
  maxDepthFilter.value = max;

  const wrap = document.createElement('div');
  wrap.className = 'oa-control';

  const label = document.createElement('label');
  label.className = 'oa-control-label';
  label.textContent = `Max depth: ${max} dbar`;

  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.value = String(max);
  input.step = '10';
  input.className = 'oa-slider';

  input.addEventListener('input', () => {
    maxDepthFilter.value = Number(input.value);
    label.textContent = `Max depth: ${input.value} dbar`;
  });

  wrap.appendChild(label);
  wrap.appendChild(input);
  container.appendChild(wrap);
}
