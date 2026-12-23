// Star systems beyond our own: Alpha Centauri, Sirius, TRAPPIST-1 and the rest.
//
// Each is a full SolarSystem (src/scene/system.js) built from its own list of bodies and set at
// its measured place among the stars, so its suns and planets are drawn, lit, labelled and
// orbited by exactly the code that draws ours. This module adds what only matters from outside:
//
//   * which systems are near enough to draw at all (none of them is, seen from here);
//   * each star as a point of light for when it is too far to show a disc, in step with the
//     star catalogue (same shader, brightness from distance) and dimming when one star of an
//     eclipsing pair covers the other, as Algol does every 2.87 days;
//   * taking over the catalogue's own entries for these stars, which sit a little off the
//     measured positions used here and would otherwise hang beside them as ghosts.

import * as THREE from "three";
import { dirFromRaDec, v3 } from "../core/astro.js";
import { AU, DEG, J2000, LY, TAU, clamp, logstep, smoothstep } from "../core/units.js";
import { SYSTEMS } from "../data/systems.js";
import { K_GAUSS, beltGeometry } from "./belts.js";
import { BELT_FRAG, BELT_VERT, STAR_FRAG, STAR_VERT } from "./shaders.js";
import { bvToKelvin, bvToRgb } from "./stars.js";
import { SolarSystem } from "./system.js";

const NEAR_DEG = 0.1;                                // "the same star": within a tenth of a degree
const COS_FIELD = Math.cos((4 * Math.PI) / 180);

/** B-V colour index of a star of a given temperature (the inverse of the formula in stars.js). */
function kelvinToBv(kelvin) {
  let lo = -0.4, hi = 2.0;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (bvToKelvin(mid) > kelvin) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** How far from its centre of mass a system's outermost member strays, km. */
function reach(defs) {
  const byId = Object.fromEntries(defs.map((d) => [d.id, d]));
  const r = (d) => (d.orbit ? d.orbit.aAU * AU * (1 + d.orbit.e) : 0) + (d.parent ? r(byId[d.parent]) : 0);
  return Math.max(...defs.map(r));
}

const rayleigh = (sigma) => sigma * Math.sqrt(-2 * Math.log(1 - Math.random()));

/**
 * A disc of dust and rubble round a star: tens of thousands of grains, each on its own orbit
 * and moving at the right speed for the star's mass (the same GPU propagation as our asteroid
 * belt). `rings` gives where the dust is, as [inner AU, outer AU, weight]: the gaps between
 * rings are where a disc such as HL Tauri's has been swept clear.
 */
class DustDisc {
  constructor(sys, def, scene, shared, quality) {
    this.sys = sys;
    this.def = def;
    this.outer = Math.max(...def.rings.map((r) => r[1])) * AU;
    const weights = def.rings.map((r) => r[2] * (r[1] * r[1] - r[0] * r[0]));
    const total = weights.reduce((a, b) => a + b, 0);
    const thick = (def.thickness ?? 2) * DEG;
    const sample = () => {
      let pick = Math.random() * total, k = 0;
      while (k < weights.length - 1 && pick > weights[k]) pick -= weights[k++];
      const [inner, outer] = def.rings[k];
      return { a: Math.sqrt(inner * inner + Math.random() * (outer * outer - inner * inner)), e: Math.min(0.2, rayleigh(def.e ?? 0.012)),
        i: rayleigh(thick), node: Math.random() * TAU, argp: Math.random() * TAU, M: Math.random() * TAU };
    };
    this.uniforms = {
      uDays: { value: 0 }, uMu: { value: K_GAUSS * Math.pow(AU, 1.5) * Math.sqrt(def.mass ?? 1) }, uPixelRatio: shared.uPixelRatio,
      uSize: { value: def.size ?? 1.8 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Vector3(...def.color) },
    };
    this.points = new THREE.Points(beltGeometry(Math.round(def.count * quality), sample), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: BELT_VERT, fragmentShader: BELT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    // the belt shader lays orbits out about the y axis: turn that onto the pole of the disc
    this.points.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...(def.up ?? sys.def.up)).normalize());
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.points.visible = false;
    scene.add(this.points);
    this.centre = def.around ? sys.byId[def.around] : null;
  }

  update(view, jd) {
    const sys = this.sys, c = this.centre;
    if (c) this.points.position.copy(c.camRel);
    else this.points.position.set(-sys.cam[0], -sys.cam[1], -sys.cam[2]);
    const px = (this.outer / Math.max(this.points.position.length(), 1)) * view.pixelScale;
    // spread thin when it fills the view, dimmed when it shrinks toward a dot (the grains pile up)
    const a = (this.def.opacity ?? 0.3) * sys.localFade * smoothstep(3, 14, px) * clamp(px / 260, 0.18, 1);
    this.uniforms.uDays.value = jd - J2000;
    this.uniforms.uOpacity.value = a;
    this.points.visible = a > 0.003;
  }
}

