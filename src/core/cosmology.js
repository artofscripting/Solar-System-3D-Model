// Cosmology for what lies beyond the horizon.
//
// A standard LambdaCDM background relates distance to epoch: how far light has travelled since
// the universe was a given age. One more number, the curvature of space, turns "our universe
// is a bubble" from a cartoon into a map with definite proportions (see the bubble map below).
//
// Pure math, no rendering dependencies (so it can be checked under Node).

const C_KM_S = 299792.458;
const LY_PER_MPC = 3.2615637769e6;

// Planck 2018 (TT,TE,EE+lowE+lensing+BAO)
export const H0 = 67.66;          // km/s/Mpc
export const OMEGA_M = 0.3111;    // matter
export const OMEGA_R = 9.14e-5;   // photons at 2.7255 K plus three light neutrino species
/**
 * Curvature, Omega_K = 1 - Omega_total. Measured to be zero within the errors: Planck with BAO
 * gives 0.0007 +- 0.0037 (95%), DESI's 2025 BAO with the CMB 0.0021 +- 0.0011. A universe born
 * as a bubble must have Omega_K > 0 (negatively curved, "open" space), so the map is drawn for
 * a value near the top of what those measurements allow. Smaller values push everything on
 * the map farther away: this is about as near as the bubble's wall can be, not where it is.
 */
export const OMEGA_K = 0.002;
export const OMEGA_L = 1 - OMEGA_M - OMEGA_R - OMEGA_K;

export const HUBBLE_RADIUS_LY = (C_KM_S / H0) * LY_PER_MPC;   // c / H0
export const HUBBLE_TIME_GYR = HUBBLE_RADIUS_LY / 1e9;        // 1 / H0
/** Radius of curvature of space today. */
export const CURVATURE_RADIUS_LY = HUBBLE_RADIUS_LY / Math.sqrt(OMEGA_K);

// ----------------------------------------------------------------------------- background
// With a = 1 / (1 + z), the Friedmann equation is H = H0 sqrt(F(a)) / a^2, where
const F = (a) => OMEGA_R + a * (OMEGA_M + a * (OMEGA_K + a * a * OMEGA_L));
// so light covers a comoving distance (c/H0) da / sqrt(F) while the universe grows by da, and
// a time (1/H0) a da / sqrt(F) passes. Both are tabulated on a grid uniform in s = sqrt(a),
// which resolves the radiation era without wasting points on the present.
const N = 4096;
const DIST = new Float64Array(N + 1);   // comoving distance covered from a = 0 up to a, units of c/H0
const TIME = new Float64Array(N + 1);   // age at a, units of 1/H0
{
  const h = 1 / N, fd = (s) => (2 * s) / Math.sqrt(F(s * s)), ft = (s) => (2 * s * s * s) / Math.sqrt(F(s * s));
  for (let i = 0; i < N; i++) {
    const s0 = i * h, s1 = s0 + h, sm = s0 + h / 2;   // Simpson's rule on each cell
    DIST[i + 1] = DIST[i] + (h / 6) * (fd(s0) + 4 * fd(sm) + fd(s1));
    TIME[i + 1] = TIME[i] + (h / 6) * (ft(s0) + 4 * ft(sm) + ft(s1));
  }
}
function table(T, a) {
  const x = Math.sqrt(Math.min(Math.max(a, 0), 1)) * N, i = Math.min(N - 1, Math.floor(x));
  return T[i] + (T[i + 1] - T[i]) * (x - i);
}

/** Comoving distance light has covered since the scale factor was `a` (light-years). */
export const lookbackDistance = (a) => HUBBLE_RADIUS_LY * (DIST[N] - table(DIST, a));
/** Age of the universe when the scale factor was `a` (billions of years). */
export const ageGyr = (a) => HUBBLE_TIME_GYR * table(TIME, a);
/** Inverse of lookbackDistance: the scale factor at which light now arriving from `ly` away set out. */
export function scaleFactorAt(ly) {
  const want = DIST[N] - ly / HUBBLE_RADIUS_LY;
  if (want <= 0) return 0;
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (DIST[m] < want) lo = m; else hi = m; }
  const s = (lo + (want - DIST[lo]) / (DIST[hi] - DIST[lo])) / N;
  return s * s;
}

