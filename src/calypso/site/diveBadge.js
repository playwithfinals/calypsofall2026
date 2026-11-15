import { wobblyCirclePath } from '../render/shapes.js';

const NS = 'http://www.w3.org/2000/svg';

// A rotating hand-drawn circle with "dive in" looping around it.
// Same wobble math as the map's selection ring, and the same
// textPath-on-a-circle technique already used for the marine
// labels in map.js — this reuses the site's own visual language
// instead of importing a new one.
export function createDiveBadge() {
  const size = 96;
  const r = 36;
  const cx = size / 2;
  const cy = size / 2;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'oa-dive-badge');

  const path = document.createElementNS(NS, 'path');
  path.setAttribute('id', 'oa-dive-badge-path');
  path.setAttribute('d', wobblyCirclePath(cx, cy, r));
  path.setAttribute('fill', 'none');
  svg.appendChild(path);

  const text = document.createElementNS(NS, 'text');
  text.setAttribute('font-size', '8');
  text.setAttribute('letter-spacing', '2');
  const textPath = document.createElementNS(NS, 'textPath');
  textPath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', '#oa-dive-badge-path');
  textPath.textContent = '\u00b7 DIVE IN \u00b7 DIVE IN \u00b7 DIVE IN ';
  text.appendChild(textPath);
  svg.appendChild(text);

  return svg;
}
