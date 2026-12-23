// Black holes.
//
// Each hole in the catalogue (data/blackholes.js) gets
//   * a place in the world and a spin axis, from its sky position and measured orientation;
//   * its surroundings, drawn into the deep-sky scene: a statistical field of stars, any
//     companion star or S-stars on their real orbits, and jets;
//   * when the camera is close enough for its gravity to matter, a full-screen pass
//     (LENS_FRAG in shaders.js) that ray-traces the sky and the accretion flow through the
//     Schwarzschild geometry. Everything drawn into the deep-sky scene is bent by it.
//
// The integrator in the shader was prototyped in JavaScript and checked against exact
// results before being ported: the shadow edge for a hovering observer matches
// sin(psi) = (sqrt(27)/2) sqrt(1 - rs/r) rs/r to 0.03 degrees from r = 1.2 rs outward, and
// deflection angles match the exact integral to better than 0.6 milliradians (about half a
// pixel) for every impact parameter beyond 3 rs. The thermal colours come from
// core/blackbody.js, checked against the Planckian locus.
//
// Precision: a stellar-mass hole is tens of kilometres across and thousands of light-years
// away, where a double resolves only kilometres. So the camera's position relative to a hole
// is never taken from absolute coordinates: it is rebuilt from the navigator's pivot offset
// and arm (see _relative), which is exact when the hole is what you are orbiting.

import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { EQ_TO_THREE, GALACTIC_CENTER_DIR, GALACTIC_NORTH, dirFromGalactic, dirFromRaDec, mat3, solveKepler, v3 } from "../core/astro.js";
import { blackbodyRgb, blackbodyTable } from "../core/blackbody.js";
import { AU, DEG, J2000, LY, LY_PER_PC, R_SUN, TAU, clamp, formatDistance, formatDuration, logstep, smoothstep } from "../core/units.js";
import { BLACK_HOLES, S2_INFO, S_STARS, SOLAR_RS_KM } from "../data/blackholes.js";
import { R0_KLY } from "../data/cosmos.js";
import { GC_LY } from "./deepsky.js";
import * as GL from "./shaders.js";
import { bvToRgb } from "./stars.js";

const C_KM_S = 299792.458;
const ACT_RS = 1.5e6;        // the lensing pass runs inside this many Schwarzschild radii (Einstein ring of about a pixel)
const ENV_RS = 3e4;          // inside this, rays bent right round the hole need the cube map of the sky
const ENV_SIZE = 1024;
const R0_PC = (R0_KLY * 1000) / LY_PER_PC;
const ISCO_PERIOD = TAU * Math.sqrt(54); // orbital period at r = 3 rs, in units of rs / c

const QUALITY = {
  low: { k: [0.24, 0.6], steps: 130, samples: 1 },
  medium: { k: [0.19, 0.55], steps: 180, samples: 2 },
  high: { k: [0.15, 0.5], steps: 240, samples: 4 },
  ultra: { k: [0.12, 0.45], steps: 300, samples: 4 },
};

const NF1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const NF2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const formatMass = (m) => (m >= 1e9 ? `${NF2.format(m / 1e9)} billion Suns` : m >= 1e6 ? `${NF2.format(m / 1e6)} million Suns` : `${NF1.format(m)} Suns`);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashString = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** North, east and line-of-sight unit vectors (world frame) at a direction on the sky. */
function skyBasis(dir) {
  const pole = mat3.apply(EQ_TO_THREE, [0, 0, 1]);
  const E = v3.normalize(v3.cross(pole, dir));
  const N = v3.cross(dir, E);
  return { N, E, L: Float64Array.from(dir) };
}

/**
 * Orbit-plane axes from visual-binary elements (degrees): P toward periapsis, Q a quarter turn
 * ahead, n the angular momentum. Convention: the node's position angle runs north through
 * east, and the line-of-sight component is positive away from the observer.
 */
function orbitBasis(sky, iDeg, nodeDeg, argpDeg) {
  const i = iDeg * DEG, O = nodeDeg * DEG, w = argpDeg * DEG;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
  const A = cw * cO - sw * sO * ci, B = cw * sO + sw * cO * ci, C = sw * si;
  const F = -sw * cO - cw * sO * ci, G = -sw * sO + cw * cO * ci, H = cw * si;
  const P = new Float64Array(3), Q = new Float64Array(3);
  for (let k = 0; k < 3; k++) {
    P[k] = A * sky.N[k] + B * sky.E[k] + C * sky.L[k];
    Q[k] = F * sky.N[k] + G * sky.E[k] + H * sky.L[k];
  }
  return { P, Q, n: v3.normalize(v3.cross(P, Q)) };
}

/** Axis given as an inclination to the direction toward the observer and a sky position angle. */
function axisFromSky(sky, inclDeg, paDeg) {
  const i = inclDeg * DEG, p = paDeg * DEG, out = new Float64Array(3);
  for (let k = 0; k < 3; k++) out[k] = -Math.cos(i) * sky.L[k] + Math.sin(i) * (Math.cos(p) * sky.N[k] + Math.sin(p) * sky.E[k]);
  return v3.normalize(out);
}

/** Position on a Kepler orbit (km, relative to the focus) at a Julian date. */
function orbitPosition(o, jd, out) {
  const E = solveKepler(TAU * ((jd - o.epoch) / o.periodDays), o.e);
  const X = Math.cos(E) - o.e, Y = Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  for (let k = 0; k < 3; k++) out[k] = o.aKm * (o.P[k] * X + o.Q[k] * Y);
  return out;
}

/**
 * Stars around a hole, as a statistical model. Returns positions (light-years from the hole),
 * colours and absolute magnitudes.
 *   nucleus: the cusp of old giants (and a few young blue stars) packed round a galactic centre.
 *   disc:    an ordinary Milky Way sky. Built backwards from what a sky looks like: apparent
 *            magnitudes follow the observed star counts, then each star is put at the distance
 *            its absolute magnitude implies.
 */
