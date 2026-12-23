// Units and formatting.
//
// The whole simulation is computed in kilometres, in double precision, in one heliocentric
// frame. Rendering is always camera-relative (the camera sits at the origin of each scene), so
// the GPU only ever sees small numbers near the viewer, whatever the scale.

export const AU = 149597870.7; // km
export const LY = 9.4607304725808e12; // km
export const PC = 3.0856775814913673e13; // km
export const LY_PER_PC = PC / LY;
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const J2000 = 2451545.0; // Julian date of 2000-01-01 12:00 TT
export const DAY_MS = 86400000;

export const R_SUN = 695700; // km

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const saturate = (x) => clamp(x, 0, 1);
export function smoothstep(a, b, x) {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** smoothstep on a logarithmic axis: 0 below `a`, 1 above `b` (both > 0). */
export function logstep(a, b, x) {
  if (x <= 0) return 0;
  return smoothstep(Math.log(a), Math.log(b), Math.log(x));
}
export const wrapPi = (a) => a - TAU * Math.round(a / TAU);

const nf = (digits) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const NF0 = nf(0);
const NF1 = nf(1);
const NF2 = nf(2);

function sig(x) {
  const a = Math.abs(x);
  return a >= 100 ? NF0.format(x) : a >= 10 ? NF1.format(x) : NF2.format(x);
}

/** Human-readable distance, switching units with scale: km, AU, light-years, kly, Mly, Gly. */
export function formatDistance(km) {
  const a = Math.abs(km);
  if (a < 1) return `${NF0.format(km * 1000)} m`;
  if (a < 1e6) return `${sig(km)} km`;
  if (a < 0.02 * AU) return `${sig(km / 1e6)} million km`;
  if (a < 0.1 * LY) return `${sig(km / AU)} AU`;
  const ly = km / LY;
  const al = Math.abs(ly);
  if (al < 1e4) return `${sig(ly)} light-years`;
  if (al < 1e6) return `${sig(ly / 1e3)} thousand light-years`;
  if (al < 1e9) return `${sig(ly / 1e6)} million light-years`;
  if (al < 1e12) return `${sig(ly / 1e9)} billion light-years`;
  if (al < 1e15) return `${sig(ly / 1e12)} trillion light-years`;
  return `${sig(ly / 1e15)} quadrillion light-years`;
}

/** Compact version for tight UI spots. */
export function formatDistanceShort(km) {
  const a = Math.abs(km);
  if (a < 1) return `${NF0.format(km * 1000)} m`;
  if (a < 1e6) return `${sig(km)} km`;
  if (a < 0.02 * AU) return `${sig(km / 1e6)}M km`;
  if (a < 0.1 * LY) return `${sig(km / AU)} AU`;
  const ly = km / LY;
  const al = Math.abs(ly);
  if (al < 1e4) return `${sig(ly)} ly`;
  if (al < 1e6) return `${sig(ly / 1e3)} kly`;
  if (al < 1e9) return `${sig(ly / 1e6)} Mly`;
  if (al < 1e12) return `${sig(ly / 1e9)} Gly`;
  return `${sig(ly / 1e12)} trillion ly`;
}

/** "Nice" round length (1, 2 or 5 x 10^n in a sensible unit) not exceeding `km`, for a scale bar. */
export function niceScale(km) {
  const units = [
    [1e-3, "m"], [1, "km"], [AU, "AU"], [LY, "ly"], [LY * 1e3, "kly"], [LY * 1e6, "Mly"], [LY * 1e9, "Gly"], [LY * 1e12, "trillion ly"],
  ];
  let unit = units[0];
  for (const u of units) if (km >= u[0] * 0.999) unit = u;
  // km -> million km reads better than "100,000,000 km" but AU takes over well before that matters
  const v = km / unit[0];
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p >= 5 ? 5 : v / p >= 2 ? 2 : 1;
  const value = m * p;
  return { km: value * unit[0], label: `${NF0.format(value)} ${unit[1]}` };
}

export function formatDuration(seconds) {
  const a = Math.abs(seconds);
  if (a < 60) return `${sig(seconds)} s`;
  if (a < 3600) return `${sig(seconds / 60)} min`;
  if (a < 86400) return `${sig(seconds / 3600)} h`;
  if (a < 86400 * 365.25) return `${sig(seconds / 86400)} days`;
  return `${sig(seconds / (86400 * 365.25))} years`;
}
