import bundled from './argo_sample.json';

// The data file built into the site. remote.js may swap in a newer copy
// from GitHub (see useDataFile), so new data shows without republishing.
let raw = bundled;

// Uses `next` (a data file read from GitHub) if it looks right and is
// newer than the one in use. Returns true if it was used.
export function useDataFile(next) {
  const ok = Array.isArray(next?.floats) && next.floats.length >= 10
    && next.floats.every((f) => Number.isFinite(f?.wmo) && Array.isArray(f.pressure_dbar) && Array.isArray(f.temperature_c) && Array.isArray(f.salinity_psu))
    && typeof next.generated_at === 'string' && next.generated_at > (raw.generated_at || '');
  if (ok) raw = next;
  return ok;
}

// Argo times are UTC. Older data files wrote them without a zone and with
// nanoseconds ("2026-12-01T21:58:03.000000000"), which JavaScript would
// read as local time, so they're turned into "2026-12-01T21:58:03.000Z".
export function utcTime(t) {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?$/.exec(String(t));
  return m ? `${m[1]}${(m[2] || '.000').slice(0, 4).padEnd(4, '0')}Z` : t;
}

// The only module that reads the data file.
export function loadArgoFloats() {
  return raw.floats.map((f) => ({
    wmo: f.wmo,
    lat: f.lat,
    lon: f.lon,
    time: utcTime(f.time),
    surfaceTempC: f.temperature_c[0],
    maxDepthDbar: f.pressure_dbar.length ? Math.max(...f.pressure_dbar) : 0,
    depthProfile: f.pressure_dbar.map((p, i) => ({
      pressureDbar: p,
      temperatureC: f.temperature_c[i],
      salinityPsu: f.salinity_psu[i],
    })),
    // Drift history, oldest to newest. Empty for older data files.
    trajectory: (f.trajectory || []).map((p) => ({ ...p, time: utcTime(p.time) })),
    // The national Data Assembly Centre that processes this float's data
    // (e.g. 'aoml'), when the pipeline could look it up.
    dac: f.dac || null,
  }));
}

// When the snapshot was taken (end of that UTC day). Float ages are
// measured from here, so they stay right without a refresh.
export function snapshotDate() {
  const d = raw.generated_at ? new Date(`${raw.generated_at}T23:59:59Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : new Date();
}

// Where the data came from, as written by pipeline/build_dataset.py.
export function getDatasetMeta() {
  return {
    source: raw.source || 'unknown (older dataset file, predates source tracking)',
    generatedAt: raw.generated_at || null,
    // SHA-256 of the floats, written by pipeline/fingerprint.py.
    sha256: raw.sha256 || null,
    floatCount: raw.floats.length,
  };
}

