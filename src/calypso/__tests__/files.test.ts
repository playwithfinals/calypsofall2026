import { strFromU8, unzipSync, unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";

// @ts-expect-error plain JS module
import { toCsv, toPdf, toTxt, toXlsx } from "../site/files.js";
// @ts-expect-error plain JS module
import { readingsTable } from "../site/download.js";
import { isComplete } from "../ask/fleet.server";

const table = {
  title: "T & (co)",
  notes: ["From Argo, 4 °C"],
  columns: ["a", "b"],
  rows: [
    [1.5, 'x,"y"'],
    [-0.001, null],
  ],
};

describe("downloads", () => {
  it("writes CSV with quotes where needed and gaps left empty", () => {
    expect(strFromU8(toCsv(table))).toBe('a,b\r\n1.5,"x,""y"""\r\n-0.001,\r\n');
  });

  it("writes Excel with numbers as numbers", () => {
    const files = unzipSync(toXlsx(table));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("<c><v>-0.001</v></c>");
    expect(strFromU8(files["xl/worksheets/sheet2.xml"]!)).toContain("T &amp; (co)");
  });

  it("writes a PDF whose index points at its objects", () => {
    const bytes = toPdf({ ...table, rows: Array.from({ length: 900 }, (_, i) => [i, "z"]) });
    const pdf = strFromU8(bytes, true);
    const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe("xref");
    const offsets = [...pdf.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
    const pages = [...pdf.matchAll(/\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)].map(
      (m) => {
        const from = m.index + m[0].length;
        return strFromU8(unzlibSync(bytes.slice(from, from + Number(m[1]))), true);
      },
    );
    expect(pages.join("")).toContain("(899)");
  });

  it("writes text with the source on top and columns in line", () => {
    expect(strFromU8(toTxt(table)).split("\r\n")).toEqual([
      "# T & (co)",
      "# From Argo, 4 °C",
      "",
      "     a  b",
      '   1.5  x,"y"',
      "-0.001  -",
      "",
    ]);
  });

  it("gives every reading its float, time and original file", () => {
    const f = {
      wmo: 7,
      time: "2026-12-11T00:00:00Z",
      lat: 1,
      lon: 2,
      mode: "R",
      file: "aoml/7/profiles/R7_001.nc",
      depthProfile: [{ pressureDbar: 4, temperatureC: 20, salinityPsu: 35 }],
    };
    expect(readingsTable([f]).rows).toEqual([[7, f.time, 1, 2, "R", 4, 20, 35, f.file]]);
  });
});

describe("profiles that aren't shown", () => {
  const profile = (topSalinity: number) => ({
    wmo: 1,
    lat: 0,
    lon: 0,
    time: "",
    surfaceTempC: 15,
    maxDepthDbar: 2000,
    trajectory: [],
    depthProfile: Array.from({ length: 21 }, (_, i) => ({
      pressureDbar: i * 100 || 0.5,
      temperatureC: 15,
      salinityPsu: i ? 34.1 : topSalinity,
    })),
  });
  it("leaves out a top salinity that doesn't fit the water below", () => {
    expect(isComplete(profile(34))).toBe(true);
    expect(isComplete(profile(30.5))).toBe(false); // like float 7902008, flagged good
  });
});