export class StarSystems {
  /**
   * @param {object} o { scene: the local scene (km), cosmos: the sky scene (light-years),
   *   assets, settings, shared, stars: the star catalogue (its shader settings are shared) }
   */
  constructor({ scene, cosmos, assets, settings, shared, stars }) {
    this.settings = settings;
    this.catalogue = stars;
    this.systems = [];
    this.active = [];            // the ones near enough to draw this frame
    this.byId = {};
    this.around = null;          // the one the camera is inside, if any
    this.hold = 0;               // 0..1: how firmly the camera is inside some system (see main.js)
    for (const def of SYSTEMS) {
      const dir = dirFromRaDec(def.ra, def.dec);
      const origin = [dir[0] * def.dist * LY, dir[1] * def.dist * LY, dir[2] * def.dist * LY];
      const extent = Math.max(reach(def.bodies), ...(def.discs ?? []).flatMap((d) => d.rings.map((r) => r[1] * AU)));
      const sys = new SolarSystem({ scene, assets, settings, shared, defs: def.bodies, origin, id: def.id, name: def.name, extent });
      sys.def = def;
      sys.info = def.info;
      sys.extent = extent;
      sys.distLy = def.dist;
      sys.ly = Float64Array.from(dir, (c) => c * def.dist);      // from the Sun, light-years
      sys.viewDist = def.view * AU;
      sys.color = def.color;
      // "Up" inside the system is the pole of its main orbit, not of our ecliptic. Arrive looking
      // down on that orbit at a slant, from the side the Sun is on (so the scene is the one we
      // see from home, tipped toward us).
      sys.frameUp = new THREE.Vector3(...def.up);
      const home = new THREE.Vector3(-dir[0], -dir[1], -dir[2]);
      home.addScaledVector(sys.frameUp, -home.dot(sys.frameUp));
      if (home.lengthSq() < 0.02) home.set(1, 0, 0).addScaledVector(sys.frameUp, -sys.frameUp.x);
      sys.viewDir = home.normalize().multiplyScalar(0.84).addScaledVector(sys.frameUp, 0.54).normalize();
      sys.near = 0;              // 1 while its own stars and planets are named on screen, 0 from afar
      sys.appMag = 99;           // how bright the whole system looks from the camera
      sys.hide();
      sys.discs = (def.discs ?? []).map((d) => new DustDisc(sys, d, scene, shared, settings.beltScale ?? 1));
      this._buildFar(sys, cosmos);
      this.systems.push(sys);
      this.byId[sys.id] = sys;
    }
  }

  /** One point of light per star, drawn with the catalogue's shader. */
  _buildFar(sys, cosmos) {
    sys.farOffset = { value: new THREE.Vector3() };     // the camera, from the system's origin, light-years
    for (const s of sys.stars) {
      const absMag = s.def.star?.absMag;
      if (absMag === undefined) continue;               // nothing to see in visible light (a pulsar: pulsars.js draws it)
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(3), 3).setUsage(THREE.DynamicDrawUsage);
      const color = new THREE.BufferAttribute(new Float32Array(bvToRgb(kelvinToBv(s.kelvin))), 3);
      const mag = new THREE.BufferAttribute(new Float32Array([absMag]), 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("position", pos);
      geo.setAttribute("color", color);
      geo.setAttribute("absMag", mag);
      const uniforms = { ...this.catalogue.uniforms, uCamOffset: sys.farOffset, uOpacity: { value: 0 } };
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
        uniforms, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      pts.frustumCulled = false;
      pts.renderOrder = -5;
      cosmos.add(pts);
      s.far = { pts, pos, color, mag, absMag, shownMag: absMag, uOpacity: uniforms.uOpacity };
    }
  }

  /** Advance every system to Julian date `jd` (a few dozen orbits: cheap enough to do always). */
  update(jd) {
    for (const sys of this.systems) sys.update(jd);
  }

  /** Where the camera is in each system, and which are near enough to draw. */
  locate(view) {
    this.active.length = 0;
    this.around = null;
    this.hold = 0;
    for (const sys of this.systems) {
      if (sys.locate(view) > 0) {
        this.active.push(sys);
        this.hold = Math.max(this.hold, sys.localFade);
        if (sys.localFade > 0.5 && (!this.around || sys.dSun < this.around.dSun)) this.around = sys;
      } else {
        sys.hide();
        for (const d of sys.discs) d.points.visible = false;
      }
      sys.near = sys.localFade > 0 ? 1 - logstep(sys.markerRange[0], sys.markerRange[1], sys.dSun) : 0;
    }
  }

