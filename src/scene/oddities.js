// Unusual things in the cosmos: nebulae thrown off by dying stars, supernova remnants, jets,
// the bubbles and streams of our own galaxy, and a few strange or record-holding galaxies.
//
// Each object in src/data/oddities.js is built here by a routine of the same name, from its
// measured size, shape and orientation, as a cloud of glowing points (or, for a boundary such
// as the Fermi bubbles, a thin shell). They live in the light-year scene, are built the first
// time they come into view, and several keep time with the clock: the Homunculus and
// Cassiopeia A grow from the dates of their explosions, the rings of SN 1987A light up on the
// day it was seen, and the jets of SS 433 turn their corkscrew every 162 days.
//
// What is measured and what is generated is said per object in the data file. In short: where
// things are, how big, which way they point and how fast they move are from observation; the
// individual knots, filaments and stars are not. Where a real photograph does the object
// justice (the Homunculus, Cassiopeia A) it replaces the drawn model on the way in, and the
// model is only what is seen from too far away to tell, or if the picture cannot be fetched.

import * as THREE from "three";
import { GAL_TO_THREE, dirFromRaDec, mat3, skyBasis } from "../core/astro.js";
import { lookbackDistance } from "../core/cosmology.js";
import { DEG, TAU, clamp, logstep, smoothstep } from "../core/units.js";
import { ODDITIES } from "../data/oddities.js";
import { NEBULA_IMAGES } from "../data/nebula_images.js";
import { GC_LY, mulberry } from "./deepsky.js";
import { GALAXY_POINTS_FRAG, GALAXY_POINTS_VERT, SHELL_FRAG, SHELL_VERT } from "./shaders.js";

const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };

// ----------------------------------------------------------------------------- small maths
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Two unit vectors square to `a` and to each other. */
function frame(a) {
  const e1 = norm(cross(Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a));
  return [e1, cross(a, e1)];
}
/** A direction on the sky at a given position angle (from north through east), as a world vector. */
const onSky = (basis, paDeg) => add(mul(basis.N, Math.cos(paDeg * DEG)), mul(basis.E, Math.sin(paDeg * DEG)));
/** Galactic cartesian (toward the centre, toward l = 90, toward the north pole) -> world. */
const fromGalactic = (v) => Array.from(mat3.apply(GAL_TO_THREE, v));

const fract = (x) => x - Math.floor(x);
const hash3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), fx), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), fx), fy),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), fx), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), fx), fy),
    fz);
}
/** Clumpy noise in 0..1 from a direction or position. */
const clump = (p, f, seed = 0) => 0.6 * vnoise(p[0] * f + seed, p[1] * f + seed * 1.7, p[2] * f - seed) + 0.4 * vnoise(p[0] * f * 2.7 - seed, p[1] * f * 2.7, p[2] * f * 2.7 + seed * 2.3);

/** Random helpers on a seeded generator. */
function dice(seed) {
  const r = mulberry(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r() + 1e-12)) * Math.cos(TAU * r());
  const sphere = () => { const z = r() * 2 - 1, p = r() * TAU, s = Math.sqrt(1 - z * z); return [s * Math.cos(p), z, s * Math.sin(p)]; };
  return { r, gauss, sphere };
}

/** Points gathered one at a time, then handed to the GPU as one cloud. */
class Cloud {
  constructor(opacity = 1) { this.p = []; this.c = []; this.s = []; this.opacity = opacity; }
  add(pos, col, size) { this.p.push(pos[0], pos[1], pos[2]); this.c.push(col[0], col[1], col[2]); this.s.push(size); return this; }
  get count() { return this.s.length; }
}

