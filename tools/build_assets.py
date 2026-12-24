#!/usr/bin/env python3
"""
Asset builder for the 3D Solar System browser.

Downloads and prepares every texture and data file the app uses, and records where
each one came from. Everything it produces is committed to the repo (GitHub Pages
serves it as-is), so you only need to run this to regenerate or upgrade assets.

    python tools/build_assets.py                # build everything that is missing
    python tools/build_assets.py --force        # rebuild everything
    python tools/build_assets.py --only moon mars stars
    python tools/build_assets.py --only nebulae --force   # the nebula photographs and their placement

Requires Python 3.9+ and Pillow (pip install pillow). No other dependencies.

Sources (see README.md for the full credit list):
  * Solar System Scope textures      CC BY 4.0     https://www.solarsystemscope.com/textures/
  * NASA Solar System Treks mosaics  public domain https://trek.nasa.gov/
  * Sentinel-2 cloudless 2016 (EOX)  CC BY 4.0     https://s2maps.eu
  * NASA / JHUAPL / SwRI / LPI maps  public domain (via Wikimedia Commons, USGS Astrogeology)
  * HYG star database v4.1           CC BY-SA 4.0  https://github.com/astronexus/HYG-Database
  * d3-celestial constellation data  BSD-3-Clause  https://github.com/ofrohn/d3-celestial
  * ESO, ESA/Hubble, NOIRLab images  CC BY 4.0     https://www.eso.org/public/images/ and sister archives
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


# ----------------------------------------------------------------------------- nebula photographs
# Real photographs of the nebulae, from the public image archives of ESO, ESA/Hubble, ESA/Webb
# and NOIRLab (all Creative Commons Attribution 4.0). Every archive JPEG carries its own
# astrometry in its XMP block (the Astronomy Visualization Metadata standard: a tangent-plane
# solution with a reference point, pixel scale and rotation), along with its credit line. Both
# are read here, so the app can set each picture at its true place, size and angle on the sky
# and name who made it. Nothing about a picture's placement is typed in by hand.
ARCHIVES = {
    #           image file ({fmt}: the archive's name for a size)                 its page                                   short name
    "eso":     ("https://cdn.eso.org/images/{fmt}/{id}.jpg",                       "https://www.eso.org/public/images/{id}/", "ESO"),
    "hubble":  ("https://cdn.esahubble.org/archives/images/{fmt}/{id}.jpg",        "https://esahubble.org/images/{id}/",      "ESA/Hubble"),
    "webb":    ("https://cdn.esawebb.org/archives/images/{fmt}/{id}.jpg",          "https://esawebb.org/images/{id}/",        "ESA/Webb"),
    "noirlab": ("https://noirlab.edu/public/media/archives/images/{fmt}/{id}.jpg", "https://noirlab.edu/public/images/{id}/", "NOIRLab"),
}

# file name, the app's id for the object, archive, image id, options.
#   fmt    which size to fetch. The default, "publicationjpg", is about 4000 pixels across; the
#          archives do not make one for originals smaller than that, which need "large" (full size)
#   crop   (left, top, right, bottom) as fractions of the source frame
#   size   longest edge of the texture, pixels (default 2048; never enlarged)
#   edge   (power, start): the picture fades out toward its border along a superellipse of this
#          power, from this fraction of the way out. A nebula that fills its frame gets a wide,
#          round fade so no rectangle shows; one that sits on black sky needs almost none.
#   black  ceiling for the sky level that is subtracted (0-255), so the frame adds no grey
#   cover  1 for a picture that is cloud from edge to edge: it then hides the sky glow behind all
#          of it, dark dust included. Left out, only the picture's bright parts do
#   flipy  the file writes its y scale with the opposite sign. One does; which reading is right
#          is settled by where the catalogue's stars fall on the picture, not by trust
#   pin    (ra, dec, x, y): this point of the sky is at this point of the frame (fractions from
#          the top left). For a file whose scale and rotation are right but whose position is a
#          few arcseconds off: the star in it is put where the star is
#   center (ra, dec): cut the largest square centred on this point of the sky, so the picture
#          grows and shrinks about the place the debris flew out from
#   grow   (year of the outburst, year of the photograph): the app scales the picture with the
#          date between them, as debris flying freely since the outburst would have grown
NEBULAE = [
    ("orion",        "poi:Orion Nebula (M42)",     "hubble",  "heic0601a",          {"edge": (3.0, 0.50), "cover": 1}),
    ("carina",       "poi:Carina Nebula",          "eso",     "eso1250a",           {"flipy": True, "edge": (2.4, 0.42), "cover": 1}),
    ("eagle",        "poi:Eagle Nebula (M16)",     "eso",     "eso0926a",           {"edge": (2.4, 0.42), "cover": 1}),
    ("lagoon",       "poi:Lagoon Nebula (M8)",     "eso",     "eso0936a",           {"edge": (2.4, 0.40), "cover": 1}),
    ("trifid",       "poi:Trifid Nebula (M20)",    "eso",     "eso0930a",           {"edge": (2.6, 0.45), "cover": 1}),
    ("ring",         "poi:Ring Nebula (M57)",      "hubble",  "heic1310a",          {"fmt": "large", "size": 1536, "edge": (4.0, 0.80)}),
    ("helix",        "poi:Helix Nebula",           "eso",     "eso0907a",           {"edge": (3.0, 0.70)}),
    # (taken between October 1999 and December 2000; the supernova was seen in 1054)
    ("crab",         "poi:Crab Nebula (M1)",       "hubble",  "heic0515a",          {"fmt": "large", "edge": (4.0, 0.84), "grow": (1054, 2000.2)}),
    ("veil",         "poi:Veil Nebula",            "noirlab", "noao1209a",          {"edge": (5.0, 0.80)}),
    ("dumbbell",     "poi:Dumbbell Nebula (M27)",  "eso",     "eso9846a",           {"edge": (3.0, 0.68)}),
    ("catseye",      "poi:Cat's Eye Nebula",       "hubble",  "heic0414a",          {"fmt": "large", "edge": (3.0, 0.72)}),
    ("rosette",      "poi:Rosette Nebula",         "noirlab", "noao-rosette",       {"fmt": "large", "edge": (2.4, 0.50), "cover": 1}),
    # (the frame also holds the Pelican Nebula, to the west; cut to the North America Nebula and the lane between)
    ("northamerica", "poi:North America Nebula",   "noirlab", "noao-n7000mosblock", {"fmt": "large", "crop": (0, 0, 0.62, 1), "edge": (3.0, 0.55), "cover": 1}),
    ("horsehead",    "poi:Horsehead Nebula",       "eso",     "eso0202a",           {"edge": (2.6, 0.48), "cover": 1}),
    # Eta Carinae's nebula, thrown off in the eruption of the 1840s (Hubble's ACS, about 2005). The
    # file's position is about 4 arcseconds out: the star's image is pinned to the star.
    ("homunculus",   "odd:homunculus",             "hubble",  "potw1208a",          {"fmt": "large", "pin": (161.26496, -59.68452, 0.5804, 0.4976),
                                                                                     "center": (161.26496, -59.68452), "edge": (3.0, 0.70), "grow": (1843, 2005)}),
    # Cassiopeia A in visible light (December 2004), centred on the point its knots fly from
    # (Thorstensen, Fesen & van den Bergh 2001), which they left about 1670.
    ("casa",         "odd:casA",                   "hubble",  "heic0609a",          {"center": (350.86571, 58.81372), "edge": (4.0, 0.80), "grow": (1670, 2004.9)}),
]

AVM_NS = r"(?:avm|photoshop|dc|xmpRights)"


def read_avm(path: str) -> dict:
    """The metadata an archive image carries in its XMP block, as a flat dict of strings."""
    import html
    import re
    raw = open(path, "rb").read()
    i = raw.find(b"<x:xmpmeta")
    if i < 0:
        raise RuntimeError(f"{os.path.basename(path)}: no XMP metadata")
    blob = raw[i:raw.find(b"</x:xmpmeta>", i)]
    try:
        x = blob.decode("utf-8")
    except UnicodeDecodeError:       # a few older files hold Windows-1252 punctuation
        x = blob.decode("cp1252", "replace")
    x = re.sub(r"\s+", " ", x)
    out = {}
    for m in re.finditer(AVM_NS + r':([A-Za-z.]+)="([^"]*)"', x):
        out[m.group(1)] = html.unescape(m.group(2)).strip()
    for m in re.finditer(r"<(" + AVM_NS + r"):([A-Za-z.]+)[^>]*>(.*?)</\1:\2>", x):
        out[m.group(2)] = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m.group(3)))).strip()
    return out


def _unit(ra_deg: float, dec_deg: float):
    a, d = math.radians(ra_deg), math.radians(dec_deg)
    return (math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d))


def _sky_axes(c):
    """East and north unit vectors on the sky at the unit vector c (equatorial frame)."""
    h = math.hypot(c[0], c[1])
    east = (-c[1] / h, c[0] / h, 0.0)
    north = (-c[2] * c[0] / h, -c[2] * c[1] / h, h)
    return east, north


class TanWCS:
    """An archive image's astrometry (its AVM Spatial.* tags), for a copy scaled to `size`.

    AVM follows FITS: pixels count from the lower left, the scale is in degrees per pixel
    (negative along x, because right ascension grows to the left on the sky), and the rotation
    is the angle by which north lies anticlockwise of the image's upward axis.
    """

    def __init__(self, avm: dict, size: tuple[int, int], flipy: bool = False):
        nums = lambda k: [float(v) for v in avm[k].replace(",", " ").split()]
        if avm.get("Spatial.CoordsystemProjection", "TAN") != "TAN":
            raise RuntimeError("only tangent-plane astrometry is handled")
        (self.w0, self.h0), (self.sx, self.sy) = nums("Spatial.ReferenceDimension"), nums("Spatial.Scale")
        (self.x0, self.y0), (ra, dec) = nums("Spatial.ReferencePixel"), nums("Spatial.ReferenceValue")
        self.rot = math.radians(float(avm.get("Spatial.Rotation", 0) or 0))
        self.k = size[0] / self.w0
        if abs(size[1] / self.h0 - self.k) > 0.01 * self.k:
            raise RuntimeError("this copy of the image is cropped: its astrometry no longer applies")
        if flipy:   # the y scale is written for rows counted downward; the reference pixel is not
            self.sy, self.rot = -self.sy, -self.rot
        self.c0 = _unit(ra, dec)
        self.east, self.north = _sky_axes(self.c0)

    def sky(self, px: float, py: float):
        """Unit vector on the sky for a point of the scaled copy, measured from its top left."""
        dx = px / self.k + 0.5 - self.x0
        dy = self.h0 + 0.5 - py / self.k - self.y0   # the original's rows count up from the bottom
        cr, sr = math.cos(self.rot), math.sin(self.rot)
        xi = math.radians(self.sx * cr * dx - self.sy * sr * dy)     # east, on the tangent plane
        eta = math.radians(self.sx * sr * dx + self.sy * cr * dy)    # north
        v = [self.c0[i] + xi * self.east[i] + eta * self.north[i] for i in range(3)]
        n = math.sqrt(sum(t * t for t in v))
        return tuple(t / n for t in v)

    def pixel(self, ra_deg: float, dec_deg: float):
        """The reverse: where a point of the sky falls on the scaled copy, from its top left."""
        s = _unit(ra_deg, dec_deg)
        k = sum(s[i] * self.c0[i] for i in range(3))
        xi = math.degrees(sum(s[i] * self.east[i] for i in range(3)) / k)
        eta = math.degrees(sum(s[i] * self.north[i] for i in range(3)) / k)
        cr, sr = math.cos(self.rot), math.sin(self.rot)
        a, b, c, d = self.sx * cr, -self.sy * sr, self.sx * sr, self.sy * cr
        det = a * d - b * c
        dx, dy = (d * xi - b * eta) / det, (a * eta - c * xi) / det
        return (dx + self.x0 - 0.5) * self.k, (self.h0 + 0.5 - dy - self.y0) * self.k

    def pin(self, ra_deg: float, dec_deg: float, px: float, py: float):
        """Slide the solution so this point of the sky falls on this point of the scaled copy."""
        qx, qy = self.pixel(ra_deg, dec_deg)
        self.x0 += (px - qx) / self.k
        self.y0 -= (py - qy) / self.k


def _angle(a, b):
    cx = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    return math.atan2(math.sqrt(sum(t * t for t in cx)), sum(a[i] * b[i] for i in range(3)))


def placement(wcs: TanWCS, box: tuple[float, float, float, float]) -> dict:
    """Where a rectangle of the image (left, top, right, bottom, pixels) sits on the sky: its
    centre, the position angle of its upward axis (east of north), whether it is mirrored, and
    the tangents of its angular half-width and half-height."""
    l, t, r, b = box
    cx, cy = (l + r) / 2, (t + b) / 2
    c = wcs.sky(cx, cy)
    east, north = _sky_axes(c)
    step = max(r - l, b - t) * 1e-3

    def pa(px, py):
        p = wcs.sky(px, py)
        d = [p[i] - c[i] for i in range(3)]
        return math.atan2(sum(d[i] * east[i] for i in range(3)), sum(d[i] * north[i] for i in range(3)))

    up, right = pa(cx, cy - step), pa(cx + step, cy)
    # on the sky as it is seen, east is to the left of north: right is 90 degrees clockwise of up
    mirrored = math.cos(right - (up - math.pi / 2)) < 0
    hw = (math.tan(_angle(c, wcs.sky(l, cy))) + math.tan(_angle(c, wcs.sky(r, cy)))) / 2
    hh = (math.tan(_angle(c, wcs.sky(cx, t))) + math.tan(_angle(c, wcs.sky(cx, b)))) / 2
    return {
        "ra": round(math.degrees(math.atan2(c[1], c[0])) % 360, 5), "dec": round(math.degrees(math.asin(c[2])), 5),
        "pa": round(math.degrees(up), 3), "flip": mirrored, "hw": float(f"{hw:.6g}"), "hh": float(f"{hh:.6g}"),
    }


def sky_level(img: Image.Image, ceiling: int) -> tuple[int, int, int]:
    """The brightness of empty sky in each channel: the darkest part of the frame that is not
    plain black (mosaics leave black corners), capped so that real nebula is never removed."""
    small = img.resize((256, max(1, 256 * img.size[1] // img.size[0])), Image.BILINEAR)
    out = []
    for band in small.split():
        hist = band.histogram()
        total = sum(hist[3:])
        acc, level = 0, 0
        for v in range(3, 256):
            acc += hist[v]
            if acc >= total * 0.02:
                level = v
                break
        out.append(min(level, ceiling))
    return tuple(out)


def build_nebulae(only, force):
    if only and "nebulae" not in only:
        return
    module = os.path.join(ROOT, "src", "data", "nebula_images.js")
    if not need([f"nebulae/{key}.jpg" for key, *_ in NEBULAE], force) and os.path.exists(module):
        return
    log("[nebulae] ESO, ESA/Hubble and NOIRLab image archives")
    os.makedirs(os.path.join(TEX, "nebulae"), exist_ok=True)
    entries = {}
    for key, target, archive, image_id, opt in NEBULAE:
        url, page = (u.format(fmt=opt.get("fmt", "publicationjpg"), id=image_id) for u in ARCHIVES[archive][:2])
        src = cached(url, f"nebula_{image_id}.jpg")
        avm = read_avm(src)
        img = Image.open(src).convert("RGB")
        if "Attribution 4.0" not in avm.get("UsageTerms", ""):
            raise RuntimeError(f"{image_id}: licence is not CC BY 4.0 ({avm.get('UsageTerms')!r}); check before using it")
        wcs = TanWCS(avm, img.size, flipy=opt.get("flipy", False))
        w, h = img.size
        if "pin" in opt:
            ra, dec, fx, fy = opt["pin"]
            wcs.pin(ra, dec, fx * w, fy * h)
        if "center" in opt:
            cx, cy = wcs.pixel(*opt["center"])
            half = math.floor(min(cx, w - cx, cy, h - cy))
            box = (round(cx - half), round(cy - half), round(cx + half), round(cy + half))
        else:
            l, t, r, b = opt.get("crop", (0, 0, 1, 1))
            box = (round(l * w), round(t * h), round(r * w), round(b * h))
        place = placement(wcs, box)
        img = img.crop(box)
        scale = min(1.0, opt.get("size", 2048) / max(img.size))
        if scale < 1:
            img = img.resize((round(img.size[0] * scale), round(img.size[1] * scale)), Image.LANCZOS)
        level = sky_level(img, opt.get("black", 22))
        if any(level):
            img = Image.merge("RGB", [band.point([max(0, round((v - lv) * 255 / (255 - lv))) for v in range(256)])
                                      for band, lv in zip(img.split(), level)])
        save_jpg(img, f"nebulae/{key}.jpg", quality=86)
        power, start = opt.get("edge", (4.0, 0.8))
        credit = " ".join(avm.get("Credit", "").replace("( ", "(").split())
        entries[target] = {
            "file": f"nebulae/{key}.jpg", "w": img.size[0], "h": img.size[1], **place, "edge": [power, start], "cover": opt.get("cover", 0),
            "by": ARCHIVES[archive][2], "credit": credit, "title": avm.get("title", "").rstrip("*").strip(),
            "source": page, "license": "CC BY 4.0",
        }
        if "grow" in opt:
            entries[target]["grow"] = list(opt["grow"])
        log(f"    {key}: {image_id}  centre {place['ra']:.4f} {place['dec']:+.4f}  "
            f"{2 * math.degrees(math.atan(place['hw'])) * 60:.1f}' x {2 * math.degrees(math.atan(place['hh'])) * 60:.1f}'  "
            f"up at PA {place['pa']:.1f}{'  MIRRORED' if place['flip'] else ''}  sky level {level}  credit: {credit}")
    head = (
        "// Generated by tools/build_assets.py (build_nebulae). Do not edit: change the table there and rebuild.\n"
        "//\n"
        "// Where each photograph in textures/nebulae/ sits on the sky, read from the astrometry the\n"
        "// image archives embed in their files, and who made it. `ra`, `dec`: the centre of the picture\n"
        "// (degrees, J2000). `pa`: the direction its upward edge points, in degrees east of north.\n"
        "// `flip`: mirrored against the sky. `hw`, `hh`: tangents of its angular half-width and\n"
        "// half-height. `edge`: [power, start] of the fade toward its border. `cover`: 1 if the\n"
        "// picture is cloud from edge to edge and hides the sky glow behind all of it. `grow`:\n"
        "// [year of the outburst, year of the photograph], for debris that is still flying apart.\n"
        "export const NEBULA_IMAGES = "
    )
    with open(module, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(head + json.dumps(entries, ensure_ascii=False, indent=2) + ";\n")
    log(f"  wrote src/data/nebula_images.js  {len(entries)} pictures")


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
    steps = [build_stars, build_constellations, build_spacecraft, build_sss, build_singles, build_pano, build_mosaics, build_nebulae]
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
