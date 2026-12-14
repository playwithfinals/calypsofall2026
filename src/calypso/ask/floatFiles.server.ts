// What the server makes from a float's dives: the graphs on the page (finished
// SVG), the PDF report and the CSV file. All three come from the same reading of
// Argo's files, so they can't disagree.
import bundled from "../data/argo_sample.json";
import { lifeCharts, oneDive, toSvg } from "../site/charts.js";
import { toCsv } from "../site/csv.js";
import { toPdf } from "../site/pdf.js";
import { depthTable, wholeLife, type WholeLife } from "./wholeLife.server";

const SITE = "https://calypsofall2026.lovable.app";
const GDAC = "https://data-argo.ifremer.fr/dac/";
const MODES: Record<string, string> = {
  R: "automatic checks only (real time)",
  A: "automatic checks, with a correction applied",
  D: "reviewed by an expert (delayed mode)",
};
const CITE =
  "Argo (2000). Argo float data and metadata from Global Data Assembly Centre (Argo GDAC). SEANOE. https://doi.org/10.17882/42182";
const THANKS =
  "These data were collected and made freely available by the International Argo Program and the national programs that contribute to it.";

const LIMITS =
  "Made for learning and exploring, with no guarantee. Don't use it for navigation, safety or any decision where someone could get hurt.";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const minute = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const count = (n: number) => n.toLocaleString("en-US");
const launchOf = (wmo: number) =>
  (bundled.floats as { wmo: number; launched?: string | null }[]).find((f) => f.wmo === wmo)
    ?.launched ?? null;

// For the page: the graphs, each a finished SVG, and what to say about them.
export async function floatGraphs(
  wmo: number,
  dac: string,
  year: number | null,
  now = new Date().toISOString(),
) {
  const life = await wholeLife(wmo, dac, year);
  if (!life.dives.length) return { dives: 0 as const };
  return {
    dives: life.dives.length,
    from: life.dives[0]!.time,
    to: life.dives.at(-1)!.time,
    down: life.dives.filter((d) => d.down).length,
    readings: life.readings,
    file: life.file,
    newest: { cycle: life.newest!.cycle, time: life.newest!.time },
    mixed: life.dives.at(-1)!.mixed,
    table: depthTable(life.dives),
    graphs: lifeCharts(life).map((d) => ({
      title: d.title,
      caption: d.caption,
      // Whole pictures, so one saved on its own still says what it is.
      svg: toSvg(d, {
        title: `Float ${wmo}${year ? `, ${year}` : ""}: ${d.title.toLowerCase()}`,
        credit: `Data: Argo (CC BY 4.0), doi.org/10.17882/42182. Drawn by calypso, ${now.slice(0, 10)}.`,
      }),
    })),
  };
}

// A file to download, or null if the float has no good dives in that year.
export async function floatFile(
  type: "pdf" | "csv",
  wmo: number,
  dac: string,
  year: number | null,
  now = new Date().toISOString(),
): Promise<Uint8Array | null> {
  const life = await wholeLife(wmo, dac, year);
  if (!life.newest) return null;
  return type === "pdf" ? report(life, year, now) : readings(life, now);
}

// Every reading of the newest dive, with a few lines on top that say what it is.
function readings(life: WholeLife, now: string) {
  const n = life.newest!;
  return toCsv({
    notes: [
      `calypso: Argo float ${life.wmo}, dive ${n.cycle}, came up ${n.time}${place(n, 3) ? ` at ${place(n, 3).replaceAll("°", "")}` : ""}`,
      `Data checks: ${MODES[n.mode] ?? "not stated"}. Only readings flagged good (1) or probably good (2)`,
      "pressure in dbar (about the depth in metres); temperature in degrees C (ITS-90); practical salinity (PSS-78); density is sigma0 in kg/m3 from TEOS-10",
      `Source file, with every dive of this float: ${GDAC}${life.file}`,
      `Data: ${CITE} License: CC BY 4.0`,
      THANKS,
      `${LIMITS} For research use the source file above.`,
      `Prepared by calypso on ${minute(now)}: ${SITE}`,
    ],
    columns: ["pressure_dbar", "temperature_degC", "salinity", "sigma0_kg_m3"],
    rows: n.readings.map((r) => [fixed(r.p, 1), fixed(r.t, 3), fixed(r.s, 3), fixed(r.d, 3)]),
  });
}
const fixed = (v: number | null, digits: number) => (v === null ? null : Number(v.toFixed(digits)));

function place({ lat, lon }: { lat: number | null; lon: number | null }, digits: number) {
  if (lat === null || lon === null) return "";
  const east = lon > 180 ? lon - 360 : lon;
  return `${Math.abs(lat).toFixed(digits)}° ${lat < 0 ? "S" : "N"} ${Math.abs(east).toFixed(digits)}° ${east < 0 ? "W" : "E"}`;
}

