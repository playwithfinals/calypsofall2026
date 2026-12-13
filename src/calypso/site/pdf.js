import { zlibSync, strToU8 } from 'fflate';

// Writes a PDF report. Knows nothing about floats.

// The built-in fonts know Latin letters only.
const latin = (t) => String(t).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
const str = (t) => `(${latin(t).replace(/[\\()]/g, '\\$&')})`;

// How wide Helvetica sets a text, in thousandths of its size (Adobe's font metrics).
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const textWidth = (t, size) => ([...latin(t)].reduce((n, c) => n + (c === '°' ? 400 : c === '³' ? 333 : WIDTHS[c.charCodeAt(0) - 32] ?? 556), 0) / 1000) * size;

function wrap(t, size, width) {
  const lines = [];
  let line = '';
  for (const word of String(t).split(' ')) {
    if (line && textWidth(`${line} ${word}`, size) > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return line ? [...lines, line] : lines;
}

// A drawing (charts.js) as PDF shapes, its top left corner at (x, top).
function shapes({ items }, x, top, k) {
  const n = (v) => Number(v.toFixed(2));
  const at = (l, i) => `${n(x + l[i] * k)} ${n(top - l[i + 1] * k)}`;
  const rgb = (hex) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
  const out = [];
  for (const i of items) {
    if (i.lines) {
      out.push('q 1 j');
      if (i.box) { const [a, b, c, d] = i.box; out.push(`${n(x + a * k)} ${n(top - d * k)} ${n((c - a) * k)} ${n((d - b) * k)} re W n`); }
      if (i.fill) out.push(`${rgb(i.fill)} rg`);
      // Blocks side by side get a thin edge of their own colour: without it
      // PDF readers show the paper between them as hairlines.
      const edge = i.stroke ?? (i.crisp ? i.fill : null);
      if (edge) out.push(`${rgb(edge)} RG ${n((i.width ?? 0.5) * k)} w`);
      for (const l of i.lines) {
        let d = `${at(l, 0)} m`;
        for (let p = 2; p < l.length; p += 2) d += ` ${at(l, p)} l`;
        out.push(i.fill || i.close ? `${d} h` : d);
      }
      out.push(i.fill && edge ? 'B Q' : i.fill ? 'f Q' : 'S Q');
    } else {
      const size = i.size * k;
      const back = { middle: 0.5, end: 1 }[i.anchor] ?? 0;
      const shift = textWidth(i.text, size) * back;
      const [px, py] = [x + i.x * k, top - i.y * k];
      out.push(i.turn
        ? `BT /F1 ${n(size)} Tf 0 1 -1 0 ${n(px)} ${n(py - shift)} Tm ${str(i.text)} Tj ET`
        : `BT /F1 ${n(size)} Tf ${n(px - shift)} ${n(py)} Td ${str(i.text)} Tj ET`);
    }
  }
  return out;
}

// An A4 report in the fonts every PDF reader has. `blocks` come one after the
// other: { mark } the project's name, { heading, size }, { text }, { facts:
// [[name, value]] }, { drawings } (charts.js, two across) and { page } to start
// a new page. `foot` is at the bottom of every page.
export function toPdf({ title, foot, blocks }) {
  const W = 595, H = 842, M = 48, LOW = 54;
  const INK = '0.07 0.24 0.23', SOFT = '0.36 0.47 0.46', LINE = '0.80 0.85 0.84';
  const text = (x, y, t, size, font = 'F1', rgb = INK) => `${rgb} rg BT /${font} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${str(t)} Tj ET`;
  const rule = (y) => `${LINE} RG 0.6 w ${M} ${y.toFixed(1)} m ${W - M} ${y.toFixed(1)} l S`;
  const pages = [[]];
  let y = H - M;
  const put = (...ops) => { for (const o of ops) pages.at(-1).push(o); };
  const room = (tall) => { if (y - tall < LOW) { pages.push([]); y = H - M; } };

  for (const b of blocks) {
    if (b.page) { pages.push([]); y = H - M; }
    if (b.mark) { put(text(M, y - 16, b.mark, 22, 'F3')); y -= 36; }
    if (b.heading) { room(b.size + 40); put(text(M, y - b.size, b.heading, b.size, 'F2')); y -= b.size + 12; }
    if (b.text) {
      const lines = wrap(b.text, 9.5, W - 2 * M);
      room(lines.length * 13.5);
      for (const l of lines) { put(text(M, y - 9, l, 9.5)); y -= 13.5; }
      y -= 8;
    }
    if (b.facts) {
      for (const [name, value] of b.facts) {
        room(16);
        put(rule(y), text(M, y - 11, name, 9, 'F1', SOFT), text(M + 130, y - 11, value, 9));
        y -= 16;
      }
      put(rule(y));
      y -= 14;
    }
    const SPACE = 22;
    for (let d = 0; d < (b.drawings?.length ?? 0); d += 2) {
      const pair = b.drawings.slice(d, d + 2);
      const width = (W - 2 * M - SPACE) / 2;
      const captions = pair.map((p) => wrap(p.caption, 7, width));
      const k = pair.map((p) => width / p.w);
      const tall = Math.max(...pair.map((p, n) => 16 + p.h * k[n] + 8 + captions[n].length * 9)) + 14;
      room(tall - 14);
      pair.forEach((p, n) => {
        const x = M + n * (width + SPACE);
        put(text(x, y - 9, p.title, 9.5, 'F2'), ...shapes(p, x, y - 16, k[n]));
        captions[n].forEach((l, c) => put(text(x, y - 16 - p.h * k[n] - 8 - c * 9, l, 7, 'F1', SOFT)));
      });
      y -= tall;
    }
  }
  pages.forEach((p, n) => {
    const of = `${n + 1} / ${pages.length}`;
    p.push(rule(44), text(M, 32, foot, 7, 'F1', SOFT), text(W - M - textWidth(of, 7), 32, of, 7, 'F1', SOFT));
  });

  const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Lang (en) >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, n) => `${7 + n * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica'),
    font('Helvetica-Bold'),
    font('Times-Italic'),
    `<< /Title ${str(title)} /Creator (calypso) >>`,
  ].map((o) => strToU8(o, true));
  pages.forEach((p, n) => {
    const body = zlibSync(strToU8(p.join('\n'), true));
    objects.push(
      strToU8(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${8 + n * 2} 0 R >>`),
      joined([strToU8(`<< /Length ${body.length} /Filter /FlateDecode >>\nstream\n`), body, strToU8('\nendstream')]),
    );
  });
  const parts = [strToU8('%PDF-1.4\n')];
  let at = parts[0].length;
  const offsets = objects.map((o, n) => {
    const s = joined([strToU8(`${n + 1} 0 obj\n`), o, strToU8('\nendobj\n')]);
    parts.push(s);
    const from = at;
    at += s.length;
    return from;
  });
  parts.push(strToU8(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  return joined(parts);
}

function joined(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