// ============================================================================= builders
// Each returns { clouds, shells?, tick?(year, jd) -> { scale?, show? }, opacity }. Coordinates are
// light-years from the object's centre, in the world frame.
const BUILD = {
  /** Two hollow lobes on an axis tipped 41 degrees from the line of sight, and a ragged skirt. */
  homunculus(o) {
    const { r, gauss } = dice(1843), sky = skyBasis(o.dir);
    // the north-western lobe points away from us, the south-eastern one toward us
    const axis = norm(add(mul(onSky(sky, 312), Math.sin(41 * DEG)), mul(sky.L, Math.cos(41 * DEG))));
    const [e1, e2] = frame(axis);
    const c = new Cloud(0.075);
    for (const side of [1, -1]) for (let k = 0; k < 6800; k++) {
      const mu = r() * 2 - 1, phi = r() * TAU, st = Math.sqrt(1 - mu * mu), wall = 1 + 0.06 * gauss();
      const along = side * (0.2 + 0.185 * mu * wall), out = 0.15 * st * wall;
      const ring = add(mul(e1, Math.cos(phi)), mul(e2, Math.sin(phi)));
      const p = add(mul(axis, along), mul(ring, out));
      // mottled with dark lanes, brighter toward the caps
      const b = 0.25 + 1.1 * clump(p, 22, side) ** 1.6 + 0.25 * Math.max(0, mu);
      c.add(p, [1.0 * b, 0.64 * b, 0.38 * b], 0.011 + 0.008 * r());
    }
    for (let k = 0; k < 2600; k++) {
      const phi = r() * TAU, streak = 0.35 + 0.65 * Math.cos(phi * 7 + 3 * vnoise(phi * 2, 1, 2)) ** 2;
      const rad = 0.025 + 0.14 * Math.sqrt(r()) * streak;
      const p = add(mul(add(mul(e1, Math.cos(phi)), mul(e2, Math.sin(phi))), rad), mul(axis, 0.012 * gauss()));
      c.add(p, [1.0 * streak, 0.42 * streak, 0.3 * streak], 0.008);
    }
    // it has been growing steadily since the eruption
    return { clouds: [c], nearFade: 0.05, tick: (year) => ({ scale: clamp((year - 1843) / 183.9, 0, 1.3) }) };
  },

  /** Two jets on a cone, each blob flying straight at 0.26c while the nozzle circles: a pair of corkscrews. */
  ss433(o) {
    const sky = skyBasis(o.dir), n = 1100;
    const P = 162.5, T0 = 2443563.23, cone = 20 * DEG, speed = 0.26 / 365.25, span = 3.4 * P;
    // the precession axis lies 79 degrees from the line of sight, pointing east and a little toward us
    const axis = norm(add(mul(onSky(sky, 98), Math.sin(79 * DEG)), mul(sky.L, -Math.cos(79 * DEG))));
    const [e1, e2] = frame(axis);
    const c = new Cloud(0.5);
    for (let side = 0; side < 2; side++) for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      c.add([0, 0, 0], mul(mix3([0.8, 0.9, 1.0], [1.0, 0.42, 0.6], t), 1 - 0.8 * t), 0.0035 + 0.011 * t);
    }
    for (let k = 0; k < 40; k++) c.add([0, 0, 0], [0.9, 0.95, 1.0], 0.004 + 0.001 * k);   // the source itself
    const tick = (year, jd, cloud) => {
      const pos = cloud.geometry.attributes.position;
      for (let k = 0; k < n; k++) {
        const tau = (k / (n - 1)) * span, phi = (TAU * (jd - tau - T0)) / P, d = speed * tau;
        const cc = Math.cos(cone), sc = Math.sin(cone), cp = Math.cos(phi), sp = Math.sin(phi);
        const x = (axis[0] * cc + (e1[0] * cp + e2[0] * sp) * sc) * d, y = (axis[1] * cc + (e1[1] * cp + e2[1] * sp) * sc) * d, z = (axis[2] * cc + (e1[2] * cp + e2[2] * sp) * sc) * d;
        pos.setXYZ(k, x, y, z);
        pos.setXYZ(n + k, -x, -y, -z);
      }
      pos.needsUpdate = true;
      return {};
    };
    return { clouds: [c], nearFade: 0.03, tick };
  },

  /** The supernova bubble round SS 433, with an ear punched out each side by the jets. */
  w50(o) {
    const { r, gauss, sphere } = dice(50), sky = skyBasis(o.dir);
    const axis = norm(onSky(sky, 98));
    const c = new Cloud(0.1);
    for (let k = 0; k < 9000; k++) {
      const u = sphere(), along = u[0] * axis[0] + u[1] * axis[1] + u[2] * axis[2];
      // a sphere 150 light-years in radius, drawn out to 320 along the jets
      const ear = smoothstep(0.72, 0.98, Math.abs(along));
      const rad = (150 + 170 * ear) * (1 + 0.05 * gauss()) * (0.92 + 0.16 * clump(u, 3, 5));
      const b = 0.15 + 1.2 * clump(u, 7, 9) ** 2;
      c.add(mul(u, rad), [1.0 * b, 0.45 * b, 0.4 * b], 5 + 6 * r());
    }
    return { clouds: [c], nearFade: 40 };
  },

  /** Knots of a star's insides flying outward, inside a thin shell where the blast meets space. */
  casA(o) {
    const { r, gauss, sphere } = dice(1671), sky = skyBasis(o.dir), R = 5;
    const c = new Cloud(0.42);
    const ELEMENTS = [[0.5, 1.0, 0.72], [1.0, 0.56, 0.42], [0.92, 0.92, 1.0], [0.6, 0.8, 1.0]];
    for (let k = 0; k < 16000; k++) {
      const u = sphere(), dense = clump(u, 6, 1);
      if (dense < 0.42 + 0.2 * r()) continue;       // the ejecta are in knots and arcs, not everywhere
      const rad = R * (0.6 + 0.2 * r() + 0.03 * gauss());
      const which = clump(u, 2.2, 4), col = ELEMENTS[Math.min(3, Math.floor(which * 4.6))];
      const b = 0.4 + 1.6 * (dense - 0.42);
      c.add(mul(u, rad), mul(col, b), 0.06 + 0.07 * r());
    }
    for (let k = 0; k < 5200; k++) {                // the outer shock: thin, wispy, blue in X-rays
      const u = sphere(), b = 0.2 + 0.9 * clump(u, 9, 7) ** 2;
      c.add(mul(u, R * (1 + 0.012 * gauss())), [0.4 * b, 0.62 * b, 1.0 * b], 0.05 + 0.04 * r());
    }
    const jet = norm(add(onSky(sky, 70), mul(sky.L, 0.25))), [j1, j2] = frame(jet);   // the north-eastern jet of fast knots
    for (let k = 0; k < 420; k++) {
      const d = R * (0.85 + 0.65 * r()), w = 0.06 * d * gauss(), w2 = 0.06 * d * gauss();
      c.add(add(mul(jet, d), add(mul(j1, w), mul(j2, w2))), [1.0, 0.5, 0.4], 0.06);
    }
    c.add([0, 0, 0], [0.8, 0.9, 1.0], 0.1);         // the neutron star left behind
    return { clouds: [c], nearFade: 0.4, tick: (year) => ({ scale: clamp((year - 1670) / 356.9, 0, 1.4) }) };
  },

  /** Three rings shed by the star before it died, the inner one beaded with hot spots, and the debris between. */
  sn1987a(o) {
    const { r, gauss, sphere } = dice(1987), sky = skyBasis(o.dir);
    // the inner ring is tipped 43 degrees, its long axis at position angle 81, its northern side the nearer
    const major = norm(onSky(sky, 81));
    const minor = norm(add(mul(onSky(sky, -9), Math.cos(43 * DEG)), mul(sky.L, -Math.sin(43 * DEG))));
    const pole = norm(cross(major, minor));
    const rings = new Cloud(0.5), debris = new Cloud(0.35);
    const around = (phi, rad, centre) => add(centre, mul(add(mul(major, Math.cos(phi)), mul(minor, Math.sin(phi))), rad));
    for (let k = 0; k < 2600; k++) rings.add(add(around(r() * TAU, 0.66 * (1 + 0.025 * gauss()), [0, 0, 0]), mul(pole, 0.012 * gauss())), [1.0, 0.55, 0.62], 0.014);
    for (let spot = 0; spot < 30; spot++) {          // where the blast wave has struck fingers of the ring
      const phi = ((spot + 0.5 * r()) / 30) * TAU, b = 0.6 + 0.8 * r();
      for (let k = 0; k < 26; k++) rings.add(add(around(phi + 0.02 * gauss(), 0.655 + 0.012 * gauss(), [0, 0, 0]), mul(pole, 0.008 * gauss())), [1.0 * b, 0.86 * b, 0.84 * b], 0.02);
    }
    for (const side of [1, -1]) for (let k = 0; k < 1700; k++) {
      rings.add(add(around(r() * TAU, 1.45 * (1 + 0.02 * gauss()), mul(pole, side * 1.3)), mul(pole, 0.02 * gauss())), [0.8, 0.3, 0.36], 0.018);
    }
    for (let k = 0; k < 900; k++) {                  // the star's remains, stretched along the ring's axis
      const u = sphere(), rad = Math.cbrt(r()) * (0.6 + 0.4 * clump(u, 3, 2));
      debris.add(add(mul(u, rad * 0.8), mul(pole, 0.5 * rad * (u[0] * pole[0] + u[1] * pole[1] + u[2] * pole[2]))), [1.0, 0.6, 0.4], 0.09);
    }
    // nothing glows until the light of the explosion arrives; then the debris spreads at 2,500 km/s
    const tick = (year) => ({ show: year >= 1987.146 ? 1 : 0, scales: [1, clamp((year - 1987.146) * 0.0083, 0.004, 0.6)] });
    return { clouds: [rings, debris], nearFade: 0.12, tick };
  },

  /** The cavity round the Sun: a lumpy shell, with the nearest star-forming clouds on its skin. */
  localBubble() {
    const radius = (g) => 430 * (0.82 + 0.5 * clump(g, 1.3, 3)) * (1 + 0.55 * g[2] * g[2]);   // taller toward the poles of the galaxy
    const geo = new THREE.SphereGeometry(1, 96, 48), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const g = norm([pos.getX(i), pos.getY(i), pos.getZ(i)]), w = fromGalactic(mul(g, radius(g)));
      pos.setXYZ(i, w[0], w[1], w[2]);
    }
    geo.computeVertexNormals();
    const c = new Cloud(0.5), { r, gauss } = dice(14);
    // Ophiuchus, Lupus, Corona Australis, Chamaeleon, Musca, Taurus, the Pipe: (l, b) in degrees
    for (const [l, b] of [[353, 17], [339, 16], [0, -18], [300, -16], [301, -9], [172, -15], [0, 5]]) {
      const g = [Math.cos(b * DEG) * Math.cos(l * DEG), Math.cos(b * DEG) * Math.sin(l * DEG), Math.sin(b * DEG)], at = mul(g, radius(g));
      for (let k = 0; k < 70; k++) c.add(fromGalactic(add(at, [22 * gauss(), 22 * gauss(), 16 * gauss()])), mul([1.0, 0.62, 0.72], 0.4 + 0.6 * r()), 9 + 8 * r());
    }
    return { clouds: [c], shells: [{ geo, color: [0.6, 0.52, 1.0], opacity: 0.9 }], nearFade: 30 };
  },

  /** Two lobes standing on the centre of the galaxy, one above the disc and one below. */
  fermi() {
    const shells = [];
    for (const side of [1, -1]) {
      const geo = new THREE.SphereGeometry(1, 72, 48), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // 25,000 light-years tall and up to 18,000 wide, narrowing toward the base
        const t = (y + 1) / 2, waist = 0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, t * 1.25) * 0.5) ** 0.8;
        const w = fromGalactic([x * 9000 * waist, z * 9000 * waist, side * (y + 1) * 12500]);
        pos.setXYZ(i, w[0], w[1], w[2]);
      }
      geo.computeVertexNormals();
      shells.push({ geo, color: [0.72, 0.4, 1.0], opacity: 1.6, fill: 0.16 });
    }
    return { clouds: [], shells, nearFade: 0 };
  },

  /**
   * Stars pulled off the Sagittarius dwarf galaxy, followed ahead of it (the leading arm) and
   * behind (the trailing arm) in a simple model of the Milky Way's pull: a flat rotation curve
   * of 220 km/s. They start from the dwarf's measured place and velocity (Law & Majewski 2010),
   * those ahead a little slower and those behind a good deal faster, as stripped stars are:
   * which is why the trailing arm swings farther out.
   */
  sgrStream() {
    const { r, gauss } = dice(26), c = new Cloud(0.22);
    const KPC = 3261.56, V = 220, KMS = 1.02271e-3;       // light-years per kpc; km/s; kpc per Myr per km/s
    const walk = (sign, myr, colour, boost) => {
      let p = [16.9, 2.46, -6.38], v = mul([230 * sign, -35 * sign, 195 * sign], boost);   // kpc from the centre, km/s
      const acc = (q) => { const r2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2]; return mul(q, (-V * V) / r2); };
      const dt = 1;
      for (let t = 0; t < myr; t += dt) {
        v = add(v, mul(acc(p), 0.5 * dt * KMS));
        p = add(p, mul(v, dt * KMS));
        v = add(v, mul(acc(p), 0.5 * dt * KMS));
        // stars drift off the orbit as time passes: the stream widens and thins
        const spread = 0.5 + 3.2 * (t / myr), keep = 3.2 * (1 - 0.55 * (t / myr));
        for (let k = 0; k < keep; k++) if (r() < keep - k) c.add(fromGalactic(mul(add(p, [spread * gauss(), spread * gauss(), spread * gauss()]), KPC)), mul(colour, 0.5 + 0.5 * r()), 900 + 900 * r());
      }
    };
    walk(1, 1300, [1.0, 0.88, 0.66], 0.98);
    walk(-1, 1700, [1.0, 0.82, 0.62], 1.18);
    for (let k = 0; k < 500; k++) c.add(fromGalactic(mul(add([16.9, 2.46, -6.38], [1.2 * gauss(), 1.2 * gauss(), 0.9 * gauss()]), KPC)), [1.0, 0.92, 0.75], 1300);   // the dwarf galaxy's core
    return { clouds: [c], nearFade: 6000 };
  },

  /** A ribbon of gas along the great circle the Magellanic Clouds are travelling. */
  magStream(o) {
    const { r, gauss } = dice(180), c = new Cloud(0.09);
    // Magellanic Stream coordinates (Nidever et al. 2008): pole at l = 188.5, b = -7.5, longitude zero at the LMC
    const g = (l, b) => [Math.cos(b * DEG) * Math.cos(l * DEG), Math.cos(b * DEG) * Math.sin(l * DEG), Math.sin(b * DEG)];
    const pole = g(188.5, -7.5), lmc = g(280.47, -32.75);
    const m0 = norm(add(lmc, mul(pole, -(pole[0] * lmc[0] + pole[1] * lmc[1] + pole[2] * lmc[2])))), m90 = cross(pole, m0);
    for (let k = 0; k < 15000; k++) {
      // from 55 degrees ahead of the Clouds (the Leading Arm) to 150 behind
      const L = -150 + 205 * r(), tail = clamp(-L / 150, 0, 1), lead = clamp(L / 55, 0, 1);
      const across = (2.5 + 5 * tail + 5 * lead) * gauss(), braid = 3.5 * Math.sin(L * 0.12 + (k % 2) * Math.PI) * (1 - lead);
      const dir = norm(add(add(mul(m0, Math.cos(L * DEG)), mul(m90, Math.sin(L * DEG))), mul(pole, Math.tan((across + braid) * DEG))));
      // distance: 180,000 light-years at the Clouds; the tail is put farther out (see the data file's note)
      const dist = (180000 + 150000 * tail - 60000 * lead) * (1 + 0.06 * gauss());
      const b = (0.25 + 0.75 * clump(dir, 14, 2)) * (1 - 0.6 * tail) * (1 - 0.55 * lead);
      c.add(fromGalactic(mul(dir, dist)), [1.0 * b, 0.55 * b, 0.72 * b], 3500 + 3500 * r());
    }
    return { clouds: [c], nearFade: 20000 };
  },

  /** A ball of old yellow stars, a gap, and a ring of young blue ones, seen nearly face-on. */
  hoag(o) {
    const { r, gauss, sphere } = dice(1950), sky = skyBasis(o.dir);
    const pole = norm(add(mul(sky.L, -Math.cos(19 * DEG)), mul(onSky(sky, 40), Math.sin(19 * DEG)))), [e1, e2] = frame(pole);
    const c = new Cloud(0.11);
    for (let k = 0; k < 5200; k++) c.add(mul(sphere(), 8500 * Math.abs(gauss()) * 0.55), mul([1.0, 0.86, 0.6], 0.5 + 0.5 * r()), 700 + 500 * r());
    for (let k = 0; k < 11000; k++) {
      const phi = r() * TAU, rad = 37500 + 23000 * (0.5 + 0.28 * gauss());
      if (rad < 36000 || rad > 62000) continue;
      const p = add(mul(add(mul(e1, Math.cos(phi)), mul(e2, Math.sin(phi))), rad), mul(pole, 900 * gauss()));
      const knot = clump([Math.cos(phi) * 3, Math.sin(phi) * 3, rad / 9000], 2.4, 6), b = 0.3 + 1.1 * knot * knot;
      c.add(p, mul(mix3([0.55, 0.72, 1.0], [0.85, 0.9, 1.0], r()), b), 900 + 900 * r());
    }
    return { clouds: [c], nearFade: 4000 };
  },

  /** Two clusters after passing through each other: galaxies and mass ahead, the gas left behind. */
  bullet(o) {
    const { r, gauss } = dice(657), sky = skyBasis(o.dir), MLY = 1e6;
    const west = mul(sky.E, -1), north = sky.N, deep = sky.L;
    const at = (x, y, z) => add(add(mul(west, x * MLY), mul(north, y * MLY)), mul(deep, z * MLY));
    const galaxies = new Cloud(0.55), mass = new Cloud(0.05), gas = new Cloud(0.06);
    // the main cluster to the east, the smaller "bullet" 2.3 million light-years to the west
    for (const [x0, n, spread] of [[-1.15, 620, 0.95], [1.2, 230, 0.45]]) {
      for (let k = 0; k < n; k++) galaxies.add(at(x0 + spread * gauss(), spread * gauss(), spread * gauss()), mul(mix3([1.0, 0.86, 0.62], [0.8, 0.88, 1.0], r() * r()), 0.4 + 0.6 * r()), 0.035 * MLY * (0.6 + r()));
      for (let k = 0; k < n * 2.2; k++) mass.add(at(x0 + spread * 0.8 * gauss(), spread * 0.8 * gauss(), spread * 0.8 * gauss()), [0.28, 0.42, 1.0], 0.3 * MLY);
    }
    // main cluster's gas: stripped and lagging toward the middle
    for (let k = 0; k < 1700; k++) gas.add(at(-0.5 + 0.55 * gauss(), 0.42 * gauss() * (1 + 0.3 * r()), 0.4 * gauss()), [1.0, 0.32, 0.5], 0.22 * MLY);
    // the bullet: a cone of gas with its nose to the west, and the bow shock ahead of it
    for (let k = 0; k < 1100; k++) {
      const s = r() ** 0.7, w = 0.05 + 0.3 * s;
      gas.add(at(0.78 - 0.75 * s, w * gauss() * 0.6, w * gauss() * 0.6), [1.0, 0.42, 0.6], 0.16 * MLY);
    }
    for (let k = 0; k < 500; k++) {
      const a = 1.25 * (r() * 2 - 1), b = r() * TAU, rad = 0.62;
      gas.add(at(0.98 - rad * (1 - Math.cos(a)), rad * Math.sin(a) * Math.cos(b), rad * Math.sin(a) * Math.sin(b)), [1.0, 0.5, 0.66], 0.07 * MLY);
    }
    return { clouds: [mass, gas, galaxies], nearFade: 2e5 };
  },

  /**
   * Four galaxies tangled together (the fifth of the "quintet" is a nearer galaxy that happens to
   * lie in front). Each is set where it is seen, sideways; how far apart they are along the line
   * of sight is not known and is kept small.
   */
  stephan(o) {
    const { r, gauss, sphere } = dice(7318), sky = skyBasis(o.dir), KLY = 1000;
    const at = (east, north, deep) => add(add(mul(sky.E, east * KLY), mul(sky.N, north * KLY)), mul(sky.L, deep * KLY));
    const c = new Cloud(0.13);
    const elliptical = (centre, size, n) => { for (let k = 0; k < n; k++) c.add(add(centre, mul(sphere(), size * KLY * 0.5 * Math.abs(gauss()) ** 1.3)), mul([1.0, 0.84, 0.6], 0.4 + 0.6 * r()), (1.6 + 1.6 * r()) * KLY); };
    const spiral = (centre, size, n, pole, twist) => {
      const [e1, e2] = frame(norm(pole));
      for (let k = 0; k < n; k++) {
        const t = r() ** 0.6, rad = size * KLY * 0.5 * t, arm = Math.floor(r() * 2) * Math.PI;
        const phi = arm + twist * 3.4 * t + 0.45 * gauss() * (1 - 0.5 * t);
        const p = add(centre, add(mul(add(mul(e1, Math.cos(phi)), mul(e2, Math.sin(phi))), rad), mul(norm(pole), 1.2 * KLY * gauss())));
        c.add(p, mul(mix3([1.0, 0.86, 0.62], [0.6, 0.76, 1.0], Math.min(1, t * 1.5)), 0.35 + 0.65 * r()), (1.5 + 1.8 * r()) * KLY);
      }
    };
    elliptical(at(-99, -77, 30), 60, 1500);                                    // NGC 7317
    elliptical(at(-15, 28, 10), 70, 1700);                                     // NGC 7318A
    spiral(at(16, 30, -45), 120, 3200, add(mul(sky.L, -1), mul(sky.E, 0.5)), 1);        // NGC 7318B, the intruder, falling in from our side
    spiral(at(106, 81, 20), 140, 3600, add(mul(sky.L, -1), mul(sky.N, -0.6)), -1);      // NGC 7319
    for (let k = 0; k < 1400; k++) {                                           // the shock front where the intruder ploughs through the group's gas
      const s = r() * 2 - 1;
      c.add(at(52 + 9 * gauss() + 14 * Math.sin(s * 2.2), 40 + 62 * s, -10 + 12 * gauss()), mul([0.55, 0.95, 0.85], 0.4 + 0.6 * r()), 2.2 * KLY);
    }
    for (let k = 0; k < 900; k++) {                                            // a tail of stars drawn out of NGC 7319
      const s = r();
      c.add(at(106 + 150 * s + 10 * gauss(), 81 - 95 * s * s - 30 * s + 9 * gauss(), 20 + 12 * gauss()), mul([0.7, 0.8, 1.0], (1 - s) * (0.3 + 0.5 * r())), 2.4 * KLY);
    }
    return { clouds: [c], nearFade: 9000 };
  },

  /** A compact knot of young stars from the universe's first 300 million years. */
  momz14() {
    const { r, gauss } = dice(1444), c = new Cloud(0.3);
    for (let k = 0; k < 1500; k++) {
      const s = 150 * Math.abs(gauss()) ** 1.3;
      c.add([s * gauss() * 0.9, s * gauss() * 0.55, s * gauss() * 0.7], mul(mix3([0.7, 0.82, 1.0], [1.0, 0.95, 0.9], r() * r()), 0.4 + 0.6 * r()), 14 + 16 * r());
    }
    return { clouds: [c], nearFade: 25 };
  },
};

