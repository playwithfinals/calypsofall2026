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
| Field note under each float | ✅ written by simple built-in rules | an `ANTHROPIC_API_KEY` (optional, see below) |
| "Ask this float" | shows "isn't set up on this copy" | only works on the hosted site (Lovable's AI gateway) |

The float data ships inside the project (`src/calypso/data/argo_sample.json`), so the site
never needs to reach the Argo servers while it runs.

### Optional: AI-written field notes

The AI layer is optional everywhere: without it, notes come from a small, readable rule set
(`src/calypso/notes/fieldNotes.js`) and the page labels them "Written by simple rules".
To try AI notes locally, set a key before starting:

```bash
# macOS / Linux
ANTHROPIC_API_KEY=your-key bun run dev
```

```powershell
# Windows PowerShell
$env:ANTHROPIC_API_KEY = "your-key"; bun run dev
```

The model only ever receives one float's own numbers (ID, near-surface temperature, deepest
reading, date). Here it runs as a server function (`src/calypso/fieldNote.functions.ts`); the
project report describes the same optional backend deployed as an AWS Lambda function calling
the same API.

---

## Other things you can do

```bash
node eval/context_eval.mjs --json   # context evaluation (writes eval/results.json)
node eval/model_eval.mjs --provider dry   # model-answer evaluation pipeline test (no key)
# with a key: --provider lovable | anthropic | openai  (see the top of eval/model_eval.mjs)
bun run test      # run the test suite (Vitest)
bun run build     # production build
```

### Refresh the float data (optional)

The data is a snapshot; float ages on the page are measured from the snapshot date, so the
site stays correct without refreshing. To take a new snapshot you need **Python 3.12**
(argopy's dependencies don't all support newer Python yet).

```bash
cd pipeline
python3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python build_dataset.py            # rewrites src/calypso/data/argo_sample.json
python fingerprint.py              # checks the data still matches its check code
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
| `pipeline/` | The offline Python script that makes a new data snapshot |
| `src/calypso/__tests__/` | Tests, including security checks on the AI endpoints |

**Models used** (for reproducibility): "Ask this float" uses `openai/gpt-6-astra` through
Lovable's AI gateway; optional field notes use Anthropic `claude-haiku-4-5-20251001`.

---

## Hosting

The public site is hosted on [Lovable](https://lovable.dev), which runs the page and the two
small server functions (field notes, "Ask this float") and stores asked questions. Questions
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
