// The Atlas's voice -- one voice, everywhere, built from real
// threshold logic on the float's actual data, not a live model call.
// Transparent on purpose: readable by a curious high-schooler,
// thresholds and all, not a black box. A real LLM call is a natural
// later swap (see fieldNoteSource.js) -- this module is the seam for
// that, same signature either way.

const TEMP_BANDS = [
  { max: 5, word: 'properly cold, near-freezing' },
  { max: 12, word: 'cold' },
  { max: 20, word: 'mild' },
  { max: 26, word: 'warm' },
  { max: Infinity, word: 'tropically warm' },
];

const DEPTH_BANDS = [
  { max: 200, word: 'a shallow dive, barely past the surface layer' },
  { max: 800, word: 'a solid mid-water dive' },
  { max: 1500, word: 'a deep dive' },
  { max: Infinity, word: 'about as deep as these floats are built to go' },
];

function bandFor(bands, value) {
  return bands.find((b) => value <= b.max).word;
}

// The profile's own timestamp is when the float last surfaced, not when
// it started drifting (that date isn't in the data), so that's all the
// note claims. Read in UTC so the date never shifts with the visitor's
// time zone.
function surfacedOn(time) {
  const d = new Date(String(time).slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return String(time).slice(0, 10);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function generateFieldNote(float) {
  const tempWord = bandFor(TEMP_BANDS, float.surfaceTempC);
  const depthWord = bandFor(DEPTH_BANDS, float.maxDepthDbar);
  const temp = Number(float.surfaceTempC).toFixed(1);
  const depth = Math.round(float.maxDepthDbar).toLocaleString('en-US');

  return `Float ${float.wmo} last surfaced on ${surfacedOn(float.time)}. ` +
    `Its surface reading came back ${tempWord}, at ${temp}\u00b0C. ` +
    `On that dive it reached ${depth} dbar, ${depthWord}.`;
}
