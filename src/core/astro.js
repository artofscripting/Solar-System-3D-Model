// Astronomy core: time, reference frames, Kepler orbits, body orientation, lunar theory.
//
// Pure math, no rendering dependencies (so it can be unit-tested under Node).
//
// World frame ("three frame"): the ecliptic J2000 frame relabelled for a Y-up renderer,
//     (x, y, z)_three = (X, Z, -Y)_ecliptic
// so +x is the vernal equinox, +y is the north ecliptic pole. It is a proper rotation, so
// handedness, cross products and rotation senses are all preserved.

import { AU, DEG, J2000, TAU, wrapPi } from "./units.js";

export const OBLIQUITY = 23.4392911 * DEG; // mean obliquity of the ecliptic at J2000

// ----------------------------------------------------------------------------- 3x3 matrices (row-major)
export const mat3 = {
  mul(a, b) {
    const o = new Float64Array(9);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    return o;
  },
  apply(m, v, out = new Float64Array(3)) {
    const x = v[0], y = v[1], z = v[2];
    out[0] = m[0] * x + m[1] * y + m[2] * z;
    out[1] = m[3] * x + m[4] * y + m[5] * z;
    out[2] = m[6] * x + m[7] * y + m[8] * z;
    return out;
  },
  transpose(m) {
    return Float64Array.of(m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]);
  },
  rotX(t) {
    const c = Math.cos(t), s = Math.sin(t);
    return Float64Array.of(1, 0, 0, 0, c, -s, 0, s, c);
  },
  rotY(t) {
    const c = Math.cos(t), s = Math.sin(t);
    return Float64Array.of(c, 0, s, 0, 1, 0, -s, 0, c);
  },
  rotZ(t) {
    const c = Math.cos(t), s = Math.sin(t);
    return Float64Array.of(c, -s, 0, s, c, 0, 0, 0, 1);
  },
  /** Rotation whose columns are the given (orthonormal) axes: maps local x/y/z onto them. */
  fromColumns(x, y, z) {
    return Float64Array.of(x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]);
  },
};

