// A star system: every body's position, orientation and appearance. The Solar System is one
// instance of it; Alpha Centauri, TRAPPIST-1 and the rest (src/scene/starsystems.js) are others.
//
// Simulation state is double precision (km), measured from the system's own origin: the Sun
// for ours, the centre of mass for the others. Each frame `place()` turns that into
// camera-relative transforms, picks a level of detail per body (marker dot, textured sphere,
// streaming tile globe), and feeds the shaders the geometry they need for lighting (from one
// star or two), eclipses, ring shadows and atmospheres.

import * as THREE from "three";
import { BODIES } from "../data/bodies.js";
import { Orbit, moonPosition, poleQuaternion, quatFromAxes, spinAngle } from "../core/astro.js";
import { blackbodyLogLum, blackbodyRgb } from "../core/blackbody.js";
import { AU, DEG, J2000, LY, R_SUN, TAU, clamp, logstep, smoothstep } from "../core/units.js";
import * as GL from "./shaders.js";
import { TileGlobe } from "./tileglobe.js";
import { OrbitLine } from "./orbits.js";

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const _m4b = new THREE.Matrix4();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// ----------------------------------------------------------------------------- small helpers
const DAY_MS = 86400000;
const GIBS_START = Date.UTC(2018, 0, 5);    // VIIRS/NOAA-20 true-colour archive begins 2018-01-05
/**
 * The date string (UTC "YYYY-MM-DD") to request NASA GIBS daily imagery for, from a Julian date.
 * A day's global mosaic is only complete a day or two later, so "now" (and any future date) is
 * pulled back to the most recent reliably-finished day; past dates are used as-is. Before the
 * archive starts there is no imagery, so it returns null and the plain base map shows instead.
 */
function gibsDate(jd) {
  const utcDay = Math.floor((jd - 2440587.5) * DAY_MS / DAY_MS) * DAY_MS; // midnight UTC of the clock's day
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const use = utcDay >= today - DAY_MS ? today - 2 * DAY_MS : utcDay;      // today/yesterday/future → 2 days back
  if (use < GIBS_START) return null;
  const d = new Date(use), p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}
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
function fbm(x, y, z, octaves = 4) {
  let a = 0.5, s = 0;
  for (let i = 0; i < octaves; i++) { s += a * vnoise(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 17.1; z = z * 2.03 + 17.1; a *= 0.5; }
  return s;
}

/** Chapman-function optical depth, the CPU twin of the GLSL in shaders.js. */
function chapman(x, c) {
  const k = Math.sqrt(1.5707963 * x);
  return k / ((k - 1) * c + 1);
}
function opticalDepth(r, mu, H, R) {
  const dens = Math.exp(-Math.min((r - R) / H, 60));
  if (mu >= 0) return H * dens * chapman(r / H, mu);
  const r0 = r * Math.sqrt(Math.max(1 - mu * mu, 0));
  const dens0 = Math.exp(clamp((R - r0) / H, -60, 60));
  return 2 * H * dens0 * chapman(r0 / H, 0) - H * dens * chapman(r / H, -mu);
}

/** Fraction of a disc of angular radius `a` covered by one of radius `b` at separation `sep`. */
function discCoverage(a, b, sep) {
  if (sep >= a + b) return 0;
  if (sep <= Math.abs(b - a)) return b >= a ? 1 : (b * b) / (a * a);
  const a2 = a * a, b2 = b * b, d2 = sep * sep;
  const area = a2 * Math.acos(clamp((d2 + a2 - b2) / (2 * sep * a), -1, 1)) + b2 * Math.acos(clamp((d2 + b2 - a2) / (2 * sep * b), -1, 1))
    - 0.5 * Math.sqrt(Math.max(0, (-sep + a + b) * (sep + a - b) * (sep - a + b) * (sep + a + b)));
  return clamp(area / (Math.PI * a2), 0, 1);
}

/** The Moon follows a perturbed theory rather than a fixed ellipse; expose it as an Orbit. */
class LunarOrbit extends Orbit {
  constructor() {
    super({ kind: "kepler", a: 384400, e: 0.0549, i: 5.1454, node: 0, argp: 0, M: 0, epoch: J2000, period: 27.321661 });
    this.mean = {};
  }
  update(jd) {
    moonPosition(jd, this.pos, this.mean);
    const m = this.mean;
    this.a = m.a; this.e = m.e; this.b = m.a * Math.sqrt(1 - m.e * m.e);
    this._basis(m.i * DEG, m.node * DEG, m.argp * DEG);
    this.matchPosition(this.pos);
    return this.pos;
  }
}

// ----------------------------------------------------------------------------- geometry
let _sphereHi = null, _sphereLo = null;
const sphereHi = () => (_sphereHi ??= new THREE.SphereGeometry(1, 192, 96));
const sphereLo = () => (_sphereLo ??= new THREE.SphereGeometry(1, 96, 48));

/** Unit sphere pushed around by noise: asteroids, comet nuclei, small moons. */
function lumpyGeometry(amp, seed, spinTop) {
  const geo = new THREE.SphereGeometry(1, 96, 48);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    let r = 1 + amp * 2.2 * (fbm(x * 1.4 + seed, y * 1.4 + seed * 2, z * 1.4 - seed, 4) - 0.47)
      + amp * 0.45 * (fbm(x * 5 + seed * 3, y * 5, z * 5 + seed, 3) - 0.47);
    if (spinTop) r *= 1.07 - 0.2 * Math.pow(Math.abs(y), 1.25); // equatorial ridge, like Bennu or Ryugu
    pos.setXYZ(i, x * r, y * r, z * r);
  }
  geo.computeVertexNormals();
  // the UV seam duplicates a column of vertices; give both copies the same normal
  const nrm = geo.attributes.normal, cols = 97;
  for (let row = 0; row <= 48; row++) {
    const a = row * cols, b = a + 96;
    const nx = nrm.getX(a) + nrm.getX(b), ny = nrm.getY(a) + nrm.getY(b), nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l); nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return geo;
}

/**
 * Two round lobes joined at a neck: a contact binary, like Arrokoth. The shape is two units long
 * along x; `r1` and `r2` are the lobes' radii in those units, each lobe reaching one end. (The
 * surface is measured from the middle, which lies inside the larger lobe, so the neck comes out
 * slightly filled in.)
 */
function bilobedGeometry(r1, r2, amp, seed) {
  const W = 128, H = 64;
  const geo = new THREE.SphereGeometry(1, W, H);
  const pos = geo.attributes.position;
  const c1 = -1 + r1, c2 = 1 - r2;
  const reach = (dx, c, r) => {          // where a ray from the middle leaves the sphere centred at (c, 0, 0)
    const b = dx * c, disc = b * b - (c * c - r * r);
    return disc > 0 ? b + Math.sqrt(disc) : 0;
  };
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    let r = Math.max(reach(x, c1, r1), reach(x, c2, r2), 0.05);
    r *= 1 + amp * 2.2 * (fbm(x * 2.4 + seed, y * 2.4 + seed * 2, z * 2.4 - seed, 4) - 0.47);
    pos.setXYZ(i, x * r, y * r, z * r);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal, cols = W + 1;
  for (let row = 0; row <= H; row++) {
    const a = row * cols, b = a + W;
    const nx = nrm.getX(a) + nrm.getX(b), ny = nrm.getY(a) + nrm.getY(b), nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l); nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return geo;
}

