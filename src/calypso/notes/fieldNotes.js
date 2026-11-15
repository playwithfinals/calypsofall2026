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
  { max: 1500, word: 'a genuinely deep dive' },
  { max: Infinity, word: 'about as deep as these floats are built to go' },
];

function bandFor(bands, value) {
  return bands.find((b) => value <= b.max).word;
}

export function generateFieldNote(float) {
  const year = float.time.slice(0, 4);
  const tempWord = bandFor(TEMP_BANDS, float.surfaceTempC);
  const depthWord = bandFor(DEPTH_BANDS, float.maxDepthDbar);

  return `Float ${float.wmo} has been drifting since ${year}. ` +
    `Its last surface reading came back ${tempWord}, at ${float.surfaceTempC}\u00b0C. ` +
    `On its most recent dive it reached ${float.maxDepthDbar} dbar, ${depthWord} for this stretch of ocean.`;
}
