// Colour of thermal radiation.
//
// A Planck spectrum integrated against the CIE 1931 colour-matching functions (the analytic
// fit of Wyman, Sloan & Shirley 2013) and converted to linear sRGB. Pure math, no rendering
// dependencies. Chromaticities agree with the published Planckian locus to 1e-3 above 2000 K.

const lobe = (x, mu, s1, s2) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
const xbar = (l) => 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
const ybar = (l) => 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
const zbar = (l) => 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);

const C2 = 1.438776877e7; // second radiation constant, nm K

/** CIE XYZ of a black body at T kelvin, on an arbitrary but consistent absolute scale. */
export function planckXYZ(T) {
  let X = 0, Y = 0, Z = 0;
  for (let l = 360; l <= 830; l += 2) {
    const B = 1 / (Math.pow(l / 1000, 5) * Math.expm1(C2 / (l * T)));
    X += B * xbar(l); Y += B * ybar(l); Z += B * zbar(l);
  }
  return [X, Y, Z];
}

const Y_REF = planckXYZ(6500)[1];

/** Natural log of the visible-band luminance of a black body, relative to one at 6500 K. */
export const blackbodyLogLum = (T) => Math.log(planckXYZ(T)[1] / Y_REF);

/** Linear sRGB colour of a black body at unit luminance (out-of-gamut reds clipped). */
export function blackbodyRgb(T) {
  const [X, Y, Z] = planckXYZ(T);
  const x = X / Y, z = Z / Y;
  let r = 3.2404542 * x - 1.5371385 - 0.4985314 * z;
  let g = -0.969266 * x + 1.8760108 + 0.041556 * z;
  let b = 0.0556434 * x - 0.2040259 + 1.0572252 * z;
  r = Math.max(r, 0); g = Math.max(g, 0); b = Math.max(b, 0);
  const lum = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  return [r / lum, g / lum, b / lum];
}

export const BLACKBODY_T0 = 800, BLACKBODY_T1 = 100000;

/**
 * Lookup table over ln(T) from 800 K to 100,000 K: rgb = colour at unit luminance,
 * a = ln(luminance / luminance at 6500 K). Returns a Float32Array of n * 4.
 */
export function blackbodyTable(n = 256) {
  const out = new Float32Array(n * 4), l0 = Math.log(BLACKBODY_T0), l1 = Math.log(BLACKBODY_T1);
  for (let i = 0; i < n; i++) {
    const T = Math.exp(l0 + ((l1 - l0) * i) / (n - 1));
    const c = blackbodyRgb(T);
    out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = blackbodyLogLum(T);
  }
  return out;
}