  /** Camera-relative placement of the systems in range, and every star's point of light. */
  place(view, wallTime) {
    for (const sys of this.active) {
      sys.place(view, wallTime);
      for (const d of sys.discs) d.update(view, sys.jd);
    }
    const catalogueOpacity = this.catalogue.uniforms.uOpacity.value;
    for (const sys of this.systems) {
      const cam = sys.cam;
      sys.farOffset.value.set(cam[0] / LY, cam[1] / LY, cam[2] / LY);
      let flux = 0;
      for (const s of sys.stars) {
        const f = s.far;
        if (!f) continue;
        f.pos.setXYZ(0, s.pos[0] / LY, s.pos[1] / LY, s.pos[2] / LY);
        f.pos.needsUpdate = true;
        const dLy = Math.max(Math.hypot(s.pos[0] - cam[0], s.pos[1] - cam[1], s.pos[2] - cam[2]) / LY, 1e-9);
        // a star hidden behind its companion gives that much less light
        const hidden = sys.stars.length > 1 ? sys.hiddenFraction(cam, s) : 0;
        const m = f.absMag - 2.5 * Math.log10(Math.max(1 - hidden, 1e-4));
        if (Math.abs(m - f.shownMag) > 1e-3) { f.mag.setX(0, m); f.mag.needsUpdate = true; f.shownMag = m; }
        // The point takes over from the star's disc and glare at the distance where the Sun
        // would look as bright as this star does: sooner for a faint one.
        const op = logstep(0.03, 0.8, dLy / Math.sqrt(s.lumVis)) * catalogueOpacity;
        f.uOpacity.value = op;
        f.pts.visible = op > 0.002;
        flux += Math.pow(10, -0.4 * (m + 5 * Math.log10(dLy / 32.6156)));
      }
      sys.appMag = flux > 0 ? -2.5 * Math.log10(flux) : 99;
    }
  }

  /**
   * Take over the catalogue's entries for these stars. Called once the catalogue has loaded and
   * the systems have been moved to the present date. A catalogue star counts as one of ours if
   * it lies within a tenth of a degree of where ours is and at a like distance; where two of ours
   * are that close together (Alpha Centauri A and B), brightness says which is which.
   * Returns, for each named star taken over, the body that now stands for it.
   */
  claim(catalogue) {
    const pos = catalogue.positions, n = catalogue.count;
    const attrs = catalogue.points.geometry.attributes, mag = attrs.absMag.array, col = attrs.color.array;
    const taken = new Map();                            // catalogue index -> body
    for (const sys of this.systems) {
      const stars = sys.stars.filter((s) => s.far).map((s) => {
        const p = [sys.ly[0] + s.pos[0] / LY, sys.ly[1] + s.pos[1] / LY, sys.ly[2] + s.pos[2] / LY];
        const d = v3.len(p);
        return { s, d, u: [p[0] / d, p[1] / d, p[2] / d] };
      });
      if (!stars.length) continue;
      // (in a crowded cluster, or where the catalogue's distance is badly off, the system says so:
      // a tighter circle, and no test of distance)
      const u0 = v3.normalize(Float64Array.from(sys.ly)), anyDistance = !!sys.def.claimAnyDistance;
      const COS_NEAR = Math.cos((sys.def.claimWithin ?? NEAR_DEG) * DEG);
      const found = [];
      for (let i = 0; i < n; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        const d = Math.hypot(x, y, z);
        if (!(d > 0) || (x * u0[0] + y * u0[1] + z * u0[2]) / d < COS_FIELD) continue;
        const fits = stars.filter((c) => (x * c.u[0] + y * c.u[1] + z * c.u[2]) / d > COS_NEAR && (anyDistance || Math.abs(d / c.d - 1) < 0.25));
        if (fits.length) found.push({ i, fits });
      }
      // brightest catalogue star first, each to the unclaimed star of ours nearest it in brightness
      found.sort((a, b) => mag[a.i] - mag[b.i]);
      const used = new Set();
      for (const { i, fits } of found) {
        const free = fits.filter((c) => !used.has(c.s));
        const pick = (free.length ? free : fits).reduce((a, b) => (Math.abs(b.s.far.absMag - mag[i]) < Math.abs(a.s.far.absMag - mag[i]) ? b : a));
        if (!used.has(pick.s)) {
          used.add(pick.s);
          // keep the catalogue's own colour, so the sky from home looks as it did
          pick.s.far.color.setXYZ(0, col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
          pick.s.far.color.needsUpdate = true;
        }
        taken.set(i, pick.s);
        mag[i] = 99;                                    // far below any magnitude limit: never drawn
      }
    }
    attrs.absMag.needsUpdate = true;
    const aliases = new Map();
    for (const star of catalogue.named) {
      const body = taken.get(star.index);
      if (body) { star.claimedBy = body; aliases.set(star, body); }
    }
    this.claimed = taken.size;
    return aliases;
  }

  /** Every body that can be visited, across all systems. */
  get bodies() {
    return this.systems.flatMap((sys) => sys.shown);
  }
}
