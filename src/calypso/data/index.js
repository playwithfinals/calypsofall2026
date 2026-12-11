import raw from './argo_sample.json';

// The only module that reads the data file.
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
    // Drift history, oldest to newest. Empty for older data files.
    trajectory: f.trajectory || [],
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
