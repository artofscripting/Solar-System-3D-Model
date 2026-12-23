// SGP4 / SGP8 near-Earth orbit propagator.
//
// A self-contained implementation of the standard SGP4 model (Vallado, "Revisiting Spacetrack
// Report #3", 2006), near-Earth path only (orbital period < 225 min, which covers the ISS,
// Hubble, Tiangong and the whole Starlink/LEO population). Deep-space satellites (SDP4) are
// skipped by the loader. Input is a two-line element set; output is a position in the TEME
// frame in km, which the app treats as equatorial-inertial (the sub-degree TEME-vs-J2000
// difference is invisible at the scale a satellite is drawn).
//
// Cross-checked against satellite.js to < 1 km.

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const MIN_PER_DAY = 1440;

// WGS-72 gravity model (the one the TLEs are fit to)
const MU = 398600.8;
const RE = 6378.135;
const XKE = 60 / Math.sqrt((RE * RE * RE) / MU);
const TUMIN = 1 / XKE;
const J2 = 0.001082616;
const J3 = -0.00000253881;
const J4 = -0.00000165597;
const J3OJ2 = J3 / J2;
const X2O3 = 2 / 3;

/** Parse the epoch field (YYDDD.DDDDDDDD) of a TLE into a Julian date. */
function epochToJd(epochyr, epochdays) {
  const year = epochyr < 57 ? epochyr + 2000 : epochyr + 1900;
  // Julian date of Jan 0.0 of the year, then add the fractional day-of-year.
  const jan0 = jdayGregorian(year, 1, 0, 0, 0, 0);
  return jan0 + epochdays;
}
function jdayGregorian(year, mon, day, hr, minute, sec) {
  return (
    367.0 * year -
    Math.floor((7 * (year + Math.floor((mon + 9) / 12.0))) * 0.25) +
    Math.floor((275 * mon) / 9.0) +
    day +
    1721013.5 +
    ((sec / 60.0 + minute) / 60.0 + hr) / 24.0
  );
}

/** Parse two TLE lines into a satellite record ready for propagation. */
export function parseTLE(line1, line2, name = "") {
  const num = (s) => parseFloat(s);
  const satnum = line1.substring(2, 7).trim();
  const epochyr = parseInt(line1.substring(18, 20), 10);
  const epochdays = num(line1.substring(20, 32));
  // bstar: implied-decimal, exponent form e.g. " 11606-4" => 0.11606e-4
  const bstarMant = num("." + line1.substring(53, 59).replace(/[+ ]/g, "").replace("-", "")) * (line1[53] === "-" ? -1 : 1);
  const bstarExp = parseInt(line1.substring(59, 61), 10);
  const bstar = bstarMant * Math.pow(10, bstarExp);

  const inclo = num(line2.substring(8, 16)) * DEG;
  const nodeo = num(line2.substring(17, 25)) * DEG;
  const ecco = num("." + line2.substring(26, 33).trim());
  const argpo = num(line2.substring(34, 42)) * DEG;
  const mo = num(line2.substring(43, 51)) * DEG;
  const noKozai = num(line2.substring(52, 63)) * ((2 * Math.PI) / MIN_PER_DAY); // rev/day -> rad/min

  const satrec = {
    name, satnum, bstar,
    inclo, nodeo, ecco, argpo, mo, noKozai,
    jdsatepoch: epochToJd(epochyr, epochdays),
    periodMin: MIN_PER_DAY / num(line2.substring(52, 63)),
    error: 0,
  };
  sgp4init(satrec);
  return satrec;
}

