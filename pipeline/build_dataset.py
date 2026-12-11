"""
Takes a snapshot of real Argo floats and writes
src/calypso/data/argo_sample.json for the site.

Tries the live servers in order (ERDDAP, the GDAC mirror on S3, the GDAC
https server). If none answers, it uses a fixed sample of older floats,
unless --no-fallback is given.

Usage:
  python build_dataset.py                 try every server in order
  python build_dataset.py --source s3     one server only (erddap | s3 | gdac)
  python build_dataset.py --no-fallback   if no live server answers, exit 1 and
                                          leave the data file alone (the weekly
                                          GitHub Action uses this)
"""
import argparse
import csv
import sys
import io
import time
import json
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import argopy

from fingerprint import fingerprint

# ---------------------------------------------------------------------------
# CONFIG
# ---------------------------------------------------------------------------

OUT_PATH = Path(__file__).parent.parent / "src" / "calypso" / "data" / "argo_sample.json"

# Most floats on the map. The site has no limit of its own.
MAX_FLOATS = 20

# Small regions in different ocean basins, so the floats spread across the
# map and each query stays light. Each region gives at most
# FLOATS_PER_REGION floats; the Arctic box gives two.
REGIONS = [
    ("North Atlantic", [-60, -10], [30, 60]),
    ("North Pacific", [-170, -120], [20, 45]),
    ("South Atlantic", [-40, 10], [-40, -10]),
    ("South Pacific", [-140, -90], [-40, -10]),
    ("Indian Ocean", [50, 90], [-30, 0]),
    ("Southern Ocean", [-60, -20], [-65, -45]),
    # Fram Strait and the Nansen Basin, north of Svalbard: where Atlantic
    # water enters the Arctic Ocean. Floats here surface only when the sea
    # ice lets them.
    ("Arctic Ocean", [-20, 40], [76, 86], 2),
]
FLOATS_PER_REGION = 3  # keeps each query small and keeps any one basin from dominating

PRES_RANGE = [0, 2000]
RECENT_DAYS = 30  # short window, same reasoning as the region size: less data per request

# Retries per region. ERDDAP regional queries sometimes fail and work on
# a retry (argopy issue euroargodev/argopy#16).
RETRY_ATTEMPTS = 2
RETRY_BACKOFF_SECONDS = [5]  # wait time before the retry

FALLBACK_FLOAT_IDS = [
    2901623, 4901079, 1900857, 3902131, 5900865, 2901746,
    4902252, 2901780, 2902696, 13857, 5906072, 5900446, 6901929, 2902269,
]


# ---------------------------------------------------------------------------
# SHARED HELPERS
# ---------------------------------------------------------------------------

def _recent_date_range(days=RECENT_DAYS):
    """(start, end) ISO dates for the last `days` days, from today."""
    end = date.today()
    start = end - timedelta(days=days)
    return start.isoformat(), end.isoformat()


MAX_TRAJECTORY_POINTS = 15  # about 150 days of drift


def _extract_trajectory(full_ds, wmo):
    """One (lat, lon, time) point per cycle, oldest first, for the last
    MAX_TRAJECTORY_POINTS cycles."""
    cycles = sorted(np.unique(full_ds["CYCLE_NUMBER"].values))[-MAX_TRAJECTORY_POINTS:]
    points = []
    for cyc in cycles:
        c = full_ds.where(full_ds["CYCLE_NUMBER"] == cyc, drop=True)
        if c.sizes.get("N_POINTS", 0) == 0:
            continue
        lat = float(c["LATITUDE"].values[0])
        lon = float(c["LONGITUDE"].values[0])
        if np.isnan(lat) or np.isnan(lon):
            continue
        points.append({
            "lat": round(lat, 3),
            "lon": round(lon, 3),
            "time": np.datetime_as_string(np.asarray(c["TIME"].values[0]).astype("datetime64[s]")) + "Z",
        })
    return points


ERDDAP_TABLE = "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv"
TRACK_DAYS = 160  # ~16 cycles at the 10-day rhythm, so MAX_TRAJECTORY_POINTS can fill