/** RGBA strip for narrow rings (Uranus, Neptune, Haumea): [radius km, width km, opacity]. */
function bandTexture(inner, outer, bands) {
  const w = 2048, c = document.createElement("canvas");
  c.width = w; c.height = 4;
  const g = c.getContext("2d");
  g.clearRect(0, 0, w, 4);
  for (const [r, width, op] of bands) {
    const x = ((r - inner) / (outer - inner)) * w, half = Math.max(1.2, (width / (outer - inner)) * w * 0.5);
    const grad = g.createLinearGradient(x - half * 2, 0, x + half * 2, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, `rgba(255,255,255,${op})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(x - half * 2, 0, half * 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const hexVec = (hex, scale = 1) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255).multiplyScalar(scale);

// ----------------------------------------------------------------------------- starlight
export const SUN_KELVIN = 5772;
const BB_SUN = blackbodyRgb(SUN_KELVIN), BB_SUN_LOGLUM = blackbodyLogLum(SUN_KELVIN);
/**
 * A star's colour relative to the Sun's, at equal brightness. Everything here is drawn as a
 * camera balanced for sunlight would record it, so the Sun is exactly white, a red dwarf's
 * light is orange and Sirius is faintly blue.
 */
export function starTint(kelvin) {
  if (!kelvin || kelvin === SUN_KELVIN) return [1, 1, 1];
  const c = blackbodyRgb(kelvin);
  return [c[0] / BB_SUN[0], c[1] / BB_SUN[1], c[2] / BB_SUN[2]];
}
/** How bright a star's surface is drawn. A real red dwarf's is a hundred times dimmer than the
 *  Sun's and a white dwarf's thirty times brighter; that range is squeezed to a factor of nine,
 *  enough to leave a red dwarf's disc its colour while a hot star still dazzles. */
const surfaceGain = (kelvin) => 5.5 * clamp(Math.exp(0.3 * (blackbodyLogLum(kelvin) - BB_SUN_LOGLUM)), 0.18, 1.6);
// A star's disc, corona and glare are drawn so bright that colour washes out to white, so (as
// the star catalogue does for its points) the tint is pushed a little further from white.
const GLOW_SATURATION = 1.45;
// As daylight, a star's colour is shown only part of the way from white: an eye on a world of
// a red dwarf adapts to its sun, as a camera's white balance would, and does not see the whole
// landscape in orange.
const DAYLIGHT_TINT = 0.45;

// ============================================================================= Body
export class Body {
  constructor(def, sys) {
    this.def = def;
    this.sys = sys;
    this.id = def.id;
    this.name = def.name;
    this.type = def.type;
    this.info = def.info ?? {};
    this.radius = def.radius;
    const rr = def.radii ?? [def.radius, def.radius, def.radius];
    this.refRadius = rr[0];
    this.oblate = new THREE.Vector3(1, rr[1] / rr[0], rr[2] / rr[0]);
    this.color = def.color;
    this.parent = null;
    this.children = [];
    this.orbit = !def.orbit ? null : def.orbit.kind === "moon" ? new LunarOrbit() : new Orbit(def.orbit);
    this.periodDays = def.periodDays ?? this.orbit?.periodDays ?? 0;

    this.pos = new Float64Array(3);       // heliocentric, km
    this.rel = new Float64Array(3);       // relative to parent, km
    this.camRel = new THREE.Vector3();    // relative to the camera, km
    this.quat = new THREE.Quaternion();   // body frame -> world
    // the star that lights this body most, and (in a system with several) the runner-up
    this.sunDir = new THREE.Vector3(1, 0, 0);
    this.sunDist = AU;
    this.sunRadius = R_SUN;
    this.sunGain = 1;
    this.sunColor = new THREE.Vector3(1, 1, 1);
    this.sun2Dir = new THREE.Vector3(1, 0, 0);
    this.sun2Dist = AU;
    this.sun2Radius = R_SUN;
    this.sun2Color = new THREE.Vector3(0, 0, 0);
    this.lightStar = null;
    if (def.type === "star") {
      const st = def.star ?? {};
      this.kelvin = st.kelvin ?? SUN_KELVIN;
      this.lum = st.lum ?? 1;                // all wavelengths, in Suns: what warms its planets
      // in visible light, in Suns: how bright it looks from a distance
      this.lumVis = st.lumVis ?? (st.absMag !== undefined ? Math.pow(10, (4.83 - st.absMag) / 2.5) : this.lum);
      this.tint = new THREE.Vector3(...starTint(this.kelvin));
      const mean = (this.tint.x + this.tint.y + this.tint.z) / 3;
      this.glow = this.tint.clone().addScalar(-mean).multiplyScalar(GLOW_SATURATION).addScalar(mean).max(_v.set(0, 0, 0));
      this.daylight = new THREE.Vector3(1, 1, 1).lerp(this.tint, DAYLIGHT_TINT);
      this.visibleFraction = 1;
    }
    this.dist = 1;
    this.pxR = 0;
    this.screen = { x: 0, y: 0, inFront: false };
    this.markerAlpha = 0;
    this.labelAlpha = 0;

    const r = def.rot;
    this.qStatic = r && !r.sync ? new THREE.Quaternion().fromArray(poleQuaternion(r.ra ?? 270, r.dec ?? 66.56)) : null;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.built = false;
    this.texRequested = false;
    this.hiRequested = false;
    this.globe = null;
    this.atmo = null;
    this.ring = null;
    this.minAltitude = Math.max(this.radius * 0.06, 0.02);
  }

  // --------------------------------------------------------------------------- simulation
  updateOrientation(jd) {
    const r = this.def.rot;
    if (!r) return;
    if (r.sync) {
      // Tide-locked: +x faces the partner, +y is the orbit pole.
      const mine = r.sync === true;
      const partner = mine ? this.parent : this.sys.byId[r.sync];
      const rel = mine ? this.rel : partner.rel;
      const n = mine ? this.orbit.N : partner.orbit.N;
      const s = mine ? -1 : 1;
      // IAU "north" is the pole on the north side of the ecliptic, except where maps follow the
      // right-hand rule (Pluto and Charon).
      const f = r.poleRHR || n[1] >= 0 ? 1 : -1;
      const q = quatFromAxes([s * rel[0], s * rel[1], s * rel[2]], [f * n[0], f * n[1], f * n[2]]);
      this.quat.set(q[0], q[1], q[2], q[3]);
    } else {
      _q.setFromAxisAngle(Y_AXIS, spinAngle(r.w0, r.rate, jd));
      this.quat.copy(this.qStatic).multiply(_q);
    }
  }

  /** Spin rate about the pole in radians per day (0 for bodies locked to an orbit). */
  get spinRate() {
    const r = this.def.rot;
    if (!r) return 0;
    if (r.sync) return this.periodDays || (r.sync !== true ? this.sys.byId[r.sync].periodDays : 0) ? TAU / (this.periodDays || this.sys.byId[r.sync].periodDays) : 0;
    return r.rate * DEG;
  }

  /** North pole in world space. */
  getPole(out) {
    return out.set(0, 1, 0).applyQuaternion(this.quat);
  }

  /**
   * Distance from the centre to the surface along a world-space direction. Altitude has to be
   * measured from the surface that is actually drawn: Saturn's equator is 6,000 km farther out
   * than its poles, and an elongated asteroid differs by a factor of three, so a single "mean
   * radius" would put a low camera underground.
   */
  surfaceRadius(dir) {
    const rr = this.def.radii;
    const lumpy = this.def.surface?.lumpy;
    if (!rr) return this.radius * (lumpy ? 1 + 1.4 * lumpy : 1);
    _q.copy(this.quat).invert();
    _v.copy(dir).applyQuaternion(_q);
    const r = 1 / Math.sqrt((_v.x / rr[0]) ** 2 + (_v.y / rr[1]) ** 2 + (_v.z / rr[2]) ** 2);
    return r * (lumpy ? 1 + 1.4 * lumpy : 1); // noise-displaced shapes: stay clear of the bumps
  }

  // --------------------------------------------------------------------------- construction
  build() {
    if (this.built) return;
    this.built = true;
    const { def, sys } = this;
    const surf = def.surface ?? {};
    const A = sys.assets;
    const occluders = this.occluders = this._pickOccluders();

    if (this.type === "star") { this._buildSun(); return; }

    const u = this.uniforms = {
      uMap: { value: A.solidHex(def.color) },
      uUvOffset: { value: 0 },
      uProcBase: { value: new THREE.Vector3(...(surf.procedural?.base ?? [0.5, 0.5, 0.5])) },
      uProcAlt: { value: new THREE.Vector3(...(surf.procedural?.alt ?? surf.procedural?.base ?? [0.5, 0.5, 0.5])) },
      uProc: { value: new THREE.Vector4(...(surf.procedural?.params ?? [0, 0, 0, 0])) },
      uEmit: { value: new THREE.Vector3(...(surf.procedural?.emit ?? [0, 0, 0])) },
      uSeed: { value: surf.procedural?.seed ?? 1 },
      uBodyRot: { value: new THREE.Matrix3() },
      uOblate: { value: this.oblate },
      uSunDir: { value: this.sunDir },
      uSunDist: { value: AU },
      uSunRadius: { value: R_SUN },
      uSunGain: { value: 1 },
      uSunColor: { value: this.sunColor },
      uCenter: { value: this.camRel },
      uRadius: { value: this.refRadius },
      uLS: { value: surf.ls ?? 0.3 },
      uLimb: { value: surf.limb ?? 0 },
      uGain: { value: surf.gain ?? 1 },
      uTint: { value: new THREE.Vector3(...(surf.tint ?? [1, 1, 1])) },
      uTime: { value: 0 },
      uOcc: { value: occluders.map(() => new THREE.Vector4()) },
      uUmbraTint: { value: new THREE.Vector3() },
    };
    // PROC_STYLE picks the generated surface (0 cratered rock, 1 gas giant, 2 ice, 3 a locked
    // world thawed on its day side, 4 two-tone rock); always defined so the shader's tests of it compile
    const defines = this.defines = { NUM_OCCLUDERS: occluders.length, PROC_STYLE: surf.procedural?.style ?? 0 };
    if (surf.procedural) defines.USE_PROCEDURAL = true;
    if (sys.stars.length > 1) {
      defines.USE_SUN2 = true;
      Object.assign(u, { uSun2Dir: { value: this.sun2Dir }, uSun2Dist: { value: AU }, uSun2Radius: { value: R_SUN }, uSun2Color: { value: this.sun2Color } });
    }
    if (surf.lumpy || surf.bilobed) defines.USE_MESH_NORMAL = true;
    // The Moon in Earth's shadow is lit only by sunsets refracted through the atmosphere.
    if (this.parent?.def.atmosphere && this.parent.id === "earth") u.uUmbraTint.value.set(0.085, 0.018, 0.006);

    if (surf.veil) {
      defines.USE_VEIL = true;
      u.uVeilColor = { value: new THREE.Vector3(...surf.veil.color) };
      u.uVeil = { value: surf.veil.amount };
    }
    const at = def.atmosphere;
    if (at) {
      defines.USE_ATMOSPHERE = true;
      const sky = [0, 1, 2].map((k) => Math.min(0.32, (at.betaR[k] * at.hR + at.betaM[k] * at.hM) * 0.6));
      Object.assign(u, {
        uBetaR: { value: new THREE.Vector3(...at.betaR) },
        uBetaM: { value: new THREE.Vector3(...at.betaM) },
        uBetaMExt: { value: new THREE.Vector3(...(at.betaMExt ?? at.betaM)) },
        uHR: { value: at.hR }, uHM: { value: at.hM }, uG: { value: at.g },
        uTopR: { value: this.refRadius + at.top },
        uSkyColor: { value: new THREE.Vector3(...sky) },
      });
    }
    if (surf.earth) {
      defines.USE_EARTH = true;
      Object.assign(u, {
        uNightMap: { value: A.solid(0, 0, 0) },
        uCloudMap: { value: A.solid(0, 0, 0, 255, false) },
        uSpecMap: { value: A.solid(0, 0, 0, 255, false) },
        uNormalMap: { value: A.solid(128, 128, 255, 255, false) },
        uCloudShift: { value: 0 }, uCloudAmount: { value: 1 }, uNightGain: { value: 2.6 },
      });
    }
    const rg = def.rings;
    if (rg) {
      this.ringMap = { value: rg.bands ? bandTexture(rg.inner, rg.outer, rg.bands) : A.solid(0, 0, 0, 0) };
      if (rg.tex) A.load(rg.tex, { repeatX: false }).then((t) => t && (this.ringMap.value = t));
      if (!rg.bands) {
        // only Saturn's rings are dense enough to shade the planet
        defines.USE_RINGSHADOW = true;
        Object.assign(u, { uRingMap: this.ringMap, uRingInner: { value: rg.inner }, uRingOuter: { value: rg.outer }, uRingOpacity: { value: rg.opacity } });
      }
    }

    // ---- surface
    const geo = surf.bilobed ? bilobedGeometry(surf.bilobed[0], surf.bilobed[1], surf.lumpy ?? 0, surf.procedural?.seed ?? 1)
      : surf.lumpy ? lumpyGeometry(surf.lumpy, surf.procedural?.seed ?? 1, surf.spinTop) : sphereHi();
    this.material = new THREE.ShaderMaterial({ uniforms: u, defines, vertexShader: GL.PLANET_VERT, fragmentShader: GL.PLANET_FRAG });
    this.mesh = new THREE.Mesh(geo, this.material);
    const rr = def.radii ?? [def.radius, def.radius, def.radius];
    this.mesh.scale.set(rr[0], rr[1], rr[2]);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    // how close the camera may come: limited by the best imagery we will have
    const tex = def.tex;
    // Width of the best whole-globe texture we fall back on when tiles aren't streaming.
    const bigMaps = ["pluto.jpg", "triton.jpg", "earth.jpg", "moon.jpg", "mars.jpg"];
    const texWidth = tex?.hi?.includes("8k") ? 8192 : tex?.hi ? 4096 : bigMaps.includes(tex?.map) ? 4096 : 2048;
    // The lowest the camera may descend, as an altitude above the surface.
    //  - streaming tiles present: down to roughly one screen-pixel per finest texel, i.e. the
    //    ground itself, since detail keeps arriving as you fall;
    //  - otherwise: stop where the static map still reads instead of turning to mush, but never
    //    at a height that feels like a wall (the old limit kept Earth ~1,955 km up).
    if (def.tiles && sys.settings.streaming) {
      const finest = def.tiles.layers.reduce((a, b) => (b.max > a.max ? b : a));
      const size = finest.size ?? 256;
      // ground size of the finest texel at the equator (Mercator and geographic differ)
      const texel = def.tiles.scheme === "mercator"
        ? (TAU * this.refRadius) / (size * (1 << finest.max))
        : ((180 / (1 << finest.max)) * DEG * this.refRadius) / size;
      this.minAltitude = Math.max(texel * 170, 0.06);
    } else if (surf.procedural) {
      this.minAltitude = this.radius * 0.1;
    } else {
      this.minAltitude = Math.max(((TAU * this.radius) / texWidth) * 14, this.radius * 0.02, 0.2);
    }

    // ---- atmosphere shell
    if (at) {
      const top = this.refRadius + at.top;
      this.atmoUniforms = {
        uCenter: u.uCenter, uRadius: u.uRadius, uTopR: u.uTopR, uSunDir: u.uSunDir, uSunGain: u.uSunGain, uSunColor: u.uSunColor,
        uBetaR: u.uBetaR, uBetaM: u.uBetaM, uBetaMExt: u.uBetaMExt, uHR: u.uHR, uHM: u.uHM, uG: u.uG,
        uToLocal: { value: new THREE.Matrix3() }, uFlatten: { value: 1 / this.oblate.y },
        uMultiScatter: { value: at.multi ?? 1.45 }, uDither: { value: 0 },
      };
      this.atmo = new THREE.Mesh(sphereLo(), new THREE.ShaderMaterial({
        uniforms: this.atmoUniforms, defines: { ATMO_STEPS: sys.settings.atmoSteps },
        vertexShader: GL.ATMOSPHERE_VERT, fragmentShader: GL.ATMOSPHERE_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
      }));
      // a little oversized so the faceted mesh always encloses the true sphere
      this.atmo.scale.set(top, top * this.oblate.y, top).multiplyScalar(1.012);
      this.atmo.renderOrder = 3;
      this.atmo.frustumCulled = false;
      this.group.add(this.atmo);
    }

    // ---- rings
    if (rg) {
      const g = new THREE.RingGeometry(rg.inner, rg.outer, 256, 1);
      g.rotateX(-Math.PI / 2);
      this.ringUniforms = {
        uRingMap: this.ringMap, uInner: { value: rg.inner }, uOuter: { value: rg.outer }, uOpacity: { value: rg.opacity },
        uPlanetRadius: { value: this.refRadius }, uFlatten: { value: 1 / this.oblate.y },
        uSunLocal: { value: new THREE.Vector3(1, 0, 0) }, uCamLocal: { value: new THREE.Vector3() },
        uSunGain: u.uSunGain, uColor: { value: new THREE.Vector3(...(rg.color ?? [1, 1, 1])) },
      };
      this.ring = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: this.ringUniforms, vertexShader: GL.RING_VERT, fragmentShader: GL.RING_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      this.ring.renderOrder = 2;
      this.ring.frustumCulled = false;
      this.group.add(this.ring);
    }

    if (def.comet) this._buildComet();
  }

  _pickOccluders() {
    if (this.type === "star" || this.type === "barycenter") return [];
    const list = [];
    if (this.parent && this.parent.type !== "star" && this.parent.type !== "barycenter") list.push(this.parent);
    const moons = this.children.filter((c) => c.type === "moon").sort((a, b) => b.radius - a.radius);
    for (const m of moons) if (list.length < 4) list.push(m);
    if (this.def.rot?.sync && this.def.rot.sync !== true) {
      const p = this.sys.byId[this.def.rot.sync];
      if (!list.includes(p)) list.push(p);
    }
    return list.slice(0, 4);
  }

  _requestTextures() {
    if (this.texRequested) return;
    this.texRequested = true;
    const { def, sys, uniforms: u } = this;
    const A = sys.assets, tex = def.tex;
    if (!tex) return;
    if (tex.map) A.load(tex.map).then((t) => t && !this.hiLoaded && (u.uMap.value = t));
    if (def.surface?.earth) {
      A.load(tex.night).then((t) => t && !this.nightHi && (u.uNightMap.value = t));
      A.load(tex.clouds, { srgb: false }).then((t) => t && (u.uCloudMap.value = t));
      A.load(tex.spec, { srgb: false }).then((t) => t && (u.uSpecMap.value = t));
      A.load(tex.normal, { srgb: false }).then((t) => t && (u.uNormalMap.value = t));
    }
  }

  _requestHiRes() {
    if (this.hiRequested) return;
    this.hiRequested = true;
    // On mobile the 8K globes (up to ~179 MB each decoded) overrun the WebGL budget; the capped
    // base map stands in, and the streaming tile globe still provides detail up close.
    if (this.sys.settings.mobile) return;
    const { def, sys, uniforms: u } = this;
    const A = sys.assets, tex = def.tex;
    const fits = (f) => !f.includes("8k") || A.maxSize >= 8192;
    if (tex?.hi && fits(tex.hi)) A.load(tex.hi).then((t) => { if (t) { this.hiLoaded = true; u.uMap.value = t; } });
    if (tex?.nightHi && fits(tex.nightHi)) A.load(tex.nightHi).then((t) => { if (t) { this.nightHi = true; u.uNightMap.value = t; } });
  }

  /** The tile stack to drape over this body: the base imagery, or, for Earth with the "Today's
   *  Earth" layer on, NASA GIBS daily imagery (coarse, dated) beneath the high-res base. */
  _tileProvider() {
    const base = this.def.tiles;
    if (!(this.def.liveTiles && this.sys.settings.liveEarth)) return base;
    const live = this.def.liveTiles;
    // push the base layers above the dated global mosaic, so GIBS covers z0..8 and the base z9+
    const hires = base.layers.map((l) => ({ ...l, min: Math.max(l.min ?? 0, live.layer.max + 1) }));
    return { scheme: base.scheme, lonWest: base.lonWest, layers: [live.layer, ...hires], credit: live.credit, creditUrl: live.creditUrl };
  }

  /** Drop the streaming globe so it is rebuilt (used when the "Today's Earth" layer is toggled). */
  rebuildGlobe() {
    if (!this.globe) return;
    this.group.remove(this.globe.group);
    this.globe.dispose();
    this.globe = null;
    this.globeActive = false;
  }

  _ensureGlobe() {
    if (this.globe || !this.def.tiles || !this.sys.settings.streaming) return;
    const u = this.uniforms;
    const defines = { ...this.defines, USE_TILE: true };
    delete defines.USE_PROCEDURAL;
    delete defines.USE_MESH_NORMAL;
    this.globe = new TileGlobe({
      radius: this.refRadius,
      provider: this._tileProvider(),
      anisotropy: this.sys.assets.anisotropy,
      makeMaterial: (t) => new THREE.ShaderMaterial({
        uniforms: { ...u, uTileMap: { value: t.texture }, uTileUv: { value: t.uvXform }, uTileTint: { value: t.tint }, uTileCenter: { value: t.center } },
        defines, vertexShader: GL.PLANET_VERT, fragmentShader: GL.PLANET_FRAG, side: THREE.DoubleSide,
      }),
    });
    // A Mercator globe can't tile the poles, so the base sphere stays visible beneath it; lift
    // the tiles ~40 m so they never z-fight with it (invisible: the tiles are opaque and cover
    // the sphere everywhere they exist).
    const raise = this.globe.keepBase ? 1 + 0.04 / this.refRadius : 1;
    this.globe.group.scale.copy(this.oblate).multiplyScalar(raise);
    this.group.add(this.globe.group);
  }

  // --------------------------------------------------------------------------- stars
  /**
   * The Sun, or any other star: a simmering photosphere, a corona and the glare of something too
   * bright to look at. `def.star` gives what differs from the Sun: kelvin (colour), gran (the
   * size of its convection cells and how strongly they show; none on a white dwarf), spots (how
   * spotted a cool, active star is drawn), corona.
   */
  _buildSun() {
    const A = this.sys.assets, st = this.def.star ?? {};
    const map = this.def.tex?.map;
    const gran = st.gran ?? [14, 55, 1];
    // (`gain` tones a star down further: a red supergiant drawn at full strength washes out to yellow)
    this.surfaceGain = surfaceGain(this.kelvin) * (st.gain ?? 1);
    // (a dimmer disc gets a dimmer corona to match; for the Sun the factor is one)
    this.coronaGain = (st.corona ?? 0.9) * Math.sqrt(Math.min(1, this.surfaceGain / 5.5));
    this.uniforms = {
      uMap: { value: A.solid(255, 190, 110) },
      uBodyRot: { value: new THREE.Matrix3() },
      uTime: { value: 0 },
      uIntensity: { value: this.surfaceGain },
      uTint: { value: this.glow },
      // only the Sun has a map of real spots to blend in
      uGran: { value: new THREE.Vector4(gran[0], gran[1], gran[2], map ? 0.45 : 0) },
      uSpots: { value: st.spots ?? 0 },
    };
    this.mesh = new THREE.Mesh(sphereHi(), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GL.SUN_VERT, fragmentShader: GL.SUN_FRAG }));
    this.mesh.scale.setScalar(this.radius);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    if (map) A.load(map).then((t) => t && (this.uniforms.uMap.value = t));

    const quad = new THREE.PlaneGeometry(2, 2);
    const coronaR = 7;
    this.coronaUniforms = { uCenter: { value: this.camRel }, uSize: { value: this.radius * coronaR }, uTime: this.uniforms.uTime, uSizeRadii: { value: coronaR }, uIntensity: { value: this.coronaGain }, uTint: { value: this.glow } };
    this.corona = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: this.coronaUniforms, vertexShader: GL.BILLBOARD_VERT, fragmentShader: GL.CORONA_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.corona.renderOrder = 5;
    this.corona.frustumCulled = false;

    this.glareUniforms = { uCenter: { value: this.camRel }, uSize: { value: 1 }, uIntensity: { value: 1 }, uColor: { value: new THREE.Vector3(1, 0.95, 0.86) } };
    this.glare = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: this.glareUniforms, vertexShader: GL.BILLBOARD_VERT, fragmentShader: GL.GLARE_FRAG,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.glare.renderOrder = 6;
    this.glare.frustumCulled = false;
    // billboards position themselves from uCenter, so they live at the scene root
    this.sys.scene.add(this.corona, this.glare);
    this.minAltitude = this.radius * 0.25;
  }

  // --------------------------------------------------------------------------- comets
  _buildComet() {
    const make = (count, color) => {
      const param = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const s = Math.pow(Math.random(), 1.7);
        const ang = Math.random() * TAU, rad = Math.sqrt(Math.random());
        param.set([s, Math.cos(ang) * rad, Math.sin(ang) * rad, Math.random()], i * 4);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute("param", new THREE.BufferAttribute(param, 4));
      const uniforms = {
        uTailDir: { value: new THREE.Vector3(1, 0, 0) }, uLagDir: { value: new THREE.Vector3(0, 0, 1) },
        uLength: { value: 1 }, uWidth: { value: 1 }, uCurve: { value: 0 }, uSpriteKm: { value: 1 },
        uPixelRatio: this.sys.shared.uPixelRatio, uPointScale: this.sys.shared.uPointScale,
        uOpacity: { value: 0 }, uColor: { value: new THREE.Vector3(...color) },
      };
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
        uniforms, vertexShader: GL.COMET_VERT, fragmentShader: GL.COMET_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      pts.frustumCulled = false;
      pts.renderOrder = 4;
      pts.visible = false;
      this.sys.scene.add(pts);
      return pts;
    };
    const n = this.sys.settings.cometParticles;
    this.ionTail = make(n, [0.35, 0.6, 1.0]);
    this.dustTail = make(n, [1.0, 0.9, 0.72]);
    this.coma = make(Math.round(n * 0.4), [0.72, 0.95, 0.85]);
  }

  _updateComet(view) {
    const rAU = this.sunDist / AU;
    const act = this.def.comet.activity;
    // sublimation switches on inside ~4 AU and climbs steeply toward the Sun
    const b = this.sys.settings.showComets ? act * Math.min(3.5, Math.pow(1.6 / rAU, 2.1)) * smoothstep(4.6, 2.2, rAU) : 0;
    const on = b > 0.004 && this.sys.localFade > 0.01;
    this.ionTail.visible = this.dustTail.visible = this.coma.visible = on;
    this.activity = b;
    if (!on) return;
    const away = _v.copy(this.sunDir).negate();
    this.orbit.velocityDir(_tmpF64);
    const lag = _v2.set(-_tmpF64[0], -_tmpF64[1], -_tmpF64[2]).normalize();
    const len = AU * 0.22 * Math.pow(act, 0.45) * Math.min(2.2, Math.pow(1.4 / rAU, 1.15)) * smoothstep(4.6, 2.2, rAU);
    const fade = this.sys.localFade;
    const set = (pts, L, W, curve, sprite, op) => {
      const u = pts.material.uniforms;
      pts.position.copy(this.camRel);
      u.uTailDir.value.copy(away); u.uLagDir.value.copy(lag);
      u.uLength.value = L; u.uWidth.value = W; u.uCurve.value = curve; u.uSpriteKm.value = sprite; u.uOpacity.value = op * fade;
    };
    set(this.ionTail, len, len * 0.035, 0.0, len * 0.012, 0.11 * Math.min(1.5, b));
    set(this.dustTail, len * 0.62, len * 0.2, 0.42, len * 0.02, 0.085 * Math.min(1.5, b));
    const comaR = 9e4 * Math.pow(act, 0.4) * Math.min(1.6, 1.2 / Math.sqrt(rAU));
    set(this.coma, comaR, comaR * 1.6, 0.0, comaR * 0.3, 0.3 * Math.min(1.5, b));
  }

  // --------------------------------------------------------------------------- per frame
  /** Camera-relative placement and screen-space metrics. */
  place(view) {
    const p = this.pos, c = this.sys.cam;
    this.camRel.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    this.dist = this.camRel.length();
    this.pxR = (this.radius / Math.max(this.dist, 1e-9)) * view.pixelScale;
    _v.copy(this.camRel).applyQuaternion(view.camQuatInv);
    const s = this.screen;
    s.inFront = _v.z < 0;
    if (s.inFront) {
      s.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
      s.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
    }
    this.group.position.copy(this.camRel);
    this.group.quaternion.copy(this.quat);
  }

  /** Level of detail and shader inputs. Runs after every body has been placed. */
  refresh(view, jd) {
    const sys = this.sys;
    const isSun = this.type === "star";
    const resolved = this.pxR > 0.35 && sys.localFade > 0;
    this.group.visible = resolved || (isSun && sys.localFade > 0);
    if (isSun) { this._refreshSun(view); return; }
    if (this.def.comet) { if (!this.built) this.build(); this._updateComet(view); }
    if (!this.group.visible) {
      if (this.globe) this.globe.setVisible(false);
      return;
    }
    if (!this.built) this.build();
    this._requestTextures();

    const u = this.uniforms, def = this.def;
    u.uBodyRot.value.setFromMatrix4(_m4.makeRotationFromQuaternion(this.quat));
    u.uSunDist.value = this.sunDist;
    u.uSunGain.value = this.sunGain;
    u.uSunRadius.value = this.sunRadius;
    if (u.uSun2Dist) { u.uSun2Dist.value = this.sun2Dist; u.uSun2Radius.value = this.sun2Radius; }
    const days = jd - J2000;
    u.uTime.value = days;
    if (def.tex) u.uUvOffset.value = fract(-(def.tex.lonCenter ?? 0) / 360 - ((def.tex.drift ?? 0) * days) / 360);
    for (let i = 0; i < this.occluders.length; i++) {
      const o = this.occluders[i];
      u.uOcc.value[i].set(o.camRel.x, o.camRel.y, o.camRel.z, o.radius);
    }

    const alt = this.dist - this.radius;
    if (def.surface?.earth) {
      u.uCloudShift.value = fract(days * 0.006);
      // the cloud map is ~10 km per texel: it carries down to a few hundred km, then clears
      u.uCloudAmount.value = sys.settings.clouds ? smoothstep(90, 800, alt) : 0;
    }
    if (def.surface?.veil) u.uVeil.value = def.surface.veil.amount * smoothstep(40, 1800, alt);

    // ---- streaming tiles take over from the single texture as the disc grows
    let globeOn = false;
    if (def.tiles && sys.settings.streaming && this.pxR > (this.globeActive ? 36 : 48)) {
      this._ensureGlobe();
      const g = this.globe;
      if (g.hasTime) { this.liveDate = gibsDate(jd); g.setTime(this.liveDate); }
      if (!g.failedHard) {
        _q.copy(this.quat).invert();
        _v.copy(this.camRel).negate().applyQuaternion(_q).divide(this.oblate);
        this.group.updateMatrixWorld(true);
        _m4.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse).multiply(g.group.matrixWorld);
        g.update(_v, _m4, view.pixelScale * view.pixelRatio * sys.settings.tileDetail);
        globeOn = g.ready;
      }
    }
    this.globeActive = globeOn;
    if (this.globe) this.globe.setVisible(globeOn);
    // GIBS imagery already contains the real clouds, so hide the synthetic drifting cloud layer
    // while it is showing (otherwise fake clouds sit on top of real ones).
    if (def.surface?.earth && this.globe?.hasTime && globeOn) u.uCloudAmount.value = 0;
    // Keep the textured sphere under a Mercator globe (it fills the polar caps the tiles miss).
    this.mesh.visible = !globeOn || !!this.globe?.keepBase;
    if (this.pxR > 200 && !globeOn) this._requestHiRes();
    else if (this.pxR > 200 && def.tex?.nightHi) this._requestHiRes();

    if (this.atmo) {
      this.atmo.visible = this.pxR > 2.5 && sys.settings.atmosphere;
      const top = u.uTopR.value * 1.012;
      const inside = this.dist < top * 1.001;
      const m = this.atmo.material;
      if (m.side !== (inside ? THREE.BackSide : THREE.FrontSide)) { m.side = inside ? THREE.BackSide : THREE.FrontSide; m.depthTest = !inside; m.needsUpdate = true; }
      this.atmoUniforms.uToLocal.value.copy(u.uBodyRot.value).transpose();
      this.atmoUniforms.uDither.value = sys.frame % 64;
    }
    if (this.ring) {
      _q.copy(this.quat).invert();
      this.ringUniforms.uSunLocal.value.copy(this.sunDir).applyQuaternion(_q);
      this.ringUniforms.uCamLocal.value.copy(this.camRel).negate().applyQuaternion(_q);
      this.ring.visible = this.pxR > 1.2;
    }
  }

  _refreshSun(view) {
    const sys = this.sys;
    if (!this.built) this.build();
    const u = this.uniforms;
    u.uBodyRot.value.setFromMatrix4(_m4.makeRotationFromQuaternion(this.quat));
    u.uTime.value = sys.wallTime;
    this.mesh.visible = this.pxR > 0.35;
    this.corona.visible = this.group.visible && this.pxR > 1.5;

    // How much of the disc is in view, and how much air its light crosses on the way here.
    const sa = this.radius / this.dist;
    let visible = 1;
    const tint = _v2.set(1, 1, 1);
    for (const b of sys.bodies) {
      if (b === this || b.dist >= this.dist) continue;
      const ba = b.radius / b.dist;
      const cosSep = clamp(b.camRel.dot(this.camRel) / (b.dist * this.dist), -1, 1);
      const sep = Math.acos(cosSep);
      if (ba > sa * 0.02) visible *= 1 - discCoverage(sa, ba, sep);
      const at = b.def.atmosphere;
      if (at && cosSep > 0) {
        // optical depth of the camera -> Sun ray through this body's atmosphere
        const top = b.refRadius + at.top, R = b.refRadius;
        const perigee = b.dist * Math.sin(sep);
        let odR = 0, odM = 0;
        if (b.dist < top) {
          const mu = -cosSep; // zenith cosine of the Sun at the camera
          odR = opticalDepth(b.dist, mu, at.hR, R); odM = opticalDepth(b.dist, mu, at.hM, R);
        } else if (perigee < top && perigee > R * 0.98) {
          odR = 2 * at.hR * Math.exp(-(perigee - R) / at.hR) * chapman(perigee / at.hR, 0);
          odM = 2 * at.hM * Math.exp(-(perigee - R) / at.hM) * chapman(perigee / at.hM, 0);
        }
        if (odR + odM > 0) {
          const ext = at.betaMExt ?? at.betaM;
          tint.x *= Math.exp(-(at.betaR[0] * odR + ext[0] * odM));
          tint.y *= Math.exp(-(at.betaR[1] * odR + ext[1] * odM));
          tint.z *= Math.exp(-(at.betaR[2] * odR + ext[2] * odM));
        }
      }
    }
    this.visibleFraction = visible;

    // Glare keeps a roughly constant size on screen (it is an effect of the optics, not the
    // Sun) and dims with distance until, light-years out, the Sun is one star among many.
    // For another star the distance that counts is the one at which the Sun would look as
    // bright: a red dwarf has to be much nearer to dazzle.
    const dAU = this.dist / AU / Math.sqrt(this.lumVis);
    const near = smoothstep(0.012, 0.0025, sa);           // fades as the disc itself fills the view
    const far = Math.min(1.25, Math.pow(1 / Math.max(dAU, 0.3), 0.32)) * (1 - logstep(0.05 * LY / AU, 2.5 * LY / AU, dAU));
    const k = visible * far * sys.localFade * (sys.settings.glare ? 1 : 0);
    this.glare.visible = k * near > 0.002 && this.screen.inFront;
    const ang = (0.2 + 0.08 * near) * Math.min(1, 0.55 + 0.45 * far);   // angular half-size, radians
    this.glareUniforms.uSize.value = this.dist * Math.tan(ang);
    this.glareUniforms.uIntensity.value = 1.5 * k * near;
    this.glareUniforms.uColor.value.set(1.0, 0.95, 0.86).multiply(this.glow).multiply(tint);
    this.coronaUniforms.uIntensity.value = this.coronaGain * sys.localFade;
    u.uIntensity.value = this.surfaceGain;
  }

  /** Everything this body draws, switched off (its system has dropped out of view). */
  hide() {
    this.group.visible = false;
    this.pxR = 0;
    this.markerAlpha = this.labelAlpha = 0;
    this.screen.inFront = false;
    if (this.globe) this.globe.setVisible(false);
    for (const o of [this.corona, this.glare, this.ionTail, this.dustTail, this.coma]) if (o) o.visible = false;
  }
}
const _tmpF64 = new Float64Array(3);

// ============================================================================= SolarSystem
export class SolarSystem {
  /**
   * @param {object} o { scene, assets, settings, shared } as before, and for a system other than
   *   ours: defs (its bodies, in the format of src/data/bodies.js), origin (its centre of mass in
   *   the world frame, km), id, name, extent (how far its outermost member strays, km).
   */
  constructor({ scene, assets, settings, shared, defs = BODIES, origin = null, id = "sol", name = "Solar System", extent = 0 }) {
    this.scene = scene;
    this.assets = assets;
    this.settings = settings;
    this.shared = shared;             // uniforms shared across materials: pixel ratio, point scale
    this.id = id;
    this.name = name;
    this.home = !origin;              // ours: the world frame is centred on its star
    this.origin = Float64Array.from(origin ?? [0, 0, 0]);
    this.cam = new Float64Array(3);   // the camera, measured from the origin, km
    this.frame = 0;
    this.wallTime = 0;
    this.localFade = 1;
    this.active = true;
    this.dSun = 0;
    // Distances (from the origin, km) over which the system's bodies, then its dots and names,
    // dissolve as the camera leaves. Ours keeps the ranges it always had; a system with a
    // far-flung member (Proxima, a fifth of a light-year from Alpha Centauri) needs wider ones.
    this.fadeRange = [Math.max(0.4 * LY, 1.6 * extent), Math.max(6 * LY, 12 * extent)];
    this.markerRange = [Math.max(0.03 * LY, 2 * extent), Math.max(0.6 * LY, 12 * extent)];
    if (!this.home) this.fadeRange = [Math.max(0.25 * LY, 1.6 * extent), Math.max(3 * LY, 12 * extent)];
    this.bodies = defs.map((d) => new Body(d, this));
    this.byId = Object.fromEntries(this.bodies.map((b) => [b.id, b]));
    for (const b of this.bodies) {
      b.parent = b.def.parent ? this.byId[b.def.parent] : null;
      if (b.parent) b.parent.children.push(b);
      scene.add(b.group);
    }
    this.stars = this.bodies.filter((b) => b.type === "star");
    this.sun = this.stars[0];
    // a centre of mass that two stars circle is a place, not a thing: it is never drawn or listed
    this.shown = this.bodies.filter((b) => b.type !== "barycenter" && b.type !== "scale");
    // rulers: the orbit of one of our own planets drawn round another star, to show its size.
    // Only the circle and its name appear; there is nothing there to visit.
    this.rulers = this.bodies.filter((b) => b.type === "scale");
    this.orbitLines = [...this.shown, ...this.rulers].filter((b) => b.orbit).map((b) => new OrbitLine(b, this));
    this._buildMarkers();
  }

  _buildMarkers() {
    const n = this.bodies.length;
    const geo = new THREE.BufferGeometry();
    const color = new Float32Array(n * 3), size = new Float32Array(n);
    const sizes = { star: 7, planet: 5.5, dwarf: 4.6, moon: 3.8, asteroid: 3.4, comet: 3.6 };
    this.bodies.forEach((b, i) => {
      const c = hexVec(b.color ?? 0);
      // lift dark colours so every dot reads against black
      const m = Math.max(c.x, c.y, c.z, 1e-3), k = Math.max(1, 0.85 / m);
      color.set([c.x * k, c.y * k, c.z * k], i * 3);
      size[i] = sizes[b.type] ?? 4;
    });
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    this.markers = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: this.shared.uPixelRatio },
      vertexShader: GL.MARKER_VERT, fragmentShader: GL.MARKER_FRAG,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.markers.frustumCulled = false;
    this.markers.renderOrder = 7;
    this.scene.add(this.markers);
  }

  /** Advance every body to Julian date `jd`. */
  update(jd) {
    this.jd = jd;
    for (const b of this.bodies) {
      if (!b.orbit) continue; // the Sun
      const rel = b.orbit.update(jd);
      b.rel[0] = rel[0]; b.rel[1] = rel[1]; b.rel[2] = rel[2];
    }
    for (const b of this.bodies) {
      if (!b.parent) {
        // no parent but an orbit: a star (or a planet of two stars) circling the centre of mass
        if (b.orbit) { b.pos[0] = b.rel[0]; b.pos[1] = b.rel[1]; b.pos[2] = b.rel[2]; }
        continue;
      }
      const pp = b.parent.pos;
      b.pos[0] = pp[0] + b.rel[0]; b.pos[1] = pp[1] + b.rel[1]; b.pos[2] = pp[2] + b.rel[2];
      // Planet + big moon orbit their common centre: the planet's "orbit" is the barycentre's.
      const bc = b.def.barycenterOf;
      if (bc) {
        const m = this.byId[bc.moon].rel, f = 1 / (1 + bc.massRatio);
        b.pos[0] -= m[0] * f; b.pos[1] -= m[1] * f; b.pos[2] -= m[2] * f;
      }
      // A small moon of such a pair (Pluto's four) circles that common centre, not the planet.
      const pair = b.def.aboutBarycenter && b.parent.def.barycenterOf;
      if (pair) {
        const m = this.byId[pair.moon].rel, f = 1 / (1 + pair.massRatio);
        b.pos[0] += m[0] * f; b.pos[1] += m[1] * f; b.pos[2] += m[2] * f;
      }
    }
    for (const b of this.bodies) {
      b.updateOrientation(jd);
      this._light(b);
    }
  }

  /** Which star lights a body, from where and how strongly; and the next brightest, if any. */
  _light(b) {
    if (b.type === "star" || b.type === "barycenter") return;
    let s1 = null, f1 = -1, s2 = null, f2 = -1;
    for (const s of this.stars) {
      const dx = s.pos[0] - b.pos[0], dy = s.pos[1] - b.pos[1], dz = s.pos[2] - b.pos[2];
      const f = s.lum / (dx * dx + dy * dy + dz * dz || 1);
      if (f > f1) { s2 = s1; f2 = f1; s1 = s; f1 = f; } else if (f > f2) { s2 = s; f2 = f; }
    }
    if (!s1) return;
    let dx = s1.pos[0] - b.pos[0], dy = s1.pos[1] - b.pos[1], dz = s1.pos[2] - b.pos[2];
    let d = Math.hypot(dx, dy, dz) || 1;
    b.lightStar = s1;
    b.sunDist = d;
    b.sunDir.set(dx / d, dy / d, dz / d);
    b.sunRadius = s1.radius;
    // Real sunlight at Neptune is 900x fainter than at Earth; compress that to a gentle falloff
    // so every world is readable while the outer ones still feel dimmer. (A star of another
    // luminosity counts as the Sun at the distance where it would warm the body as much.)
    b.sunGain = clamp(Math.pow(d / AU, -0.13) * (s1.lum === 1 ? 1 : Math.pow(s1.lum, 0.065)), 0.55, 1.15);
    b.sunColor.copy(s1.daylight);
    if (!s2) return;
    // one star passing in front of the other dims its share of the light
    b.sunColor.multiplyScalar(1 - this.hiddenFraction(b.pos, s1));
    dx = s2.pos[0] - b.pos[0]; dy = s2.pos[1] - b.pos[1]; dz = s2.pos[2] - b.pos[2];
    d = Math.hypot(dx, dy, dz) || 1;
    b.sun2Dist = d;
    b.sun2Dir.set(dx / d, dy / d, dz / d);
    b.sun2Radius = s2.radius;
    // The second sun's real share is f2 / f1; its square root is used, in the spirit of the
    // compression above, so that a faint companion still casts a visible light of its own colour.
    b.sun2Color.copy(s2.daylight).multiplyScalar(b.sunGain * Math.min(1, Math.sqrt(f2 / f1)) * (1 - this.hiddenFraction(b.pos, s2)));
  }

  /**
   * How much of a star's disc is hidden, seen from a point (system coordinates, km), by the
   * system's other stars: what makes an eclipsing binary dip, and dims a planet's daylight when
   * one of its suns crosses the other.
   */
  hiddenFraction(p, star) {
    const sx = star.pos[0] - p[0], sy = star.pos[1] - p[1], sz = star.pos[2] - p[2];
    const ds = Math.hypot(sx, sy, sz);
    if (!(ds > star.radius)) return 0;
    const sa = Math.asin(star.radius / ds);
    let seen = 1;
    for (const o of this.stars) {
      if (o === star) continue;
      const ox = o.pos[0] - p[0], oy = o.pos[1] - p[1], oz = o.pos[2] - p[2];
      const d = Math.hypot(ox, oy, oz);
      if (d >= ds || d <= o.radius) continue;
      const dot = sx * ox + sy * oy + sz * oz;
      if (dot <= 0) continue;
      // angle between the two from the cross product: from light-years away they are a
      // millionth of a degree apart, far below what a cosine can tell from zero
      const cx = sy * oz - sz * oy, cy = sz * ox - sx * oz, cz = sx * oy - sy * ox;
      seen *= 1 - discCoverage(sa, Math.asin(o.radius / d), Math.atan2(Math.hypot(cx, cy, cz), dot));
    }
    return 1 - seen;
  }

  /**
   * Where the camera is, measured from this system's origin, and how much of the system shows.
   * Light-years from the Sun a world coordinate is a huge number, good only to metres or
   * kilometres, so while the camera is riding one of this system's own bodies its position is
   * rebuilt from that body's place in the system instead of by subtracting two such numbers.
   */
  locate(view) {
    const cam = this.cam, o = this.origin, nav = view.nav;
    const t = !this.home && nav && !nav.flight ? nav.target : null;
    if (t && t.system === this && nav.dist < 50 * LY) {
      t.local(cam);
      cam[0] += nav.dir.x * nav.dist; cam[1] += nav.dir.y * nav.dist; cam[2] += nav.dir.z * nav.dist;
    } else {
      const c = view.camPos;
      cam[0] = c[0] - o[0]; cam[1] = c[1] - o[1]; cam[2] = c[2] - o[2];
    }
    const dSun = Math.hypot(cam[0], cam[1], cam[2]);
    this.dSun = dSun;
    // the whole local scene dissolves as the camera leaves for the stars
    this.localFade = 1 - logstep(this.fadeRange[0], this.fadeRange[1], dSun);
    return this.localFade;
  }

  /** Stop drawing the whole system (the camera has left for somewhere else). */
  hide() {
    if (!this.active) return;
    this.active = false;
    for (const b of this.bodies) b.hide();
    this.markers.visible = false;
    for (const o of this.orbitLines) o.line.visible = false;
  }

  /** Camera-relative placement, level of detail, markers and orbit lines. */
  place(view, wallTime) {
    this.frame++;
    this.wallTime = wallTime;
    this.active = true;
    if (this.home) this.locate(view);
    const dSun = this.dSun;

    for (const b of this.bodies) b.place(view);
    for (const b of this.bodies) b.refresh(view, this.jd);

    // big discs that can hide things behind them
    const discs = this._discs ??= [];
    discs.length = 0;
    for (const b of this.bodies) if (b.pxR > 5 && b.screen.inFront) discs.push(b);
    const hidden = (b) => {
      for (const d of discs) {
        if (d === b || d.dist >= b.dist) continue;
        const dx = b.screen.x - d.screen.x, dy = b.screen.y - d.screen.y, r = d.pxR * 0.98;
        if (dx * dx + dy * dy < r * r) return true;
      }
      return false;
    };

    const pos = this.markers.geometry.attributes.position, alpha = this.markers.geometry.attributes.alpha;
    const s = this.settings;
    const fadeFar = 1 - logstep(this.markerRange[0], this.markerRange[1], dSun);
    // Our Sun keeps its name however far you go (main.js turns it into "you are here"); another
    // system's stars hand over to the one name of the system as it shrinks to a point.
    const starFar = this.home ? 1 : fadeFar;
    this.bodies.forEach((b, i) => {
      pos.setXYZ(i, b.camRel.x, b.camRel.y, b.camRel.z);
      let a = 1 - smoothstep(1.3, 3.6, b.pxR);
      let labelA = 1 - smoothstep(110, 260, b.pxR);
      // how large this body's orbit looks from here decides whether it earns a dot and a name
      if (b.orbit && b.type !== "star") {
        // (something passing through on an unbound path counts by how far out it now is)
        const size = b.orbit.open ? Math.max(b.orbit.a, b.sunDist) : b.orbit.a;
        const orbitPx = (size / Math.max(b.parent ? b.parent.dist : dSun, 1e-9)) * view.pixelScale;
        const lo = b.type === "moon" ? 9 : b.type === "planet" || b.type === "scale" ? 3 : 14, hi = lo * 3.2;
        const vis = smoothstep(lo, hi, orbitPx);
        a *= vis; labelA *= vis;
        b.orbitPx = orbitPx;
      }
      if ((b.type === "asteroid" && !s.showAsteroids) || (b.type === "comet" && !s.showComets)) { a = 0; labelA = 0; }
      if (b.type === "star") { a *= 0; labelA = 1 - smoothstep(110, 260, b.pxR); }
      if (b.type === "barycenter") { a = 0; labelA = 0; }
      if (b.type === "scale") a = 0;
      if (!b.screen.inFront || hidden(b)) { a = 0; labelA = 0; }
      b.markerAlpha = a * fadeFar * (s.showMarkers ? 1 : 0);
      b.labelAlpha = labelA * (b.type === "star" ? starFar : fadeFar);
      alpha.setX(i, b.markerAlpha);
    });
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
    this.markers.visible = fadeFar > 0.001;

    for (const o of this.orbitLines) o.update(view);
  }

  /** The body under a screen point, if any (generous hit areas for small dots). */
  pick(x, y) {
    let best = null, bestScore = Infinity;
    for (const b of this.shown) {
      if (!b.screen.inFront) continue;
      const shown = b.pxR > 0.6 || b.markerAlpha > 0.05;
      if (!shown) continue;
      const r = Math.max(b.pxR, 11);
      const d = Math.hypot(b.screen.x - x, b.screen.y - y);
      if (d > r) continue;
      // prefer what is nearer the cursor in its own terms, then what is closer to the camera
      const score = d / r + (b.pxR > 11 ? 0 : 0.5) + b.dist * 1e-16;
      if (score < bestScore) { bestScore = score; best = b; }
    }
    return best;
  }
}
