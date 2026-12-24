#!/usr/bin/env python3
"""
Check that each nebula photograph sits on the sky where the app will put it.

    python tools/check_nebulae.py              # every picture
    python tools/check_nebulae.py orion crab   # just these

For every entry of src/data/nebula_images.js this fetches the stars of that patch of sky from
Gaia DR3 (the ESA Gaia archive, cached in tools/.cache), projects them into the picture with
the same arithmetic the app uses (a tangent plane at the picture's centre, the position angle
of its upward edge, its mirror flag and its half-sizes), and measures how well they land on
stars in the picture. It does that for the placement as built, for its mirror images and
quarter turns, and for small shifts around it. A picture passes when the placement as built
beats every mirror and turn clearly; the shift that fits best is its remaining error.

A picture with only a handful of catalogue stars in it (the Homunculus, half an arcminute
across) cannot be judged this way and is reported as such.

Requires Pillow and numpy.
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import re
import sys
import urllib.parse

import numpy as np
from PIL import Image, ImageFilter

from build_assets import CACHE, ROOT, TEX, http_get, log

TAP = "https://gea.esac.esa.int/tap-server/tap/sync"


def unit(ra: float, dec: float) -> np.ndarray:
    a, d = math.radians(ra), math.radians(dec)
    return np.array([math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)])


def sky_axes(c: np.ndarray):
    h = math.hypot(c[0], c[1])
    return np.array([-c[1] / h, c[0] / h, 0.0]), np.array([-c[2] * c[0] / h, -c[2] * c[1] / h, h])


def gaia_stars(name: str, ra: float, dec: float, radius_deg: float) -> np.ndarray:
    """Up to 400 stars round a point, brightest first, as rows of (ra, dec, G magnitude)."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f"gaia_{name}.csv")
    if not os.path.exists(path) or os.path.getsize(path) < 50:
        # a wide field holds millions of faint stars: ask only for those bright enough to matter there
        limit = 9.5 if radius_deg > 1.6 else 10.5 if radius_deg > 1.0 else 12.5 if radius_deg > 0.4 \
            else 14.5 if radius_deg > 0.15 else 19 if radius_deg > 0.04 else 20.5
        query = (f"SELECT TOP 400 ra, dec, phot_g_mean_mag FROM gaiadr3.gaia_source WHERE 1=CONTAINS(POINT('ICRS', ra, dec), "
                 f"CIRCLE('ICRS', {ra:.5f}, {dec:.5f}, {radius_deg:.5f})) AND phot_g_mean_mag < {limit} ORDER BY phot_g_mean_mag")
        text = http_get(TAP + "?" + urllib.parse.urlencode({"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "QUERY": query}),
                        tries=2, timeout=180).decode("utf-8", "replace")
        if not text.startswith("ra,dec"):
            raise RuntimeError("the Gaia archive did not answer the query: " + text[:160].replace("\n", " "))
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
    rows = list(csv.reader(io.open(path, encoding="utf-8")))[1:]
    return np.array([[float(v) for v in r] for r in rows if len(r) == 3 and r[2]])


def star_map(path: str) -> np.ndarray:
    """How star-like each pixel is: its brightness above the local background, spread a little."""
    grey = Image.open(path).convert("L")
    above = np.clip(np.asarray(grey, dtype=np.float32) - np.asarray(grey.filter(ImageFilter.GaussianBlur(7)), dtype=np.float32), 0, 255)
    return np.asarray(Image.fromarray(above.astype(np.uint8)).filter(ImageFilter.MaxFilter(5)), dtype=np.float32)


def project(entry: dict, stars: np.ndarray):
    """Catalogue stars -> the picture's own coordinates (-1..1 across and up), as the app does it."""
    c = unit(entry["ra"], entry["dec"])
    east, north = sky_axes(c)
    pa = math.radians(entry["pa"])
    up = math.cos(pa) * north + math.sin(pa) * east
    right = (math.sin(pa) * north - math.cos(pa) * east) * (-1 if entry["flip"] else 1)
    xs, ys = [], []
    for ra, dec, _ in stars:
        s = unit(ra, dec)
        k = float(s @ c)
        if k > 0.2:
            off = s / k - c
            xs.append(float(off @ right) / entry["hw"])
            ys.append(float(off @ up) / entry["hh"])
    return np.array(xs), np.array(ys)


def score(stars: np.ndarray, x: np.ndarray, y: np.ndarray, dx: int = 0, dy: int = 0) -> float:
    h, w = stars.shape
    px = np.round((x + 1) / 2 * w + dx).astype(int)
    py = np.round((1 - y) / 2 * h + dy).astype(int)
    ok = (px >= 6) & (px < w - 6) & (py >= 6) & (py < h - 6)
    return float(stars[py[ok], px[ok]].mean()) if ok.sum() >= 3 else 0.0


OTHER_WAYS = {
    "mirrored left-right": lambda x, y: (-x, y), "mirrored top-bottom": lambda x, y: (x, -y), "turned half round": lambda x, y: (-x, -y),
    "a quarter turn": lambda x, y: (-y, x), "a quarter turn back": lambda x, y: (y, -x),
    "mirrored and turned": lambda x, y: (y, x), "mirrored and turned back": lambda x, y: (-y, -x),
}


def main():
    only = set(sys.argv[1:])
    src = open(os.path.join(ROOT, "src", "data", "nebula_images.js"), encoding="utf-8").read()
    entries = json.loads(src[src.index("{", src.index("export const")):].rstrip().rstrip(";"))
    failed = 0
    for key, e in entries.items():
        name = os.path.splitext(os.path.basename(e["file"]))[0]
        if only and name not in only:
            continue
        stars = gaia_stars(name, e["ra"], e["dec"], math.degrees(math.atan(math.hypot(e["hw"], e["hh"]))))
        picture = star_map(os.path.join(TEX, e["file"]))
        x, y = project(e, stars)
        inside = (np.abs(x) < 0.97) & (np.abs(y) < 0.97)
        x, y = x[inside][:150], y[inside][:150]          # the brightest that fall in the frame
        arcsec_per_px = 2 * math.degrees(math.atan(e["hw"])) * 3600 / picture.shape[1]
        if len(x) < 8:
            log(f"--    {name:13s} only {len(x)} catalogue stars in the frame: too few to judge")
            continue
        built = score(picture, x, y)
        rival, how = max((score(picture, *f(x, y)), n) for n, f in OTHER_WAYS.items())
        best = max((score(picture, x, y, dx, dy), -abs(dx) - abs(dy), dx, dy) for dy in range(-40, 41, 2) for dx in range(-40, 41, 2))
        ok = best[0] > 1.8 * rival and best[0] > 8
        failed += not ok
        log(f"{'ok' if ok else 'FAIL':5s} {name:13s} {len(x):3d} stars   as built {built:6.1f}   best other way {rival:6.1f} ({how})   "
            f"best fit {best[0]:6.1f} at a shift of {math.hypot(best[2], best[3]) * arcsec_per_px:5.1f} arcsec   [{arcsec_per_px:.2f} arcsec per pixel]")
    if failed:
        log(f"{failed} picture(s) do not sit where their stars are")
        sys.exit(1)


if __name__ == "__main__":
    main()
