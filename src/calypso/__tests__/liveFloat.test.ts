import { describe, expect, it, vi } from "vitest";

import {
  getLatestFloat,
  mergeLatest,
  parseLatestProfile,
  type FloatData,
} from "../ask/liveFloat.server";

// columns: cycle,time,lat,lon,mode, raw p,t,s + qc, adjusted p,t,s + qc
const csv = `cycle_number,time,latitude,longitude,data_mode,pres,temp,psal,pres_qc,temp_qc,psal_qc,pres_adjusted,temp_adjusted,psal_adjusted,pres_adjusted_qc,temp_adjusted_qc,psal_adjusted_qc
,UTC,degrees_north,degrees_east,,decibar,degree_Celsius,PSU,,,,decibar,degree_Celsius,PSU,,,
87,2026-11-22T10:34:28Z,50.9,-49.2,R,4.2,4.18,34.08,1,1,1,,,,,,
88,2026-12-01T09:00:00Z,50.5,-49.0,R,5.0,4.0,34.1,1,1,1,,,,,,
88,2026-12-01T09:00:00Z,50.5,-49.0,R,NaN,4.0,34.1,1,1,1,,,,,,
89,2026-12-11T08:55:58Z,49.9,-48.7,A,1997.6,3.0,34.0,1,1,1,1997.6,3.12,34.91,1,1,1
89,2026-12-11T08:55:58Z,49.9,-48.7,A,4.1,4.0,34.0,1,1,1,4.1,4.25,34.05,1,1,2
89,2026-12-11T08:55:58Z,49.9,-48.7,A,500,9.0,35.0,1,1,1,500,9.9,35.5,1,4,1`;

const bundled = (wmo: number): FloatData => ({
  wmo,
  lat: 51,
  lon: -50,
  time: "2026-11-12T22:52:26Z",
  surfaceTempC: 5,
  maxDepthDbar: 2000,
  depthProfile: [{ pressureDbar: 5, temperatureC: 5, salinityPsu: 34 }],
  trajectory: [{ lat: 51, lon: -50, time: "2026-11-12T22:52:26Z" }],
});

describe("live float lookup", () => {
  it("uses adjusted values for corrected profiles and drops bad QC", () => {
    const p = parseLatestProfile(csv)!;
    expect(p.readings).toEqual([
      { pressureDbar: 4.1, temperatureC: 4.25, salinityPsu: 34.05 },
      { pressureDbar: 1997.6, temperatureC: 3.12, salinityPsu: 34.91 },
    ]);
  });

  it("keeps the newest cycle, sorted by depth, and skips bad rows", () => {
    const p = parseLatestProfile(csv)!;
    expect(p.time).toBe("2026-12-11T08:55:58Z");
    expect(p.readings.map((r) => r.pressureDbar)).toEqual([4.1, 1997.6]);
    expect(p.fixes).toHaveLength(3);
  });

  it("updates the float only when the live profile is newer", () => {
    const merged = mergeLatest(bundled(1), parseLatestProfile(csv))!;
    expect(merged.time).toBe("2026-12-11T08:55:58Z");
    expect(merged.surfaceTempC).toBe(4.25);
    expect(merged.maxDepthDbar).toBe(1997.6);
    expect(merged.trajectory).toHaveLength(4);
    expect(
      mergeLatest({ ...bundled(1), time: "2026-12-20T00:00:00Z" }, parseLatestProfile(csv)),
    ).toBeNull();
  });

  it("falls back to the bundled float when the server fails, and caches the result", async () => {
    const down = vi.fn(async () => {
      throw new Error("timeout");
    });
    const res = await getLatestFloat(bundled(2), "auto", down as unknown as typeof fetch);
    expect(res.live).toBe(false);
    expect(res.float.time).toBe("2026-11-12T22:52:26Z");
    await getLatestFloat(bundled(2), "auto", down as unknown as typeof fetch);
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("asks ERDDAP for just this float", async () => {
    const ok = vi.fn(async (_url: string) => new Response(csv));
    const res = await getLatestFloat(bundled(3), "erddap", ok as unknown as typeof fetch);
    expect(res.live).toBe(true);
    expect(decodeURI(ok.mock.calls[0]![0])).toContain('platform_number="3"');
  });
});