// What the newest dive found, in plain words.
function story(life: WholeLife) {
  const n = life.newest!;
  const deep = life.dives.at(-1)!.at.find((w) => w.p === 1000)!.t;
  const where = place(n, 1);
  return [
    `On ${day(n.time)} this float came up${where ? ` at ${where}` : ""}.`,
    `The water near the surface was ${n.readings[0]!.t.toFixed(1)} °C.`,
    deep === null ? "" : `About a kilometre down it was ${deep.toFixed(1)} °C.`,
    `The deepest reading was taken about ${count(Math.round(n.readings.at(-1)!.p / 10) * 10)} metres down.`,
  ]
    .filter(Boolean)
    .join(" ");
}

// Dive numbers between the first and the last that aren't in the report.
function missing({ dives }: WholeLife) {
  const numbers = new Set(dives.map((d) => d.cycle));
  return Math.max(...numbers) - Math.min(...numbers) + 1 - numbers.size;
}

function report(life: WholeLife, year: number | null, now: string) {
  const n = life.newest!;
  const gone = missing(life);
  const reviewed = life.dives.filter((d) => d.mode === "D").length;
  const launched = launchOf(life.wmo);
  const top = n.readings[0]!;
  const facts: [string, string][] = [
    ...(launched ? [["Deployed", day(launched)] as [string, string]] : []),
    [
      "Dives shown",
      `${count(life.dives.length)}, from ${day(life.dives[0]!.time)} to ${day(life.dives.at(-1)!.time)}`,
    ],
    ...(gone
      ? [["Dives not shown", `${count(gone)}: Argo's files have no good readings for them`] as [string, string]]
      : []),
    ["Good readings", count(life.readings)],
    ["Reviewed by an expert", `${count(reviewed)} of these ${count(life.dives.length)} dives`],
    [year ? `Last dive of ${year}` : "Newest dive", `number ${n.cycle}, came up ${minute(n.time)}`],
    ["Where it came up", place(n, 2) || "no good position"],
    ["Water at the top", `${top.t.toFixed(1)} °C at ${top.p.toFixed(0)} dbar`],
    ["Deepest reading", `${count(Math.round(n.readings.at(-1)!.p))} dbar`],
    ["Checks on that dive", MODES[n.mode] ?? "not stated"],
  ];
  return toPdf({
    title: `Argo float ${life.wmo}${year ? `, ${year}` : ""}`,
    foot: `calypso, ${SITE.slice(8)}. Data: Argo (CC BY 4.0). Prepared ${minute(now)}`,
    blocks: [
      { mark: "calypso" },
      { heading: `Argo float ${life.wmo}${year ? `, ${year}` : ""}`, size: 18 },
      {
        text: "calypso is a student research project that shows 100 Argo ocean floats using only what they measured. An Argo float is a robot that sinks to about 2,000 metres every ten days and measures temperature and salinity on its way up. This report shows what one of them found.",
      },
      { heading: year ? `Its last dive of ${year}` : "Its newest dive", size: 13 },
      { text: story(life) },
      { drawings: [oneDive(life.dives.at(-1)!, "t"), oneDive(life.dives.at(-1)!, "s")].filter((d) => d !== null) },
      { heading: "Words in this report", size: 13 },
      {
        facts: [
          ["Dive", "one trip down and back up, usually every ten days"],
          ["Salinity (psu)", "how salty the water is: 35 means about 35 grams of salt in a kilogram of seawater"],
          ["Pressure (dbar)", "how deep it is: 1,000 dbar is about 1,000 metres down"],
          ["Density (kg/m³)", "how heavy the water is. Cold and salty water is heavier, so it sinks"],
          ["Density anomaly", "the density minus 1,000, so 27 means 1,027 kilograms in a cubic metre"],
        ],
      },
      { heading: "Keep in mind", size: 13 },
      { text: LIMITS },
      {
        text: "One float shows one drifting place in the ocean. It can't show a climate trend, and recent dives haven't had Argo's expert review yet.",
      },
      {
        text: "For research, start from the source file named on the last page: it has every reading with Argo's own flags and error estimates. Prefer the dives an expert has reviewed.",
      },
      { page: true },
      { heading: "All the dives in this report", size: 13 },
      { facts },
      { drawings: lifeCharts(life) },
      { heading: "How the graphs were made", size: 13 },
      {
        text: `Every dive was read from Argo's own files on the day this report was prepared. Readings are Argo's corrected values where it has any, and only those it flagged good (1) or probably good (2). The lines use one real reading, never an average, for every 5 dbar near the surface and every 20 deep down. Gaps of more than 150 dbar are left blank.`,
      },
      {
        text: "Density is potential density from TEOS-10, the international standard. The mixed layer ends where the water is 0.03 kg/m³ denser than at 10 dbar (de Boyer Montégut et al. 2004, doi:10.1029/2004JC002378). All colours are cmocean, made for ocean science (Thyng et al. 2016, doi:10.5670/oceanog.2016.66).",
      },
      { heading: "Source and license", size: 13 },
      { text: `Source file: ${GDAC}${life.file}` },
      { text: `Please cite the data as: ${CITE}` },
      { text: THANKS },
      {
        text: "The measurements are shared under the Creative Commons Attribution 4.0 license (CC BY 4.0). This report was prepared by calypso, by Bhavishya Srivastava; its text and layout are under CC BY-NC 4.0. calypso is not part of the Argo Program.",
      },
    ],
  });
}
