"""
Pulls real Argo float profiles and exports a small JSON the frontend
reads.

WHAT THIS FILE DOES, IN ORDER:
  1. Try a live regional query against the real GDAC/ERDDAP network
     (argopy's default data source). Retry a few times on failure,
     because Ifremer's own ERDDAP server is documented (by argopy's
     own maintainers, see the comment on RETRY_ATTEMPTS below) to
     sometimes fail on a large query and succeed on a retry.
  2. If every retry fails, fall back to a small bundled reference
     sample -- real data, just a fixed 12-float set instead of a
     live pull. This keeps the app working even with no internet.
  3. Write whichever result we got to src/calypso/data/argo_sample.json,
     in the exact same shape either way, so the frontend never needs to
     know or care which path ran.

USAGE:
  python build_dataset.py                       try every server in order
  python build_dataset.py --source s3           use one server only
                                                (erddap | s3 | gdac | auto)
  python build_dataset.py --no-fallback         if no live server answers,
                                                exit 1 and leave the data file
                                                untouched (used by the weekly
                                                GitHub Action, so it never
                                                publishes the old sample)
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
# CONFIG -- the knobs you're most likely to want to turn.
# ---------------------------------------------------------------------------

OUT_PATH = Path(__file__).parent.parent / "src" / "calypso" / "data" / "argo_sample.json"

# Caps how many floats end up on the map. Raise this if you want more
# markers -- the frontend has no hardcoded limit, this is the only cap.
# Deliberately modest: quality over quantity, real floats spread wide
# rather than a big pile of markers for their own sake.
MAX_FLOATS = 18

# Several REAL, small regions spread across distinct ocean basins,
# instead of one region. A single region (even a real one) puts every
# float in one visual clump on the map -- a legitimate complaint once
# you actually look at it. Querying many small basins and combining
# the results gives genuinely broad, global coverage while keeping
# each individual request light (see the api_timeout/large-query
# comment below for why "light" matters). Each region caps how many
# floats it contributes, so quality/spread wins over any one basin
# dominating the count.
REGIONS = [
    ("North Atlantic", [-60, -10], [30, 60]),
    ("North Pacific", [-170, -120], [20, 45]),
    ("South Atlantic", [-40, 10], [-40, -10]),
    ("South Pacific", [-140, -90], [-40, -10]),
    ("Indian Ocean", [50, 90], [-30, 0]),
    ("Southern Ocean", [-60, -20], [-65, -45]),
]
FLOATS_PER_REGION = 3  # keeps each query small and keeps any one basin from dominating

PRES_RANGE = [0, 2000]
RECENT_DAYS = 30  # short window, same reasoning as the region size: less data per request

# How many times to retry a single FAILED region before moving on to
# the next one. Backed by a real, maintainer-documented argopy issue
# (euroargodev/argopy #16 on GitHub): a regional ERDDAP query can
# transiently fail and succeed on a plain retry. Kept small here
# since it's per-region now, not per-run -- 6 regions x 2 retries is
# already a meaningful number of real network attempts.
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
    """Returns (start, end) ISO date strings for the last `days` days,
    computed from today's real date every time this runs -- never a
    hardcoded date that goes stale."""
    end = date.today()
    start = end - timedelta(days=days)
    return start.isoformat(), end.isoformat()


MAX_TRAJECTORY_POINTS = 15  # ~150 days of real drift at the 10-day cycle -- a real story arc, not the float's entire multi-year life, keeping the payload light


def _extract_trajectory(full_ds, wmo):
    """One (lat, lon, time) point per real cycle for this float, oldest
    first -- this is what actually lets the frontend draw where the
    float has really BEEN, not just where it is right now. This is
    real data we were already fetching (argopy's .float(wmo) returns
    a float's entire cycle history by default) and simply discarding
    down to one point before this existed. Capped at the most recent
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
            "time": str(np.asarray(c["TIME"].values[0])),
        })
    return points


ERDDAP_TABLE = "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv"
TRACK_DAYS = 160  # ~16 cycles at the 10-day rhythm, so MAX_TRAJECTORY_POINTS can fill