def _fetch_track(wmo):
    """The regional query only covers RECENT_DAYS (1-4 positions), so this
    asks ERDDAP for this float's positions over its last fifteen cycles
    (report section 5.3.2). Oldest first. Returns [] on failure."""
    start = (date.today() - timedelta(days=TRACK_DAYS)).isoformat()
    query = (
        "cycle_number,time,latitude,longitude"
        f'&platform_number="{int(wmo)}"&time>={start}T00:00:00Z&distinct()'
    )
    url = f"{ERDDAP_TABLE}?{urllib.parse.quote(query, safe='=&,()')}"
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            rows = list(csv.reader(io.StringIO(r.read().decode("utf-8"))))[2:]
    except Exception as e:
        print(f"    track {int(wmo)} failed — {type(e).__name__}: {e}")
        return []
    by_cycle = {}
    for cyc, t, lat, lon in rows:
        try:
            by_cycle[int(cyc)] = {"lat": round(float(lat), 3), "lon": round(float(lon), 3), "time": t}
        except ValueError:
            continue
    return [by_cycle[c] for c in sorted(by_cycle)][-MAX_TRAJECTORY_POINTS:]


def _extract_profile(full_ds, prof, wmo):
    """Turns one float's xarray data into the dict the site reads.
    `prof` is the latest cycle (for the charts); `full_ds` has every cycle
    (for the track). Returns None if the latest profile has no usable
    readings."""
    pres = np.asarray(prof["PRES"].values, dtype=float)
    temp = np.asarray(prof["TEMP"].values, dtype=float)
    psal = np.asarray(prof["PSAL"].values, dtype=float)
    valid = ~(np.isnan(pres) | np.isnan(temp) | np.isnan(psal))
    if not valid.any():
        return None
    return {
        "wmo": int(wmo),
        "lat": round(float(prof["LATITUDE"].values[0]), 3),
        "lon": round(float(prof["LONGITUDE"].values[0]), 3),
        # UTC with an explicit "Z", so browsers don't read it as local time.
        "time": np.datetime_as_string(np.asarray(prof["TIME"].values[0]).astype("datetime64[s]")) + "Z",
        "pressure_dbar": [round(v, 1) for v in pres[valid].tolist()],
        "temperature_c": [round(v, 3) for v in temp[valid].tolist()],
        "salinity_psu": [round(v, 3) for v in psal[valid].tolist()],
        "trajectory": _extract_trajectory(full_ds, wmo),
    }


# ---------------------------------------------------------------------------
# PATH 1: LIVE GDAC/ERDDAP
# ---------------------------------------------------------------------------

