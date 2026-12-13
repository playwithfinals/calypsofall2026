<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Follow `.claude/skills/karpathy-guidelines/SKILL.md` for every change: ask when unclear, simplest thing that works, touch only what was asked, verify before saying done.
- Lovable builds and publishes the site from the `lovable-sync` branch, not `main`. Keep the two the same: push work to both (main is a fast-forward of lovable-sync). The daily data job commits to `lovable-sync` and then fast-forwards `main`. A new version goes live only after "Publish → Update" in Lovable.
- The site is one scrolling page plus one data page, `/data` (the owner asked for it; they don't want any others). Both are vanilla-JS DOM modules under `src/calypso/`, booted in a `useEffect` (`bootCalypso()` from `src/routes/index.tsx`, `bootDataPage()` from `src/routes/data.tsx`). The map, the date button and the check for newer dives are shared: markup in `MapParts.tsx`, code in `site/mapView.js`; keep module top-levels free of DOM access so SSR can import them, and return disposers from anything that adds effects or listeners.
- `src/styles.css` loads Tailwind theme + utilities without preflight, because `src/calypso/calypso.css` relies on browser default spacing and `content-box` sizing.
- Calypso CSS variables are namespaced `--oa-*` and defined in `src/styles.css` so they never collide with the shadcn tokens.
- "Ask this float" is the only AI feature; its gateway URL and model are in `src/calypso/ask/askFloat.server.ts`. Float notes come from the local rules in `src/calypso/notes/fieldNotes.js`, so everything but asking works with zero setup.
- `scripts/build-floats.ts` writes `src/calypso/data/argo_sample.json`: 100 floats with complete profiles (`isComplete` in `ask/fleet.server.ts`: starts within 10 dbar, reaches 1,900, no gap over 150), picked by chance with `shuffled` (never by position: evenly spaced dots look fake), read from the GDAC (S3 backup, also for the index), drift tracks from ERDDAP. `nextFloats` keeps the same floats from day to day, takes their newest complete dives, and replaces one only after 30 silent days. `pipeline/fingerprint.py --stamp` then adds the check code. The daily `.github/workflows/refresh-data.yml` (18:29 UTC, which is 11:59 pm in India as the owner asked, and 21:29 if the first run was skipped or failed) runs both and commits to `lovable-sync` only if tests and build pass; a failure keeps yesterday's file. It must run for a year or more with nobody looking: keep tool versions fixed, keep a fallback for every server, and never add a test that odd but real data could fail. The browser reads the file from raw.githubusercontent.com (`data/remote.js`, 6 s timeout) or else the copy in the build (`data/bundled.js`), so daily data goes live without a Lovable publish; `useDataFile` only takes a newer, well-formed file with at least 50 floats; an old file is still shown, and the page says so if Argo can't be asked for newer dives. On every visit, every 30 minutes while the page is open, and before every download, `getNewerFloats` (`ask/newFloats.functions.ts`) then asks the GDAC (index kept 10 minutes) which of the floats have surfaced since and the map updates those dots in place. The clock in the date button's card (`site/updated.js`) shows its `generated_at`.
- Real data only, everywhere, including drawings: the curves in the ten-day loop (`cycleAnim.js`) are one float's readings. Estimated positions (QC 8), readings above the water (pressure < 0) and profiles whose top salinity jumps over 0.5 are rejected (`parseArgoProfile`, `isComplete`).
- "Download Data" (top right) opens the data page (`site/dataPage.js`): the same map with a sortable, filterable table of its floats under it. Picking a float shows a bar with its Download button; the button above the table saves the rows shown, in that order. Either opens the pop-up (`site/download.js`) that asks for PDF, CSV, Excel or TXT, written in the browser by `site/files.js` (`fflate` zips the Excel file). One float's PDF is a report with its seven graphs and no list of readings; the PDF of all floats is a map and one line each. Files must hold exactly the numbers shown, with each Argo file's name.
- Date button (`site/timeMachine.js`, `#oa-time`, top right): the only place to change the date. It shows where today's 100 floats (and no others; the owner wants no fluff) were in earlier months. `scripts/build-history.ts` writes `public/data/history.json` from ERDDAP, each float's first dive of every month; the daily job rebuilds it right after the floats so both files hold the same ones. Picking a past float reads that dive's original file through `getPastDive` (`ask/pastDive.functions.ts`). "Ask this float" is only for today's dives. Don't write data dates into the page's text; anything date-like comes from the data. The page says why only 100 floats show, without naming the host.
- "Its whole life" (`site/lifeCharts.js`): the seven graphs of Euro-Argo Fleet Monitoring (T/S, three sections, three overlays) for the picked float. `getWholeLife` (`ask/wholeLife.server.ts`) reads the float's `<wmo>_prof.nc`; ranges and counts use every good reading, the lines a thinned set of real ones (never averages). Colour scales end at the 1st/99th percentile (5th/95th for density) and density is TEOS-10 sigma0, both matched to Euro-Argo's own charts. `ask/teos10.server.ts` and `teos10Atlas.json` are copied from GSW-C by script; don't retype them, and keep `teos10.LICENSE.txt`. Readings flagged good but far off the axis are counted in the caption, never hidden.
- `site/charts.js` makes plain shapes that `toSvg` puts on the page and `toPdf` in the PDF, so both are the same picture. No rainbow colour scales.
- Currents button on the map (`render/currents.js`, off at first): streamlines of ANDRO's average flow at about 1,000 m, 2000-2025 (`public/data/currents.json`, written by hand-run `pipeline/make_currents.py`). It's an average; never call it live.
- Every dot on the map must have a value: never show a float without a complete profile. Dots are plain and coloured by surface temperature; the owner doesn't want numbers, sliders or cards on the map.
- `pipeline/make_figures.py` draws Figs. 2-4 (`public/figures/*.svg`, kept for the paper, not on the page) from the bundled data with matplotlib and GSW (TEOS-10); run it by hand. `.github/workflows/ci.yml` runs the tests and a build on every push. Don't hand-edit those SVGs.
- At runtime the server (never the browser) talks to three public Argo servers, defined in `src/calypso/ask/argoServers.server.ts`: Ifremer ERDDAP (CSV), the GDAC file server and its S3 mirror (NetCDF profile files, read by our own `netcdf.server.ts`). `getLatestFloat` (`liveFloat.server.ts`) fetches a float's latest profile for "Ask this float" (tries ERDDAP, GDAC, S3 in turn), using adjusted values for data modes A/D, raw for R, QC 1-2 only, cached an hour, falling back to the bundled float. A float that isn't in the server's copy of the data file is looked up in the GDAC's list of this week's profiles (`loadFleetFloat`).
- "Ask this float" goes through `requestFloatAnswer` (`src/calypso/ask/`): the server looks the float up by WMO (bundled data, updated from ERDDAP when newer) and sends only those real numbers to Lovable AI, so the browser can never feed the model invented readings.
- Each saved question carries an optional `session_tag` (random per visit, e.g. `blue-otter-42`) and `display_name` (only if the visitor typed one), both validated in `askValidation.ts`. If the table lacks those columns, the insert retries without them.

- Answered float questions are saved to the private `community_questions` table (no anon/authenticated access since 2026-12-01) only by `requestFloatAnswer` on the server (service role, no insert policy), so every logged answer came from a real model call on bundled data. The page no longer shows this log (the public question log section was removed on 2026-11-19); the rows are kept as research data.
