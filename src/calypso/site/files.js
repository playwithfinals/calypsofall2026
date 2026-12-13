import { zipSync, zlibSync, strToU8 } from 'fflate';

// Writes one table as CSV, Excel, text or PDF, in the browser. A table is
// { title, notes: [text], columns: [name], rows: [[value]] }; a PDF can also
// have `drawings` (see charts.js), and then needn't have rows. Nothing here
// knows about floats, and nothing is rounded or filled in.

export function toCsv({ columns, rows }) {
  const cell = (v) => (v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  return strToU8([columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// An .xlsx file is a zip of XML files. Two sheets: the data, and the notes
// on where it came from.
export function toXlsx({ title, notes, columns, rows }) {
  const cell = (v) => (v == null ? '<c/>'
    : typeof v === 'number' ? `<c><v>${v}</v></c>`
    : `<c t="inlineStr"><is><t>${esc(v)}</t></is></c>`);
  const sheet = (lines, widths, frozen) => `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${frozen ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''}<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${lines.map((l) => `<row>${l.map(cell).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const widths = columns.map((c, i) => Math.max(c.length, String(rows[0]?.[i] ?? '').length) + 3);
  const main = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${main}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${main}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${main}.worksheet+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Data" sheetId="1" r:id="r1"/><sheet name="Source" sheetId="2" r:id="r2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': sheet([columns, ...rows], widths, true),
    'xl/worksheets/sheet2.xml': sheet([[title], ...notes.map((n) => [n])], [120], false),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

// Plain text: where it came from on top, each line marked with #, then the
// table in columns that line up.
export function toTxt({ title, notes, columns, rows }) {
  const cell = (v) => (v == null ? '-' : String(v));
  const widths = columns.map((c, i) => rows.reduce((n, r) => Math.max(n, cell(r[i]).length), c.length));
  const line = (r) => r.map((v, i) => (typeof v === 'number' ? cell(v).padStart(widths[i]) : cell(v).padEnd(widths[i]))).join('  ').trimEnd();
  const head = columns.map((c, i) => (typeof rows[0]?.[i] === 'number' ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join('  ').trimEnd();
  return strToU8([...[title, ...notes].map((n) => `# ${n}`), '', head, ...rows.map(line)].join('\r\n') + '\r\n');
}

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

// A plain A4 PDF in Helvetica, one of the fonts every PDF reader has: the
// notes, then any drawings (two across, or one if it's wide), then the table.
// Narrow tables run in several columns side by side.
export function toPdf({ title, notes, columns = [], rows = [], drawings = [] }) {
  const W = 595, H = 842, M = 40, SIZE = 7, LINE = 10;
  const text = (x, y, t, size = SIZE, font = 'F1') => `BT /${font} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${str(t)} Tj ET`;
  const pages = [[]];
  let y = H - M;
  const newPage = () => { pages.push([]); y = H - M; };
  const put = (...ops) => { for (const o of ops) pages.at(-1).push(o); };

  put(text(M, y - 8, title, 14, 'F2'));
  y -= 26;
  for (const n of notes) {
    for (const l of wrap(n, 8, W - 2 * M)) { put(text(M, y, l, 8)); y -= 11; }
    y -= 3;
  }
  y -= 8;

  const SPACE = 18;
  for (let d = 0; d < drawings.length;) {
    const wide = drawings[d].wide;
    const pair = drawings.slice(d, d + (wide ? 1 : 2));
    const width = wide ? W - 2 * M : (W - 2 * M - SPACE) / 2;
    const captions = pair.map((p) => wrap(p.caption, 7, width));
    const k = pair.map((p) => width / p.w);
    const tall = Math.max(...pair.map((p, n) => 14 + p.h * k[n] + 8 + captions[n].length * 9)) + 12;
    if (y - tall < M) newPage();
    pair.forEach((p, n) => {
      const x = M + n * (width + SPACE);
      put(text(x, y - 8, p.title, 9, 'F2'), ...shapes(p, x, y - 14, k[n]));
      captions[n].forEach((l, c) => put(text(x, y - 14 - p.h * k[n] - 8 - c * 9, l)));
    });
    y -= tall;
    d += pair.length;
  }

  if (columns.length) {
    const widths = columns.map((c, i) => {
      let n = c.length;
      for (const r of rows) n = Math.max(n, String(r[i] ?? '').length);
      return n * SIZE * 0.56 + 8;
    });
    const tableW = widths.reduce((a, b) => a + b, 0);
    const across = Math.max(1, Math.floor((W - 2 * M + 14) / (tableW + 14)));
    const fit = Math.min(1, (W - 2 * M) / tableW); // a table too wide for the page is set smaller
    let i = 0;
    do {
      if (i || y < M + 60) newPage();
      const perColumn = Math.floor((y - M - 20) / LINE);
      for (let c = 0; c < across && (i < rows.length || !c); c++) {
        const row = (r, yy, font) => {
          let x = M + c * (tableW + 14);
          r.forEach((v, n) => { put(text(x, yy, v ?? '', SIZE * fit, font)); x += widths[n] * fit; });
        };
        row(columns, y, 'F2');
        for (let n = 1; n <= perColumn && i < rows.length; n++) row(rows[i++], y - n * LINE, 'F1');
      }
    } while (i < rows.length);
  }
  pages.forEach((p, n) => p.push(text(W - M - 50, M - 16, `Page ${n + 1} of ${pages.length}`)));

  const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, n) => `${5 + n * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica'),
    font('Helvetica-Bold'),
  ].map((o) => strToU8(o));
  pages.forEach((p, n) => {
    const body = zlibSync(strToU8(p.join('\n'), true));
    objects.push(
      strToU8(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + n * 2} 0 R >>`),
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
  parts.push(strToU8(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  return joined(parts);
}

function joined(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