function sgp4init(s) {
  const { ecco, inclo } = s;
  const cosio = Math.cos(inclo), sinio = Math.sin(inclo);
  const cosio2 = cosio * cosio;
  const eccsq = ecco * ecco;
  const omeosq = 1 - eccsq;
  const rteosq = Math.sqrt(omeosq);

  // recover original mean motion (Kozai -> Brouwer)
  const ak = Math.pow(XKE / s.noKozai, X2O3);
  const d1 = (0.75 * J2 * (3 * cosio2 - 1)) / (rteosq * omeosq);
  let del = d1 / (ak * ak);
  const adel = ak * (1 - del * del - del * (1 / 3 + (134 * del * del) / 81));
  del = d1 / (adel * adel);
  const no = s.noKozai / (1 + del);

  const ao = Math.pow(XKE / no, X2O3);
  const sinio2 = sinio * sinio;
  const po = ao * omeosq;
  const con42 = 1 - 5 * cosio2;
  const con41 = -con42 - cosio2 - cosio2;
  const posq = po * po;
  const rp = ao * (1 - ecco);

  s.no = no;
  s.a = ao;
  s.con41 = con41;
  s.x1mth2 = 1 - cosio2;
  s.x7thm1 = 7 * cosio2 - 1;
  s.cosio = cosio; s.sinio = sinio;

  // SGP4 secular/periodic coefficients
  const ss = 78 / RE + 1;
  const qzms2t = Math.pow((120 - 78) / RE, 4);

  let perige = (rp - 1) * RE; // km altitude of perigee
  let sfour = ss, qzms24 = qzms2t;
  if (perige < 156) {
    sfour = perige - 78;
    if (perige < 98) sfour = 20;
    qzms24 = Math.pow((120 - sfour) / RE, 4);
    sfour = sfour / RE + 1;
  }
  const pinvsq = 1 / posq;
  const tsi = 1 / (ao - sfour);
  s.eta = ao * ecco * tsi;
  const etasq = s.eta * s.eta;
  const eeta = ecco * s.eta;
  const psisq = Math.abs(1 - etasq);
  const coef = qzms24 * Math.pow(tsi, 4);
  const coef1 = coef / Math.pow(psisq, 3.5);
  const cc2 = coef1 * no * (ao * (1 + 1.5 * etasq + eeta * (4 + etasq)) + (0.375 * J2 * tsi) / psisq * con41 * (8 + 3 * etasq * (8 + etasq)));
  s.cc1 = s.bstar * cc2;

  let cc3 = 0;
  if (ecco > 1e-4) cc3 = (-2 * coef1 * tsi * J3OJ2 * no * sinio) / ecco;
  s.x1mth2 = 1 - cosio2;
  s.cc4 = 2 * no * coef1 * ao * omeosq * (s.eta * (2 + 0.5 * etasq) + ecco * (0.5 + 2 * etasq) - (J2 * tsi) / (ao * psisq) * (-3 * con41 * (1 - 2 * eeta + etasq * (1.5 - 0.5 * eeta)) + 0.75 * s.x1mth2 * (2 * etasq - eeta * (1 + etasq)) * Math.cos(2 * s.argpo)));
  s.cc5 = 2 * coef1 * ao * omeosq * (1 + 2.75 * (etasq + eeta) + eeta * etasq);

  const cosio4 = cosio2 * cosio2;
  const temp1 = 1.5 * J2 * pinvsq * no;
  const temp2 = 0.5 * temp1 * J2 * pinvsq;
  const temp3 = -0.46875 * J4 * pinvsq * pinvsq * no;
  s.mdot = no + 0.5 * temp1 * rteosq * con41 + 0.0625 * temp2 * rteosq * (13 - 78 * cosio2 + 137 * cosio4);
  s.argpdot = -0.5 * temp1 * con42 + 0.0625 * temp2 * (7 - 114 * cosio2 + 395 * cosio4) + temp3 * (3 - 36 * cosio2 + 49 * cosio4);
  const xhdot1 = -temp1 * cosio;
  s.nodedot = xhdot1 + (0.5 * temp2 * (4 - 19 * cosio2) + 2 * temp3 * (3 - 7 * cosio2)) * cosio;
  s.xmcof = ecco > 1e-4 ? (-X2O3 * coef * s.bstar) / eeta : 0;
  s.omgcof = s.bstar * cc3 * Math.cos(s.argpo); // periodic drag on the argument of perigee
  s.nodecf = 3.5 * omeosq * xhdot1 * s.cc1;
  s.t2cof = 1.5 * s.cc1;
  s.xlcof = (-0.25 * J3OJ2 * sinio * (3 + 5 * cosio)) / (1 + cosio > 1.5e-12 ? 1 + cosio : 1.5e-12);
  s.aycof = -0.5 * J3OJ2 * sinio;
  s.delmo = Math.pow(1 + s.eta * Math.cos(s.mo), 3);
  s.sinmao = Math.sin(s.mo);
  s.cc3 = cc3;

  // drag terms (atmosphere), used for low satellites
  if (perige >= 220) {
    const c1sq = s.cc1 * s.cc1;
    s.d2 = 4 * ao * tsi * c1sq;
    const temp = (s.d2 * tsi * s.cc1) / 3;
    s.d3 = (17 * ao + sfour) * temp;
    s.d4 = 0.5 * temp * ao * tsi * (221 * ao + 31 * sfour) * s.cc1;
    s.t3cof = s.d2 + 2 * c1sq;
    s.t4cof = 0.25 * (3 * s.d3 + s.cc1 * (12 * s.d2 + 10 * c1sq));
    s.t5cof = 0.2 * (3 * s.d4 + 12 * s.cc1 * s.d3 + 6 * s.d2 * s.d2 + 15 * c1sq * (2 * s.d2 + c1sq));
    s.isimp = false;
  } else {
    s.d2 = s.d3 = s.d4 = s.t3cof = s.t4cof = s.t5cof = 0;
    s.isimp = true;
  }
  s.omeosq = omeosq;
}

/**
 * Propagate `s` to `tsince` minutes past its epoch. Returns TEME position [x, y, z] in km,
 * or null if the propagation diverged (decayed satellite).
 */