// ============================================================================= the layer
export class Oddities {
  constructor({ scene, shared, settings, photos }) {
    this.scene = scene;
    this.shared = shared;
    this.settings = settings;
    this.hold = 0;        // 0..1: the camera is close in on one of these, deep in the galaxy (see main.js)
    this.objects = ODDITIES.map((def) => {
      const dir = def.ra !== undefined ? dirFromRaDec(def.ra, def.dec) : null;
      const dist = def.z !== undefined ? lookbackDistance(1 / (1 + def.z)) : def.dist;
      const ly = def.at === "gc" ? Float64Array.from(GC_LY) : def.at === "sun" ? new Float64Array(3) : Float64Array.from(dir, (c) => c * dist);
      // Arrive seeing it as it is seen from home: from the Sun's side. The big structures of the
      // galaxy have no such view; they are met side-on, from where their shape shows best.
      const face = { fermi: [0.42, 0.9, 0.12], sgrStream: [0.07, -0.97, -0.24], magStream: [-0.98, -0.15, -0.13], localBubble: [0.55, 0.8, 0.22] }[def.id];
      const viewDir = face ? new THREE.Vector3(...fromGalactic(norm(face))) : new THREE.Vector3(-dir[0], -dir[1], -dir[2]);
      return {
        id: "odd:" + def.id, name: def.name, type: "oddity", isCosmic: true, def, dir, ly, viewDir,
        radiusLy: def.radius, viewLy: def.view, minLy: def.radius * 0.02, color: def.color, section: def.section,
        info: def.info, rows: def.rows, note: def.note,
        stats: { kind: def.kind, distance: dist ?? Math.hypot(ly[0], ly[1], ly[2]), diameter: def.radius * 2 },
        onScreen: { x: 0, y: 0, inFront: false, px: 0 }, labelAlpha: 0, distLy: 1, built: null,
      };
    });
    // Two of them have been photographed well enough to show as they are: the photograph takes
    // the place of the drawn model on the way in (see photos.js), and grows with the date as it did.
    for (const o of this.objects) {
      const img = photos && NEBULA_IMAGES[o.id];
      if (img) photos.add(o, img);
    }

    // markers for the ones too small to see from where their names are worth showing
    const marked = this.marked = this.objects.filter((o) => o.def.beacon);
    const geo = new THREE.BufferGeometry();
    const color = new Float32Array(marked.length * 3);
    marked.forEach((o, i) => color.set(o.color, i * 3));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(marked.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(marked.length), 1).setUsage(THREE.DynamicDrawUsage));
    this.beacons = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: shared.uPixelRatio, uPointScale: shared.uPointScale, uOpacity: { value: 1 }, uNearFade: { value: 1e-9 }, uSizeScale: { value: 1 } },
      vertexShader: GALAXY_POINTS_VERT, fragmentShader: GALAXY_POINTS_FRAG, ...ADD,
    }));
    this.beacons.frustumCulled = false;
    this.beacons.renderOrder = -2;
    scene.add(this.beacons);
  }

  _build(o) {
    const made = BUILD[o.def.id](o);
    const group = new THREE.Group();
    const parts = [];
    for (const c of made.clouds) {
      if (!c.count) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(c.p), 3).setUsage(made.tick ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(c.c), 3));
      geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(c.s), 1));
      const uniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uNearFade: { value: Math.max(made.nearFade ?? 0, 1e-9) }, uSizeScale: { value: 1 } };
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: GALAXY_POINTS_VERT, fragmentShader: GALAXY_POINTS_FRAG, ...ADD }));
      pts.frustumCulled = false;
      pts.renderOrder = -2;
      group.add(pts);
      parts.push({ obj: pts, uniforms, opacity: c.opacity, cloud: true });
    }
    for (const s of made.shells ?? []) {
      const uniforms = { uColor: { value: new THREE.Vector3(...s.color) }, uOpacity: { value: 0 }, uTail: { value: new THREE.Vector2(2, 3) }, uBands: { value: 0 }, uFill: { value: s.fill ?? 0.012 } };
      const mesh = new THREE.Mesh(s.geo, new THREE.ShaderMaterial({ uniforms, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, side: THREE.DoubleSide, ...ADD }));
      mesh.frustumCulled = false;
      mesh.renderOrder = -2;
      group.add(mesh);
      parts.push({ obj: mesh, uniforms, opacity: s.opacity, cloud: false });
    }
    group.visible = false;
    this.scene.add(group);
    o.built = { group, parts, tick: made.tick };
  }

  /**
   * @param {object} view shared view state
   * @param {Float64Array} camLy the camera from the Sun, light-years
   * @param {number} jd Julian date on the clock
   * @param {number} viewLy how wide a view is being taken: the camera's distance from what it is looking at, light-years
   */
  update(view, camLy, jd, viewLy) {
    const on = this.settings.oddities ? 1 : 0, year = 2000 + (jd - 2451545.0) / 365.25;
    let hold = 0;
    for (const o of this.objects) {
      const rx = o.ly[0] - camLy[0], ry = o.ly[1] - camLy[1], rz = o.ly[2] - camLy[2];
      const d = o.distLy = Math.max(Math.hypot(rx, ry, rz), 1e-9), s = o.onScreen;
      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      s.inFront = _v.z < 0 || d < o.radiusLy;
      s.px = (o.radiusLy / d) * view.pixelScale;
      if (_v.z < 0) { s.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale; s.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale; }
      else { s.x = view.width / 2; s.y = view.height / 2; }

      if (o.photo) o.photo.layer = on;
      // The thing itself, once it is more than a couple of pixels across; and only in a view
      // wide enough to take a fair part of it in. Close in on something inside one of the big
      // ones (a star within a nebula, anything at all within a stream that wraps the galaxy)
      // and its glowing points would only be blobs drifting through the foreground.
      const size = on * smoothstep(0.7, 2.6, s.px) * smoothstep(0.08, 0.3, viewLy / o.radiusLy);
      if (size > 0 && !o.built) this._build(o);
      let shown = 0;
      if (o.built) {
        const b = o.built, state = b.tick ? b.tick(year, jd, b.parts[0].obj) : null;
        const show = size * (state?.show ?? 1), scale = state?.scale ?? 1;
        const drawn = show * (1 - (o.photo?.cover ?? 0));       // what its photograph has not taken over
        b.group.visible = drawn > 0.003 && scale > 1e-4;
        b.group.position.set(rx, ry, rz);
        b.group.scale.setScalar(scale);
        b.parts.forEach((p, i) => {
          const k = state?.scales?.[i] ?? 1;
          p.obj.scale.setScalar(k);
          p.uniforms.uOpacity.value = drawn * p.opacity;
          if (p.cloud) p.uniforms.uSizeScale.value = scale * k;
        });
        shown = show > 0.003 && scale > 1e-4 ? show : 0;
        o.exists = (state?.show ?? 1) > 0 && scale > 1e-4;
      } else o.exists = true;

      // close in on one of the small ones far from home, keep the sky clear of the galaxy's fog
      if (o.radiusLy < 1000) hold = Math.max(hold, size * smoothstep(12, 60, s.px));

      const [from, to] = o.def.beacon ?? [0, 0];
      o.beaconAlpha = o.def.beacon && o.exists !== false ? on * logstep(from * 0.5, from, viewLy) * (1 - logstep(to * 0.5, to, viewLy)) * (1 - smoothstep(2.5, 6, s.px)) : 0;
      const sized = shown * smoothstep(3, 8, s.px) * (1 - smoothstep(view.height * 0.45, view.height, s.px));
      o.labelAlpha = _v.z < 0 ? Math.max(sized, o.beaconAlpha * 0.9) : 0;
    }
    this.hold = hold;

    // the markers: a fixed few pixels across, whatever the distance
    const pos = this.beacons.geometry.attributes.position, size = this.beacons.geometry.attributes.size, col = this.beacons.geometry.attributes.color;
    let any = false;
    this.marked.forEach((o, i) => {
      pos.setXYZ(i, o.ly[0] - camLy[0], o.ly[1] - camLy[1], o.ly[2] - camLy[2]);
      size.setX(i, (3.2 * o.distLy) / view.pixelScale);
      const a = o.beaconAlpha * 0.8;
      col.setXYZ(i, o.color[0] * a, o.color[1] * a, o.color[2] * a);
      any ||= a > 0.003;
    });
    pos.needsUpdate = size.needsUpdate = col.needsUpdate = true;
    this.beacons.visible = any;
  }

  pick(x, y, maxPx = 14) {
    let best = null, bestD = maxPx;
    for (const o of this.objects) {
      const s = o.onScreen;
      if (!s.inFront || o.labelAlpha < 0.05 || s.px > 400) continue;
      const r = Math.max(Math.min(s.px, 60), maxPx), d = Math.hypot(s.x - x, s.y - y);
      if (d < r && d < bestD + r) { bestD = d; best = o; }
    }
    return best;
  }
}

const _v = new THREE.Vector3();