def _fetch_track(wmo):
    """The live regional query only covers the last RECENT_DAYS, which is
    just 1-4 surface fixes per float. Section 5.3.2 of the report keeps a
    float's last fifteen cycles, so this asks the same ERDDAP server for
    this one float's recent positions only (no profiles, a few KB), one
    row per cycle, oldest first. Returns [] on any failure so the caller
    keeps the shorter track instead of losing the float."""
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
    """Turns one float's xarray profile data into the plain dict the
    frontend expects. `prof` is this float's LATEST cycle only (used
    for the depth/temperature/salinity profile charts); `full_ds` is
    ALL of this float's cycles (used for the trajectory). Returns None
    if the latest profile has no usable (non-NaN) readings -- some
    floats have partial or bad data, and we'd rather skip them cleanly
    than ship broken numbers to the map."""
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
        "time": str(np.asarray(prof["TIME"].values[0])),
        "pressure_dbar": [round(v, 1) for v in pres[valid].tolist()],
        "temperature_c": [round(v, 3) for v in temp[valid].tolist()],
        "salinity_psu": [round(v, 3) for v in psal[valid].tolist()],
        "trajectory": _extract_trajectory(full_ds, wmo),
    }


# ---------------------------------------------------------------------------
# PATH 1: LIVE GDAC/ERDDAP
# ---------------------------------------------------------------------------

def _fetch_region_once(region_name, lon_range, lat_range):
    """One single attempt at a live regional query for ONE basin.
    Raises on any failure -- the retry loop in _fetch_region() decides
    whether to try again or give up on this region. Returns up to
    FLOATS_PER_REGION real profiles from real, currently-active floats
    in this specific patch of ocean."""
    start, end = _recent_date_range()
    print(f"    querying {region_name} {lon_range + lat_range}, {start} to {end}")

    argopy.set_options(api_timeout=90)
    box = lon_range + lat_range + PRES_RANGE + [start, end]
    ds = argopy.DataFetcher().region(box).load().data

    wmos = np.unique(ds["PLATFORM_NUMBER"].values)[:FLOATS_PER_REGION]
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


def _fetch_region(region_name, lon_range, lat_range):
    """Retries ONE region up to RETRY_ATTEMPTS times, then gives up on
    just that region (returning an empty list) rather than aborting
    the whole live-fetch pass -- one bad basin shouldn't sink the
    other five that might work fine."""
    for attempt in range(1, RETRY_ATTEMPTS + 1):
        try:
            return _fetch_region_once(region_name, lon_range, lat_range)
        except Exception as e:
            print(f"    {region_name} attempt {attempt} failed \u2014 {type(e).__name__}: {e}")
            if attempt < RETRY_ATTEMPTS:
                time.sleep(RETRY_BACKOFF_SECONDS[attempt - 1])
    print(f"    giving up on {region_name} after {RETRY_ATTEMPTS} attempts")
    return []


def fetch_live():
    """Queries every region in REGIONS, combining whatever real floats
    come back into one broad, globally-spread dataset instead of one
    clustered patch. A region that fails entirely just contributes
    nothing -- the run only fully fails (raising, to trigger the next
    tier) if EVERY region came back empty."""
    all_floats = []
    for region_name, lon_range, lat_range in REGIONS:
        print(f"  live ERDDAP: {region_name}")
        region_floats = _fetch_region(region_name, lon_range, lat_range)
        all_floats.extend(region_floats)
        if len(all_floats) >= MAX_FLOATS:
            break

    if not all_floats:
        raise RuntimeError("every region failed \u2014 zero usable floats from live ERDDAP")

    return all_floats[:MAX_FLOATS]


# A small set of real, currently-active WMO numbers to try via the
# direct GDAC file server if the ERDDAP query approach above fails
# entirely. This is a genuinely different server AND protocol (plain
# file download vs. a query API) -- query APIs are typically the more
# heavily bot-protected of the two, so this is worth trying as a
# real second live attempt, not just a duplicate of the first one.
#
# One float per basin, all confirmed reporting on 2026-11-18. The
# previous list (2901623, 4901079, ...) had stopped reporting in
# 2015-2019, so these tiers would have labeled decade-old data "live".
# Floats die after 4-5 years: refresh this list from a successful
# ERDDAP run now and then.
GDAC_DIRECT_WMOS = [1902111, 1902649, 1901929, 1902468, 1901762, 1902808]


