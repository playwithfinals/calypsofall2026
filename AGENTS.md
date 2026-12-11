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

- Lovable builds and publishes the site from the `lovable-sync` branch, not `main`. Keep the two the same: push work to both (main is a fast-forward of lovable-sync). The daily data job commits to `lovable-sync` and then fast-forwards `main`. A new version goes live only after "Publish → Update" in Lovable.
- The calypso page is the original vanilla-JS DOM modules under `src/calypso/`, booted from `src/routes/index.tsx` via `bootCalypso()` in a `useEffect`; keep module top-levels free of DOM access so SSR can import them, and return disposers from anything that adds effects or listeners.
- `src/styles.css` loads Tailwind theme + utilities without preflight, because `src/calypso/calypso.css` relies on browser default spacing and `content-box` sizing.
- Calypso CSS variables are namespaced `--oa-*` and defined in `src/styles.css` so they never collide with the shadcn tokens.
- "Ask this float" is the only AI feature; its gateway URL and model are in `src/calypso/ask/askFloat.server.ts`. Float notes come from the local rules in `src/calypso/notes/fieldNotes.js`, so everything but asking works with zero setup.
- `pipeline/build_dataset.py` rewrites `src/calypso/data/argo_sample.json`; the daily `.github/workflows/refresh-data.yml` (06:00 UTC) runs it with `--no-fallback`, runs `scripts/build-fleet.ts` (writes `public/data/fleet.json`), and commits to `lovable-sync` only if tests and build pass; a failed step keeps yesterday's file. The browser reads both files from raw.githubusercontent.com (`data/remote.js`, 3 s timeout, falling back to the copies in the build), so daily data goes live without a Lovable publish; `useDataFile` only takes a newer, well-formed file. The clock at the top (`site/updated.js`) shows fleet.json's `generated_at`.
- `pipeline/make_figures.py` draws Figs. 2-4 (`public/figures/*.svg`, kept for the paper, not on the page) from the bundled data with matplotlib and GSW (TEOS-10); the daily workflow reruns it after a data refresh. `.github/workflows/ci.yml` runs the tests and a build on every push. Don't hand-edit those SVGs.
- At runtime the server (never the browser) talks to three public Argo servers, defined in `src/calypso/ask/argoServers.server.ts`: Ifremer ERDDAP (CSV), the GDAC file server and its S3 mirror (NetCDF profile files, read by our own `netcdf.server.ts`). `getLatestFloat` (`liveFloat.server.ts`) fetches a featured float's latest profile for "Ask this float" (tries ERDDAP, GDAC, S3 in turn), using adjusted values for data modes A/D, raw for R, QC 1-2 only, cached an hour, falling back to the bundled float. The fleet dots come from `public/data/fleet.json`: `buildFleet` (`ask/fleet.server.ts`) reads the GDAC's `ar_index_this_week_prof.txt`, drops floats whose newest profile is over 7 days old (the index also lists re-checked old profiles), opens every float's newest file and keeps those with QC-good readings; `thinFleet` keeps the newest per 10° square. Tapping a dot calls `getFleetFloat` (`fleet.functions.ts`) with the float's exact file path (validated), which reads it live from the GDAC (S3 copy as backup); `site/fleet.js` adds the float to the list so the float log and Ask work for it too.
- "Ask this float" goes through `requestFloatAnswer` (`src/calypso/ask/`): the server looks the float up by WMO (bundled data, updated from ERDDAP when newer) and sends only those real numbers to Lovable AI, so the browser can never feed the model invented readings.
- Each saved question carries an optional `session_tag` (random per visit, e.g. `blue-otter-42`) and `display_name` (only if the visitor typed one), both validated in `askValidation.ts`. If the table lacks those columns, the insert retries without them.

- Answered float questions are saved to the private `community_questions` table (no anon/authenticated access since 2026-12-01) only by `requestFloatAnswer` on the server (service role, no insert policy), so every logged answer came from a real model call on bundled data. The page no longer shows this log (the public question log section was removed on 2026-11-19); the rows are kept as research data.
