# calypso

**Provenance-aware exploration of the global Argo float network.**

Thousands of small robots (Argo floats) drift through the ocean. Every ten days each one
sinks to 2,000 metres, rises back up measuring the water, and sends home what it found.
calypso puts 100 of them on a map: pick a float to see what it measured, replay
where it drifted, and click any number to see where it came from.

By **Bhavishya Srivastava** · Research project, junior year, Fall 2026.

**Live site:** https://calypsofall2026.lovable.app · **Paper:** [calypso-paper.pdf](public/calypso-paper.pdf)

---

## Run it on your own computer

You need **[Bun](https://bun.sh)** (the project's package manager; its lockfile is `bun.lock`)
and **[Git](https://git-scm.com)**. That's all for the website itself.

```bash
git clone https://github.com/playwithfinals/calypsofall2026.git calypso
cd calypso
bun install
bun run dev
```

Open the address `bun run dev` prints in your browser. That's it: the map, every float, the
drift replay, the animated float cycle and the "how do we know?" notes all work
with no accounts and no keys.

No Bun? [Node.js](https://nodejs.org) 22 or newer works too: `npm install`, then `npm run dev`.
npm writes its own `package-lock.json`; it is ignored by git, so `bun.lock` stays the one lockfile.

### What works out of the box, and what needs a key

| Feature | Without any setup | What turns on the extra |
|---|---|---|
| Map of 100 floats, date button (where the same floats were in earlier months), data page with a sortable table and downloads (PDF, CSV, Excel, TXT), float log, graphs of every dive, currents, drift replay, Fig. 1 | ✅ works | nothing needed |
| Note under each float | ✅ written by simple built-in rules | nothing needed |
| "Ask this float" | shows "isn't set up on this copy" | only works on the hosted site (Lovable AI); uses the float's latest readings from Argo's ERDDAP server |
| Listen (read aloud) | ✅ uses the browser's own voices | nothing needed |

The float data ships inside the project (`src/calypso/data/argo_sample.json`), so the map
works when the Argo servers are down, with the last dives it has; the page says so once they are over three days out of date.

### About the AI

"Ask this float" is the one AI feature. It runs through Lovable's AI gateway, using the
`LOVABLE_API_KEY` that Lovable provides to the hosted site, so a copy on your own computer
shows "isn't set up on this copy". The model only receives the asked-about float's own
numbers. The note under each float is written by a small, readable rule set
(`src/calypso/notes/fieldNotes.js`), no AI.

---

## Other things you can do

```bash
node eval/context_eval.mjs --json   # context evaluation (writes eval/results.json)
node eval/model_eval.mjs --provider dry   # model-answer evaluation pipeline test (no key)
# with LOVABLE_API_KEY set: --provider lovable  (see the top of eval/model_eval.mjs)
bun run test      # run the test suite (Vitest)
bun run build     # production build
```

### The float data updates itself

Every day at 11:59 pm India time, 18:29 UTC (and at 21:29 UTC if that run was skipped or failed) a GitHub Action (`.github/workflows/refresh-data.yml`) runs
`scripts/build-floats.ts`. For each of the 100 floats it reads the newest complete profile from
the Argo GDAC, or its Amazon S3 copy, and the drift from Ifremer's ERDDAP. A float that has
been silent for 30 days is replaced by another one, picked by chance. The page reads
the result from GitHub, so new data is live within minutes, without republishing in Lovable;
the clock in the date button says when it last ran. If Argo doesn't answer it tries
again for about an hour; if that fails too, yesterday's data stays.
To run it now: GitHub → **Actions** → **Daily data** → **Run workflow**.

To do it by hand (about two minutes):

```bash
bun scripts/build-floats.ts                 # writes src/calypso/data/argo_sample.json
python pipeline/fingerprint.py --stamp      # adds the check code
bun scripts/build-history.ts                # the same floats in earlier months
python pipeline/fingerprint.py              # checks the data still matches it
pip install -r pipeline/requirements.txt
python pipeline/make_figures.py             # redraws Figs. 2-4 in public/figures/
```

---

## How it fits together

| Path | What it is |
|---|---|
| `src/routes/index.tsx` | The page itself (all the text and sections) |
| `src/calypso/boot.js` | Starts the map and everything else once the page loads |
| `src/calypso/render/` | The map and the float log |
| `src/calypso/site/` | Smaller pieces: Fig. 1 (`cycleAnim.js`), drift replay, sources, "how do we know?" notes, floats bobbing |
| `src/calypso/notes/` | Field-note rules and float status (on schedule, overdue, gone quiet) |
| `src/calypso/ask/` | "Ask this float": the server builds the prompt only from the bundled data |
| `src/calypso/data/` | The float data snapshot and how the page reads it |
| `scripts/build-floats.ts` | Brings the 100 floats up to date and writes the data file, daily |
| `pipeline/` | Python: the data check code and the figures |
| `public/figures/` | Figs. 2-4, drawn by `pipeline/make_figures.py` (matplotlib + GSW/TEOS-10) |
| `src/calypso/__tests__/` | Tests, including security checks on the AI endpoint |

**Model used** (for reproducibility): "Ask this float" uses `openai/gpt-6-astra` through
Lovable's AI gateway (set in `src/calypso/ask/askFloat.server.ts`).

---

## Hosting

The public site is hosted on [Lovable](https://lovable.dev), which runs the page and one
server function ("Ask this float") and stores asked questions. Questions
and answers are saved for this research project, with a name only if the visitor typed one, and are
not shown to other visitors.

---

## Sources

- Roemmich et al. (2009), "The Argo Program: Observing the Global Ocean with Profiling Floats," *Oceanography* 22(2). https://doi.org/10.5670/oceanog.2009.36
- Wong et al. (2020), "Argo Data 1999–2019," *Frontiers in Marine Science* 7:700. https://doi.org/10.3389/fmars.2020.00700
- The Argo Program, Scripps/UCSD: https://argo.ucsd.edu (how floats work, data FAQ)
- NASA Sea Level, Argo: https://sealevel.nasa.gov/missions/argo
- Fig. 1 is based on the Argo cycle diagram by Thomas Haessig.

**Data acknowledgement** (as requested by Argo): these data were collected and made freely
available by the International Argo Program and the national programs that contribute to it
(https://argo.ucsd.edu, https://www.ocean-ops.org). The Argo Program is part of the Global
Ocean Observing System. Argo (2000). Argo float data and metadata from Global Data Assembly
Centre (Argo GDAC). SEANOE. https://doi.org/10.17882/42182
