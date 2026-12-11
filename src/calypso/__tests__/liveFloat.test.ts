import { describe, expect, it, vi } from "vitest";

import {
  getLatestFloat,
  mergeLatest,
  parseLatestProfile,
  type FloatData,
} from "../ask/liveFloat.server";
import { erddapStart } from "../ask/argoServers.server";
import { clearIndexCache, refreshAll, validateSource } from "../liveData.functions";

// ERDDAP's reply to the combined "which floats are new" query.
const index = (...rows: string[]) => `platform_number,time\n,UTC\n${rows.join("\n")}`;
import { applyLiveFloats, snapshotDate, utcTime } from "../data/index.js";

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
    expect(res.answered).toBe(false);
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

describe("Update button (all floats)", () => {
  it("returns only floats with a newer profile, as compact arrays", async () => {
    clearIndexCache();
    const ok = vi.fn(async (url: string) => {
      const u = decodeURIComponent(url);
      // the one combined query: float 11 has a newer cycle, 12 doesn't
      if (u.includes("distinct()")) return new Response(index("11,2026-12-11T08:55:58Z", "12,2026-11-01T00:00:00Z"));
      return u.includes('platform_number="11"') ? new Response(csv) : new Response("", { status: 404 });
    });
    const res = await refreshAll(
      [bundled(11), bundled(12)],
      "erddap",
      ok as unknown as typeof fetch,
    );
    expect(res).toMatchObject({ checked: 2, unreachable: 0 });
    expect(ok).toHaveBeenCalledTimes(2); // the combined query + float 11 only
    expect(res.updated).toHaveLength(1);
    expect(res.updated[0]).toMatchObject({
      wmo: 11,
      server: "Ifremer ERDDAP",
      time: "2026-12-11T08:55:58Z",
      p: [4.1, 1997.6],
      t: [4.25, 3.12],
      s: [34.05, 34.91],
    });
  });

  it("counts floats no server answered for, and makes no calls for the snapshot", async () => {
    const down = vi.fn(async () => new Response("", { status: 503 }));
    const res = await refreshAll(
      [bundled(21), { ...bundled(22), dac: "bodc" }],
      "auto",
      down as unknown as typeof fetch,
    );
    expect(res).toMatchObject({ checked: 2, unreachable: 2, updated: [] });
    const none = vi.fn();
    expect(
      await refreshAll([bundled(23)], "snapshot", none as unknown as typeof fetch),
    ).toMatchObject({ updated: [] });
    expect(none).not.toHaveBeenCalled();
  });

  it("only accepts the five server choices", () => {
    expect(validateSource({ source: "gdac" })).toBe("gdac");
    expect(validateSource({ source: "https://evil" })).toBe("auto");
    expect(validateSource(null)).toBe("auto");
  });
});

describe("putting live profiles on the page", () => {
  it("updates floats in place and goes back to the snapshot", () => {
    const floats = [bundled(31), bundled(32)];
    const snapshot = structuredClone(floats);
    const live = {
      wmo: 32,
      server: "Argo GDAC (Ifremer)",
      time: "2026-12-11T08:55:58Z",
      lat: 49.9,
      lon: -48.7,
      p: [4.1, 1997.6],
      t: [4.25, 3.12],
      s: [34.05, 34.91],
      trajectory: [],
    };
    const same = floats[1];
    applyLiveFloats(floats, snapshot, [live], "2026-12-11T20:00:00Z");
    expect(floats[1]).toBe(same);
    expect(floats[1]).toMatchObject({
      time: live.time,
      surfaceTempC: 4.25,
      maxDepthDbar: 1997.6,
      liveServer: "Argo GDAC (Ifremer)",
    });
    expect(floats[1]!.depthProfile[1]).toEqual({
      pressureDbar: 1997.6,
      temperatureC: 3.12,
      salinityPsu: 34.91,
    });
    expect(snapshotDate().toISOString()).toBe("2026-12-11T20:00:00.000Z");
    applyLiveFloats(floats, snapshot, [], null);
    expect(floats).toEqual(snapshot);
    expect(snapshotDate().toISOString()).not.toBe("2026-12-11T20:00:00.000Z");
  });
});

describe("cache and a newer data file", () => {
  it("never reports a cached profile as newer than the bundled data", async () => {
    const ok = vi.fn(async () => new Response(csv));
    const first = await getLatestFloat(bundled(41), "erddap", ok as unknown as typeof fetch);
    expect(first.live).toBe(true);
    // The weekly data file now already has that profile.
    const updatedBundle = { ...bundled(41), time: "2026-12-11T08:55:58Z" };
    const second = await getLatestFloat(updatedBundle, "erddap", ok as unknown as typeof fetch);
    expect(ok).toHaveBeenCalledTimes(1); // served from the cache
    expect(second.live).toBe(false);
    expect(second.answered).toBe(true);
  });
});