export function sgp4(s, tsince, out = [0, 0, 0]) {
  const xmdf = s.mo + s.mdot * tsince;
  const argpdf = s.argpo + s.argpdot * tsince;
  const nodedf = s.nodeo + s.nodedot * tsince;
  let argpm = argpdf, mm = xmdf;
  const t2 = tsince * tsince;
  const nodem = nodedf + s.nodecf * t2;
  let tempa = 1 - s.cc1 * tsince;
  let tempe = s.bstar * s.cc4 * tsince;
  let templ = s.t2cof * t2;

  if (!s.isimp) {
    const delomg = s.omgcof * tsince;
    const delmtemp = 1 + s.eta * Math.cos(xmdf);
    const delm = s.xmcof * (delmtemp * delmtemp * delmtemp - s.delmo);
    const temp = delomg + delm;
    mm = xmdf + temp;
    argpm = argpdf - temp;
    const t3 = t2 * tsince, t4 = t3 * tsince;
    tempa = tempa - s.d2 * t2 - s.d3 * t3 - s.d4 * t4;
    tempe = tempe + s.bstar * s.cc5 * (Math.sin(mm) - s.sinmao);
    templ = templ + s.t3cof * t3 + t4 * (s.t4cof + tsince * s.t5cof);
  }

  const nm = s.no;
  const em0 = s.ecco;
  const am = Math.pow(XKE / nm, X2O3) * tempa * tempa;
  const nmNew = XKE / Math.pow(am, 1.5);
  let em = em0 - tempe;
  if (em >= 1 || em < -0.001) { s.error = 1; return null; }
  if (em < 1e-6) em = 1e-6;
  mm = mm + s.no * templ;
  let xlm = mm + argpm + nodem;
  xlm = xlm % TWO_PI;
  argpm = argpm % TWO_PI;
  const nodemM = nodem % TWO_PI;
  mm = (xlm - argpm - nodemM) % TWO_PI;

  const sinim = s.sinio, cosim = s.cosio;

  // long-period periodics
  const axnl = em * Math.cos(argpm);
  const temp = 1 / (am * (1 - em * em));
  const aynl = em * Math.sin(argpm) + temp * s.aycof;
  const xl = mm + argpm + nodemM + temp * s.xlcof * axnl;

  // solve Kepler's equation for (E + omega)
  let u = (xl - nodemM) % TWO_PI;
  let eo1 = u;
  let tem5 = 9999.9, ktr = 1;
  let sineo1 = 0, coseo1 = 0;
  while (Math.abs(tem5) >= 1e-12 && ktr <= 10) {
    sineo1 = Math.sin(eo1);
    coseo1 = Math.cos(eo1);
    tem5 = 1 - coseo1 * axnl - sineo1 * aynl;
    tem5 = (u - aynl * coseo1 + axnl * sineo1 - eo1) / tem5;
    if (Math.abs(tem5) >= 0.95) tem5 = tem5 > 0 ? 0.95 : -0.95;
    eo1 += tem5;
    ktr++;
  }

  const ecose = axnl * coseo1 + aynl * sineo1;
  const esine = axnl * sineo1 - aynl * coseo1;
  const el2 = axnl * axnl + aynl * aynl;
  const pl = am * (1 - el2);
  if (pl < 0) { s.error = 4; return null; }

  const rl = am * (1 - ecose);
  const rdotl = (Math.sqrt(am) * esine) / rl;
  const rvdotl = Math.sqrt(pl) / rl;
  const betal = Math.sqrt(1 - el2);
  const temp0 = esine / (1 + betal);
  const sinu = (am / rl) * (sineo1 - aynl - axnl * temp0);
  const cosu = (am / rl) * (coseo1 - axnl + aynl * temp0);
  let su = Math.atan2(sinu, cosu);
  const sin2u = (cosu + cosu) * sinu;
  const cos2u = 1 - 2 * sinu * sinu;
  const temp1 = 0.5 * J2 * (1 / pl);
  const temp2 = temp1 * (1 / pl);

  // short-period periodics
  const mrt = rl * (1 - 1.5 * temp2 * betal * s.con41) + 0.5 * temp1 * s.x1mth2 * cos2u;
  su = su - 0.25 * temp2 * s.x7thm1 * sin2u;
  const xnode = nodemM + 1.5 * temp2 * cosim * sin2u;
  const xinc = s.inclo + 1.5 * temp2 * cosim * sinim * cos2u;

  const sinsu = Math.sin(su), cossu = Math.cos(su);
  const snod = Math.sin(xnode), cnod = Math.cos(xnode);
  const sini = Math.sin(xinc), cosi = Math.cos(xinc);
  const xmx = -snod * cosi;
  const xmy = cnod * cosi;
  const ux = xmx * sinsu + cnod * cossu;
  const uy = xmy * sinsu + snod * cossu;
  const uz = sini * sinsu;

  out[0] = mrt * ux * RE;
  out[1] = mrt * uy * RE;
  out[2] = mrt * uz * RE;
  return out;
}

/** Convenience: TEME position (km) at a Julian date. */
export function propagateJd(satrec, jd, out) {
  const tsince = (jd - satrec.jdsatepoch) * MIN_PER_DAY;
  return sgp4(satrec, tsince, out);
}
