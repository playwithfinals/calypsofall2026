import raw from './argo_sample.json';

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

// When the data on the page was collected: the moment of the last live
// update by the map's Update button, else the end of the snapshot's UTC
// day. Float ages are measured from here, so they stay right either way.
let liveAsOf = null;
export function snapshotDate() {
  if (liveAsOf) return liveAsOf;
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

// Puts the latest profiles from a live server (liveData.functions.ts) onto
// the floats, in place, so every view that holds the array sees them.
// Floats not in `updated` go back to their snapshot values. Pass an empty
// list and no date to return to the snapshot.
export function applyLiveFloats(floats, snapshot, updated, asOf) {
  const byWmo = new Map(updated.map((u) => [u.wmo, u]));
  floats.forEach((f, i) => {
    const u = byWmo.get(f.wmo);
    delete f.liveServer;
    if (!u) {
      Object.assign(f, structuredClone(snapshot[i]));
      return;
    }
    Object.assign(f, {
      lat: u.lat,
      lon: u.lon,
      time: u.time,
      surfaceTempC: u.t[0],
      maxDepthDbar: Math.max(...u.p),
      depthProfile: u.p.map((p, k) => ({ pressureDbar: p, temperatureC: u.t[k], salinityPsu: u.s[k] })),
      trajectory: u.trajectory,
      liveServer: u.server,
    });
  });
  liveAsOf = updated.length && asOf ? new Date(asOf) : null;
}