describe("data file times", () => {
  it("reads zone-less Argo times as UTC", () => {
    expect(utcTime("2026-12-01T21:58:03.000000000")).toBe("2026-12-01T21:58:03.000Z");
    expect(utcTime("2026-12-01T21:58:03")).toBe("2026-12-01T21:58:03.000Z");
    expect(utcTime("2026-12-11T08:55:58Z")).toBe("2026-12-11T08:55:58Z");
    expect(Date.parse(utcTime("2026-12-01T21:58:03.000000000"))).toBe(
      Date.UTC(2026, 11, 1, 21, 58, 3),
    );
  });
});

describe("fail-safe and light on the servers", () => {
  it("asks ERDDAP only for rows after the profile we have, within 60 days", () => {
    const now = Date.UTC(2026, 11, 11);
    expect(erddapStart("2026-12-08T10:29:03.000Z", now)).toBe("2026-12-08T10:29:03Z");
    expect(erddapStart("2025-01-01T00:00:00Z", now)).toBe("2026-10-12T00:00:00Z");
    expect(erddapStart(null, now)).toBe("2026-11-29T00:00:00Z");
  });

  it("in auto mode, stops at the first server that answers", async () => {
    const none = vi.fn(async () => new Response("", { status: 404 }));
    const res = await getLatestFloat(
      { ...bundled(51), dac: "bodc" },
      "auto",
      none as unknown as typeof fetch,
    );
    expect(none).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ live: false, answered: true });
  });

  it("moves to the next server when one is down", async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("erddap")) throw new Error("down");
      return url.endsWith("/profiles/")
        ? new Response('<a href="R52_001.nc">')
        : new Response("", { status: 500 });
    });
    const res = await getLatestFloat(
      { ...bundled(52), dac: "bodc" },
      "auto",
      f as unknown as typeof fetch,
    );
    expect(calls[0]).toContain("erddap");
    expect(calls.some((u) => u.includes("data-argo.ifremer.fr"))).toBe(true);
    expect(res.live).toBe(false);
  });

  it("gives up on the whole update at the deadline", async () => {
    const hang = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    const t = Date.now();
    const res = await refreshAll(
      [bundled(61), bundled(62), bundled(63)],
      "erddap",
      hang as unknown as typeof fetch,
      300,
    );
    expect(Date.now() - t).toBeLessThan(3000);
    expect(res).toMatchObject({ checked: 3, unreachable: 3, updated: [] });
  });
});

describe("request budget", () => {
  it("stops calling servers past the budget and counts the rest as not reached", async () => {
    clearIndexCache();
    // ERDDAP is down, so "auto" checks every float on the GDAC (2 calls each)
    const f = vi.fn(async (url: string) =>
      String(url).includes("erddap") ? new Response("", { status: 503 }) : new Response("", { status: 404 }),
    );
    const many = Array.from({ length: 10 }, (_, i) => ({ ...bundled(70 + i), dac: "bodc" }));
    const res = await refreshAll(many, "auto", f as unknown as typeof fetch, 5000, 4);
    expect(f).toHaveBeenCalledTimes(4);
    expect(res).toMatchObject({ checked: 10, unreachable: 7 });
  });
});

describe("one ERDDAP query for all floats", () => {
  it("fetches nothing more when no float has new data, and caches that answer", async () => {
    clearIndexCache();
    const f = vi.fn(async () => new Response("", { status: 404 }));
    const floats = [bundled(81), bundled(82)];
    expect(await refreshAll(floats, "auto", f as unknown as typeof fetch)).toMatchObject({ updated: [], unreachable: 0 });
    await refreshAll(floats, "auto", f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("asks only from the oldest held profile, for just these floats", async () => {
    clearIndexCache();
    const f = vi.fn(async (_url: string) => new Response("", { status: 404 }));
    await refreshAll([bundled(83), { ...bundled(84), time: "2026-12-10T00:00:00Z" }], "erddap", f as unknown as typeof fetch);
    const url = decodeURIComponent(String(f.mock.calls[0]![0]));
    expect(url).toContain('platform_number=~"(83|84)"');
    expect(url).toContain(`time>${erddapStart("2026-11-12T22:52:26Z")}`); // the oldest of the two
  });
});