/** Rotation matrix -> quaternion [x, y, z, w]. */
export function quatFromMat3(m) {
  const m00 = m[0], m01 = m[1], m02 = m[2], m10 = m[3], m11 = m[4], m12 = m[5], m20 = m[6], m21 = m[7], m22 = m[8];
  const tr = m00 + m11 + m22;
  let x, y, z, w, s;
  if (tr > 0) {
    s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  return [x, y, z, w];
}

// ----------------------------------------------------------------------------- vectors
export const v3 = {
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  cross(a, b, out = new Float64Array(3)) {
    const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  },
  normalize(a, out = a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[0] = a[0] / l; out[1] = a[1] / l; out[2] = a[2] / l;
    return out;
  },
};

// ----------------------------------------------------------------------------- frames
export const ECL_TO_THREE = Float64Array.of(1, 0, 0, 0, 0, 1, 0, -1, 0);
export const THREE_TO_ECL = mat3.transpose(ECL_TO_THREE);
export const EQ_TO_ECL = mat3.rotX(-OBLIQUITY);
export const EQ_TO_THREE = mat3.mul(ECL_TO_THREE, EQ_TO_ECL);
// Galactic -> equatorial J2000 (transpose of the Hipparcos equatorial -> galactic matrix).
// Columns: direction of the galactic centre, of l = 90 deg, and of the north galactic pole.
export const GAL_TO_EQ = Float64Array.of(
  -0.0548755604162154, 0.4941094278755837, -0.8676661490190047,
  -0.873437090234885, -0.4448296299600112, -0.1980763734312015,
  -0.4838350155487132, 0.7469822444972189, 0.4559837761750669,
);
export const GAL_TO_THREE = mat3.mul(EQ_TO_THREE, GAL_TO_EQ);
// A galaxy model is authored "three style" (disc in the local xz plane, +y = north galactic
// pole, +x toward l = 0, -z toward l = 90). This rotates that local frame into the world.
export const GALAXY_LOCAL_TO_THREE = mat3.mul(GAL_TO_THREE, THREE_TO_ECL);

export const GALACTIC_NORTH = mat3.apply(GAL_TO_THREE, [0, 0, 1]);
export const GALACTIC_CENTER_DIR = mat3.apply(GAL_TO_THREE, [1, 0, 0]);
export const GALACTIC_ROTATION_DIR = mat3.apply(GAL_TO_THREE, [0, 1, 0]); // l = 90: the way the Sun orbits

/** Right ascension / declination (degrees) -> unit vector in the world frame. */
export function dirFromRaDec(raDeg, decDeg, out = new Float64Array(3)) {
  const a = raDeg * DEG, d = decDeg * DEG, cd = Math.cos(d);
  return mat3.apply(EQ_TO_THREE, [cd * Math.cos(a), cd * Math.sin(a), Math.sin(d)], out);
}
/** Galactic longitude / latitude (degrees) -> unit vector in the world frame. */
export function dirFromGalactic(lDeg, bDeg, out = new Float64Array(3)) {
  const l = lDeg * DEG, b = bDeg * DEG, cb = Math.cos(b);
  return mat3.apply(GAL_TO_THREE, [cb * Math.cos(l), cb * Math.sin(l), Math.sin(b)], out);
}
/**
 * North, east and line-of-sight unit vectors (world frame) at a direction on the sky: the
 * frame in which the orbits of things seen from here (binary stars, exoplanets) are measured.
 */
export function skyBasis(dir) {
  const pole = mat3.apply(EQ_TO_THREE, [0, 0, 1]);
  const E = v3.normalize(v3.cross(pole, dir));
  const N = v3.cross(dir, E);
  return { N, E, L: Float64Array.from(dir) };
}

// ----------------------------------------------------------------------------- time
export const jdFromMs = (ms) => ms / 86400000 + 2440587.5;
export const msFromJd = (jd) => (jd - 2440587.5) * 86400000;
/** Greenwich mean sidereal time in degrees (right ascension of the prime meridian). */
export const gmstDeg = (jd) => 280.46061837 + 360.98564736629 * (jd - J2000);

// ----------------------------------------------------------------------------- Kepler
/** Solve Kepler's equation E - e sin E = M for elliptical orbits (Danby's quartic method). */
export function solveKepler(M, e) {
  M = wrapPi(M);
  let E = M + 0.85 * e * Math.sign(Math.sin(M));
  for (let k = 0; k < 16; k++) {
    const s = Math.sin(E), c = Math.cos(E);
    const f = E - e * s - M, f1 = 1 - e * c, f2 = e * s, f3 = e * c;
    const d1 = -f / f1;
    const d2 = -f / (f1 + 0.5 * d1 * f2);
    const d3 = -f / (f1 + 0.5 * d2 * f2 + (d2 * d2 * f3) / 6);
    E += d3;
    if (Math.abs(d3) < 1e-13) break;
  }
  return E;
}

/** Solve the hyperbolic Kepler equation e sinh H - H = M (Newton's method from a safe start). */
export function solveKeplerHyperbolic(M, e) {
  let H = Math.asinh(M / e) || 0;
  if (Math.abs(M) > 6 * e) H = Math.sign(M) * Math.log((2 * Math.abs(M)) / e + 1.8);
  for (let k = 0; k < 40; k++) {
    const d = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1);
    H -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return H;
}

const GM_SUN = 1.32712440018e11; // km^3 / s^2

/**
 * A Keplerian orbit about a parent body. Positions are in km, in the world frame, relative
 * to the parent.
 *
 * Three element sets are supported:
 *   { kind: "planet", a, e, I, L, lp, ln }  JPL "approximate positions" form: each is
 *       [value at J2000, rate per Julian century]; a in AU, angles in degrees; L = mean
 *       longitude, lp = longitude of perihelion, ln = longitude of the ascending node.
 *   { kind: "kepler", a | aAU, e, i, node, argp, M, epoch, period }  fixed osculating
 *       elements: a in km (or aAU), angles in degrees, epoch as a Julian date, period in days.
 *       An unbound path round the Sun (e > 1, an interstellar visitor) is given by its
 *       perihelion instead: { qAU, e, i, node, argp, tp }, tp the Julian date it passed it.
 *   { kind: "sky", ...as "kepler", dir }  an orbit measured from here, as for binary stars and
 *       exoplanets: i is the tilt to the plane of the sky (90 = edge-on), node the position
 *       angle of the ascending node (from north through east), and the line of sight counts
 *       positive away from us, so a body is in front of its primary when its true anomaly plus
 *       argp is 270 degrees. `dir` is the unit vector from here to the system. In place of M
 *       and epoch it may give tp, the Julian date of periapsis.
 * The first two are referred to the ecliptic and equinox of J2000.
 */
export class Orbit {
  constructor(def) {
    this.def = def;
    this.a = 0; // semi-major axis, km (for an unbound path, the same length taken positive)
    this.b = 0; // semi-minor axis, km
    this.e = 0;
    this.E = 0; // eccentric anomaly now (hyperbolic anomaly on an unbound path)
    this.P = new Float64Array(3); // unit vector to periapsis
    this.Q = new Float64Array(3); // unit vector 90 deg ahead in the orbital plane
    this.N = new Float64Array(3); // orbit normal (angular momentum direction)
    this.pos = new Float64Array(3);
    this.periodDays = 0;
    this.open = false;            // true for a hyperbola: it comes once and leaves
    if (def.kind === "kepler" || def.kind === "sky") {
      this.e = def.e;
      this.open = def.e > 1;
      if (this.open) {
        this.a = (def.qAU * AU) / (def.e - 1);
        this.b = this.a * Math.sqrt(def.e * def.e - 1);
        this.rate = Math.sqrt(GM_SUN / this.a ** 3) * 86400;   // mean motion, radians per day
      } else {
        this.a = def.aAU !== undefined ? def.aAU * AU : def.a;
        this.b = this.a * Math.sqrt(1 - this.e * this.e);
        this.periodDays = def.period;
      }
      if (def.kind === "sky") this._skyBasis(def.dir, def.i * DEG, def.node * DEG, def.argp * DEG);
      else this._basis(def.i * DEG, def.node * DEG, def.argp * DEG);
    } else if (def.kind === "planet") {
      this.periodDays = (360 / def.L[1]) * 36525;
    }
  }

  /** Orbit axes from elements measured against the plane of the sky (see the class notes). */
  _skyBasis(dir, i, node, argp) {
    const { N, E, L } = skyBasis(dir);
    const ci = Math.cos(i), si = Math.sin(i), cO = Math.cos(node), sO = Math.sin(node), cw = Math.cos(argp), sw = Math.sin(argp);
    const A = cw * cO - sw * sO * ci, B = cw * sO + sw * cO * ci, C = sw * si;
    const F = -sw * cO - cw * sO * ci, G = -sw * sO + cw * cO * ci, H = cw * si;
    for (let k = 0; k < 3; k++) {
      this.P[k] = A * N[k] + B * E[k] + C * L[k];
      this.Q[k] = F * N[k] + G * E[k] + H * L[k];
    }
    v3.cross(this.P, this.Q, this.N);
  }

  _basis(i, node, argp) {
    const ci = Math.cos(i), si = Math.sin(i), cO = Math.cos(node), sO = Math.sin(node), cw = Math.cos(argp), sw = Math.sin(argp);
    const Px = cO * cw - sO * sw * ci, Py = sO * cw + cO * sw * ci, Pz = sw * si;
    const Qx = -cO * sw - sO * cw * ci, Qy = -sO * sw + cO * cw * ci, Qz = cw * si;
    const P = this.P, Q = this.Q;
    P[0] = Px; P[1] = Pz; P[2] = -Py;
    Q[0] = Qx; Q[1] = Qz; Q[2] = -Qy;
    v3.cross(P, Q, this.N);
  }

  /** Advance to Julian date `jd` and return the position relative to the parent. */
  update(jd) {
    const def = this.def;
    let M;
    if (def.kind === "planet") {
      const T = (jd - J2000) / 36525;
      const at = (p) => p[0] + p[1] * T;
      this.a = at(def.a) * AU;
      this.e = at(def.e);
      this.b = this.a * Math.sqrt(1 - this.e * this.e);
      const lp = at(def.lp), ln = at(def.ln);
      this._basis(at(def.I) * DEG, ln * DEG, (lp - ln) * DEG);
      M = (at(def.L) - lp) * DEG;
    } else if (this.open) {
      this.E = solveKeplerHyperbolic(this.rate * (jd - def.tp), this.e);
      return this._place();
    } else {
      M = ((def.M ?? 0) + (360 / def.period) * (jd - (def.epoch ?? def.tp))) * DEG;
    }
    this.E = solveKepler(M, this.e);
    return this._place();
  }

  _place() {
    const x = this.open ? this.a * (this.e - Math.cosh(this.E)) : this.a * (Math.cos(this.E) - this.e);
    const y = this.b * (this.open ? Math.sinh(this.E) : Math.sin(this.E));
    const P = this.P, Q = this.Q, p = this.pos;
    p[0] = P[0] * x + Q[0] * y;
    p[1] = P[1] * x + Q[1] * y;
    p[2] = P[2] * x + Q[2] * y;
    return p;
  }

  /** Direction of travel (unnormalised), for comet tails. */
  velocityDir(out = new Float64Array(3)) {
    const sx = -this.a * (this.open ? Math.sinh(this.E) : Math.sin(this.E)), sy = this.b * (this.open ? Math.cosh(this.E) : Math.cos(this.E));
    for (let k = 0; k < 3; k++) out[k] = this.P[k] * sx + this.Q[k] * sy;
    return out;
  }

  /**
   * For a body whose real position comes from elsewhere (the Moon's perturbed theory), set the
   * eccentric anomaly to the point of this mean ellipse nearest that position, so the drawn
   * orbit lines up with the body.
   */
  matchPosition(rel) {
    const nu = Math.atan2(v3.dot(rel, this.Q), v3.dot(rel, this.P));
    this.E = 2 * Math.atan2(Math.sqrt(1 - this.e) * Math.sin(nu / 2), Math.sqrt(1 + this.e) * Math.cos(nu / 2));
  }
}

// ----------------------------------------------------------------------------- the Moon
const EARTH_RADIUS_KM = 6378.14;

/**
 * Geocentric position of the Moon (km, world frame), from Paul Schlyter's compact lunar theory:
 * a mean ellipse plus the largest periodic perturbations (evection, variation, yearly
 * equation, ...). Good to a couple of arcminutes, which is enough to put solar and lunar
 * eclipses on the right dates and roughly the right places.
 *
 * Also fills `mean` (if given) with the mean orbital elements for drawing the orbit:
 * { a (km), e, i, node, argp } in degrees.
 */
export function moonPosition(jd, out = new Float64Array(3), mean = null) {
  const d = jd - 2451543.5;
  const N = (125.1228 - 0.0529538083 * d) * DEG;
  const i = 5.1454 * DEG;
  const w = (318.0634 + 0.1643573223 * d) * DEG;
  const a = 60.2666;
  const e = 0.0549;
  const M = (115.3654 + 13.0649929509 * d) * DEG;
  const Ms = (356.047 + 0.9856002585 * d) * DEG; // Sun's mean anomaly
  const ws = (282.9404 + 4.70935e-5 * d) * DEG; // Sun's argument of perihelion
  const E = solveKepler(M, e);
  const xv = a * (Math.cos(E) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  let r = Math.hypot(xv, yv);
  const u = v + w;
  const xh = r * (Math.cos(N) * Math.cos(u) - Math.sin(N) * Math.sin(u) * Math.cos(i));
  const yh = r * (Math.sin(N) * Math.cos(u) + Math.cos(N) * Math.sin(u) * Math.cos(i));
  const zh = r * Math.sin(u) * Math.sin(i);
  let lon = Math.atan2(yh, xh);
  let lat = Math.atan2(zh, Math.hypot(xh, yh));

  const Ls = Ms + ws; // Sun's mean longitude
  const Lm = M + w + N; // Moon's mean longitude
  const D = Lm - Ls; // mean elongation
  const F = Lm - N; // argument of latitude
  const s = Math.sin, c = Math.cos;
  lon += DEG * (
    -1.274 * s(M - 2 * D) + 0.658 * s(2 * D) - 0.186 * s(Ms) - 0.059 * s(2 * M - 2 * D)
    - 0.057 * s(M - 2 * D + Ms) + 0.053 * s(M + 2 * D) + 0.046 * s(2 * D - Ms) + 0.041 * s(M - Ms)
    - 0.035 * s(D) - 0.031 * s(M + Ms) - 0.015 * s(2 * F - 2 * D) + 0.011 * s(M - 4 * D));
  lat += DEG * (
    -0.173 * s(F - 2 * D) - 0.055 * s(M - F - 2 * D) - 0.046 * s(M + F - 2 * D)
    + 0.033 * s(F + 2 * D) + 0.017 * s(2 * M + F));
  r += -0.58 * c(M - 2 * D) - 0.46 * c(2 * D);

  // The theory is referred to the equinox of date; precess the longitude back to J2000.
  lon -= 3.82394e-5 * DEG * d;

  const rk = r * EARTH_RADIUS_KM, cl = Math.cos(lat);
  const X = rk * cl * Math.cos(lon), Y = rk * cl * Math.sin(lon), Z = rk * Math.sin(lat);
  out[0] = X; out[1] = Z; out[2] = -Y;
  if (mean) {
    mean.a = a * EARTH_RADIUS_KM; mean.e = e; mean.i = 5.1454;
    mean.node = (N - 3.82394e-5 * DEG * d) / DEG; mean.argp = w / DEG;
  }
  return out;
}

// ----------------------------------------------------------------------------- orientation
/**
 * Static part of a body's orientation from its IAU north pole (right ascension and declination,
 * degrees): the quaternion [x, y, z, w] that takes the body's local frame (y = north pole,
 * +x = prime meridian at W = 0, as textured spheres are laid out) into the world frame.
 * The full orientation is this followed by a spin of W about local +y.
 */
export function poleQuaternion(raDeg, decDeg) {
  const m = mat3.mul(mat3.mul(mat3.mul(EQ_TO_THREE, mat3.rotZ((raDeg + 90) * DEG)), mat3.rotX((90 - decDeg) * DEG)), THREE_TO_ECL);
  return quatFromMat3(m);
}

/** Orientation with local +x along `xAxis` and local +y as close to `yAxis` as possible. */
export function quatFromAxes(xAxis, yAxis) {
  const x = v3.normalize(Float64Array.from(xAxis));
  const z = v3.normalize(v3.cross(x, yAxis));
  const y = v3.cross(z, x);
  return quatFromMat3(mat3.fromColumns(x, y, z));
}

/** Prime-meridian angle W in radians for a linear IAU model W = w0 + rate * d (degrees, days from J2000). */
export const spinAngle = (w0, rate, jd) => ((((w0 + rate * (jd - J2000)) % 360) + 360) % 360) * DEG;

export { TAU };
