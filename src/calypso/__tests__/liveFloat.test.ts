import { describe, expect, it, vi } from "vitest";

import {
  getLatestFloat,
  mergeLatest,
  parseLatestProfile,
  type FloatData,
} from "../ask/liveFloat.server";

const csv = `cycle_number,time,latitude,longitude,pres,temp,psal
,UTC,degrees_north,degrees_east,decibar,degree_Celsius,PSU
87,2026-11-22T10:34:28Z,50.9,-49.2,4.2,4.18,34.08
88,2026-12-01T09:00:00Z,50.5,-49.0,5.0,4.0,34.1
88,2026-12-01T09:00:00Z,50.5,-49.0,NaN,4.0,34.1
89,2026-12-11T08:55:58Z,49.9,-48.7,1997.6,3.12,34.91
89,2026-12-11T08:55:58Z,49.9,-48.7,4.1,4.25,34.05`;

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
    const res = await getLatestFloat(bundled(2), down as unknown as typeof fetch);
    expect(res.live).toBe(false);
    expect(res.float.time).toBe("2026-11-12T22:52:26Z");
    await getLatestFloat(bundled(2), down as unknown as typeof fetch);
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("asks ERDDAP for just this float", async () => {
    const ok = vi.fn(async (_url: string) => new Response(csv));
    const res = await getLatestFloat(bundled(3), ok as unknown as typeof fetch);
    expect(res.live).toBe(true);
    expect(decodeURI(ok.mock.calls[0]![0])).toContain('platform_number="3"');
  });
});