function buildField(f, seed, magLimit) {
  const rnd = mulberry(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
  const n = f.n, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n);
  const unit = (out) => {
    const z = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - z * z);
    out[0] = s * Math.cos(a); out[1] = z; out[2] = s * Math.sin(a);
    return out;
  };
  const d = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let M, bv, r;
    if (f.kind === "nucleus") {
      // number within r grows as r^1.2: density falls as r^-1.8
      const p = 1.2, a = Math.pow(f.rMin, p), b = Math.pow(f.radius, p);
      r = Math.pow(a + rnd() * (b - a), 1 / p);
      unit(d);
      const u = rnd();
      if (u < f.young) { M = -1.0 - 3.6 * Math.pow(rnd(), 1.6); bv = -0.26 + 0.22 * rnd(); }
      else if (u < f.young + 0.06) { M = -2.2 + gauss() * 1.0; bv = 1.5 + 0.2 * gauss(); }       // bright giants
      else if (u < f.young + 0.7) { M = 0.8 + gauss() * 1.0; bv = 1.05 + 0.2 * gauss(); }         // red clump and giant branch
      else { M = 3.2 + gauss() * 1.1; bv = 0.75 + 0.2 * gauss(); }                               // subgiants, turn-off stars
      // seen from the hole nothing is brighter than a bright planet: lensing magnifies sprites,
      // and a few dazzling neighbours would smear into blobs
      const m0 = M + 5 * Math.log10(r / 32.6156), floor = magLimit - f.expo - 5.5;
      if (m0 < floor) M += floor - m0;
    } else {
      const mMax = magLimit + 0.7, mMin = 0.4;
      const u = Math.pow(10, 0.45 * (mMin - mMax)) + rnd() * (1 - Math.pow(10, 0.45 * (mMin - mMax)));
      const m = mMax + Math.log10(u) / 0.45;
      const t = rnd();
      if (t < 0.34) { M = 1.6 + gauss() * 1.0; bv = 0.25 + 0.2 * gauss(); }        // A and F dwarfs
      else if (t < 0.64) { M = 0.6 + gauss() * 0.8; bv = 1.1 + 0.18 * gauss(); }   // K giants
      else if (t < 0.84) { M = -1.4 + gauss() * 1.2; bv = -0.12 + 0.08 * gauss(); } // B stars
      else if (t < 0.95) { M = 4.9 + gauss() * 0.8; bv = 0.7 + 0.15 * gauss(); }   // Sun-like dwarfs
      else { M = -4.8 + gauss() * 1.1; bv = rnd() < 0.5 ? 0.0 + 0.2 * gauss() : 1.5 + 0.25 * gauss(); } // supergiants
      r = Math.min(32.6156 * Math.pow(10, (m - M) / 5), 6500);
      // distant stars crowd toward the galactic plane; the nearest are all around
      for (let tries = 0; tries < 30; tries++) {
        unit(d);
        const sb = Math.abs(d[0] * GALACTIC_NORTH[0] + d[1] * GALACTIC_NORTH[1] + d[2] * GALACTIC_NORTH[2]);
        if (rnd() < Math.exp(-sb * Math.min(r / 350, 5))) break;
      }
    }
    pos[i * 3] = d[0] * r; pos[i * 3 + 1] = d[1] * r; pos[i * 3 + 2] = d[2] * r;
    mag[i] = M;
    col.set(bvToRgb(bv), i * 3);
  }
  return { pos, col, mag };
}

