import { describe, expect, it } from "vitest";
import { arrange } from "../site/dataPage";

const f = (wmo: number, time: string, surfaceTempC: number, dac: string) => ({
  wmo,
  time,
  surfaceTempC,
  dac,
});
const floats = [
  f(5900001, "2026-12-10T00:00:00Z", 3, "aoml"),
  f(1900002, "2026-12-12T00:00:00Z", 25, "bodc"),
  f(1900001, "2026-12-11T00:00:00Z", 25, "aoml"),
];
const ids = (key: string, down: boolean, query?: string) =>
  arrange(floats, { key, down }, query).map((x) => x.wmo);

describe("the table on the data page", () => {
  it("sorts by any column, both ways, equal ones by float number", () => {
    expect(ids("time", true)).toEqual([1900002, 1900001, 5900001]);
    expect(ids("temp", true)).toEqual([1900001, 1900002, 5900001]);
    expect(ids("temp", false)).toEqual([5900001, 1900001, 1900002]);
  });

  it("filters by float number or data centre and leaves the list itself alone", () => {
    expect(ids("wmo", false, " AOML ")).toEqual([1900001, 5900001]);
    expect(ids("wmo", false, "19000")).toEqual([1900001, 1900002]);
    expect(ids("wmo", false, "nothing")).toEqual([]);
    expect(floats[0]!.wmo).toBe(5900001);
  });
});
