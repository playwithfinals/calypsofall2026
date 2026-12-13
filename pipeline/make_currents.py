"""Writes public/data/currents.json: the average current at about 1,000 m.

Source: ANDRO, which works out the deep current from how far Argo floats drift
between dives (Ollitrault et al. 2026, https://doi.org/10.17882/47077, CC BY
4.0), gridded file "3x3 degree binned statistics", Release 2026, 2000 to 2025,
950 to 1,150 dbar. Run by hand when ANDRO has a new release:

    pip install netCDF4
    python pipeline/make_currents.py 127689.nc

Each value is the mean over a 3 degree box, so every 2 degrees is enough. Boxes
with fewer than 20 drifts are left out: their averages are mostly chance.
"""
import json
import sys

import netCDF4
import numpy as np

STEP, MIN_DRIFTS = 2, 20

d = netCDF4.Dataset(sys.argv[1])
assert d.getncattr("Bin size") == "3.0x3.0 degrees"
get = lambda k: np.ma.filled(d[k][:].astype(float), np.nan)  # [lon, lat], cm/s
u, v, n = get("mean_u"), get("mean_v"), np.nan_to_num(get("nb_data"))
lon, lat = d["longitude"][:], d["latitude"][:]

rows_u, rows_v = [], []
lats = list(range(-76, 81, STEP))
for la in lats:
    j = int(np.argmin(abs(lat - la)))
    ru, rv = [], []
    for lo in range(-180, 180, STEP):
        i = int(np.argmin(abs(lon - lo)))
        ok = n[i, j] >= MIN_DRIFTS and np.isfinite(u[i, j]) and np.isfinite(v[i, j])
        ru.append(round(u[i, j] * 10) if ok else None)
        rv.append(round(v[i, j] * 10) if ok else None)
    rows_u.append(ru)
    rows_v.append(rv)

out = {
    "source": "ANDRO Release 2026, https://doi.org/10.17882/47077, CC BY 4.0",
    "about": "Mean current at 950 to 1,150 dbar, 2000 to 2025, in mm/s. "
    "Rows from south to north, values from 180 W eastwards; null: land or under 20 drifts.",
    "lat0": lats[0], "lon0": -180, "step": STEP, "u": rows_u, "v": rows_v,
}
with open("public/data/currents.json", "w") as f:
    json.dump(out, f, separators=(",", ":"))
s = np.hypot(*[np.array([[np.nan if x is None else x for x in r] for r in q], float) for q in (rows_u, rows_v)])
print(f"{np.isfinite(s).sum()} points, median {np.nanmedian(s):.0f} mm/s, fastest {np.nanmax(s):.0f} mm/s")
