// Writes a float's note from simple rules on its own numbers.

// Seawater freezes at about -1.9 C, so "near-freezing" is kept for water
// below 0 C.
const TEMP_BANDS = [
  { max: 0, word: 'near-freezing' },
  { max: 5, word: 'very cold' },
  { max: 12, word: 'cold' },
  { max: 20, word: 'mild' },
  { max: 26, word: 'warm' },
  { max: Infinity, word: 'tropically warm' },
];

const DEPTH_BANDS = [
  { max: 200, word: 'a shallow dive, barely past the surface layer' },
  { max: 800, word: 'a solid mid-water dive' },
  { max: 1500, word: 'a deep dive' },
  { max: 2200, word: 'about as deep as a standard float is built to go' },
  // Deep Argo floats go down to 4,000 or 6,000 m.
  { max: Infinity, word: 'far below the 2,000 a standard float reaches. This is a Deep Argo float' },
];

function bandFor(bands, value) {
  return bands.find((b) => value <= b.max).word;
}

// The timestamp is the float's last surfacing, so that's all the note
// claims. Read in UTC so the date doesn't shift with time zone.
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

  return `Float ${float.wmo} ${float.past ? 'surfaced' : 'last surfaced'} on ${surfacedOn(float.time)}. ` +
    `Its surface reading came back ${tempWord}, at ${temp}\u00b0C. ` +
    `On that dive it reached ${depth} dbar, ${depthWord}.`;
}
