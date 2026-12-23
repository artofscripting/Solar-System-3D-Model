// Live satellites orbiting the real Earth.
//
// Two-line element sets are fetched from CelesTrak and propagated in the browser with SGP4
// (src/scene/sgp4.js), so the ISS, Hubble, Tiangong and the LEO fleet are shown where they
// actually are right now. TLEs are only accurate for a few days around their epoch, so the
// layer hides itself when the simulation clock is far from the present.
//
// Frames: SGP4 returns an Earth-centred TEME position, treated as equatorial-inertial (the
// sub-degree TEME-vs-J2000 difference is far below what is visible at a satellite's drawn
// size). World position = Earth's position + EQ_TO_THREE * TEME.

import * as THREE from "three";
import { EQ_TO_THREE, mat3 } from "../core/astro.js";
import { J2000 } from "../core/units.js";
import { parseTLE, propagateJd } from "./sgp4.js";
import { MARKER_VERT, SAT_FRAG } from "./shaders.js";

const CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php";
const CACHE_KEY = "solar-system-tles";
const CACHE_HOURS = 6;
// "stations" + "visual" are the famous, bright objects (ISS, Hubble, Tiangong); "starlink" and
// "oneweb" give the dense shell that makes the swarm read as a swarm. Capped for performance.
// Fetched most-important-first and sequentially, because CelesTrak rate-limits rapid requests.
// Notable objects first so the ISS/Hubble/Tiangong are there even if the big swarm groups get
// throttled; the dense Starlink/OneWeb shell last.
const GROUPS = ["stations", "visual", "starlink", "oneweb"];
const MAX_SATS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// NORAD id -> how to feature it (brighter dot, always-on label, flyable target).
const NOTABLE = {
  25544: { name: "ISS (International Space Station)", short: "ISS", color: [1.0, 1.0, 1.0], size: 9,
    info: { description: "The International Space Station orbits ~420 km up at 7.66 km/s, circling Earth every 92 minutes. It has been continuously crewed since November 2000.", facts: ["Largest crewed object in orbit", "Travels ~16 sunrises per day", "Visible to the naked eye as a bright moving star"], wiki: "https://en.wikipedia.org/wiki/International_Space_Station" } },
  48274: { name: "Tiangong Space Station", short: "Tiangong", color: [1.0, 0.86, 0.6], size: 6,
    info: { description: "Tiangong is China's space station, assembled in low Earth orbit from 2021. It is about a fifth the mass of the ISS.", facts: ["Crewed since June 2022", "Orbits at ~390 km"], wiki: "https://en.wikipedia.org/wiki/Tiangong_space_station" } },
  20580: { name: "Hubble Space Telescope", short: "Hubble", color: [0.7, 0.85, 1.0], size: 6,
    info: { description: "The Hubble Space Telescope has observed the universe from orbit since 1990, about 540 km above Earth.", facts: ["Serviced five times by Space Shuttle crews", "Still returning science after 30+ years"], wiki: "https://en.wikipedia.org/wiki/Hubble_Space_Telescope" } },
};

export class Satellites {
  constructor({ scene, earth, shared, settings }) {
    this.scene = scene;
    this.earth = earth;
    this.settings = settings;
    this.sats = [];
    this.notable = [];
    this.ready = false;
    this.count = 0;
    this.lastEpochMid = J2000;
    this.earthWorld = new THREE.Vector3();
    this.tmp = new Float64Array(3);
    this.visible = false;

    this.uniforms = { uPixelRatio: shared.uPixelRatio };
    const geo = new THREE.BufferGeometry();
    this.capacity = 0;
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: MARKER_VERT, fragmentShader: SAT_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
    scene.add(this.points);
  }