export const AGE_GYR = ageGyr(1);
/** Particle horizon: how far away the most distant thing we could have seen is now. */
export const PARTICLE_HORIZON_LY = lookbackDistance(0);
/** Event horizon: light leaving now from beyond this distance never arrives. */
export const EVENT_HORIZON_LY = (() => {
  // the same integral from a = 1 to infinity, with u = 1 / a
  const n = 2048, h = 1 / n, f = (u) => (u > 0 ? 1 / (u * u * Math.sqrt(F(1 / u))) : 1 / Math.sqrt(OMEGA_L));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (h / 6) * (f(i * h) + 4 * f((i + 0.5) * h) + f((i + 1) * h));
  return HUBBLE_RADIUS_LY * sum;
})();
/** The most that will ever be visible from here, however long we wait. */
export const FUTURE_VISIBILITY_LY = PARTICLE_HORIZON_LY + EVENT_HORIZON_LY;
export const A_RECOMBINATION = 1 / 1090;   // when the microwave background was released

// ----------------------------------------------------------------------------- history of starlight
/** Cosmic star-formation rate per comoving volume (Madau & Dickinson 2014), solar masses / yr / Mpc^3. */
export const starFormationRate = (z) => (0.015 * Math.pow(1 + z, 2.7)) / (1 + Math.pow((1 + z) / 2.9, 5.6));
const STARS = new Float64Array(N + 1);  // stars formed by scale factor a, as a running integral over time
for (let i = 0; i < N; i++) {
  const a0 = (i / N) ** 2, a1 = ((i + 1) / N) ** 2;
  STARS[i + 1] = STARS[i] + 0.5 * (starFormationRate(a0 > 0 ? 1 / a0 - 1 : 1e9) + starFormationRate(1 / a1 - 1)) * (TIME[i + 1] - TIME[i]);
}
/** Fraction of today's stars that had formed by scale factor `a`. */
export const starsFormed = (a) => table(STARS, a) / STARS[N];

// ----------------------------------------------------------------------------- the bubble map
// In eternal inflation our universe is the inside of a bubble that nucleated in inflating
// space (Coleman & De Luccia 1980). The inside is an open Friedmann universe: its surfaces of
// constant cosmic time are infinite hyperboloids that fit inside the bubble because each one
// curls up toward the wall and only reaches it "at infinity". No single moment of cosmic time
// can therefore be seen from outside. A flat cut through the bubble (one moment of the
// outside's time, the only kind of picture that can show the wall) crosses every one of those
// hyperboloids: old at the centre, younger outward, the Big Bang just inside the wall.
//
// Quantitatively: with conformal time eta and hyperbolic radius chi (both in units of the
// curvature radius), T = e^eta cosh(chi), rho = e^eta sinh(chi) turns the open universe into
// the interior of a light cone in flat coordinates, with the wall on the cone rho = T. On the
// cut T = const through our here-and-now, a point at map radius r (scaled to agree with our
// own rulers nearby) has conformal time  eta - eta_now = ln(1 - r^2 / Rc^2) / 2,  so it shows
// the universe as it was when light now reaching us from a comoving distance
//     D = -(Rc / 2) ln(1 - r^2 / Rc^2)
// set out. Close to home D ~ r^2 / 2Rc is tiny: at our horizon the map is 0.7% from true
// scale and shows space about three billion years younger. The wall itself sits at r = Rc.

/** Map radius of the shell that shows the epoch light from comoving distance `ly` set out. */
export const mapRadius = (ly) => CURVATURE_RADIUS_LY * Math.sqrt(1 - Math.exp((-2 * ly) / CURVATURE_RADIUS_LY));
/** The inverse: how far back, as a light-travel distance, the map shows at radius `r`. */
export const mapLookback = (r) => -0.5 * CURVATURE_RADIUS_LY * Math.log(1 - Math.min(0.999999, (r / CURVATURE_RADIUS_LY) ** 2));
/** Scale factor of the universe shown at map radius `r` (1 at the centre, 0 at the Big Bang shell). */
export const mapScaleFactor = (r) => scaleFactorAt(mapLookback(r));

/** Map radius of the wall, and of the shells where the Big Bang ends and the fog of plasma clears. */
export const BUBBLE = {
  wall: CURVATURE_RADIUS_LY,
  bigBang: mapRadius(PARTICLE_HORIZON_LY),
  recombination: mapRadius(lookbackDistance(A_RECOMBINATION)),
};
