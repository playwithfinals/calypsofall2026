import { theme } from '../theme.js';

const NS = 'http://www.w3.org/2000/svg';

// A real, small flow diagram of where the data on this page actually
// comes from -- not a marketing illustration. Same restrained visual
// language as the map itself: paper/ink/accent, dashed connector
// lines matching the geographic-line style, no gradients or icons
// borrowed from anywhere else.
const STAGES = [
  { label: 'Argo floats', note: 'real robots, real ocean' },
  { label: 'GDAC / ERDDAP', note: 'the official public archive' },
  { label: 'this pipeline', note: 'live query, retries, fallback' },
  { label: 'your browser', note: 'the map you\u2019re looking at' },
];

export function createPipelineDiagram() {
  const boxW = 130;
  const boxH = 48;
  const gap = 30;
  const w = STAGES.length * boxW + (STAGES.length - 1) * gap + 20;
  const h = 90;
  const y = (h - boxH) / 2;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('class', 'oa-pipeline-diagram');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Data flow: Argo floats to GDAC/ERDDAP to this pipeline to your browser');

  STAGES.forEach((stage, i) => {
    const x = 10 + i * (boxW + gap);

    if (i > 0) {
      const arrowX1 = x - gap;
      const arrowX2 = x;
      const midY = h / 2;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(arrowX1));
      line.setAttribute('y1', String(midY));
      line.setAttribute('x2', String(arrowX2 - 4));
      line.setAttribute('y2', String(midY));
      line.setAttribute('stroke', theme.ink);
      line.setAttribute('stroke-width', '1');
      line.setAttribute('stroke-dasharray', '3 3');
      line.setAttribute('opacity', '0.6');
      svg.appendChild(line);

      const arrow = document.createElementNS(NS, 'path');
      arrow.setAttribute('d', `M${arrowX2 - 6},${midY - 4} L${arrowX2},${midY} L${arrowX2 - 6},${midY + 4}`);
      arrow.setAttribute('fill', 'none');
      arrow.setAttribute('stroke', theme.ink);
      arrow.setAttribute('stroke-width', '1');
      arrow.setAttribute('opacity', '0.6');
      svg.appendChild(arrow);
    }

    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', String(y));
    rect.setAttribute('width', String(boxW));
    rect.setAttribute('height', String(boxH));
    rect.setAttribute('rx', '6');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', i === 2 ? theme.accent : theme.ink);
    rect.setAttribute('stroke-width', i === 2 ? '1.5' : '1');
    svg.appendChild(rect);

    const label = document.createElementNS(NS, 'text');
    label.setAttribute('x', String(x + boxW / 2));
    label.setAttribute('y', String(y + boxH / 2 - 4));
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('font-size', '10');
    label.setAttribute('font-family', "system-ui, sans-serif");
    label.setAttribute('font-weight', '600');
    label.setAttribute('fill', theme.ink);
    label.textContent = stage.label;
    svg.appendChild(label);

    const note = document.createElementNS(NS, 'text');
    note.setAttribute('x', String(x + boxW / 2));
    note.setAttribute('y', String(y + boxH / 2 + 12));
    note.setAttribute('text-anchor', 'middle');
    note.setAttribute('font-size', '8');
    note.setAttribute('font-family', "system-ui, sans-serif");
    note.setAttribute('font-style', 'italic');
    note.setAttribute('fill', theme.ink);
    note.setAttribute('opacity', '0.6');
    note.textContent = stage.note;
    svg.appendChild(note);
  });

  return svg;
}
