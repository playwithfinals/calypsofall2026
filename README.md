# calypso

**Provenance-aware exploration of the global Argo float network.**

Thousands of small robots (Argo floats) drift through the ocean. Every ten days each one
sinks to 2,000 metres, rises back up measuring the water, and sends home what it found.
calypso puts a recent sample of them on a map: pick a float to see what it measured, replay
where it drifted, and click any number to see where it came from.

By **Bhavishya Srivastava** and **Ankit Saha** · Research project, junior year, Fall 2026.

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
charts, the drift replay, the animated float cycle and the "how do we know?" notes all work
with no accounts and no keys.

No Bun? [Node.js](https://nodejs.org) 22 or newer works too: `npm install`, then `npm run dev`.
npm writes its own `package-lock.json`; it is ignored by git, so `bun.lock` stays the one lockfile.

### What works out of the box, and what needs a key

| Feature | Without any setup | What turns on the extra |
|---|---|---|
| Map, float log, charts, drift replay, Fig. 1 | ✅ works | nothing needed |
| Note under each float | ✅ written by simple built-in rules | nothing needed |
| "Ask this float" | shows "isn't set up on this copy" | only works on the hosted site (Lovable AI); uses the float's latest readings from Argo's ERDDAP server |
| The whole live fleet on the map: every float that surfaced in the last 7 days (about 2,900) from the GDAC's weekly index; tap a dot to read its newest profile | ✅ works | nothing needed |
| This week's robot records under the map: most dives, farthest north and south, first dives. Each holder's newest profile is checked to open; tap one to zoom there | ✅ works | nothing needed |
| Listen (read aloud) | ✅ uses the browser's own voices | nothing needed |

The float data ships inside the project (`src/calypso/data/argo_sample.json`), so the map
works even when the Argo servers are down.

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

Every Monday a GitHub Action (`.github/workflows/refresh-data.yml`) takes a new snapshot
from the live Argo servers and commits it to `main`, which syncs to Lovable. It only commits
when a live server answered, the data's check code verifies, and the tests and build pass;
otherwise the site keeps its current data. To refresh now, or to pick a different server
when one is down: GitHub → **Actions** → **Refresh float data** → **Run workflow**.

To take a snapshot by hand instead you need **Python 3.12**
(argopy's dependencies don't all support newer Python yet).

```bash
cd pipeline
python3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python build_dataset.py            # rewrites src/calypso/data/argo_sample.json
                                   # --source erddap|s3|gdac picks one server
python fingerprint.py              # checks the data still matches its check code
python make_figures.py             # redraws Figs. 2-4 in public/figures/
```

The script tries Ifremer's ERDDAP server first, then two other Argo servers, and as a last
resort a saved sample of older floats. Some Argo servers refuse traffic from cloud
machines, so run it from a home or university network.

---

## How it fits together

| Path | What it is |
|---|---|
| `src/routes/index.tsx` | The page itself (all the text and sections) |
| `src/calypso/boot.js` | Starts the map and everything else once the page loads |
| `src/calypso/render/` | The map, the float log and the depth filter |
| `src/calypso/site/` | Smaller pieces: Fig. 1 (`cycleAnim.js`), drift replay, sources, "how do we know?" notes, floats bobbing |
| `src/calypso/notes/` | Field-note rules and float status (on schedule, overdue, gone quiet) |
| `src/calypso/ask/` | "Ask this float": the server builds the prompt only from the bundled data |
| `src/calypso/data/` | The float data snapshot and how the page reads it |
| `pipeline/` | Python: the data snapshot script and the figure script (both run daily by GitHub Actions; tests run on every push) |
| `public/figures/` | Figs. 2-4, drawn by `pipeline/make_figures.py` (matplotlib + GSW/TEOS-10) |
| `src/calypso/__tests__/` | Tests, including security checks on the AI endpoint |

**Model used** (for reproducibility): "Ask this float" uses `openai/gpt-6-astra` through
Lovable's AI gateway (set in `src/calypso/ask/askFloat.server.ts`).

---

## Hosting

The public site is hosted on [Lovable](https://lovable.dev), which runs the page and the two
server functions ("Ask this float" and the status check) and stores asked questions. Questions
and answers are saved for this research project without names or personal details and are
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