  async load() {
    let text = null;
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
      if (cached && Date.now() - cached.t < CACHE_HOURS * 3600e3) text = cached.d;
    } catch { /* ignore */ }
    if (!text) {
      const parts = [];
      for (let gi = 0; gi < GROUPS.length; gi++) {
        const g = GROUPS[gi];
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            const r = await fetch(`${CELESTRAK}?GROUP=${g}&FORMAT=tle`);
            if (r.status === 403 || r.status === 429) { await sleep(1800 * (attempt + 1)); continue; } // rate-limited; back off
            if (r.ok) { const t = await r.text(); if (t.includes("1 ")) parts.push(t); }
            break;
          } catch { break; }
        }
        // CelesTrak throttles rapid requests; space them generously (satellites fade in when ready)
        if (gi < GROUPS.length - 1) await sleep(1600);
      }
      text = parts.join("\n");
      if (!text.trim()) { console.warn("[satellites] no TLEs fetched; layer disabled."); return this; }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), d: text })); } catch { /* quota */ }
    }
    this._parse(text);
    return this;
  }

  _parse(text) {
    const lines = text.split(/\r?\n/);
    const seen = new Set();
    let epochSum = 0, epochN = 0;
    for (let i = 0; i + 2 < lines.length + 1; i++) {
      const name = lines[i]?.trim();
      const l1 = lines[i + 1], l2 = lines[i + 2];
      if (!l1?.startsWith("1 ") || !l2?.startsWith("2 ")) continue;
      let rec;
      try { rec = parseTLE(l1, l2, name); } catch { continue; }
      i += 2;
      if (seen.has(rec.satnum)) continue;
      if (rec.periodMin > 225 || rec.periodMin < 40) continue; // SGP4 near-Earth only
      const note = NOTABLE[+rec.satnum];
      if (this.sats.length >= MAX_SATS && !note) continue; // keep famous objects past the cap
      seen.add(rec.satnum);
      rec.display = note?.short ?? name.replace(/\s+\(.*\)/, "");
      rec.color = note?.color ?? (/starlink/i.test(name) ? [0.5, 0.75, 1.0] : [0.65, 0.9, 1.0]);
      rec.dotSize = note?.size ?? 3.0;
      rec.notable = !!note;
      rec.info = note?.info;
      rec.pos = new THREE.Vector3();
      rec.camRel = new THREE.Vector3();
      rec.onScreen = { x: 0, y: 0, inFront: false };
      rec.alt = 0;
      this.sats.push(rec);
      if (note) this.notable.push(rec);
      epochSum += rec.jdsatepoch; epochN++;
    }
    this.lastEpochMid = epochN ? epochSum / epochN : J2000;
    this.count = this.sats.length;
    this._allocate();
    this.ready = this.count > 0;
  }

  _allocate() {
    const n = this.count;
    this.capacity = n;
    const geo = this.points.geometry;
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const color = new Float32Array(n * 3), size = new Float32Array(n);
    this.sats.forEach((s, i) => { color.set(s.color, i * 3); size[i] = s.dotSize; });
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  }

  /** How valid the TLEs are at this moment (1 near their epoch, fading to 0 after ~6 days). */
  validity(jd) {
    const days = Math.abs(jd - this.lastEpochMid);
    return days < 2 ? 1 : days > 8 ? 0 : 1 - (days - 2) / 6;
  }

  /** Current world position (km) of a satellite record, for the camera to follow. */
  worldPosition(rec, jd, out = new THREE.Vector3()) {
    const teme = propagateJd(rec, jd, this.tmp);
    if (!teme) return out.copy(this.earth.pos ? out.set(this.earth.pos[0], this.earth.pos[1], this.earth.pos[2]) : out);
    mat3.apply(EQ_TO_THREE, teme, this.tmp);
    return out.set(this.earth.pos[0] + this.tmp[0], this.earth.pos[1] + this.tmp[1], this.earth.pos[2] + this.tmp[2]);
  }

  update(view, jd, localFade) {
    const on = this.ready && this.settings.satellites && localFade > 0.2;
    const valid = on ? this.validity(jd) : 0;
    // only worth drawing when Earth is a reasonable size on screen
    const earthPx = this.earth.pxR;
    const nearEarth = earthPx > 1.5;
    const show = valid > 0.01 && nearEarth;
    this.points.visible = show;
    this.visible = show;
    this.outOfDate = on && nearEarth && valid <= 0.01;
    if (!show) return;

    const e = this.earth.pos;
    this.earthWorld.set(e[0], e[1], e[2]);
    const cp = view.camPos;
    const pos = this.points.geometry.attributes.position, alpha = this.points.geometry.attributes.alpha;
    const pa = pos.array, aa = alpha.array;
    // fade dots in as you approach Earth; notable ones persist a bit longer
    const baseA = valid * Math.min(1, (earthPx - 1.5) / 20);
    let drawn = 0;
    for (let i = 0; i < this.sats.length; i++) {
      const s = this.sats[i];
      const teme = propagateJd(s, jd, this.tmp);
      if (!teme) { aa[i] = 0; continue; }
      mat3.apply(EQ_TO_THREE, teme, this.tmp);
      const wx = e[0] + this.tmp[0], wy = e[1] + this.tmp[1], wz = e[2] + this.tmp[2];
      s.pos.set(wx, wy, wz);
      const rx = wx - cp[0], ry = wy - cp[1], rz = wz - cp[2];
      s.camRel.set(rx, ry, rz);
      pa[i * 3] = rx; pa[i * 3 + 1] = ry; pa[i * 3 + 2] = rz;
      s.alt = Math.hypot(this.tmp[0], this.tmp[1], this.tmp[2]) - this.earth.radius;
      // screen position for labels / picking
      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      s.onScreen.inFront = _v.z < 0;
      if (s.onScreen.inFront) {
        s.onScreen.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
        s.onScreen.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
      }
      aa[i] = s.onScreen.inFront ? baseA * (s.notable ? 1.3 : 1) : 0;
      if (aa[i] > 0.02) drawn++;
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
    this.drawnCount = drawn;
  }

  /** Nearest satellite to a screen point (generous radius), for click selection. */
  pick(x, y, maxPx = 12) {
    if (!this.visible) return null;
    let best = null, bestD = maxPx;
    for (const s of this.sats) {
      if (!s.onScreen.inFront) continue;
      const d = Math.hypot(s.onScreen.x - x, s.onScreen.y - y);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }
}

const _v = new THREE.Vector3();
