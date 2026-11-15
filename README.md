# calypso

A live map of real ocean data. calypso pulls real profiles from Argo floats,
robots that drift through the ocean measuring temperature and salinity, and turns
them into something you can click through: real depth charts, real drift paths, and
a field note written from each float's own numbers.

Built by Bhavishya Srivastava, as a research mini project.

## Structure

- `src/routes/index.tsx` — the page markup; boots the map modules on load.
- `src/calypso/` — the original map, panel, tour, sound, and data modules.
- `src/calypso/fieldNote.functions.ts` — the live AI field-note backend (optional,
  needs an `ANTHROPIC_API_KEY` secret; otherwise notes come from the local rules in
  `src/calypso/notes/fieldNotes.js`).
- `pipeline/` — the offline Python data pipeline that refreshes
  `src/calypso/data/argo_sample.json`.

## Refresh the dataset

```
cd pipeline
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 build_dataset.py
```

## Tests

```
bunx vitest run
```

## Sources

- Roemmich et al. (2009), "The Argo Program," *Oceanography* 22(2). https://doi.org/10.5670/oceanog.2009.36
- Wong et al. (2020), "Argo Data 1999-2019," *Frontiers in Marine Science* 7:700. https://doi.org/10.3389/fmars.2020.00700
- NASA Sea Level, Argo: https://sealevel.nasa.gov/missions/argo
- The Argo Program, Scripps/UCSD: https://argo.ucsd.edu
