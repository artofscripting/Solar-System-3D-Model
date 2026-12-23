#!/usr/bin/env python3
"""
Asset builder for the 3D Solar System browser.

Downloads and prepares every texture and data file the app uses, and records where
each one came from. Everything it produces is committed to the repo (GitHub Pages
serves it as-is), so you only need to run this to regenerate or upgrade assets.

    python tools/build_assets.py                # build everything that is missing
    python tools/build_assets.py --force        # rebuild everything
    python tools/build_assets.py --only moon mars stars

Requires Python 3.9+ and Pillow (pip install pillow). No other dependencies.

Sources (see README.md for the full credit list):
  * Solar System Scope textures      CC BY 4.0     https://www.solarsystemscope.com/textures/
  * NASA Solar System Treks mosaics  public domain https://trek.nasa.gov/
  * Sentinel-2 cloudless 2016 (EOX)  CC BY 4.0     https://s2maps.eu
  * NASA / JHUAPL / SwRI / LPI maps  public domain (via Wikimedia Commons, USGS Astrogeology)
  * HYG star database v4.1           CC BY-SA 4.0  https://github.com/astronexus/HYG-Database
  * d3-celestial constellation data  BSD-3-Clause  https://github.com/ofrohn/d3-celestial
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import csv
import io
import json
import math
import os
import struct
import sys
import time
import urllib.request

import shutil
import subprocess

from PIL import Image, ImageChops, ImageFilter, ImageMath

Image.MAX_IMAGE_PIXELS = None  # the Triton and Charon source maps are > 89 MP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "textures")
DATA = os.path.join(ROOT, "data")
CACHE = os.path.join(ROOT, "tools", ".cache")
UA = "SolarSystem3D-asset-builder/1.0 (https://github.com/artofscripting/Solar-System-3D-Model)"

JPEG_OPTS = dict(quality=88, optimize=True, progressive=True)


# ----------------------------------------------------------------------------- helpers
def log(*a):
    print(*a, flush=True)


def http_get(url: str, tries: int = 4, timeout: int = 120) -> bytes:
    err = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retry on anything, report the last error
            err = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"download failed: {url}: {err}")


def cached(url: str, name: str | None = None) -> str:
    """Download once into tools/.cache and return the local path."""
    os.makedirs(CACHE, exist_ok=True)
    name = name or url.split("/")[-1].split("?")[0]
    path = os.path.join(CACHE, name)
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        log(f"    downloading {name}")
        data = http_get(url)
        with open(path, "wb") as f:
            f.write(data)
    return path


def save_jpg(img: Image.Image, name: str, size: tuple[int, int] | None = None, **opts):
    if size and img.size != size:
        img = img.resize(size, Image.LANCZOS)
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    path = os.path.join(TEX, name)
    img.save(path, "JPEG", **{**JPEG_OPTS, **opts})
    log(f"  wrote textures/{name}  {img.size[0]}x{img.size[1]}  {os.path.getsize(path) / 1e6:.2f} MB")


def need(names: list[str], force: bool) -> bool:
    return force or any(not os.path.exists(os.path.join(TEX, n)) for n in names)


def fill_holes(img: Image.Image, thresh: int = 14) -> Image.Image:
    """Fill never-imaged (pure black) regions of a global map with a smooth extrapolation.

    Several bodies have only ever been seen on one side or in one season (Pluto and Charon's
    southern latitudes, Triton's and the Uranian moons' north, polar gaps on Ganymede/Callisto).
    Left black they read as holes in the globe, so the gaps are filled with the blurred average
    of the nearest real terrain: clearly featureless, but the right colour and brightness.
    Works by normalised convolution at increasing radii on a small copy, then feathers the
    result back under the original pixels.
    """
    rgb = img.convert("RGB")
    w, h = rgb.size
    sw, sh = 512, 256
    small = rgb.resize((sw, sh), Image.BILINEAR)
    valid = small.convert("L").point(lambda v: 255 if v > thresh else 0).filter(ImageFilter.MinFilter(5))
    if valid.getextrema()[0] == 255:
        return rgb  # nothing to fill
    filled, fmask = small.copy(), valid.copy()
    black = Image.new("RGB", (sw, sh))
    for radius in (3, 8, 20, 50, 120, 260):
        prem = Image.composite(filled, black, fmask)
        blur_c = prem.filter(ImageFilter.GaussianBlur(radius))
        blur_m = fmask.filter(ImageFilter.GaussianBlur(radius))
        est = Image.merge("RGB", [
            ImageMath.lambda_eval(lambda a: a["convert"](a["min"](a["c"] * 255 / a["max"](a["m"], 1), 255), "L"), c=c, m=blur_m)
            for c in blur_c.split()
        ])
        newly = ImageChops.subtract(blur_m.point(lambda v: 255 if v > 5 else 0), fmask)
        filled = Image.composite(est, filled, newly)
        fmask = ImageChops.lighter(fmask, newly)
    # Smooth away the terraces left by the stepped radii, but only inside the holes.
    smooth = filled.filter(ImageFilter.GaussianBlur(14))
    filled = Image.composite(filled, smooth, valid.filter(ImageFilter.GaussianBlur(3)))
    fill_full = filled.resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(max(2, w // 400)))
    # Erode the real data's edge before feathering: source maps have a dark antialiased fringe there.
    keep = (rgb.convert("L").point(lambda v: 255 if v > thresh else 0)
            .filter(ImageFilter.MinFilter(2 * max(2, w // 260) + 1))
            .filter(ImageFilter.GaussianBlur(max(3, w // 220))))
    return Image.composite(rgb, fill_full, keep)


# ----------------------------------------------------------------------------- tile mosaics
TREK = "https://trek.nasa.gov/tiles/{}/1.0.0/default/default028mm/{{z}}/{{y}}/{{x}}.{}"

# name -> (url template, level, output size, tile px)
# All of these use the "2 x 1 tiles at level 0" geographic scheme, north-up, west edge at
# longitude -180 (Titan: 0). The app streams deeper levels of the same layers at runtime.
MOSAICS = {
    "earth":     ("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/WGS84/{z}/{y}/{x}.jpg", 3, (4096, 2048), 256),
    "moon":      (TREK.format("Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02", "jpg"), 3, (4096, 2048), 256),
    "mars":      (TREK.format("Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m", "jpg"), 3, (4096, 2048), 256),
    "mercury":   (TREK.format("Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m", "jpg"), 2, (2048, 1024), 256),
    "venus_surface": (TREK.format("Venus/EQ/Venus_Magellan_C3-MDIR_Colorized_Global_Mosaic_4641m", "png"), 2, (2048, 1024), 256),
    "io":        (TREK.format("Io/EQ/Io_GalileoSSI_Voyager_Global_Mosaic_ClrMerge_1km", "png"), 2, (2048, 1024), 256),
    "europa":    (TREK.format("Europa/EQ/20150218_europa_global_map_20000x10000", "png"), 2, (2048, 1024), 256),
    "ganymede":  (TREK.format("Ganymede/EQ/Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m", "png"), 2, (2048, 1024), 256),
    "callisto":  (TREK.format("Callisto/EQ/Callisto_Voyager_GalileoSSI_global_mosaic_1km", "png"), 2, (2048, 1024), 256),
    "titan":     (TREK.format("Titan/EQ/Titan_ISS_P19658_Mosaic_Global_4km", "png"), 2, (2048, 1024), 256),
    "enceladus": (TREK.format("Enceladus/EQ/Enceladus_Cassini_ISS_Global_Mosaic_100m_HPF", "png"), 2, (2048, 1024), 256),
    "mimas":     (TREK.format("Mimas/EQ/MI_170630_DLR_basemap", "jpg"), 2, (2048, 1024), 256),
    "tethys":    (TREK.format("Tethys/EQ/Tethys_Cassini_mosaic_global_293m", "jpg"), 2, (2048, 1024), 256),
    "dione":     (TREK.format("Dione/EQ/Dione_Cassini_Voyageglobal_154m", "jpg"), 2, (2048, 1024), 256),
    "rhea":      (TREK.format("Rhea/EQ/RH_120803_DLR_basemap", "jpg"), 2, (2048, 1024), 256),
    "iapetus":   (TREK.format("Iapetus/EQ/Iapetus_Cassini_Voyager_mosaic_global_783m", "jpg"), 2, (2048, 1024), 256),
    "ceres":     (TREK.format("Ceres/EQ/Ceres_Dawn_FC_DLR_global_59ppd_Feb2016", "jpg"), 2, (2048, 1024), 256),
    "vesta":     (TREK.format("Vesta/EQ/Vesta_Dawn_HAMO_TrueClr_DLR_global_74ppd_IAU", "png"), 2, (2048, 1024), 256),
    "phobos":    (TREK.format("Phobos/EQ/Phobos_Viking_Mosaic_40ppd_DLRcontrol", "jpg"), 2, (2048, 1024), 256),
}


def stitch(template: str, level: int, tile: int = 256) -> Image.Image:
    cols, rows = 2 << level, 1 << level
    jobs = [(x, y, template.format(z=level, x=x, y=y)) for y in range(rows) for x in range(cols)]
    canvas = Image.new("RGB", (cols * tile, rows * tile))
    missing = 0

    def fetch(job):
        try:
            return Image.open(io.BytesIO(http_get(job[2], tries=4, timeout=60))).convert("RGB")
        except Exception as e:  # noqa: BLE001
            log(f"    missing tile {job[2]} ({e})")
            return None

    with cf.ThreadPoolExecutor(10) as ex:
        for (x, y, _), img in zip(jobs, ex.map(fetch, jobs)):
            if img is None:
                missing += 1
                continue
            if img.size != (tile, tile):
                img = img.resize((tile, tile), Image.LANCZOS)
            canvas.paste(img, (x * tile, y * tile))
    if missing:
        log(f"    WARNING: {missing}/{len(jobs)} tiles missing")
    return canvas


# Maps with never-imaged regions that are black in the source data (see fill_holes).
FILL_HOLES = {"pluto", "charon", "triton", "titania", "oberon", "vesta", "ganymede", "callisto"}


def build_mosaics(only, force):
    for name, (tmpl, level, size, tile) in MOSAICS.items():
        if only and name not in only:
            continue
        out = f"{name}.jpg"
        if not need([out], force):
            continue
        log(f"[mosaic] {name} (level {level})")
        img = stitch(tmpl, level, tile)
        if name in FILL_HOLES:
            img = fill_holes(img)
        save_jpg(img, out, size)


# ----------------------------------------------------------------------------- Solar System Scope
SSS = "https://www.solarsystemscope.com/textures/download/"


def build_sss(only, force):
    def want(key):
        return not only or key in only

    jobs = [
        # key,        source file,                 outputs: [(name, size or None)]
        ("sun",       "2k_sun.jpg",                [("sun.jpg", None)]),
        ("venus",     "4k_venus_atmosphere.jpg",   [("venus.jpg", (2048, 1024)), ("venus_4k.jpg", (4096, 2048))]),
        ("earth_night", "8k_earth_nightmap.jpg",   [("earth_night.jpg", (4096, 2048)), ("earth_night_8k.jpg", (8192, 4096))]),
        ("earth_clouds", "8k_earth_clouds.jpg",    [("earth_clouds.jpg", (4096, 2048))]),
        ("jupiter",   "8k_jupiter.jpg",            [("jupiter.jpg", (2048, 1024)), ("jupiter_8k.jpg", (8192, 4096))]),
        ("saturn",    "8k_saturn.jpg",             [("saturn.jpg", (2048, 1024)), ("saturn_8k.jpg", (8192, 4096))]),
        ("uranus",    "2k_uranus.jpg",             [("uranus.jpg", None)]),
        ("neptune",   "2k_neptune.jpg",            [("neptune.jpg", None)]),
        ("haumea",    "2k_haumea_fictional.jpg",   [("haumea.jpg", None)]),
        ("makemake",  "2k_makemake_fictional.jpg", [("makemake.jpg", None)]),
        ("eris",      "2k_eris_fictional.jpg",     [("eris.jpg", None)]),
    ]
    for key, src, outs in jobs:
        if not want(key) or not need([o[0] for o in outs], force):
            continue
        log(f"[sss] {key}")
        img = Image.open(cached(SSS + src)).convert("RGB")
        for name, size in outs:
            # The 8k day/night JPEGs are re-encoded slightly smaller; quality 86 is visually lossless here.
            save_jpg(img, name, size, quality=86 if size and size[0] >= 8192 else 88)

    # Water mask: white = ocean. Used for the specular sun-glint and the ocean colour/night-light logic.
    if want("earth_spec") and need(["earth_spec.jpg"], force):
        log("[sss] earth_spec")
        img = Image.open(cached(SSS + "8k_earth_specular_map.tif")).convert("L")
        save_jpg(img, "earth_spec.jpg", (4096, 2048), quality=90)

    if want("earth_normal") and need(["earth_normal.jpg"], force):
        log("[sss] earth_normal")
        img = Image.open(cached(SSS + "8k_earth_normal_map.tif")).convert("RGB")
        save_jpg(img, "earth_normal.jpg", (4096, 2048), quality=92)

    # Saturn's rings: the source is a wide RGBA strip, radius along X. Keep it as a thin RGBA PNG.
    if want("saturn_ring") and need(["saturn_ring.png"], force):
        log("[sss] saturn_ring")
        img = Image.open(cached(SSS + "8k_saturn_ring_alpha.png")).convert("RGBA")
        log(f"    source ring strip {img.size}")
        strip = img.resize((4096, img.size[1]), Image.LANCZOS).crop((0, img.size[1] // 2 - 4, 4096, img.size[1] // 2 + 4))
        path = os.path.join(TEX, "saturn_ring.png")
        strip.save(path, optimize=True)
        log(f"  wrote textures/saturn_ring.png  {strip.size}  {os.path.getsize(path) / 1e6:.2f} MB")


# ----------------------------------------------------------------------------- single-image maps
COMMONS = "https://upload.wikimedia.org/wikipedia/commons/"
SINGLES = {
    # NASA / JHUAPL / SwRI global colour map of Pluto (map centre = 180 deg E, Sputnik Planitia in the middle).
    "pluto":   (COMMONS + "a/ad/Pluto_color_mapmosaic.jpg", (4096, 2048), "RGB"),
    # NASA / JPL-Caltech / LPI (P. Schenk) Voyager 2 colour map of Triton, PIA18668.
    "triton":  (COMMONS + "6/6a/Triton_Map.jpg", (4096, 2048), "RGB"),
    # USGS Astrogeology New Horizons LORRI/MVIC global mosaic of Charon (panchromatic).
    "charon":  ("https://planetarymaps.usgs.gov/mosaic/Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif", (2048, 1024), "L"),
    # Caltech / JPL / USGS Voyager 2 maps (only the southern hemispheres were sunlit in 1986).
    "titania": (COMMONS + "8/85/Titania_map_JPL_USGS.jpg", (1440, 720), "RGB"),
    "oberon":  (COMMONS + "1/1d/Oberon_map_JPL_USGS.jpg", (1440, 720), "RGB"),
    # NASA / JPL-Caltech / ESO / R. Hurt: artist's impression of the Milky Way, face-on, unannotated.
    "galaxy":  (COMMONS + "4/4f/Artist%E2%80%99s_impression_of_the_Milky_Way.jpg", (2048, 2048), "RGB"),
}


def build_singles(only, force):
    for name, (url, size, mode) in SINGLES.items():
        if only and name not in only:
            continue
        out = f"{name}.jpg"
        if not need([out], force):
            continue
        log(f"[single] {name}")
        ext = url.split(".")[-1].split("?")[0]
        img = Image.open(cached(url, f"{name}_src.{ext}")).convert(mode)
        if name in FILL_HOLES:
            # Fill at the output size: cheaper than at 100 MP and the result is identical.
            img = fill_holes(img.resize(size, Image.LANCZOS))
        save_jpg(img, out, size)


# ----------------------------------------------------------------------------- sky panorama
SVS_MILKYWAY = "https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k_gal.exr"


def build_pano(only, force):
    """NASA SVS Deep Star Maps 2020: the Milky Way's glow without foreground stars, galactic coords.

    Image centre is the galactic centre (l = 0, b = 0); longitude increases to the left.
    The source is OpenEXR, decoded with three.js (see tools/exr_to_raw.mjs).
    """
    if only and "pano" not in only:
        return
    if not need(["milkyway_pano.jpg"], force):
        return
    log("[pano] NASA SVS milkyway_2020_4k_gal")
    tools = os.path.join(ROOT, "tools")
    if not shutil.which("node") or not os.path.isdir(os.path.join(tools, "node_modules", "three")):
        log("    SKIPPED: needs Node.js and three.js. Run `npm install three@0.170.0` inside tools/ and retry.")
        return
    exr = cached(SVS_MILKYWAY)
    raw = os.path.join(CACHE, "milkyway_pano.raw")
    subprocess.run(["node", os.path.join(tools, "exr_to_raw.mjs"), exr, raw], check=True, cwd=tools)
    meta = json.load(open(raw + ".json", encoding="utf-8"))
    img = Image.frombytes("RGB", (meta["w"], meta["h"]), open(raw, "rb").read())
    save_jpg(img, "milkyway_pano.jpg", quality=86)


# ----------------------------------------------------------------------------- spacecraft
# Humanity's deep-space probes, baked from JPL Horizons. Each entry: Horizons COMMAND, the span
# to sample, the step, and info for the panel. Heliocentric ecliptic vectors are stored in the
# app's world frame (x, y, z) = (X, Z, -Y) so the runtime just interpolates.
SPACECRAFT = [
    {"id": "voyager1", "cmd": "-31", "name": "Voyager 1", "start": "1977-09-06", "stop": "2050-01-01", "step": "20 d", "color": "#ffd27a",
     "info": {"description": "Voyager 1 is the most distant human-made object, now in interstellar space beyond the Sun's heliosphere. Launched in 1977, it flew past Jupiter and Saturn and still returns data.",
              "facts": ["Over 160 AU from the Sun", "Crossed the heliopause in 2012", "Carries the Golden Record"], "wiki": "https://en.wikipedia.org/wiki/Voyager_1"}},
    {"id": "voyager2", "cmd": "-32", "name": "Voyager 2", "start": "1977-08-20", "stop": "2050-01-01", "step": "20 d", "color": "#ffd27a",
     "info": {"description": "Voyager 2 is the only spacecraft to have visited all four giant planets: Jupiter, Saturn, Uranus and Neptune. It too has crossed into interstellar space.",
              "facts": ["Only probe to visit Uranus and Neptune", "Crossed the heliopause in 2018", "Launched 16 days before Voyager 1"], "wiki": "https://en.wikipedia.org/wiki/Voyager_2"}},
    {"id": "pioneer10", "cmd": "-23", "name": "Pioneer 10", "start": "1972-03-03", "stop": "2050-01-01", "step": "25 d", "color": "#c0a0ff",
     "info": {"description": "Pioneer 10 was the first spacecraft to traverse the asteroid belt and fly past Jupiter. Contact was lost in 2003; it coasts on toward the star Aldebaran.",
              "facts": ["First to cross the asteroid belt", "Carries the Pioneer plaque", "Silent since 2003"], "wiki": "https://en.wikipedia.org/wiki/Pioneer_10"}},
    {"id": "pioneer11", "cmd": "-24", "name": "Pioneer 11", "start": "1973-04-06", "stop": "2050-01-01", "step": "25 d", "color": "#c0a0ff",
     "info": {"description": "Pioneer 11 made the first flyby of Saturn, using Jupiter's gravity to reach it. Contact was lost in 1995.",
              "facts": ["First flyby of Saturn", "Used Jupiter for a gravity assist", "Silent since 1995"], "wiki": "https://en.wikipedia.org/wiki/Pioneer_11"}},
    {"id": "newhorizons", "cmd": "-98", "name": "New Horizons", "start": "2006-01-20", "stop": "2050-01-01", "step": "12 d", "color": "#8fd0ff",
     "info": {"description": "New Horizons made the first close flyby of Pluto in 2015, then visited the Kuiper Belt object Arrokoth in 2019. It continues outward through the Kuiper Belt.",
              "facts": ["First spacecraft to visit Pluto", "Flew past Arrokoth, the most distant object explored", "Fastest launch speed of any probe"], "wiki": "https://en.wikipedia.org/wiki/New_Horizons"}},
    {"id": "jwst", "cmd": "-170", "name": "James Webb Space Telescope", "start": "2022-01-25", "stop": "2050-01-01", "step": "4 d", "color": "#ffcf70",
     "info": {"description": "The James Webb Space Telescope observes the infrared universe from a halo orbit around the Sun-Earth L2 point, 1.5 million km beyond Earth.",
              "facts": ["Largest space telescope ever flown", "Orbits the L2 Lagrange point", "Sees the first galaxies after the Big Bang"], "wiki": "https://en.wikipedia.org/wiki/James_Webb_Space_Telescope"}},
    {"id": "parker", "cmd": "-96", "name": "Parker Solar Probe", "start": "2018-08-13", "stop": "2030-01-01", "step": "2 d", "color": "#ff9a5c",
     "info": {"description": "The Parker Solar Probe flies through the Sun's outer atmosphere, closer to the Sun than any spacecraft, using Venus flybys to tighten its orbit.",
              "facts": ["Closest approach: ~6 million km from the Sun", "Fastest human-made object: ~690,000 km/h", "Flies through the solar corona"], "wiki": "https://en.wikipedia.org/wiki/Parker_Solar_Probe"}},
    {"id": "juno", "cmd": "-61", "name": "Juno", "start": "2011-08-06", "stop": "2025-09-01", "step": "3 d", "color": "#b0b8c8",
     "info": {"description": "Juno orbits Jupiter in a looping polar orbit, studying the giant planet's interior, magnetic field and auroras.",
              "facts": ["Solar-powered, farthest solar craft of its time", "Polar orbit dives between Jupiter and its radiation belts", "Arrived at Jupiter in 2016"], "wiki": "https://en.wikipedia.org/wiki/Juno_(spacecraft)"}},
]


def build_spacecraft(only, force):
    out = os.path.join(DATA, "spacecraft.json")
    if only and "spacecraft" not in only:
        return
    if not force and os.path.exists(out):
        return
    log("[spacecraft] JPL Horizons")
    import re
    result = []
    for sc in SPACECRAFT:
        params = {
            "format": "text", "COMMAND": f"'{sc['cmd']}'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'",
            "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "REF_PLANE": "'ECLIPTIC'",
            "START_TIME": f"'{sc['start']}'", "STOP_TIME": f"'{sc['stop']}'", "STEP_SIZE": f"'{sc['step']}'",
            "OUT_UNITS": "'KM-S'", "VEC_TABLE": "'2'", "CSV_FORMAT": "'YES'",
        }
        import datetime
        import urllib.parse
        # Horizons rejects a span that runs past the probe's trajectory coverage at either end.
        # Fetch, and if it refuses, read the valid window out of its error and clamp to it.
        def fetch_vec():
            url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(params)
            return http_get(url, timeout=90).decode("utf-8", "replace")
        parsedate = lambda s: datetime.datetime.strptime(s, "%Y-%b-%d").date()
        m, txt = None, ""
        try:
            for _ in range(3):
                txt = fetch_vec()
                m = re.search(r"\$\$SOE(.*?)\$\$EOE", txt, re.S)
                if m:
                    break
                clamped = False
                lo = re.search(r"(?:before|from|prior to)\s+A\.D\.\s+(\d{4}-\w{3}-\d{2})", txt)
                if lo:
                    params["START_TIME"] = f"'{(parsedate(lo.group(1)) + datetime.timedelta(days=2)).isoformat()}'"
                    clamped = True
                hi = re.search(r"after\s+A\.D\.\s+(\d{4}-\w{3}-\d{2})", txt)
                if hi:
                    params["STOP_TIME"] = f"'{(parsedate(hi.group(1)) - datetime.timedelta(days=2)).isoformat()}'"
                    clamped = True
                if not clamped:
                    break
        except Exception as e:  # noqa: BLE001
            log(f"    {sc['id']}: FAILED ({e})")
            continue
        if not m:
            log(f"    {sc['id']}: no ephemeris returned (coverage?)")
            continue
        samples = []
        for line in m.group(1).strip().splitlines():
            f = [x.strip() for x in line.split(",")]
            if len(f) < 5:
                continue
            try:
                jd = float(f[0]); x = float(f[2]); y = float(f[3]); z = float(f[4])
            except ValueError:
                continue
            # heliocentric ecliptic (km) -> world frame (x, z, -y), rounded to the km
            samples.append([round(jd, 6), round(x), round(z), round(-y)])
        if len(samples) < 2:
            log(f"    {sc['id']}: too few samples")
            continue
        result.append({"id": sc["id"], "name": sc["name"], "color": sc["color"], "info": sc["info"],
                       "t0": samples[0][0], "t1": samples[-1][0], "samples": samples})
        log(f"    {sc['id']}: {len(samples)} samples, {samples[0][0]:.1f}..{samples[-1][0]:.1f} JD")
        time.sleep(0.4)  # be gentle with Horizons
    os.makedirs(DATA, exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(result, fh, separators=(",", ":"))
    log(f"  wrote data/spacecraft.json  {len(result)} craft  {os.path.getsize(out) / 1e3:.0f} kB")


# ----------------------------------------------------------------------------- stars
HYG_URL = "https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv"


def build_stars(only, force):
    out_bin = os.path.join(DATA, "stars.bin")
    out_names = os.path.join(DATA, "starnames.json")
    if only and "stars" not in only:
        return
    if not force and os.path.exists(out_bin) and os.path.exists(out_names):
        return
    log("[stars] HYG v4.1")
    path = cached(HYG_URL)
    stars, names = [], []
    skipped = 0
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            try:
                dist = float(row["dist"])
                mag = float(row["mag"])
                absmag = float(row["absmag"])
                x, y, z = float(row["x"]), float(row["y"]), float(row["z"])
            except ValueError:
                skipped += 1
                continue
            if row["id"] == "0":  # the Sun: the app renders it itself
                continue
            if dist >= 100000 or dist <= 0:
                # No reliable parallax. Keep naked-eye stars on the sky by assigning a nominal
                # 500 pc; drop the faint ones rather than invent positions for them.
                if mag > 6.5:
                    skipped += 1
                    continue
                ra = float(row["ra"]) * math.pi / 12.0
                dec = float(row["dec"]) * math.pi / 180.0
                dist = 500.0
                x, y, z = (dist * math.cos(dec) * math.cos(ra), dist * math.cos(dec) * math.sin(ra), dist * math.sin(dec))
                absmag = mag - 5.0 * (math.log10(dist) - 1.0)
            try:
                ci = float(row["ci"])
            except ValueError:
                ci = 0.65  # unknown colour: assume roughly solar
            stars.append((mag, x, y, z, absmag, ci, row))
    # Brightest (as seen from the Sun) first, so the app can draw a prefix for lower quality levels.
    stars.sort(key=lambda s: s[0])
    buf = bytearray()
    for i, (mag, x, y, z, absmag, ci, row) in enumerate(stars):
        # 16 bytes per star: equatorial J2000 x, y, z in parsecs, then absolute magnitude and B-V as int16.
        buf += struct.pack("<fffhh", x, y, z, max(-32768, min(32767, round(absmag * 100))), max(-32768, min(32767, round(ci * 1000))))
        if row["proper"]:
            names.append({
                "i": i, "n": row["proper"], "mag": round(mag, 2), "abs": round(absmag, 2),
                "d": round(float(row["dist"]) * 3.26156, 2) if float(row["dist"]) < 100000 else None,
                "sp": row["spect"] or None, "con": row["con"] or None, "bf": (row["bf"] or "").strip() or None,
                "lum": round(float(row["lum"]), 4) if row["lum"] else None,
            })
    os.makedirs(DATA, exist_ok=True)
    with open(out_bin, "wb") as f:
        f.write(buf)
    with open(out_names, "w", encoding="utf-8") as f:
        json.dump(names, f, ensure_ascii=False, separators=(",", ":"))
    log(f"  wrote data/stars.bin  {len(stars)} stars  {len(buf) / 1e6:.2f} MB   (skipped {skipped})")
    log(f"  wrote data/starnames.json  {len(names)} named stars")


# ----------------------------------------------------------------------------- constellations
D3C = "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/"


def build_constellations(only, force):
    out = os.path.join(DATA, "constellations.json")
    if only and "constellations" not in only:
        return
    if not force and os.path.exists(out):
        return
    log("[constellations] d3-celestial")
    lines = json.load(open(cached(D3C + "constellations.lines.json", "constellations.lines.json"), encoding="utf-8"))
    names = json.load(open(cached(D3C + "constellations.json", "constellations.names.json"), encoding="utf-8"))
    label = {}
    for f in names["features"]:
        p = f["properties"]
        label[f["id"]] = {"name": p.get("name") or p.get("en") or f["id"], "pos": [round(v, 2) for v in f["geometry"]["coordinates"]]}
    result = []
    for f in lines["features"]:
        cid = f["id"]
        # Coordinates are [RA in degrees (-180..180), Dec in degrees].
        segs = [[round(v, 3) for pt in line for v in pt] for line in f["geometry"]["coordinates"]]
        result.append({"id": cid, "name": label.get(cid, {}).get("name", cid), "pos": label.get(cid, {}).get("pos"), "lines": segs})
    os.makedirs(DATA, exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, separators=(",", ":"))
    log(f"  wrote data/constellations.json  {len(result)} constellations  {os.path.getsize(out) / 1e3:.0f} kB")


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--force", action="store_true", help="rebuild files that already exist")
    ap.add_argument("--only", nargs="*", default=[], help="only build these asset keys (e.g. moon mars stars)")
    args = ap.parse_args()
    os.makedirs(TEX, exist_ok=True)
    os.makedirs(DATA, exist_ok=True)
    only = set(args.only)
    t0 = time.time()
    steps = [build_stars, build_constellations, build_spacecraft, build_sss, build_singles, build_pano, build_mosaics]
    failed = []
    for step in steps:
        try:
            step(only, args.force)
        except Exception as e:  # noqa: BLE001 - keep going so one dead mirror doesn't block the rest
            failed.append(f"{step.__name__}: {e}")
            log(f"  ERROR in {step.__name__}: {e}")
    log(f"done in {time.time() - t0:.0f}s")
    if failed:
        log("FAILED STEPS:\n  " + "\n  ".join(failed))
        sys.exit(1)


if __name__ == "__main__":
    main()