def fetch_live_gdac_direct():
    """Third live attempt: the plain GDAC https file server, instead
    of the ERDDAP query API. Different endpoint, different protocol --
    genuinely not just a retry of the same request. Raises on failure,
    same contract as fetch_live().

    Sets the GLOBAL 'gdac' option (not just a per-call 'ftp' keyword --
    see the long comment on fetch_live_gdac_s3() above for why that
    distinction actually matters here)."""
    print("  trying the direct GDAC file server (different endpoint than ERDDAP)")
    server = "https://data-argo.ifremer.fr"
    argopy.set_options(src="gdac", gdac=server, api_timeout=120)

    floats = []
    for wmo in GDAC_DIRECT_WMOS[:MAX_FLOATS]:
        f = argopy.DataFetcher(src="gdac", gdac=server).float(wmo)
        ds = f.load().data
        last_cycle = int(ds["CYCLE_NUMBER"].max())
        prof = ds.where(ds["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")
        result = _extract_profile(ds, prof, wmo)
        if result:
            floats.append(result)
            print(f"    ok   {wmo}")

    if not floats:
        raise RuntimeError("direct GDAC fetch returned zero usable profiles")
    return floats


def fetch_live_gdac_s3():
    """Second live attempt: the official public Argo GDAC mirror on AWS
    S3 (s3://argo-gdac-sandbox/pub), documented on the official Argo
    data access page (argodatamgt.org/DataAccess.html) and readable
    with no credentials (--no-sign-request). This is genuinely
    different infrastructure from the previous two attempts -- Amazon,
    not Ifremer -- which matters if the earlier failures are an
    IP-range block on Ifremer's own servers specifically: a public S3
    bucket doesn't carry the same kind of institutional anti-scraping
    WAF a research server's own web/ftp endpoints might. Raises on
    failure, same contract as the other fetch_live_* functions.

    IMPORTANT (found by actually testing this): the 'ftp' keyword on
    DataFetcher() is silently IGNORED in this installed argopy version
    -- only the GLOBAL 'gdac' option (set via argopy.set_options)
    actually controls which server gets used. Passing ftp=server to
    the constructor alone looks like it should work and raises no
    error, but the request still goes to argopy's built-in default
    server regardless. This cost real debugging time to catch, since
    it fails silently rather than with a clear error -- always set
    the global 'gdac' option explicitly, the way fetch_fallback()
    already does below."""
    print("  trying the public GDAC mirror on AWS S3 (different infrastructure entirely)")
    server = "s3://argo-gdac-sandbox/pub"
    argopy.set_options(src="gdac", gdac=server, api_timeout=120)

    floats = []
    for wmo in GDAC_DIRECT_WMOS[:MAX_FLOATS]:
        f = argopy.DataFetcher(src="gdac", gdac=server).float(wmo)
        ds = f.load().data
        last_cycle = int(ds["CYCLE_NUMBER"].max())
        prof = ds.where(ds["CYCLE_NUMBER"] == last_cycle, drop=True).sortby("PRES")
        result = _extract_profile(ds, prof, wmo)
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
    """The reliable fallback path: argopy's own GitHub-mirrored reference
    floats. Real data, small fixed sample of 12 -- used whenever every
    live attempt above has failed. GitHub is reachable from almost any
    environment (including ones that block GDAC/ERDDAP directly), so
    this path is intentionally much more reliable than the live one,
    at the cost of being a fixed, non-current sample."""
    print("  falling back to the bundled reference sample (real data, 12 floats)")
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
    """Adds each float's Data Assembly Centre (the national centre that
    processes its data, e.g. 'aoml' for NOAA in the USA) from the GDAC's
    own public metadata index, one small download (~170 KB). The site
    uses it to say exactly where a robot's data comes from and to link
    to its file folder on the GDAC. Leaves floats unchanged on failure."""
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

# The live servers, in the order "auto" tries them. Each label is what
# ends up in the data file's "source" field (the site's Sources box
# reads it).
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
            print(f"  {label} failed \u2014 {type(e).__name__}: {e}")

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
        # SHA-256 of the floats list, so the bundled file can be checked
        # later with: python fingerprint.py
        "sha256": fingerprint(floats),
        "floats": floats,
    }, indent=2))
    print(f"\nwrote {len(floats)} real profiles from {source} -> {OUT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