def _fetch_region_once(region_name, lon_range, lat_range, per_region=None):
    """One query for one region. Raises on failure. Returns up to
    FLOATS_PER_REGION recent profiles."""
    start, end = _recent_date_range()
    print(f"    querying {region_name} {lon_range + lat_range}, {start} to {end}")

    argopy.set_options(api_timeout=90)
    box = lon_range + lat_range + PRES_RANGE + [start, end]
    ds = argopy.DataFetcher().region(box).load().data

    wmos = np.unique(ds["PLATFORM_NUMBER"].values)[: per_region or FLOATS_PER_REGION]
    floats = []
    for wmo in wmos:
        sub = ds.where(ds["PLATFORM_NUMBER"] == wmo, drop=True)
        if sub.sizes.get("N_POINTS", 0) == 0:
            continue

        last_cycle = int(sub["CYCLE_NUMBER"].max())
        prof = sub.where(sub["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")

        result = _extract_profile(sub, prof, wmo)
        if result:
            track = _fetch_track(wmo)
            if len(track) > len(result["trajectory"]):
                result["trajectory"] = track
            floats.append(result)
            print(f"    ok   {int(wmo)}  ({region_name}, {len(result['trajectory'])} fixes)")

    if not floats:
        raise RuntimeError(f"{region_name} query succeeded but returned zero usable profiles")
    return floats


def _fetch_region(region_name, lon_range, lat_range, per_region=None):
    """Retries one region up to RETRY_ATTEMPTS times, then skips it."""
    for attempt in range(1, RETRY_ATTEMPTS + 1):
        try:
            return _fetch_region_once(region_name, lon_range, lat_range, per_region)
        except Exception as e:
            print(f"    {region_name} attempt {attempt} failed: {type(e).__name__}: {e}")
            if attempt < RETRY_ATTEMPTS:
                time.sleep(RETRY_BACKOFF_SECONDS[attempt - 1])
    print(f"    giving up on {region_name} after {RETRY_ATTEMPTS} attempts")
    return []


def fetch_live():
    """Queries every region and combines the floats. Raises only if every
    region came back empty."""
    all_floats = []
    for region_name, lon_range, lat_range, *per_region in REGIONS:
        print(f"  live ERDDAP: {region_name}")
        region_floats = _fetch_region(region_name, lon_range, lat_range, *per_region)
        all_floats.extend(region_floats)
        if len(all_floats) >= MAX_FLOATS:
            break

    if not all_floats:
        raise RuntimeError("every region failed: zero usable floats from live ERDDAP")

    return all_floats[:MAX_FLOATS]


# Floats to fetch from the GDAC servers when ERDDAP fails: one per basin,
# plus one in the Arctic (4904038, Fram Strait), all reporting in
# December 2026. Floats stop after 4-5 years, so refresh this list from a
# good ERDDAP run now and then.
GDAC_DIRECT_WMOS = [1902111, 1902649, 1901929, 1902468, 1901762, 1902808, 4904038]


def _gdac_wmos():
    """Floats for the GDAC backups: the ones in the current data file when
    it came from a live server (so the list renews itself every good week),
    else GDAC_DIRECT_WMOS."""
    try:
        doc = json.loads(OUT_PATH.read_text(encoding="utf-8"))
        if str(doc.get("source", "")).startswith("live"):
            wmos = [int(f["wmo"]) for f in doc.get("floats", [])]
            if wmos:
                return wmos[:MAX_FLOATS]
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return GDAC_DIRECT_WMOS[:MAX_FLOATS]


def fetch_live_gdac_direct():
    """Live server: the GDAC https file server (plain file downloads
    instead of ERDDAP queries). Raises on failure."""
    print("  trying the GDAC https file server")
    server = "https://data-argo.ifremer.fr"
    argopy.set_options(src="gdac", gdac=server, api_timeout=120)

    floats = []
    for wmo in _gdac_wmos():
        # One bad float (retired, or a broken file) is skipped, not fatal.
        try:
            f = argopy.DataFetcher(src="gdac", gdac=server).float(wmo)
            ds = f.load().data
            last_cycle = int(ds["CYCLE_NUMBER"].max())
            prof = ds.where(ds["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")
            result = _extract_profile(ds, prof, wmo)
        except Exception as e:
            print(f"    skip {wmo}: {type(e).__name__}: {e}")
            continue
        if result:
            floats.append(result)
            print(f"    ok   {wmo}")

    if not floats:
        raise RuntimeError("direct GDAC fetch returned zero usable profiles")
    return floats


def fetch_live_gdac_s3():
    """Live server: the public Argo GDAC mirror on S3
    (s3://argo-gdac-sandbox/pub, no login needed). Raises on failure.

    Note: argopy ignores the 'ftp' argument to DataFetcher(); only the
    global 'gdac' option picks the server, so set that."""
    print("  trying the GDAC mirror on S3")
    server = "s3://argo-gdac-sandbox/pub"
    argopy.set_options(src="gdac", gdac=server, api_timeout=120)

    floats = []
    for wmo in _gdac_wmos():
        # One bad float (retired, or a broken file) is skipped, not fatal.
        try:
            f = argopy.DataFetcher(src="gdac", gdac=server).float(wmo)
            ds = f.load().data
            last_cycle = int(ds["CYCLE_NUMBER"].max())
            prof = ds.where(ds["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")
            result = _extract_profile(ds, prof, wmo)
        except Exception as e:
            print(f"    skip {wmo}: {type(e).__name__}: {e}")
            continue
        if result:
            floats.append(result)
            print(f"    ok   {wmo}")

    if not floats:
        raise RuntimeError("S3 GDAC fetch returned zero usable profiles")
    return floats


# ---------------------------------------------------------------------------
# PATH 2: BUNDLED REFERENCE SAMPLE (the safe fallback)
# ---------------------------------------------------------------------------

def fetch_fallback():
    """Last resort: argopy's fixed sample of older floats, hosted on GitHub.
    Real data, but not current."""
    print("  using the fallback sample of older floats")
    mirror, _ = argopy.tutorial.open_dataset("global_index_prof")
    argopy.set_options(src="gdac", gdac=mirror)

    floats = []
    for wmo in FALLBACK_FLOAT_IDS:
        try:
            f = argopy.DataFetcher(src="gdac", ftp=mirror).float(wmo)
            ds = f.load().data
            last_cycle = int(ds["CYCLE_NUMBER"].max())
            prof = ds.where(ds["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")
            result = _extract_profile(ds, prof, wmo)
            if result:
                floats.append(result)
                print(f"    ok   {wmo}")
        except Exception as e:
            print(f"    skip {wmo}: {type(e).__name__}: {e}")
    return floats


GDAC_META_INDEX = "https://data-argo.ifremer.fr/ar_index_global_meta.txt.gz"


def _attach_dac(floats):
    """Adds each float's Data Assembly Centre (e.g. 'aoml' for NOAA) from
    the GDAC metadata index (~170 KB). Leaves floats unchanged on failure."""
    import gzip
    try:
        with urllib.request.urlopen(GDAC_META_INDEX, timeout=60) as r:
            text = gzip.decompress(r.read()).decode("utf-8", "replace")
    except Exception as e:
        print(f"  DAC lookup skipped — {type(e).__name__}: {e}")
        return
    dac_by_wmo = {}
    for line in text.splitlines():
        if line.startswith("#") or "/" not in line:
            continue
        parts = line.split(",")[0].split("/")
        if len(parts) >= 2 and parts[1].isdigit():
            dac_by_wmo[int(parts[1])] = parts[0]
    for f in floats:
        if f["wmo"] in dac_by_wmo:
            f["dac"] = dac_by_wmo[f["wmo"]]
    print(f"  DAC known for {sum('dac' in f for f in floats)} of {len(floats)} floats")


# ---------------------------------------------------------------------------
# ENTRY POINT
# ---------------------------------------------------------------------------

# Live servers, in the order "auto" tries them. The label is stored as
# the data file's "source" and shown on the site.
LIVE_SERVERS = {
    "erddap": ("live ERDDAP", fetch_live),
    "s3": ("live GDAC (S3)", fetch_live_gdac_s3),
    "gdac": ("live GDAC (https direct)", fetch_live_gdac_direct),
}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Take a new snapshot of real Argo floats.")
    parser.add_argument("--source", choices=["auto", *LIVE_SERVERS], default="auto",
                        help="which server to use (auto tries erddap, s3, gdac in order)")
    parser.add_argument("--no-fallback", action="store_true",
                        help="never use the old bundled sample; exit 1 instead")
    args = parser.parse_args(argv)

    order = list(LIVE_SERVERS) if args.source == "auto" else [args.source]
    floats, source = None, None
    for key in order:
        label, fetch = LIVE_SERVERS[key]
        try:
            floats, source = fetch(), label
            break
        except Exception as e:
            print(f"  {label} failed: {type(e).__name__}: {e}")

    if floats is None:
        if args.no_fallback:
            print("\nno live server answered; data file left unchanged")
            return 1
        floats = fetch_fallback()
        source = "bundled reference sample"

    _attach_dac(floats)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps({
        "source": source,
        "generated_at": date.today().isoformat(),
        # SHA-256 of the floats; check it with: python fingerprint.py
        "sha256": fingerprint(floats),
        "floats": floats,
    }, indent=2))
    print(f"\nwrote {len(floats)} real profiles from {source} -> {OUT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
