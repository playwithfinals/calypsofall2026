import raw from './argo_sample.json';

// Everything the render/state layers know about Argo data comes through
// here — nobody else touches the JSON file directly.
export function loadArgoFloats() {
  return raw.floats.map((f) => ({
    wmo: f.wmo,
    lat: f.lat,
    lon: f.lon,
    time: f.time,
    surfaceTempC: f.temperature_c[0],
    maxDepthDbar: f.pressure_dbar.length ? Math.max(...f.pressure_dbar) : 0,
    depthProfile: f.pressure_dbar.map((p, i) => ({
      pressureDbar: p,
      temperatureC: f.temperature_c[i],
      salinityPsu: f.salinity_psu[i],
    })),
    // Real drift history -- oldest to newest. Empty for a dataset
    // generated before trajectory extraction existed, so older JSON
    // files degrade gracefully instead of breaking.
    trajectory: f.trajectory || [],
    // The national Data Assembly Centre that processes this float's data
    // (e.g. 'aoml'), when the pipeline could look it up.
    dac: f.dac || null,
  }));
}

// The moment the data snapshot was taken (end of the day the pipeline
// ran, UTC). Float ages are measured from here, not from today, so the
// page stays true however long it runs without a data refresh. Falls
// back to now for a file without a date.
export function snapshotDate() {
  const d = raw.generated_at ? new Date(`${raw.generated_at}T23:59:59Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : new Date();
}

// Where this dataset actually came from, honestly -- the pipeline
// writes this itself (see pipeline/build_dataset.py's main()), so
// this reports the real source, never a guess. Falls back gracefully
// for a JSON file generated before this field existed.
export function getDatasetMeta() {
  return {
    source: raw.source || 'unknown (older dataset file, predates source tracking)',
    generatedAt: raw.generated_at || null,
    // SHA-256 of the floats, written by pipeline/fingerprint.py.
    sha256: raw.sha256 || null,
    floatCount: raw.floats.length,
  };
}