/** A jet as a tube along +y: parabolic near the hole, conical beyond, as M87's is measured to be. */
function jetGeometry(rsLy, lengthLy) {
  const NS = 56, RS = 18, z0 = 80 * rsLy;
  const width = (z) => {
    const zr = z / rsLy, brk = 2.5e5;
    return rsLy * (zr < brk ? 0.7 + 1.05 * Math.pow(zr, 0.62) : (0.7 + 1.05 * Math.pow(brk, 0.62)) * (zr / brk));
  };
  const nv = (NS + 1) * (RS + 1);
  const pos = new Float32Array(nv * 3), radial = new Float32Array(nv * 3), radius = new Float32Array(nv), along = new Float32Array(nv);
  const index = [];
  for (let i = 0; i <= NS; i++) {
    const t = i / NS, z = z0 * Math.pow(lengthLy / z0, t), w = width(z);
    for (let j = 0; j <= RS; j++) {
      const a = (j / RS) * TAU, k = i * (RS + 1) + j;
      pos[k * 3 + 1] = z;
      radial[k * 3] = Math.cos(a); radial[k * 3 + 2] = Math.sin(a);
      radius[k] = w; along[k] = t;
      if (i < NS && j < RS) index.push(k, k + RS + 1, k + 1, k + 1, k + RS + 1, k + RS + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("radial", new THREE.BufferAttribute(radial, 3));
  geo.setAttribute("radius", new THREE.BufferAttribute(radius, 1));
  geo.setAttribute("along", new THREE.BufferAttribute(along, 1));
  geo.setIndex(index);
  return geo;
}

const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };
const _v = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _camRot = new THREE.Matrix3();
const _tmp = new Float64Array(3);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class BlackHoles {
  /**
   * @param {THREE.Scene} scene    the deep-sky scene: everything here is bent by the lensing pass
   * @param {THREE.Scene} overlay  drawn after the pass: annotations (orbit lines) that are not
   *                               objects in the sky and must not be bent
   * @param {boolean} hdr          false on GPUs that cannot render to float targets
   */
  constructor({ scene, overlay, shared, settings, clock, hdr = true }) {
    this.hdr = hdr;          // whether the GPU can render to floating-point targets
    this.scene = scene;
    this.overlay = overlay;
    this.shared = shared;
    this.settings = settings;
    this.clock = clock;
    // Resolution of the environment cube the sky is baked into for lensing. Smaller on memory-tight
    // devices: a 512³ cube is a quarter the memory of the 1024³ default (see loadSettings).
    this.envSize = settings.envSize || ENV_SIZE;
    this.active = null;       // the hole whose gravity is being ray-traced this frame
    this.envFilled = false;
    this.envFace = 0;
    this.time = 0;
    this.frameMs = 16;     // smoothed frame time while the lensing pass runs
    this.thrift = 0;       // 0 = the quality preset as given; 1, 2 = cut back to hold the frame rate
    this.thriftHold = 0;

    this.holes = BLACK_HOLES.map((def) => this._buildHole(def));
    this.byId = Object.fromEntries(this.holes.map((h) => [h.id, h]));
    this._buildPass();
    this._buildStarBall();
    this.targets = this._buildTargets();
  }

  // --------------------------------------------------------------------------- catalogue
  _buildHole(def) {
    const dir = def.at.gc ? Float64Array.from(GALACTIC_CENTER_DIR) : def.at.ra !== undefined ? dirFromRaDec(def.at.ra, def.at.dec) : dirFromGalactic(def.at.l, def.at.b);
    const distLy = def.at.gc ? R0_KLY * 1000 : def.at.ly;
    const ly = def.at.gc ? Float64Array.from(GC_LY) : Float64Array.from(dir, (c) => c * distLy);
    const sky = skyBasis(dir);
    const rsKm = def.massSun * SOLAR_RS_KM;
    const h = {
      def, id: "bh:" + def.id, name: def.name, type: "blackhole", isCosmic: true,
      ly, km: Float64Array.from(ly, (c) => c * LY), distLy, sky, rsKm, rsLy: rsKm / LY, massSun: def.massSun,
      rel: new Float64Array(3), dKm: Infinity, dRs: Infinity, dLy: Infinity,
      onScreen: { x: 0, y: 0, inFront: false }, shadowPx: 0, labelAlpha: 0,
      attendants: [], phase: 0, info: def.info, typeLabel: def.cls,
      iscoPeriodS: (ISCO_PERIOD * rsKm) / C_KM_S,
    };

    // companion star and S-stars
    if (def.companion) {
      const c = def.companion, ob = orbitBasis(sky, c.i, c.node, c.argp);
      h.attendants.push(this._attendant(h, {
        id: c.id, name: c.name, cls: c.cls, info: c.info, P: ob.P, Q: ob.Q, n: ob.n, aKm: c.aAU * AU, e: c.e, periodDays: c.periodDays, epoch: c.epoch,
        radiusKm: c.radiusSun * R_SUN, temp: c.temp, absMag: c.absMag, bv: c.bv, labelled: true, listed: true,
        stats: [["Orbital period", `${NF2.format(c.periodDays)} days`], ["Separation", `${NF2.format(c.aAU)} AU`], ["Radius", `${NF1.format(c.radiusSun)} × Sun`], ["Temperature", `${c.temp.toLocaleString()} K`]],
      }));
      h.orbitNormal = ob.n;
    }
    if (def.sStars) {
      const labelled = new Set(["S1", "S2", "S4", "S8", "S9", "S12", "S13", "S14", "S38", "S55", "S175"]);
      for (const [name, a, e, i, node, argp, tp, period, kmag] of S_STARS) {
        const ob = orbitBasis(sky, i, node, argp), aAU = a * R0_PC;
        h.attendants.push(this._attendant(h, {
          id: name.toLowerCase(), name, cls: "Star orbiting Sagittarius A*", P: ob.P, Q: ob.Q, n: ob.n, aKm: aAU * AU, e, periodDays: period * 365.25, epoch: J2000 + (tp - 2000) * 365.25,
          // sizes and temperatures are typical values for B-type stars of this brightness, not measurements
          radiusKm: (4 + 3 * clamp((16 - kmag) / 2.5, 0, 1.3)) * R_SUN, temp: clamp(24000 - 2500 * (kmag - 14), 12000, 26000),
          absMag: -4.0 + (kmag - 13.95), bv: -0.22, labelled: labelled.has(name), listed: name === "S2", sStar: true,
          info: name === "S2" ? S2_INFO : { description: `${name} is one of the S-stars: young, hot stars on tight orbits around Sagittarius A*. Tracking them over decades is how the black hole was weighed.`, facts: [], wiki: "https://en.wikipedia.org/wiki/Sagittarius_A*_cluster" },
          stats: [["Orbital period", `${NF1.format(period)} years`], ["Semi-major axis", `${Math.round(aAU).toLocaleString()} AU`], ["Eccentricity", NF2.format(e)], ["Closest approach", `${Math.round(aAU * (1 - e)).toLocaleString()} AU`]],
          credit: "Orbit: Gillessen et al. 2017; GRAVITY Collaboration.",
        }));
      }
    }

    // spin axis and the frame the shader works in (+y along the axis)
    const n = h.orbitNormal ?? axisFromSky(sky, def.axis.incl, def.axis.pa);
    const ex = v3.normalize(v3.cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
    const ez = v3.cross(ex, n);
    h.axis = new THREE.Vector3(n[0], n[1], n[2]);
    h.worldToHole = new THREE.Matrix3().set(ex[0], ex[1], ex[2], n[0], n[1], n[2], ez[0], ez[1], ez[2]);
    h.holeToWorld = h.worldToHole.clone().transpose();
    // a flattering place to arrive: on our side of the hole, a little above the disc
    const toSun = [-dir[0], -dir[1], -dir[2]], along = v3.dot(toSun, n);
    let e1 = [toSun[0] - along * n[0], toSun[1] - along * n[1], toSun[2] - along * n[2]];
    if (v3.len(e1) < 0.05) e1 = [ex[0], ex[1], ex[2]];
    v3.normalize(e1);
    const el = (def.viewEl ?? 12) * DEG;
    h.viewDir = new THREE.Vector3(e1[0], e1[1], e1[2]).multiplyScalar(Math.cos(el)).addScaledVector(h.axis, Math.sin(el)).normalize();

    h.statRows = [
      ["Mass", formatMass(def.massSun)],
      ["Event horizon radius", formatDistance(rsKm)],
      ["Shadow diameter", formatDistance(rsKm * Math.sqrt(27))],
      ["Distance", formatDistance(distLy * LY)],
    ];
    if (def.disk || def.flow) h.statRows.push(["Innermost stable orbit", `${formatDistance(3 * rsKm)} out, once every ${formatDuration(h.iscoPeriodS)}`, true]);
    h.credit = "Light paths, Doppler and gravitational shifts are ray-traced through the Schwarzschild metric (spin is not modelled).";

    this._buildSurroundings(h);
    return h;
  }

  _attendant(h, a) {
    const col = bvToRgb(a.bv);
    return { ...a, id: "bhstar:" + a.id, hole: h, type: "bhstar", isCosmic: true, typeLabel: a.cls, statRows: a.stats, color: col, rel: new Float64Array(3), dKm: Infinity, onScreen: { x: 0, y: 0, inFront: false }, px: 0, labelAlpha: 0, fade: 0 };
  }

  /** Scene objects that belong to one hole. Star fields are built on first approach. */
  _buildSurroundings(h) {
    const def = h.def, shared = this.shared;
    h.group = new THREE.Group();   // origin at the hole, units of light-years
    h.group.visible = false;
    this.scene.add(h.group);
    h.fieldUniforms = { uCamOffset: { value: new THREE.Vector3() }, uPixelRatio: shared.uPixelRatio, uMagLimit: { value: 8 }, uBrightness: { value: 1 }, uOpacity: { value: 1 }, uSizeScale: { value: 0.85 } };
    h.attUniforms = { uCamOffset: h.fieldUniforms.uCamOffset, uPixelRatio: shared.uPixelRatio, uMagLimit: { value: 8 }, uBrightness: { value: 1 }, uOpacity: { value: 1 }, uSizeScale: { value: 1 } };

    // attendants and the unresolved glow, as stars
    const n = h.attendants.length + (def.glow ? 1 : 0);
    if (n) {
      const geo = new THREE.BufferGeometry();
      const col = new Float32Array(n * 3);
      h.attendants.forEach((a, i) => col.set(a.color, i * 3));
      if (def.glow) col.set(bvToRgb(def.glow.bv), (n - 1) * 3);
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setAttribute("absMag", new THREE.BufferAttribute(new Float32Array(n).fill(99), 1).setUsage(THREE.DynamicDrawUsage));
      h.attPoints = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: h.attUniforms, vertexShader: GL.STAR_VERT, fragmentShader: GL.STAR_FRAG, ...ADD }));
      h.attPoints.frustumCulled = false;
      h.attPoints.renderOrder = -5;
      this.scene.add(h.attPoints); // positions are relative to the hole; the shader subtracts the camera
    }

    // S-star orbits
    if (def.sStars) {
      const SEG = 160, verts = [], cols = [];
      for (const a of h.attendants) {
        const b = Math.sqrt(1 - a.e * a.e), k = a.name === "S2" ? 1 : 0.3;
        const pt = (E) => { const X = Math.cos(E) - a.e, Y = b * Math.sin(E); return [0, 1, 2].map((c) => (a.aKm * (a.P[c] * X + a.Q[c] * Y)) / LY); };
        for (let s = 0; s < SEG; s++) {
          verts.push(...pt((s / SEG) * TAU), ...pt(((s + 1) / SEG) * TAU));
          for (let q = 0; q < 2; q++) cols.push(0.5 * k, 0.7 * k, 1.0 * k);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(cols), 3));
      h.orbits = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, opacity: 0, ...ADD }));
      h.orbits.frustumCulled = false;
      h.orbits.visible = false;
      this.overlay.add(h.orbits);
    }

    // jets, one along each direction of the axis
    if (def.jet) {
      const geo = jetGeometry(h.rsLy, def.jet.ly);
      h.jets = [1, -1].map((sgn) => {
        const flow = h.axis.clone().multiplyScalar(sgn);
        const uniforms = {
          uPixelRatio: shared.uPixelRatio, uPointScale: shared.uPointScale, uMinPx: { value: 0.9 }, uColor: { value: new THREE.Vector3(0.62, 0.78, 1.0) },
          uFlowDir: { value: flow }, uBeta: { value: def.jet.beta }, uIntensity: { value: 0 }, uTime: { value: 0 },
        };
        const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: GL.JET_VERT, fragmentShader: GL.JET_FRAG, side: THREE.DoubleSide, ...ADD }));
        mesh.quaternion.setFromUnitVectors(Y_AXIS, flow);
        mesh.frustumCulled = false;
        mesh.renderOrder = -1.5;
        h.group.add(mesh);
        return mesh;
      });
    }
  }

  /**
   * The host galaxy of a distant hole, as a cloud of soft particles like the Local Group
   * galaxies: an elliptical swarm, there to be seen from outside (it fades as you go in).
   */
  _buildHost(h) {
    const host = h.def.host, rnd = mulberry(hashString(h.id + "host"));
    const gs = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
    const n = Math.round(host.n * (this.settings.cosmosScale ?? 1)), R = host.radius;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // most of the light in broad, faint puffs (a smooth glow), the rest in small bright ones (its grain)
      const broad = rnd() < 0.6;
      const s = R * 0.42 * Math.pow(rnd(), 0.75), f = (broad ? 0.013 : 0.05) * (0.5 + 0.5 * rnd()) * (host.gain ?? 1);
      pos[i * 3] = gs() * s; pos[i * 3 + 1] = gs() * s * 0.78; pos[i * 3 + 2] = gs() * s;
      col[i * 3] = host.color[0] * f; col[i * 3 + 1] = host.color[1] * f; col[i * 3 + 2] = host.color[2] * f;
      size[i] = R * (broad ? 0.09 + 0.07 * rnd() : 0.012 + 0.012 * rnd());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    h.hostUniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uNearFade: { value: R * 0.12 }, uSizeScale: { value: 1 } };
    h.host = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: h.hostUniforms, vertexShader: GL.GALAXY_POINTS_VERT, fragmentShader: GL.GALAXY_POINTS_FRAG, ...ADD }));
    h.host.frustumCulled = false;
    h.host.renderOrder = -2;
    h.host.visible = false;
    h.group.add(h.host);
  }

  _ensureField(h) {
    if (h.field || !h.def.field) return;
    const f = h.def.field, data = buildField(f, hashString(h.id), this.settings.magLimit);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(data.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(data.col, 3));
    geo.setAttribute("absMag", new THREE.BufferAttribute(data.mag, 1));
    h.field = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: h.fieldUniforms, vertexShader: GL.STAR_VERT, fragmentShader: GL.STAR_FRAG, ...ADD }));
    h.field.frustumCulled = false;
    h.field.renderOrder = -6;
    this.scene.add(h.field);
  }

  _buildTargets() {
    const out = [];
    for (const h of this.holes) {
      out.push({
        id: h.id, name: h.name, kind: "blackhole", ref: h,
        navRadius: h.rsKm, minAlt: 0.1 * h.rsKm, defaultDist: 20 * h.rsKm, poleRange: [400, 4000], lookMax: 2.9,
        posKm: (o) => (o.set(h.km), o),
        getPole: (o) => o.copy(h.axis),
      });
      for (const a of h.attendants) {
        out.push({
          id: a.id, name: a.name, kind: "bhstar", ref: a,
          navRadius: a.radiusKm, minAlt: 0.4 * a.radiusKm, defaultDist: 4.4 * a.radiusKm,
          // computed for the current instant on demand: at a year a second these stars cross
          // thousands of their own diameters between frames
          posKm: (o) => { orbitPosition(a, this.clock.jd, _tmp); o[0] = h.km[0] + _tmp[0]; o[1] = h.km[1] + _tmp[1]; o[2] = h.km[2] + _tmp[2]; return o; },
        });
      }
    }
    return out;
  }

  // --------------------------------------------------------------------------- lensing pass
  _buildPass() {
    const table = blackbodyTable(256), half = new Uint16Array(table.length);
    for (let i = 0; i < table.length; i++) half[i] = THREE.DataUtils.toHalfFloat(table[i]);
    const bb = new THREE.DataTexture(half, 256, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    bb.minFilter = bb.magFilter = THREE.LinearFilter;
    bb.wrapS = bb.wrapT = THREE.ClampToEdgeWrapping;
    bb.needsUpdate = true;

    this.cubeRT = new THREE.WebGLCubeRenderTarget(this.envSize, { type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cubeCam = new THREE.CubeCamera(1e-10, 1e13, this.cubeRT);

    this.uniforms = {
      tDiffuse: { value: null }, tEnv: { value: this.cubeRT.texture }, tBlackbody: { value: bb }, uEnvOn: { value: 0 },
      uCam: { value: new THREE.Vector3(0, 0, 20) }, uFObs: { value: 1 }, uCamToHole: { value: new THREE.Matrix3() }, uHoleToWorld: { value: new THREE.Matrix3() },
      uTanFov: { value: new THREE.Vector2(1, 1) }, uResolution: { value: new THREE.Vector2(1, 1) }, uPixelScale: { value: 800 },
      uMaxSteps: { value: 240 }, uStepK: { value: new THREE.Vector2(0.15, 0.5) }, uRStop: { value: 30 },
      uDisk: { value: new THREE.Vector4(3, 30, 6000, 0) }, uFlow: { value: new THREE.Vector4(14, 0.36, 4200, 0) },
      uJet: { value: new THREE.Vector4(0, 0.9, 60, 140) }, uPhase: { value: 0 }, uSkyBoost: { value: 1 },
      uGlow: { value: new THREE.Vector4(0, 0, 1, 0) }, uGlowColor: { value: new THREE.Vector4(1, 1, 1, 0) },
      uSamples: { value: 1 }, uAaR: { value: 6 }, uDebug: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GL.LENS_VERT, fragmentShader: GL.LENS_FRAG, depthTest: false, depthWrite: false });
    this.pass = new ShaderPass(material, "tDiffuse");
    this.pass.enabled = false;
  }

  /**
   * Compile the lensing shader ahead of time. It is a long program (a ray tracer with loops) and
   * takes a couple of seconds to build the first time; done here, in the background where the
   * browser supports it, instead of as a frozen frame on the way in to a black hole.
   * `renderTarget` must be the kind of target the pass will draw into (three.js keys programs on it).
   */
  precompile(renderer, renderTarget) {
    const keep = renderer.getRenderTarget();
    renderer.setRenderTarget(renderTarget);
    const done = renderer.compileAsync(this.pass.fsQuad._mesh, this.cubeCam.children[0]);
    renderer.setRenderTarget(keep);
    return done;
  }

  /** One sphere and glare, lent to whichever star is close enough to show a disc. */
  _buildStarBall() {
    this.ballUniforms = { uColor: { value: new THREE.Vector3(1, 1, 1) }, uIntensity: { value: 4 }, uTime: { value: 0 } };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({ uniforms: this.ballUniforms, vertexShader: GL.STARBALL_VERT, fragmentShader: GL.STARBALL_FRAG, depthTest: false, depthWrite: false }));
    this.ball.frustumCulled = false;
    this.ball.renderOrder = 3;
    this.ball.visible = false;
    this.glareUniforms = { uCenter: { value: new THREE.Vector3() }, uSize: { value: 1 }, uIntensity: { value: 0 }, uColor: { value: new THREE.Vector3(1, 1, 1) } };
    this.glare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.glareUniforms, vertexShader: GL.BILLBOARD_VERT, fragmentShader: GL.GLARE_FRAG, ...ADD }));
    this.glare.frustumCulled = false;
    this.glare.renderOrder = 4;
    this.glare.visible = false;
    this.scene.add(this.ball, this.glare);
  }

  // --------------------------------------------------------------------------- per frame
  /** Camera position relative to a hole, km, without going through absolute coordinates. */
  _relative(h, nav, out) {
    for (let k = 0; k < 3; k++) out[k] = nav.pivot[k] - h.km[k];
    out[0] += nav.dir.x * nav.dist; out[1] += nav.dir.y * nav.dist; out[2] += nav.dir.z * nav.dist;
    return out;
  }

  /**
   * @param {object} view  shared view state (camera orientation, viewport)
   * @param {object} nav   the navigator
   * @param {number} jd    Julian date
   * @param {number} dt    wall-clock seconds since the last frame
   * @param {number} simDays  simulated days elapsed this frame (signed; 0 when paused)
   */
  update(view, nav, jd, dt, simDays) {
    const s = this.settings, on = s.blackHoles !== false;
    this.time += dt;
    this._govern(dt);
    this.ballUniforms.uTime.value = this.time;
    const ps = view.pixelScale;
    let active = null, ballFor = null, ballPx = 1.0, fog = 0, skyHold = 0, overlayOn = false;

    for (const h of this.holes) {
      const rel = this._relative(h, nav, h.rel);
      h.dKm = Math.hypot(rel[0], rel[1], rel[2]);
      h.dRs = h.dKm / h.rsKm;
      h.dLy = h.dKm / LY;
      const relLy = h.fieldUniforms.uCamOffset.value.set(rel[0] / LY, rel[1] / LY, rel[2] / LY);
      // where it is on screen, and how big its shadow looks to a hovering observer
      _v.set(-rel[0], -rel[1], -rel[2]).applyQuaternion(view.camQuatInv);
      const sc = h.onScreen;
      sc.inFront = _v.z < 0;
      if (sc.inFront) { sc.x = view.width / 2 + (_v.x / -_v.z) * ps; sc.y = view.height / 2 - (_v.y / -_v.z) * ps; }
      const sinPsi = h.dRs > 1 ? (2.598076 * Math.sqrt(1 - 1 / h.dRs)) / h.dRs : 1;
      h.shadowPx = sinPsi < 0.999 && h.dRs > 1.5 ? Math.tan(Math.asin(sinPsi)) * ps : 1e4;

      if (!on) { h.group.visible = false; if (h.orbits) h.orbits.visible = false; if (h.attPoints) h.attPoints.visible = false; if (h.field) h.field.visible = false; h.labelAlpha = 0; for (const a of h.attendants) a.labelAlpha = 0; continue; }
      if (h.dRs < ACT_RS && (!active || h.dRs < active.dRs)) active = h;

      // disc rotation: true to the simulation clock where that is watchable, otherwise held
      // to a speed you can see (the fastest discs turn a thousand times a second)
      if (simDays !== 0) {
        const orbits = (simDays * 86400) / h.iscoPeriodS;
        h.phase = (h.phase + Math.sign(orbits) * clamp(Math.abs(orbits), 0.03 * dt, 0.4 * dt) + 7200) % 7200;
      }

      // ---- surroundings
      const f = h.def.field;
      const fieldA = f ? (f.kind === "nucleus" ? 1 - logstep(f.radius * 5, f.radius * 25, h.dLy) : 1 - logstep(60, 300, h.dLy)) : 0;
      if (f?.kind === "nucleus") fog = Math.max(fog, 1 - logstep(f.radius * 1.5, f.radius * 12, h.dLy));
      else if (f) { fog = Math.max(fog, fieldA); skyHold = Math.max(skyHold, fieldA); }
      if (fieldA > 0.002) this._ensureField(h);
      if (h.field) {
        h.field.visible = fieldA > 0.002;
        h.fieldUniforms.uOpacity.value = fieldA;
        h.fieldUniforms.uMagLimit.value = s.magLimit - (f.expo ?? 0);
      }

      // attendants: move them along their orbits, then decide how each is drawn
      const attRange = h.def.sStars ? 40 : 400;
      const attOn = h.attendants.length > 0 && h.dLy < attRange;
      let brightest = 99;
      if (attOn) {
        const pa = h.attPoints.geometry.attributes.position, ma = h.attPoints.geometry.attributes.absMag;
        const fadeFar = 1 - logstep(attRange * 0.4, attRange, h.dLy);
        h.attendants.forEach((a, i) => {
          orbitPosition(a, jd, a.rel);
          const dx = a.rel[0] - rel[0], dy = a.rel[1] - rel[1], dz = a.rel[2] - rel[2];
          a.dKm = Math.hypot(dx, dy, dz);
          pa.array[i * 3] = a.rel[0] / LY; pa.array[i * 3 + 1] = a.rel[1] / LY; pa.array[i * 3 + 2] = a.rel[2] / LY;
          _v.set(dx, dy, dz).applyQuaternion(view.camQuatInv);
          a.onScreen.inFront = _v.z < 0;
          if (a.onScreen.inFront) { a.onScreen.x = view.width / 2 + (_v.x / -_v.z) * ps; a.onScreen.y = view.height / 2 - (_v.y / -_v.z) * ps; }
          a.px = (a.radiusKm / Math.max(a.dKm, 1)) * ps;       // angular radius in pixels
          if (a.px > ballPx) { ballPx = a.px; ballFor = a; }
          a.fade = smoothstep(1.2, 3.5, a.px);                  // 0 a point of light, 1 a disc
          const m = a.absMag + 5 * Math.log10(Math.max(a.dKm / LY, 1e-12) / 32.6156);
          a.appMag = m;
          if (m < brightest) brightest = m;
          ma.array[i] = fadeFar > 0.01 ? a.absMag + 14 * a.fade + (1 - fadeFar) * 8 : 99;
          const orbitPx = (a.aKm / Math.max(h.dKm, a.aKm * 0.02)) * ps;
          a.labelAlpha = a.labelled && a.onScreen.inFront ? fadeFar * (a.sStar ? smoothstep(14, 40, orbitPx) * (1 - smoothstep(140, 420, a.px)) : 1 - logstep(0.05 * attRange, 0.3 * attRange, h.dLy)) : 0;
        });
        pa.needsUpdate = true; ma.needsUpdate = true;
        // exposure: up close these stars would be blinding, so hold the brightest to a bright star
        h.attUniforms.uMagLimit.value = Math.min(s.magLimit, brightest + 9.5);
      } else for (const a of h.attendants) a.labelAlpha = 0;

      // The accretion flow when it is too small to resolve: a point of light, drawn as a star.
      // Its brightness follows the distance but is capped (as an exposure would), which also
      // makes the hand-over to the resolved disc a gentle one. While the lensing pass runs it
      // draws this itself, after bending the sky; out here it is a sprite in the scene.
      const g = h.def.glow;
      let glowOn = false;
      if (g) {
        const ma = h.attPoints.geometry.attributes.absMag, i = h.attendants.length;
        const modulus = 5 * Math.log10(Math.max(h.dLy, 1e-12) / 32.6156);
        h.glowMag = Math.max(g.absMag + modulus, s.magLimit - (g.maxVis ?? 8.5));
        glowOn = h.dRs >= ACT_RS && h.glowMag < s.magLimit + 1;
        const want = glowOn ? h.glowMag - modulus : 99;
        if (ma.array[i] !== want) { ma.array[i] = want; ma.needsUpdate = true; }
        if (!attOn) h.attUniforms.uMagLimit.value = s.magLimit;
      }
      if (h.attPoints) h.attPoints.visible = attOn || glowOn;

      // group: orbit lines and jets
      const jetOn = h.jets && (h.def.jet.ly / Math.max(h.dLy, 1e-12)) * ps > 1.2 && h.dLy < h.def.jet.ly * 4000;
      const hd = h.def.host;
      const hostA = hd ? logstep(hd.radius * 0.04, hd.radius * 0.6, h.dLy) * (1 - logstep(hd.radius * 60, hd.radius * 400, h.dLy)) : 0;
      if (hostA > 0.003 && !h.host) this._buildHost(h);
      if (h.host) { h.host.visible = hostA > 0.003; h.hostUniforms.uOpacity.value = hostA; }
      const orbA = h.orbits ? (s.showOrbits ? 0.55 : 0) * smoothstep(5, 18, ((1000 * AU) / Math.max(h.dKm, 1)) * ps) * smoothstep(8 * AU, 500 * AU, h.dKm) * (1 - logstep(8, 40, h.dLy)) : 0;
      h.group.visible = !!jetOn || hostA > 0.003;
      if (h.group.visible) h.group.position.set(-relLy.x, -relLy.y, -relLy.z);
      if (h.orbits) {
        h.orbits.visible = orbA > 0.004;
        h.orbits.material.opacity = orbA;
        if (h.orbits.visible) { h.orbits.position.set(-relLy.x, -relLy.y, -relLy.z); overlayOn = true; }
      }
      if (h.jets) for (const j of h.jets) {
        j.visible = jetOn;
        // a faint beam when it fills the view; kept findable as a streak when the whole jet is small
        j.material.uniforms.uIntensity.value = 0.22 * (1 + 14 * (1 - smoothstep(120, 900, (h.def.jet.ly / Math.max(h.dLy, 1e-12)) * ps)));
        j.material.uniforms.uTime.value = this.time;
      }

      // label: findable from afar, out of the way once the hole itself fills the view
      h.labelAlpha = sc.inFront ? (1 - logstep(0.4 * h.def.labelRange, h.def.labelRange, h.dLy)) * (1 - smoothstep(14, 48, h.shadowPx)) : 0;
    }

    // Deep inside a galaxy's core the particle model of the galaxy (built to be seen from
    // outside) is a bright fog on every side. Tell the deep-sky layer to thin it out there.
    this.fogDim = fog;
    this.overlayOn = overlayOn;
    // Out in the disc, far from the Sun, there is no imagery of the sky: keep the Milky Way
    // panorama as a stand-in (same plane, same band of light; the details are the Sun's view).
    this.skyHold = skyHold;

    // ---- a star close enough to show a disc borrows the sphere
    this.ball.visible = this.glare.visible = false;
    if (ballFor && on) {
      const a = ballFor, h = a.hole;
      const x = (a.rel[0] - h.rel[0]) / LY, y = (a.rel[1] - h.rel[1]) / LY, z = (a.rel[2] - h.rel[2]) / LY;
      const c = blackbodyRgb(a.temp), mx = Math.max(c[0], c[1], c[2]);
      this.ball.visible = true;
      this.ball.position.set(x, y, z);
      this.ball.scale.setScalar(a.radiusKm / LY);
      this.ballUniforms.uColor.value.set(c[0] / mx, c[1] / mx, c[2] / mx);
      this.ballUniforms.uIntensity.value = 1.5 * a.fade;
      const angR = Math.atan(a.radiusKm / Math.max(a.dKm, a.radiusKm * 1.001));
      const gl = a.fade * (1 - smoothstep(0.3, 0.85, angR)) * (s.glare ? 1 : 0);
      this.glare.visible = gl > 0.003 && a.onScreen.inFront;
      this.glareUniforms.uCenter.value.set(x, y, z);
      this.glareUniforms.uSize.value = (a.dKm / LY) * Math.tan(clamp(angR * 3.2 + 0.03, 0.03, 1.2));
      this.glareUniforms.uIntensity.value = 0.7 * gl;
      this.glareUniforms.uColor.value.set(c[0] / mx, c[1] / mx, c[2] / mx);
    }

    this._updatePass(view, active);
  }

  /**
   * The ray tracer is by far the most expensive thing on screen, and how expensive depends on
   * the GPU. If frames run long while it is on, trade samples and step size for speed; give
   * them back when there is room again.
   */
  _govern(dt) {
    if (!this.pass.enabled) { this.frameMs = 16; return; }
    this.frameMs += (Math.min(dt, 0.25) * 1000 - this.frameMs) * 0.06;
    if (--this.thriftHold > 0) return;
    if (this.frameMs > 30 && this.thrift < 2) { this.thrift++; this.thriftHold = 50; }
    else if (this.frameMs < 12.5 && this.thrift > 0) { this.thrift--; this.thriftHold = 240; }
  }

  _updatePass(view, h) {
    const changed = h !== this.active;
    this.active = h;
    this.pass.enabled = !!h;
    this.envWanted = !!h && h.dRs < ENV_RS;
    if (changed || !this.envWanted) this.envFilled = false;
    if (!h) return;
    const u = this.uniforms, def = h.def, q = QUALITY[this.settings.quality] ?? QUALITY.high;
    const ps = view.pixelScale * view.pixelRatio;

    u.uCam.value.set(h.rel[0], h.rel[1], h.rel[2]).applyMatrix3(h.worldToHole).multiplyScalar(1 / h.rsKm);
    const fObs = Math.sqrt(Math.max(1 - 1 / h.dRs, 1e-4));
    u.uFObs.value = fObs;
    _camRot.setFromMatrix4(_m4.makeRotationFromQuaternion(view.camQuat));
    u.uCamToHole.value.multiplyMatrices(h.worldToHole, _camRot);
    u.uHoleToWorld.value.copy(h.holeToWorld);
    const tanY = (view.height / 2) / view.pixelScale;
    u.uTanFov.value.set(tanY * (view.width / view.height), tanY);
    u.uResolution.value.set(view.width * view.pixelRatio, view.height * view.pixelRatio);
    u.uPixelScale.value = ps;
    const lean = this.thrift;
    u.uMaxSteps.value = Math.round(q.steps * (lean === 2 ? 0.6 : lean === 1 ? 0.8 : 1));
    u.uStepK.value.set(q.k[0] * (1 + 0.25 * lean), q.k[1] * (1 + 0.12 * lean));
    u.uEnvOn.value = this.envWanted && this.envFilled ? 1 : 0;
    // light from the sky is blueshifted for an observer hovering deep in the well
    u.uSkyBoost.value = clamp(Math.pow(1 / fObs, 3), 1, 10);
    u.uPhase.value = h.phase;

    // features fade in as they grow past a pixel: below that a ray either hits them or misses,
    // and they would sparkle
    const sizePx = (r) => (r / h.dRs) * view.pixelScale;
    const disk = def.disk, flow = def.flow, jet = def.jet;
    // the bright part of the flow: half the disc, or the ring round the shadow
    const charPx = sizePx(disk ? disk.rOut * 0.5 : 4);
    const diskA = disk ? smoothstep(0.6, 1.8, charPx) : 0;
    if (disk) {
      u.uDisk.value.set(3, disk.rOut, disk.temp, disk.gain * diskA);
    } else u.uDisk.value.w = 0;
    const flowA = flow ? smoothstep(0.6, 1.8, charPx) : 0;
    if (flow) u.uFlow.value.set(flow.rOut, flow.h, flow.temp, flow.gain * flowA);
    else u.uFlow.value.w = 0;
    // near its base a jet is still accelerating: mildly relativistic here, whatever it reaches later
    if (jet) u.uJet.value.set(0.09 * smoothstep(1.5, 6, sizePx(30)), Math.min(jet.beta, 0.55), 60, 140);
    else u.uJet.value.x = 0;
    u.uRStop.value = Math.max(30, disk ? disk.rOut * 1.08 : 0, jet ? 150 : 0);
    // extra rays where there is fine detail to resolve: across a thin disc, and for the photon
    // ring; a diffuse flow needs none
    u.uAaR.value = disk ? disk.rOut * 1.05 : 2.4;
    const shadowDev = h.shadowPx * view.pixelRatio;
    u.uSamples.value = Math.min(lean === 2 ? 1 : lean === 1 ? 2 : q.samples, shadowDev < 170 ? 4 : shadowDev < 460 ? 2 : 1);

    // a quasar too far to resolve still blazes: draw it as the star it looks like
    const g = def.glow, sc = h.onScreen;
    const seen = disk || flow ? smoothstep(2.5, 8, charPx) : 0;   // 1 once the flow itself carries the picture
    if (g && sc.inFront && seen < 0.999) {
      const vis = this.settings.magLimit - h.glowMag;
      const size = Math.min(1.15 + Math.max(vis, 0) * 0.52 + Math.pow(Math.max(vis - 6, 0), 1.6) * 0.5, 46);
      const inten = smoothstep(-0.6, 1.4, vis) * (0.3 + 0.16 * Math.max(vis, 0)) * (1 - seen);
      const c = bvToRgb(g.bv);
      u.uGlow.value.set(sc.x * view.pixelRatio, (view.height - sc.y) * view.pixelRatio, size * view.pixelRatio, inten);
      u.uGlowColor.value.set(c[0], c[1], c[2], clamp((vis - 5) * 0.25, 0, 1));
    } else u.uGlow.value.w = 0;
  }

  /**
   * Keep the cube map of the sky current. Called once per frame after every layer has been
   * positioned and before the frame is drawn. The first capture takes all six faces; after
   * that one face a frame is plenty, since near a hole the rest of the universe barely moves.
   */
  captureEnv(renderer, scene, view) {
    if (!this.envWanted) return;
    const shared = this.shared, keep = shared.uPixelRatio.value;
    // point sprites are sized in screen pixels: rescale so they cover the same angle on a cube face
    shared.uPixelRatio.value = this.envSize / 2 / view.pixelScale;
    if (!this.cubeReady) {
      this.cubeCam.coordinateSystem = renderer.coordinateSystem;
      this.cubeCam.updateCoordinateSystem();
      this.cubeCam.updateMatrixWorld(true);
      this.cubeReady = true;
    }
    const faces = this.envFilled ? 1 : 6;
    for (let k = 0; k < faces; k++) {
      const f = this.envFace;
      this.envFace = (f + 1) % 6;
      this.cubeRT.texture.generateMipmaps = k === faces - 1; // build the mip chain once per call
      renderer.setRenderTarget(this.cubeRT, f);
      renderer.render(scene, this.cubeCam.children[f]);
    }
    this.cubeRT.texture.generateMipmaps = true;
    renderer.setRenderTarget(null);
    shared.uPixelRatio.value = keep;
    if (!this.envFilled) { this.envFilled = true; this.uniforms.uEnvOn.value = 1; }
  }

  // --------------------------------------------------------------------------- interaction
  /** What is under the cursor: a star first, then a hole. Returns a target id or null. */
  pick(x, y) {
    if (this.settings.blackHoles === false) return null;
    let best = null, bestD = 12;
    for (const h of this.holes) {
      if (h.dLy > h.def.labelRange) continue;
      for (const a of h.attendants) {
        if (!a.onScreen.inFront || a.dKm === Infinity || a.appMag > this.settings.magLimit) continue;
        const d = Math.hypot(a.onScreen.x - x, a.onScreen.y - y) - Math.min(a.px, 200);
        if (d < bestD) { bestD = d; best = a.id; }
      }
    }
    if (best) return best;
    for (const h of this.holes) {
      if (!h.onScreen.inFront || h.dLy > h.def.labelRange) continue;
      const d = Math.hypot(h.onScreen.x - x, h.onScreen.y - y);
      if (d < Math.max(14, Math.min(h.shadowPx * 1.6, 220))) return h.id;
    }
    return null;
  }

  /** Readouts that change as you move or as time runs, for the info panel. */
  liveRows(t, nav) {
    const rows = [];
    if (t.kind === "blackhole") {
      const h = t.ref, r = h.dRs;
      rows.push(["Your distance", r < 400 ? `${NF2.format(r)} Schwarzschild radii` : formatDistance(h.dKm)]);
      if (r < 400 && nav.target === t) rows.push(["Above the event horizon", formatDistance(h.dKm - h.rsKm)]);
      if (r < 1e4 && r > 1) {
        const f = Math.sqrt(1 - 1 / r);
        rows.push(["Time dilation", f > 0.9995 ? "negligible here" : f > 0.97 ? `clocks run ${NF2.format((1 / f - 1) * 100)}% slow` : `1 hour here is ${NF2.format(1 / f)} hours far away`]);
        rows.push(["The hole's shadow", r < 1.5 ? "more than half your sky (inside the photon sphere)" : `${NF1.format((2 * Math.asin(Math.min(1, (2.598076 * f) / r))) / DEG)}° across your sky`]);
        if (r < 5.5 && nav.target === t) rows.push(["Tip", "The hole fills your view. Right-drag to look away: the sky is gathered behind you."]);
      }
    } else if (t.kind === "bhstar") {
      const a = t.ref, h = a.hole, r = Math.hypot(a.rel[0], a.rel[1], a.rel[2]);
      const v = C_KM_S * Math.sqrt(Math.max((h.rsKm / 2) * (2 / r - 1 / a.aKm), 0));
      rows.push([`Distance from ${h.name}`, formatDistance(r)]);
      rows.push(["Orbital speed", `${Math.round(v).toLocaleString()} km/s${v > 1500 ? ` (${NF2.format((v / C_KM_S) * 100)}% of light speed)` : ""}`]);
    }
    return rows;
  }
}
