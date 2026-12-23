// Other star systems: their stars, the planets found around them, and how they all move.
//
// Each system is a list of bodies in the same format as the Solar System's (src/data/bodies.js),
// placed at the system's measured position on the sky and distance, so the same code draws both.
//
// What is measured is used as measured: positions and distances (Gaia, Hipparcos, VLBI), the
// stars' masses, sizes, temperatures and light, and the orbits. A planet's size is measured
// only if it crosses its star (TRAPPIST-1, Kepler-16b) or has been imaged (HR 8799); otherwise
// it is an estimate from the mass and is flagged as one. No telescope has resolved the surface
// of any of these planets, so every surface here is an artist's impression, said so in its
// info panel. Anything about an orbit that is not known (the tilt of a planet found only by its
// star's wobble, which way round an edge-on orbit lies on the sky) is marked "assumed" where it
// is set.
//
// Orbits are given as seen from here ("sky" orbits, see Orbit in src/core/astro.js): tilt to the
// plane of the sky, position angle of the node, and the line of sight counted positive away
// from us. Times are as observed from the Solar System, like everything else beyond it.
//
// Sources. Numbers were read from each system's Wikipedia page (December 2026) and checked
// against the papers where a paper is named in a comment below.
//   Alpha Centauri AB   orbit and masses: Akeson et al. 2021; Kervella et al. 2016
//   Proxima             Kervella et al. 2017 (orbit about AB, see below); planets: Anglada-Escudé
//                       et al. 2016, Faria et al. 2022
//   Sirius              Bond et al. 2017
//   TRAPPIST-1          Agol et al. 2021 (periods, transit times, masses, radii)
//   Kepler-16           Doyle et al. 2011, and later radial-velocity work
//   Algol               Baron et al. 2012; Zavala et al. 2010
//   51 Pegasi           Mayor & Queloz 1995; Butler et al. 2006
//   HR 8799             Marois et al. 2008, 2010; Wang et al. 2018; GRAVITY Collaboration 2019
//   PSR B1257+12        Wolszczan & Frail 1992; Konacki & Wolszczan 2003

import { EQ_TO_THREE, Orbit, dirFromRaDec, mat3 } from "../core/astro.js";
import { DEG, J2000, R_SUN } from "../core/units.js";
import { PULSARS } from "./pulsars.js";

const R_JUP = 71492, R_EARTH = 6378.1;   // nominal equatorial radii, km
const YEAR = 365.25;
const jdOfYear = (y) => J2000 + (y - 2000) * YEAR;
const THREE_TO_EQ = mat3.transpose(EQ_TO_THREE);
const km = (n) => Math.round(n).toLocaleString("en-US");

// ----------------------------------------------------------------------------- orbit helpers
/** An orbit measured against the plane of the sky, in the direction `dir`. */
const sky = (dir, o) => ({ kind: "sky", dir, ...o });

/**
 * The orbits of two bodies about their centre of mass, from the orbit of the second about the
 * first (which is how double stars are measured) and their masses.
 */
function pair(dir, rel, m1, m2) {
  const total = m1 + m2;
  return [
    sky(dir, { ...rel, aAU: (rel.aAU * m2) / total, argp: rel.argp + 180 }),
    sky(dir, { ...rel, aAU: (rel.aAU * m1) / total }),
  ];
}

/** The pole of an orbit (the direction of its angular momentum): unit vector, and RA/Dec in degrees. */
function poleOf(orbit) {
  const n = new Orbit(orbit).N;
  const e = mat3.apply(THREE_TO_EQ, n);
  return { up: [n[0], n[1], n[2]], ra: Math.atan2(e[1], e[0]) / DEG, dec: Math.asin(Math.max(-1, Math.min(1, e[2]))) / DEG };
}
/** Rotation once every `days` about the pole of an orbit (for a spin axis nobody has measured). */
const spinAbout = (orbit, days) => { const p = poleOf(orbit); return { ra: p.ra, dec: p.dec, w0: 0, rate: 360 / days }; };

/**
 * Orbit of a planet that crosses the face of its star, from the time of one crossing. Transit
 * work puts the planet in front at true anomaly 90° - ω; the convention here (line of sight
 * positive away from us) puts it there at 270° - argp, so argp = ω + 180°.
 */
function transiting(dir, { aAU, period, t0, ecosw = 0, esinw = 0, i, node = 0 }) {
  const e = Math.hypot(ecosw, esinw), w = Math.atan2(esinw, ecosw);
  const nu = Math.PI / 2 - w;
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return sky(dir, { aAU, e, i, node, argp: w / DEG + 180, M: (E - e * Math.sin(E)) / DEG, epoch: t0, period });
}

/** Thin haze shell: a limb glow for a world whose air is anyone's guess. */
const haze = (radius, rgb, tau, { scale = 0.004, top = 0.03, g = 0.55 } = {}) => {
  const hM = radius * scale;
  return { top: radius * top, hR: hM, betaR: [0, 0, 0], hM, betaM: rgb.map((c) => (c * tau) / hM), betaMExt: rgb.map((c) => (c * tau * 1.05) / hM), g };
};

// What the info panel says under a body whose looks are invented.
const IMPRESSION = "Appearance: an artist's impression. No telescope has resolved this world.";
const NOTE_TRANSIT = `${IMPRESSION} Its size, mass and orbit are measured.`;
const NOTE_WOBBLE = `${IMPRESSION} It was found by the wobble it gives its star, which measures its orbit and a minimum mass; its size and the tilt of its orbit are not known.`;
const NOTE_STAR = "Colour and size follow the star's measured temperature and radius. The surface detail is generic.";

// ============================================================================= Alpha Centauri
const ACEN = dirFromRaDec(219.9021, -60.834);
// B about A: Akeson et al. 2021 (a = 17.493" at 750.81 mas)
const ACEN_AB = { aAU: 23.299, e: 0.51947, i: 79.243, node: 205.073, argp: 231.519, period: 79.762 * YEAR, tp: jdOfYear(1875.66) };
const [ACEN_A, ACEN_B] = pair(ACEN, ACEN_AB, 1.0788, 0.9092);
// Proxima about the pair. Kervella et al. 2017 give the period (547,000 yr), the eccentricity
// (0.50) and the time to the next periastron (283,000 yr); their published angles do not put
// Proxima where it is seen today, so these are the angles of the orbit with that period, shape
// and timing that passes through its measured position (10,200 AU to the south-west of the
// pair on the sky and 6,400 AU nearer to us).
const PROXIMA_ORBIT = sky(ACEN, { aAU: 8043, e: 0.5, i: 147.66, node: 132.35, argp: 101.78, period: 547000 * YEAR, tp: jdOfYear(2016 + 283000) });
// Proxima's planets are known only from the star's wobble: tilt, node and where each is on its
// orbit today are assumed.
const PROXIMA_PLANE = { e: 0, i: 57, node: 20, argp: 0, epoch: J2000 };
const PROXIMA_B = sky(ACEN, { ...PROXIMA_PLANE, aAU: 0.04848, M: 110, period: 11.18465 });
const PROXIMA_D = sky(ACEN, { ...PROXIMA_PLANE, aAU: 0.02881, M: 250, period: 5.12338 });

const ALPHA_CENTAURI = {
  id: "alpha-centauri", name: "Alpha Centauri", ra: 219.9021, dec: -60.834, dist: 4.344,
  up: poleOf(ACEN_B).up, view: 110, color: 0xfff1cf,
  info: {
    description: "The nearest star system to the Sun: two Sun-like stars, A and B, that circle each other every 80 years, and the faint red dwarf Proxima a fifth of a light-year from them, which is the nearest star of all. From Earth, A and B merge into the third-brightest star in the night sky.",
    wiki: "https://en.wikipedia.org/wiki/Alpha_Centauri",
    rows: [["Distance", "4.34 light-years"], ["Stars", "3"], ["Known planets", "2, both around Proxima"]],
    facts: ["A and B swing between 11 and 35 times the Earth–Sun distance apart", "Proxima takes about 550,000 years to circle the pair", "From here the Sun is a bright star in Cassiopeia"],
  },
  bodies: [
    {
      id: "alpha-centauri-a", name: "Alpha Centauri A", type: "star", parent: null, radius: 1.223 * R_SUN, color: 0xfff1cf,
      typeLabel: "Star · Alpha Centauri", aliases: ["Rigil Kentaurus"],
      orbit: ACEN_A, rot: spinAbout(ACEN_B, 28.3),   // spin axis assumed square to the orbit
      star: { kelvin: 5748, lum: 1.5059, absMag: 4.38 },
      info: {
        description: "A star a little bigger, brighter and heavier than the Sun, and the nearest thing known to a twin of it. Its companion B comes close enough that from a planet of either, the other would be a dazzling point hundreds to thousands of times brighter than the full Moon.",
        wiki: "https://en.wikipedia.org/wiki/Alpha_Centauri",
        rows: [["Mass", "1.08 × Sun"], ["Diameter", "1.22 × Sun"], ["Luminosity", "1.51 × Sun"], ["Surface temp", "5,750 K"], ["Rotation", "28 days"], ["Spectral type", "G2V"], ["Also called", "Rigil Kentaurus", true]],
        facts: ["The fourth-brightest star in the sky on its own", "About 5 billion years old, a little older than the Sun"],
        note: NOTE_STAR,
      },
    },
    {
      id: "alpha-centauri-b", name: "Alpha Centauri B", type: "star", parent: null, radius: 0.864 * R_SUN, color: 0xffdfae,
      typeLabel: "Star · Alpha Centauri", aliases: ["Toliman"],
      orbit: ACEN_B, rot: spinAbout(ACEN_B, 36.7),
      star: { kelvin: 5154, lum: 0.4981, absMag: 5.71 },
      info: {
        description: "The smaller of the bright pair: an orange star nine-tenths of the Sun's mass giving half its light. It and A circle their common centre every 79.8 years on a stretched path, closing to a little more than Saturn's distance from the Sun and opening to a little more than Neptune's.",
        wiki: "https://en.wikipedia.org/wiki/Alpha_Centauri",
        rows: [["Mass", "0.91 × Sun"], ["Diameter", "0.86 × Sun"], ["Luminosity", "0.50 × Sun"], ["Surface temp", "5,150 K"], ["Rotation", "37 days"], ["Spectral type", "K1V"], ["Also called", "Toliman", true]],
        facts: ["Next closest approach to A: 2035", "The two were last farthest apart in 1995, and will be again in 2075"],
        note: NOTE_STAR,
      },
    },
    {
      id: "proxima", name: "Proxima Centauri", type: "star", parent: null, radius: 0.162 * R_SUN, color: 0xff9a5c,
      typeLabel: "Star · Alpha Centauri", aliases: ["Alpha Centauri C"],
      orbit: PROXIMA_ORBIT, rot: spinAbout(PROXIMA_B, 84.9),
      star: { kelvin: 2833, lum: 0.001567, absMag: 15.6, gran: [18, 64, 0.9], spots: 0.7, corona: 0.7 },
      info: {
        description: "The nearest star to the Sun, and far too faint to see without a telescope: a red dwarf an eighth of the Sun's mass that gives off one six-hundredth of its energy, nearly all of it as infrared. It flares violently. It is bound to Alpha Centauri A and B, which from here are two brilliant stars close together.",
        wiki: "https://en.wikipedia.org/wiki/Proxima_Centauri",
        rows: [["Distance from the Sun", "4.25 light-years"], ["Mass", "0.12 × Sun"], ["Diameter", "0.16 × Sun (225,000 km)"], ["Luminosity", "0.0016 × Sun"], ["In visible light", "0.00005 × Sun"], ["Surface temp", "2,830 K"], ["Rotation", "85 days"], ["Spectral type", "M5.5Ve"]],
        facts: ["About 12,000 times the Earth–Sun distance from A and B", "Will go on shining for trillions of years"],
        note: NOTE_STAR,
      },
    },
    {
      id: "proxima-d", name: "Proxima d", type: "planet", parent: "proxima", radius: 0.81 * R_EARTH, color: 0x9a8273,
      typeLabel: "Exoplanet · orbits Proxima Centauri",
      orbit: PROXIMA_D, rot: { sync: true },
      surface: { ls: 0.7, procedural: { style: 4, base: [0.33, 0.27, 0.23], alt: [0.2, 0.17, 0.15], seed: 6.4 } },
      info: {
        description: "A small planet, at least a quarter of Earth's mass, circling Proxima every 5.1 days inside the orbit of planet b. It is one of the lightest planets ever found by the wobble it gives its star: a tug of about 40 centimetres a second.",
        wiki: "https://en.wikipedia.org/wiki/Proxima_Centauri_d",
        rows: [["Mass", "at least 0.26 × Earth"], ["Diameter", "not measured"], ["Year", "5.12 days"], ["Distance from star", "0.029 AU (4.3 million km)"], ["Equilibrium temp", "360 K (87 °C)"], ["Discovered", "2022, ESPRESSO (Faria et al.)", true]],
        facts: ["Too close to its star for liquid water", "Drawn at the size its mass suggests, 0.8 × Earth"],
        note: NOTE_WOBBLE,
      },
    },
    {
      id: "proxima-b", name: "Proxima b", type: "planet", parent: "proxima", radius: 1.07 * R_EARTH, color: 0x6f8fa8,
      typeLabel: "Exoplanet · orbits Proxima Centauri",
      orbit: PROXIMA_B, rot: { sync: true },
      surface: { ls: 0.1, procedural: { style: 3, base: [0.05, 0.13, 0.22], alt: [0.62, 0.66, 0.7], params: [0.45, 0, 0, 0], seed: 2.6 } },
      atmosphere: haze(1.07 * R_EARTH, [0.6, 0.75, 1.0], 0.04, { top: 0.02 }),
      info: {
        description: "The nearest known planet outside the Solar System. It weighs at least 1.06 Earths and circles Proxima every 11.2 days, twenty times closer than Earth is to the Sun; the star is so dim that this is where water could stay liquid. Whether it has air or water is not known, and the star's flares may have stripped them away.",
        wiki: "https://en.wikipedia.org/wiki/Proxima_Centauri_b",
        rows: [["Mass", "at least 1.06 × Earth"], ["Diameter", "not measured"], ["Year", "11.2 days"], ["Distance from star", "0.048 AU (7.3 million km)"], ["Equilibrium temp", "234 K (−39 °C)"], ["Discovered", "2016, HARPS (Anglada-Escudé et al.)", true]],
        facts: ["In its star's habitable zone", "Probably keeps one face to its star", "Shown as one possibility: thawed where the star is overhead, frozen elsewhere"],
        note: NOTE_WOBBLE,
      },
    },
  ],
};

// ============================================================================= Sirius
const SIRIUS = dirFromRaDec(101.2872, -16.7161);
// B about A: Bond et al. 2017 (a = 7.4957" at 378.9 mas)
const SIRIUS_AB = { aAU: 19.78, e: 0.59142, i: 136.336, node: 45.4, argp: 149.161, period: 50.1284 * YEAR, tp: jdOfYear(1994.5715) };
const [SIRIUS_A, SIRIUS_B] = pair(SIRIUS, SIRIUS_AB, 2.063, 1.018);

const SIRIUS_SYSTEM = {
  id: "sirius", name: "Sirius", ra: 101.2872, dec: -16.7161, dist: 8.61,
  up: poleOf(SIRIUS_B).up, view: 95, color: 0xcfe0ff,
  info: {
    description: "The brightest star in Earth's night sky, and a double: a white star of twice the Sun's mass, circled every 50 years by a white dwarf, the burnt-out core of a star that was once the heavier of the two.",
    wiki: "https://en.wikipedia.org/wiki/Sirius",
    rows: [["Distance", "8.6 light-years"], ["Stars", "2"], ["Known planets", "none"]],
    facts: ["Sirius B was predicted in 1844 from the wobble it gives Sirius A, and first seen in 1862", "The two come within 8 times the Earth–Sun distance of each other and swing out to 31"],
  },
  bodies: [
    {
      id: "sirius-a", name: "Sirius A", type: "star", parent: null, radius: 1.7144 * R_SUN, color: 0xcfe0ff,
      typeLabel: "Star · Sirius", aliases: ["Sirius", "Dog Star"],
      orbit: SIRIUS_A, rot: spinAbout(SIRIUS_B, 5.3),   // it turns at 16 km/s or more: once in 5.3 days at most
      star: { kelvin: 9845, lum: 24.74, absMag: 1.43, gran: [20, 70, 0.3], corona: 0.2 },
      info: {
        description: "A white star of twice the Sun's mass that gives off 25 times its light, about 240 million years old. It outshines every other star in our night sky mostly because it is so near.",
        wiki: "https://en.wikipedia.org/wiki/Sirius",
        rows: [["Mass", "2.06 × Sun"], ["Diameter", "1.71 × Sun"], ["Luminosity", "24.7 × Sun"], ["Surface temp", "9,845 K"], ["Spectral type", "A1V"], ["Also called", "the Dog Star", true]],
        facts: ["Its rising before the Sun marked the flooding of the Nile for ancient Egypt", "Too hot to have the Sun's kind of boiling, spotted surface"],
        note: NOTE_STAR,
      },
    },
    {
      id: "sirius-b", name: "Sirius B", type: "star", parent: null, radius: 0.008098 * R_SUN, color: 0xbcd4ff,
      typeLabel: "White dwarf · Sirius",
      orbit: SIRIUS_B,
      star: { kelvin: 25369, lum: 0.02448, absMag: 11.34, gran: [20, 70, 0.04], corona: 0.05 },
      info: {
        description: "A white dwarf: the mass of the Sun packed into a ball smaller than the Earth, glowing blue-white at 25,000 K with heat left over from a star that died about 120 million years ago. A teaspoonful of it would weigh more than ten tonnes.",
        wiki: "https://en.wikipedia.org/wiki/Sirius#Sirius_B",
        rows: [["Mass", "1.02 × Sun"], ["Diameter", `${km(2 * 0.008098 * R_SUN)} km (0.88 × Earth)`], ["Luminosity", "0.024 × Sun"], ["Surface temp", "25,370 K"], ["Type", "white dwarf (DA2)"]],
        facts: ["The nearest white dwarf to the Sun", "Ten thousand times fainter than Sirius A in visible light", "It no longer burns anything: it will cool for ever"],
        note: "Colour and size follow its measured temperature and radius. A white dwarf has no visible surface features.",
      },
    },
  ],
};

// ============================================================================= TRAPPIST-1
const TRAPPIST = dirFromRaDec(346.62237, -5.0414);
// Agol et al. 2021, Table 2: period (d), transit time (BJD - 2,450,000), e cos ω, e sin ω;
// then semi-major axis (AU), tilt (degrees), radius and mass (Earths), equilibrium temperature (K).
// All seven are seen edge-on, so which way round the orbits lie on the sky is not known: the
// node is assumed (the same for all, since they are flat to a fraction of a degree).
const TRAPPIST_NODE = 80;
const T1 = [
  ["b", 1.510826, 7257.55044, -0.00215, 0.00217, 0.01154, 89.728, 1.116, 1.374, 398],
  ["c", 2.421937, 7258.58728, 0.00055, 0.00001, 0.0158, 89.778, 1.097, 1.308, 340],
  ["d", 4.049219, 7257.06768, -0.00496, 0.00267, 0.02227, 89.896, 0.788, 0.388, 286],
  ["e", 6.101013, 7257.82771, 0.00433, -0.00461, 0.02925, 89.793, 0.92, 0.692, 250],
  ["f", 9.20754, 7257.07426, -0.0084, -0.00051, 0.03849, 89.74, 1.045, 1.039, 218],
  ["g", 12.352446, 7257.71462, 0.0038, 0.00128, 0.04683, 89.742, 1.129, 1.321, 197],
  ["h", 18.772866, 7249.60676, -0.00365, -0.00002, 0.06189, 89.805, 0.755, 0.326, 172],
];
const T1_LOOK = {
  b: { color: 0x6b5d55, surface: { ls: 0.75, procedural: { style: 4, base: [0.16, 0.14, 0.13], alt: [0.27, 0.23, 0.2], seed: 1.3 } },
    text: "The innermost planet, with a year of 36 hours. In 2023 the James Webb telescope measured the heat of its day side: about 230 °C, as hot as bare dark rock would be with no air to carry heat round to the night.",
    facts: ["Its day side is about 500 K: no thick atmosphere", "Gets four times the sunlight Earth does"] },
  c: { color: 0x8f7f70, surface: { ls: 0.7, procedural: { style: 4, base: [0.3, 0.26, 0.22], alt: [0.43, 0.37, 0.31], seed: 4.7 } },
    text: "A near twin of b in size. James Webb found its day side at about 110 °C, which rules out a thick, Venus-like atmosphere: it has thin air at most.",
    facts: ["Day side about 380 K", "Gets about twice the sunlight Earth does"] },
  d: { color: 0xb59a78, surface: { ls: 0.5, procedural: { style: 4, base: [0.46, 0.36, 0.26], alt: [0.62, 0.52, 0.4], params: [0.55, 0, 0, 0], seed: 8.2 } },
    text: "A small world, two-fifths of Earth's mass, at the warm edge of the zone where water could be liquid. In 2025 James Webb found no sign of an Earth-like atmosphere.",
    facts: ["Gets a little more sunlight than Earth", "Its year is four days long"] },
  e: { color: 0x5f86a8, surface: { ls: 0.1, procedural: { style: 3, base: [0.06, 0.14, 0.24], alt: [0.66, 0.7, 0.74], params: [0.3, 0, 0, 0], seed: 5.1 } }, air: [[0.6, 0.75, 1.0], 0.04],
    text: "The one most like Earth in the warmth it receives, and the best hope here for liquid water: 0.69 of Earth's mass at 0.92 of its width. Whether it has air is still being worked out.",
    facts: ["Gets about two-thirds of the sunlight Earth does", "Shown as one possibility: an ocean under the star, ice elsewhere"] },
  f: { color: 0x8fa9bd, surface: { ls: 0.1, procedural: { style: 3, base: [0.07, 0.15, 0.24], alt: [0.7, 0.74, 0.78], params: [0.74, 0, 0, 0], seed: 7.9 } }, air: [[0.65, 0.78, 1.0], 0.035],
    text: "Earth's mass, but less dense: it may hold far more water or ice than Earth does. It receives a little less light than Mars.",
    facts: ["Its year is nine days long", "Shown mostly frozen, with a thawed patch under the star"] },
  g: { color: 0xb9c6d2, surface: { ls: 0.2, procedural: { style: 2, base: [0.72, 0.76, 0.8], alt: [0.5, 0.57, 0.66], seed: 3.3 } },
    text: "The largest of the seven, 1.13 times Earth's width, near the cold edge of the habitable zone.",
    facts: ["Gets about a quarter of the sunlight Earth does", "Its low density suggests a good deal of water or ice"] },
  h: { color: 0xc2c9d6, surface: { ls: 0.2, procedural: { style: 2, base: [0.74, 0.76, 0.8], alt: [0.55, 0.58, 0.67], seed: 9.6 } },
    text: "The outermost and smallest, three-quarters of Earth's width, at a chilly −100 °C. Its year of 18.8 days was predicted from the rhythm of the other six before it was confirmed.",
    facts: ["Gets about a seventh of the sunlight Earth does", "Confirmed with NASA's Kepler telescope in 2017"] },
};
const trappistPlanet = ([letter, period, t0, ecosw, esinw, aAU, i, rE, mE, teq]) => {
  const look = T1_LOOK[letter], radius = rE * R_EARTH;
  return {
    id: `trappist-1${letter}`, name: `TRAPPIST-1${letter}`, type: "planet", parent: "trappist-1", radius, color: look.color,
    typeLabel: "Exoplanet · orbits TRAPPIST-1",
    orbit: transiting(TRAPPIST, { aAU, period, t0: 2450000 + t0, ecosw, esinw, i, node: TRAPPIST_NODE }),
    rot: { sync: true },      // so close in that it must keep one face to the star
    surface: look.surface,
    atmosphere: look.air ? haze(radius, look.air[0], look.air[1], { top: 0.02 }) : undefined,
    info: {
      description: look.text,
      wiki: `https://en.wikipedia.org/wiki/TRAPPIST-1${letter}`,
      rows: [["Mass", `${mE} × Earth`], ["Diameter", `${rE} × Earth (${km(2 * radius)} km)`], ["Year", `${period < 10 ? period.toFixed(2) : period.toFixed(1)} days`],
        ["Distance from star", `${(aAU * 149.5978707).toFixed(1)} million km`], ["Equilibrium temp", `${teq} K (${teq < 273 ? "−" : ""}${Math.abs(teq - 273)} °C)`], ["Day", "one face always to the star"]],
      facts: look.facts,
      note: NOTE_TRANSIT,
    },
  };
};
const T1_ORBIT_E = transiting(TRAPPIST, { aAU: 0.02925, period: 6.101013, t0: 2457257.82771, i: 89.793, node: TRAPPIST_NODE });

const TRAPPIST_1 = {
  id: "trappist-1", name: "TRAPPIST-1", ra: 346.62237, dec: -5.0414, dist: 40.66,
  up: poleOf(T1_ORBIT_E).up, view: 0.21, color: 0xff7d45, starSuffix: "",
  info: {
    description: "Seven planets, each about the size of Earth, packed around a dim red star barely larger than Jupiter. All seven would fit six times over inside the orbit of Mercury. Their years last from a day and a half to nineteen days, and each pulls on its neighbours hard enough to shift their timing, which is how they were weighed. Three or four lie where liquid water is possible.",
    wiki: "https://en.wikipedia.org/wiki/TRAPPIST-1",
    rows: [["Distance", "40.7 light-years"], ["Stars", "1"], ["Known planets", "7"]],
    facts: ["Seen edge-on from Earth: every planet crosses the face of the star", "From any one of them the others show discs, some larger than our Moon looks", "The orbits keep step in a chain of resonances: 8:5, 5:3, 3:2, 3:2, 4:3, 3:2"],
  },
  bodies: [
    {
      id: "trappist-1", name: "TRAPPIST-1", type: "star", parent: null, radius: 0.1192 * R_SUN, color: 0xff7d45,
      typeLabel: "Star · TRAPPIST-1 system",
      rot: spinAbout(T1_ORBIT_E, 3.3),   // spin axis assumed square to the planets' orbits
      // 2,566 K from its measured light and radius (Agol et al. 2021)
      star: { kelvin: 2566, lum: 0.000553, absMag: 18.3, gran: [18, 64, 0.9], spots: 0.7, corona: 0.7 },
      info: {
        description: "An ultra-cool red dwarf at the very bottom of what can be a star: nine per cent of the Sun's mass in a ball a little wider than Jupiter, giving off one eighteen-hundredth of the Sun's energy. It is the only star known with seven Earth-sized planets.",
        wiki: "https://en.wikipedia.org/wiki/TRAPPIST-1",
        rows: [["Mass", "0.090 × Sun"], ["Diameter", `0.119 × Sun (${km(2 * 0.1192 * R_SUN)} km)`], ["Luminosity", "0.00055 × Sun"], ["Surface temp", "about 2,570 K"], ["Rotation", "3.3 days"], ["Spectral type", "M8V"], ["Age", "about 7.6 billion years"]],
        facts: ["Named after the Belgian telescope in Chile that found its first planets in 2016", "Far too faint to see with the naked eye"],
        note: NOTE_STAR,
      },
    },
    ...T1.map(trappistPlanet),
  ],
};

// ============================================================================= Kepler-16
const K16 = dirFromRaDec(289.07573, 51.75744);
// The stars: period, shape, tilt and time of periastron as tabulated for the system today.
// The quoted ω = 263.67° is in the convention of eclipse work (the star in front at true anomaly 90° - ω); here that is 83.67°.
// With it, star B stands in front of star A at the eclipse time of Doyle et al. 2011.
const K16_AB = { aAU: 0.2257, e: 0.15962, i: 90.30401, node: 0, argp: 83.67, period: 41.077777, tp: 2457573.0995 };
const [K16_A, K16_B] = pair(K16, K16_AB, 0.704, 0.2054);
// The planet about the pair's centre of mass (Doyle et al. 2011, elements at BJD 2,455,212.12316):
// ω = 318° and mean longitude 106.51° in the same convention. The node of the whole system on
// the sky is not known and is set to zero.
const K16_PLANET = sky(K16, { aAU: 0.7048, e: 0.0069, i: 90.0322, node: 0.003, argp: 138, M: 148.51, epoch: 2455212.12316, period: 228.776 });

const KEPLER_16 = {
  id: "kepler-16", name: "Kepler-16", ra: 289.07573, dec: 51.75744, dist: 245.4,
  up: poleOf(K16_B).up, view: 2.3, color: 0xffc98a,
  info: {
    description: "A planet with two suns. An orange dwarf and a red dwarf circle each other every 41 days, eclipsing one another as seen from Earth, and a planet the size of Saturn circles them both every 229 days. Found in 2011, it was the first world known to orbit two stars at once.",
    wiki: "https://en.wikipedia.org/wiki/Kepler-16",
    rows: [["Distance", "245 light-years"], ["Stars", "2"], ["Known planets", "1"]],
    facts: ["Star, star and planet all orbit in one plane to within half a degree", "The planet crosses in front of both stars, which is how its size is known", "Often compared to Tatooine, though it is a gas giant with no surface"],
  },
  bodies: [
    {
      id: "kepler-16-a", name: "Kepler-16 A", type: "star", parent: null, radius: 0.653 * R_SUN, color: 0xffc98a,
      typeLabel: "Star · Kepler-16",
      orbit: K16_A, rot: spinAbout(K16_B, 35.1),
      star: { kelvin: 4242, lum: 0.148, absMag: 7.6, gran: [14, 55, 1], spots: 0.45, corona: 0.8 },
      info: {
        description: "The larger sun of Kepler-16b: an orange dwarf with 70 per cent of the Sun's mass. It gives the planet 96 per cent of its light.",
        wiki: "https://en.wikipedia.org/wiki/Kepler-16",
        rows: [["Mass", "0.70 × Sun"], ["Diameter", "0.65 × Sun"], ["Luminosity", "0.15 × Sun"], ["Surface temp", "4,240 K"], ["Rotation", "35 days"], ["Spectral type", "K7V"]],
        facts: ["Its spin is lined up with the orbits of its companion and its planet"],
        note: NOTE_STAR,
      },
    },
    {
      id: "kepler-16-b-star", name: "Kepler-16 B", type: "star", parent: null, radius: 0.229 * R_SUN, color: 0xff9060,
      typeLabel: "Star · Kepler-16",
      orbit: K16_B, rot: spinAbout(K16_B, 41.08),   // assumed to turn once per orbit
      star: { kelvin: 3138, lum: 0.0057, absMag: 12.1, gran: [18, 64, 0.9], spots: 0.7, corona: 0.7 },
      info: {
        description: "The smaller sun: a red dwarf a fifth of the Sun's mass, swinging round its partner every 41 days at about a fifth of the distance from the Sun to the Earth.",
        wiki: "https://en.wikipedia.org/wiki/Kepler-16",
        rows: [["Mass", "0.21 × Sun"], ["Diameter", "0.23 × Sun"], ["Luminosity", "0.006 × Sun"], ["Surface temp", "3,140 K"], ["Spectral type", "M"]],
        facts: ["One of the most precisely measured small stars known"],
        note: NOTE_STAR,
      },
    },
    {
      id: "kepler-16b", name: "Kepler-16b", type: "planet", parent: null, radius: 0.7538 * R_JUP, color: 0xd9bd8a,
      typeLabel: "Exoplanet · orbits both stars of Kepler-16",
      orbit: K16_PLANET, rot: spinAbout(K16_PLANET, 0.46),   // day length assumed, like Saturn's
      surface: { ls: 0, limb: 0.45, procedural: { style: 1, base: [0.8, 0.69, 0.5], alt: [0.6, 0.5, 0.36], params: [9, 0.5, 0, 0], seed: 2.2 } },
      atmosphere: haze(0.7538 * R_JUP, [0.9, 0.82, 0.68], 0.05),
      info: {
        description: "A gas giant the size and mass of Saturn, circling two stars at once. From its cloud tops there are two suns, an orange one and a small red one, that pass in front of each other every few weeks and cast double shadows. It lies just beyond the cold edge of the habitable zone.",
        wiki: "https://en.wikipedia.org/wiki/Kepler-16b",
        rows: [["Mass", "0.33 × Jupiter (1.1 × Saturn)"], ["Diameter", `0.75 × Jupiter (${km(2 * 0.7538 * R_JUP)} km)`], ["Year", "229 days"], ["Distance from the stars", "0.70 AU (105 million km)"], ["Temperature", "188 K (−85 °C)"], ["Discovered", "2011, Kepler (Doyle et al.)", true]],
        facts: ["The first planet found orbiting two stars", "About half gas and half rock and ice", "Its day length is not known"],
        note: NOTE_TRANSIT,
      },
    },
  ],
};

// ============================================================================= Algol
const ALGOL = dirFromRaDec(47.04222, 40.95565);
// Outer orbit (Baron et al. 2012): the close pair and the third star about their common centre.
// (The stars' brightnesses in visible light, absMag, are worked out here from their total light
// and temperature; only the combined brightness of the three is measured directly.)
const ALGOL_OUTER = { aAU: 2.69, e: 0.227, i: 83.66, node: 132.66, argp: 310.02 - 180, period: 680.168, tp: 2446927.22 };
const [ALGOL_PAIR, ALGOL_C] = pair(ALGOL, ALGOL_OUTER, 3.17 + 0.7, 1.76);
// Inner orbit: circular, tilted 98.7°. B is in front of A (true anomaly 270° here) at each
// minimum of light: JD 2457360.307 + 2.867351 E, heliocentric, the elements Sky & Telescope's
// predictions have used since 2021 (from AAVSO timings, 2015-2020). Recalled, not re-checked
// against a printed copy: a slip there would shift the eclipses, not their length or depth.
const ALGOL_INNER = { aAU: 0.062, e: 0, i: 98.7, node: 43.43, argp: 0, M: 270, epoch: 2457360.307, period: 2.867351 };
const [ALGOL_A, ALGOL_B] = pair(ALGOL, ALGOL_INNER, 3.17, 0.7);

const ALGOL_SYSTEM = {
  id: "algol", name: "Algol", ra: 47.04222, dec: 40.95565, dist: 94,
  up: poleOf(ALGOL_C).up, view: 7.5, color: 0xb8ccff,
  info: {
    description: "The Demon Star: a blue-white star and a larger, cooler, lighter one that circle each other in under three days, so close that the cool one is spilling gas onto its partner. Every 2.87 days it passes in front and the whole system fades to a third of its brightness for a few hours, plain to the naked eye from Earth. A third star circles the pair every 680 days.",
    wiki: "https://en.wikipedia.org/wiki/Algol",
    rows: [["Distance", "94 light-years"], ["Stars", "3"], ["Eclipses", "every 2.87 days, lasting about 10 hours"]],
    facts: ["Its winking was explained by John Goodricke in 1783", "The lighter star is the more aged: it has handed most of its mass to the other", "Watch it from afar with time running fast: the star really dims"],
  },
  bodies: [
    { id: "algol-pair", name: "Algol A and B", type: "barycenter", parent: null, radius: 0, orbit: ALGOL_PAIR },
    {
      id: "algol-a", name: "Algol A", type: "star", parent: "algol-pair", radius: 2.73 * R_SUN, color: 0xb8ccff, viewRadii: 14,
      typeLabel: "Star · Algol", aliases: ["Algol", "Beta Persei", "Demon Star"],
      orbit: ALGOL_A, rot: { sync: true },
      star: { kelvin: 13000, lum: 182, absMag: -0.06, gran: [20, 70, 0.2], corona: 0.25 },
      info: {
        description: "The bright one: a blue-white star of three Suns' mass giving 180 times the Sun's light. Nearly all of Algol's light is its own, which is why the system dims so deeply when its partner covers three-quarters of it.",
        wiki: "https://en.wikipedia.org/wiki/Algol",
        rows: [["Mass", "3.17 × Sun"], ["Diameter", "2.73 × Sun"], ["Luminosity", "182 × Sun"], ["Surface temp", "13,000 K"], ["Spectral type", "B8V"], ["Designation", "Algol Aa1 (Beta Persei Aa1)", true]],
        facts: ["Gaining mass from its companion"],
        note: NOTE_STAR,
      },
    },
    {
      id: "algol-b", name: "Algol B", type: "star", parent: "algol-pair", radius: 3.48 * R_SUN, color: 0xffcf9a, viewRadii: 11,
      typeLabel: "Star · Algol",
      orbit: ALGOL_B, rot: { sync: true },
      star: { kelvin: 4500, lum: 6.92, absMag: 3.19, gran: [7, 30, 1.2], spots: 0.5, corona: 0.6 },
      info: {
        description: "The eclipser: an orange subgiant, wider than its partner but less than a quarter of its mass. It began as the heavier of the two, swelled as it aged, and has since poured most of itself across the gap.",
        wiki: "https://en.wikipedia.org/wiki/Algol",
        rows: [["Mass", "0.70 × Sun"], ["Diameter", "3.48 × Sun"], ["Luminosity", "6.9 × Sun"], ["Surface temp", "4,500 K"], ["Spectral type", "K0IV"], ["Designation", "Algol Aa2", true]],
        facts: ["Only 9 million km from its partner, centre to centre: less than seven times the width of the Sun", "Drawn as a sphere: in reality it is pulled into a teardrop pointing at A, with a stream of gas between them"],
        note: NOTE_STAR,
      },
    },
    {
      id: "algol-c", name: "Algol C", type: "star", parent: null, radius: 1.73 * R_SUN, color: 0xf6f1ff,
      typeLabel: "Star · Algol",
      orbit: ALGOL_C,
      star: { kelvin: 7500, lum: 10, absMag: 2.25, gran: [20, 70, 0.3], corona: 0.3 },
      info: {
        description: "The third star: a white star of 1.8 Suns' mass that circles the close pair every 680 days, nearly three times as far out as the Earth is from the Sun. Its orbit is tipped almost square to theirs.",
        wiki: "https://en.wikipedia.org/wiki/Algol",
        rows: [["Mass", "1.76 × Sun"], ["Diameter", "1.73 × Sun"], ["Luminosity", "10 × Sun"], ["Surface temp", "7,500 K"], ["Spectral type", "A7m"], ["Designation", "Algol Ab", true]],
        facts: ["Never eclipses, or is eclipsed by, the other two as seen from Earth"],
        note: NOTE_STAR,
      },
    },
  ],
};

// ============================================================================= 51 Pegasi
const PEG51 = dirFromRaDec(344.36659, 20.76883);
// Circular within the errors. The mean longitude follows Butler et al. 2006 (periastron of the
// star's orbit JD 2450001.51, ω = 58°: the planet is half a turn ahead). The node is assumed.
const PEG51_B = sky(PEG51, { aAU: 0.052345, e: 0, i: 49.8, node: 40, argp: 238, tp: 2450001.51, period: 4.2307966 });

const PEGASI_51 = {
  id: "51-pegasi", name: "51 Pegasi", ra: 344.36659, dec: 20.76883, dist: 50.64,
  up: poleOf(PEG51_B).up, view: 0.19, color: 0xfff1d0, starSuffix: "",
  info: {
    description: "A Sun-like star where, in 1995, Michel Mayor and Didier Queloz found the first planet known around a star like our own: a giant so close to it that nobody had thought such a thing could exist. The discovery won the 2019 Nobel Prize in Physics.",
    wiki: "https://en.wikipedia.org/wiki/51_Pegasi",
    rows: [["Distance", "50.6 light-years"], ["Stars", "1"], ["Known planets", "1"]],
    facts: ["Visible to the naked eye in a dark sky, near the Great Square of Pegasus", "Its planet began the hunt that has now found more than 6,000 others"],
  },
  bodies: [
    {
      id: "51-pegasi-star", name: "51 Pegasi", type: "star", parent: null, radius: 1.152 * R_SUN, color: 0xfff1d0,
      typeLabel: "Star · 51 Pegasi system", aliases: ["Helvetios"],
      rot: spinAbout(PEG51_B, 21.9),
      star: { kelvin: 5768, lum: 1.398, absMag: 4.53 },
      info: {
        description: "A star very like the Sun, a little heavier, brighter and older, now beginning to swell as its hydrogen runs low. Its planet tugs it back and forth at 56 metres a second, the wobble that gave the planet away.",
        wiki: "https://en.wikipedia.org/wiki/51_Pegasi",
        rows: [["Mass", "1.09 × Sun"], ["Diameter", "1.15 × Sun"], ["Luminosity", "1.40 × Sun"], ["Surface temp", "5,768 K"], ["Rotation", "22 days"], ["Spectral type", "G2IV"], ["Also called", "Helvetios", true]],
        facts: ["Named Helvetios in honour of the Swiss astronomers who found its planet"],
        note: NOTE_STAR,
      },
    },
    {
      id: "51-pegasi-b", name: "51 Pegasi b", type: "planet", parent: "51-pegasi-star", radius: 1.07 * R_JUP, color: 0x6f7896,
      typeLabel: "Exoplanet · orbits 51 Pegasi", aliases: ["Dimidium", "Bellerophon"],
      orbit: PEG51_B, rot: { sync: true },
      surface: { ls: 0, limb: 0.4, procedural: { style: 1, base: [0.2, 0.22, 0.31], alt: [0.42, 0.35, 0.31], params: [7, 0.9, 0, 0], emit: [0.2, 0.04, 0.008], seed: 5.5 } },
      atmosphere: haze(1.07 * R_JUP, [0.55, 0.65, 1.0], 0.07),
      info: {
        description: "The first 'hot Jupiter': a gas giant about half Jupiter's mass that whips round its star every 4.2 days, twenty times closer than Earth is to the Sun, with cloud tops near 1,000 °C. It keeps one face to the star, and its night side glows dull red with its own heat.",
        wiki: "https://en.wikipedia.org/wiki/51_Pegasi_b",
        rows: [["Mass", "about 0.5–0.6 × Jupiter"], ["Diameter", "not measured"], ["Year", "4.23 days"], ["Distance from star", "0.052 AU (7.8 million km)"], ["Temperature", "about 1,250 K"], ["Discovered", "1995, Mayor & Queloz", true]],
        facts: ["The first planet found around a Sun-like star", "Also called Dimidium, 'half', for its mass", "Drawn a little larger than Jupiter, as its heat should make it"],
        note: `${IMPRESSION} It was found by the wobble it gives its star, which measures its orbit and mass; its size is an estimate.`,
      },
    },
  ],
};

// ============================================================================= HR 8799
const HR8799 = dirFromRaDec(346.86965, 21.13425);
// Four planets on nearly round orbits in one plane, close to face-on (Wang et al. 2018). Each
// is put at the position angle where it was imaged in August 2018 (GRAVITY Collaboration 2019
// for e; the others within a degree or two), on a circle of its fitted size and period.
const HR_PLANE = { i: 26.8, node: 62 };
const imaged = (aAU, periodYr, pa) => {
  const d = (pa - HR_PLANE.node) * DEG;
  const along = Math.atan2(Math.sin(d) / Math.cos(HR_PLANE.i * DEG), Math.cos(d));   // angle round the orbit from the node
  return sky(HR8799, { aAU, e: 0, ...HR_PLANE, argp: 0, M: along / DEG, epoch: jdOfYear(2018.66), period: periodYr * YEAR });
};
const HR_B = imaged(68.8, 419, 67.7);
const hrPlanet = (letter, orbit, rJ, mass, aAU, years, kelvin, seed, text, facts) => ({
  id: `hr-8799-${letter}`, name: `HR 8799 ${letter}`, type: "planet", parent: "hr-8799", radius: rJ * R_JUP, color: 0xc8553f,
  typeLabel: "Exoplanet · orbits HR 8799",
  orbit, rot: spinAbout(HR_B, 0.42),   // day length assumed
  surface: { ls: 0, limb: 0.4, procedural: { style: 1, base: [0.36, 0.2, 0.16], alt: [0.17, 0.1, 0.1], params: [8, 0.8, 0, 0], emit: [0.85, 0.2, 0.05], seed } },
  atmosphere: haze(rJ * R_JUP, [1.0, 0.6, 0.45], 0.04),
  info: {
    description: text,
    wiki: `https://en.wikipedia.org/wiki/HR_8799_${letter}`,
    rows: [["Mass", `about ${mass} × Jupiter`], ["Diameter", `about ${rJ} × Jupiter`], ["Year", `about ${years} years`], ["Distance from star", `${aAU} AU`], ["Temperature", `about ${kelvin} K`], ["Discovered", letter === "e" ? "2010, Keck (Marois et al.)" : "2008, Keck and Gemini (Marois et al.)", true]],
    facts,
    note: "Appearance: an artist's impression. It has been photographed, but only as a point of light; its orbit and brightness are measured, its mass and size come from models of how young giant planets cool.",
  },
});

const HR_8799 = {
  id: "hr-8799", name: "HR 8799", ra: 346.86965, dec: 21.13425, dist: 133.3,
  up: poleOf(HR_B).up, view: 230, color: 0xf3f0ff, starSuffix: "",
  // a warm belt inside the innermost planet and a wide cold one beyond the outermost, like
  // our asteroid and Kuiper belts
  discs: [{ around: "hr-8799", mass: 1.52, rings: [[8, 13, 40], [140, 330, 0.25]], count: 26000, thickness: 5, color: [0.84, 0.8, 0.92], opacity: 0.22 }],
  info: {
    description: "A young star with four giant planets that have been photographed directly, which is still very rare. They are so young, about 40 million years, that they glow red-hot with the heat of their own making, and that is what lets a telescope pick them out beside the star. Years of pictures show them moving along their orbits.",
    wiki: "https://en.wikipedia.org/wiki/HR_8799",
    rows: [["Distance", "133 light-years"], ["Stars", "1"], ["Known planets", "4, all imaged"]],
    facts: ["Seen almost from above: the orbits look nearly round on the sky", "Each planet circles about twice for every once of the next one out", "Belts of dust lie inside and outside the planets"],
  },
  bodies: [
    {
      id: "hr-8799", name: "HR 8799", type: "star", parent: null, radius: 1.502 * R_SUN, color: 0xf3f0ff,
      typeLabel: "Star · HR 8799 system",
      rot: spinAbout(HR_B, 0.8),   // estimated from its measured spin speed and near pole-on tilt
      star: { kelvin: 7193, lum: 5.441, absMag: 2.95, gran: [20, 70, 0.35], corona: 0.3 },
      info: {
        description: "A white star one and a half times the Sun's mass and only about 40 million years old: the dinosaurs had already been gone 20 million years when it began to shine. Its planets are still cooling from their birth.",
        wiki: "https://en.wikipedia.org/wiki/HR_8799",
        rows: [["Mass", "1.5 × Sun"], ["Diameter", "1.5 × Sun"], ["Luminosity", "5.4 × Sun"], ["Surface temp", "7,190 K"], ["Age", "about 40 million years"], ["Spectral type", "A5V / F0"]],
        facts: ["Just visible to the naked eye in Pegasus", "We look almost straight down on its pole"],
        note: NOTE_STAR,
      },
    },
    hrPlanet("e", imaged(15.8, 52.37, 294.5), 1.13, 12, 15.8, 52, "1,150", 1.7, "The innermost of the four, found two years after the others, between the distances of Saturn and Uranus from the Sun. In 2019 the GRAVITY instrument combined four telescopes to measure its light in far finer detail than before, finding a stormy sky of iron and silicate cloud.", ["The first exoplanet observed by optical interferometry", "Glows at about 880 °C"]),
    hrPlanet("d", imaged(25.9, 104.7, 234.6), 1.26, 9, 25.9, 105, "1,200", 3.9, "The second planet out, between the distances of Uranus and Neptune from the Sun. One of the three photographed in 2008, in the first picture of a family of planets round another star.", ["Circles the star about once a century"]),
    hrPlanet("c", imaged(43.4, 209.5, 335.9), 1.1, 9, 43.4, 210, "1,200", 6.1, "The third planet out, well beyond the distance of Neptune from the Sun. Water and carbon monoxide have been found in its light, and James Webb has since added carbon dioxide.", ["Its spectrum was among the first taken of an exoplanet seen directly"]),
    hrPlanet("b", HR_B, 1.19, 5, 68.8, 420, "950", 8.4, "The outermost and coolest of the four, nearly 70 times as far from its star as the Earth is from the Sun. It has moved only a small part of its 400-year orbit since it was first seen.", ["Announced in 2008, then found in Hubble pictures taken ten years earlier"]),
  ],
};

// ============================================================================= PSR B1257+12
// The pulsar itself comes from the pulsar catalogue, so the two modules agree on where it is.
const LICH = PULSARS.find((p) => p.psr === "PSR B1257+12");
const PSR = dirFromRaDec(LICH.ra, LICH.dec);
// Konacki & Wolszczan 2003, Table 2: periods, shapes, times and longitudes of pericentre from
// pulse timing (their ω is for the pulsar's reflex orbit; the planet is half a turn round), and
// tilts of 53° and 47° from the planets' pulls on each other (the innermost assumed to lie in
// the same plane). The node on the sky is not known and is set to zero.
const MJD = 2400000.5;
const PSR_B = sky(PSR, { aAU: 0.19, e: 0, i: 50, node: 0, argp: 180, tp: MJD + 49765.1, period: 25.262 });
const PSR_C = sky(PSR, { aAU: 0.36, e: 0.0186, i: 53, node: 0, argp: 250.4 - 180, tp: MJD + 49768.1, period: 66.5419 });
const PSR_D = sky(PSR, { aAU: 0.46, e: 0.0252, i: 47, node: 0, argp: 108.3 + 180, tp: MJD + 49766.5, period: 98.2114 });
const NOTE_PULSAR = `${IMPRESSION} It was found by the way it shifts the arrival of the pulsar's pulses, which measures its orbit and mass; its size is an estimate from the mass.`;
const pulsarPlanet = (id, name, orbit, radius, color, look, rows, text, facts) => ({
  id, name, type: "planet", parent: "lich", radius, color,
  typeLabel: "Pulsar planet · orbits PSR B1257+12",
  orbit, rot: { sync: true },   // assumed
  surface: { ls: 0.7, procedural: { style: 4, ...look } },
  info: { description: text, wiki: "https://en.wikipedia.org/wiki/PSR_B1257%2B12", rows, facts, note: NOTE_PULSAR },
});

const PSR_B1257 = {
  id: "psr-b1257", name: "PSR B1257+12", ra: LICH.ra, dec: LICH.dec, dist: LICH.dist,
  up: poleOf(PSR_C).up, view: 1.5, color: 0xbcd8ff, pulsar: "pulsar:" + LICH.name, starSuffix: "",
  info: {
    description: "The first planets ever found beyond the Solar System, in 1992, and they circle a dead star: a pulsar, the collapsed core left by a supernova, spinning 161 times a second. Three small worlds were detected by the tiny delays their pull puts into its ticking. They may have formed from the wreckage of a companion star.",
    wiki: "https://en.wikipedia.org/wiki/PSR_B1257%2B12",
    rows: [["Distance", "about 2,300 light-years"], ["Stars", "1 (a neutron star)"], ["Known planets", "3"]],
    facts: ["Found by Aleksander Wolszczan and Dale Frail with the Arecibo telescope", "The planets are bathed in radiation and the pulsar's wind", "Their names come from the undead: Lich, Draugr, Poltergeist, Phobetor"],
  },
  bodies: [
    {
      id: "lich", name: "Lich", type: "star", parent: null, radius: 12, color: 0xbcd8ff,
      typeLabel: "Pulsar · PSR B1257+12", aliases: ["PSR B1257+12"],
      // A neutron star gives off almost no visible light. `lum` is its measured X-ray glow, which
      // (with the floor every world gets) lights its planets dimly here; in truth they are dark.
      star: { kelvin: 60000, lum: 8e-5, lumVis: 1e-7, gran: [20, 70, 0], corona: 0 },
      info: {
        description: "A neutron star: more than the Sun's mass crushed into a ball about 25 km across, spinning once every 6.2 milliseconds. It is the remains of a massive star, spun up later by gas from a companion. Up close it would be a hard blue-white point; its radio beam sweeps past Earth 161 times a second.",
        wiki: "https://en.wikipedia.org/wiki/PSR_B1257%2B12",
        rows: [["Mass", "about 1.4 × Sun (typical; not measured)"], ["Diameter", "about 25 km"], ["Spin", "6.22 ms (161 turns a second)"], ["Age", "about a billion years or more"], ["Type", "millisecond pulsar"]],
        facts: ["Named Lich by the International Astronomical Union in 2015", "Gives off almost no visible light"],
        note: "Drawn as a small hot ball. The flashes and the beams seen from a distance are schematic: the real beam is radio, and far faster than the eye could follow.",
      },
    },
    pulsarPlanet("draugr", "Draugr", PSR_B, 2000, 0x8a8a92, { base: [0.2, 0.2, 0.22], alt: [0.31, 0.31, 0.34], seed: 2.8 },
      [["Mass", "0.020 × Earth (1.6 × the Moon)"], ["Diameter", "not measured"], ["Year", "25.3 days"], ["Distance from pulsar", "0.19 AU"], ["Discovered", "1994, Wolszczan", true], ["Designation", "PSR B1257+12 b (A)", true]],
      "The innermost and lightest: at less than twice the mass of our Moon it is the least massive planet known around any star. It was found two years after the other two.",
      ["The lowest-mass planet ever detected beyond the Solar System", "Drawn at the size its mass suggests, about 4,000 km across"]),
    pulsarPlanet("poltergeist", "Poltergeist", PSR_C, 1.48 * R_EARTH, 0x8d7f9a, { base: [0.19, 0.17, 0.22], alt: [0.31, 0.28, 0.35], seed: 5.4 },
      [["Mass", "4.3 × Earth"], ["Diameter", "not measured"], ["Year", "66.5 days"], ["Distance from pulsar", "0.36 AU"], ["Discovered", "1992, Wolszczan & Frail", true], ["Designation", "PSR B1257+12 c (B)", true]],
      "One of the first two planets ever found outside the Solar System: a world four times Earth's mass, a little closer to its pulsar than Mercury is to the Sun.",
      ["It and Phobetor circle in step: three of its orbits to two of Phobetor's", "Drawn at the size its mass suggests, 1.5 × Earth"]),
    pulsarPlanet("phobetor", "Phobetor", PSR_D, 1.44 * R_EARTH, 0x9a8a7a, { base: [0.23, 0.2, 0.18], alt: [0.35, 0.31, 0.27], seed: 7.7 },
      [["Mass", "3.9 × Earth"], ["Diameter", "not measured"], ["Year", "98.2 days"], ["Distance from pulsar", "0.46 AU"], ["Discovered", "1992, Wolszczan & Frail", true], ["Designation", "PSR B1257+12 d (C)", true]],
      "The outer of the first pair of exoplanets, nearly four times Earth's mass. Its pull and Poltergeist's on each other show up in the pulse timing, which is how their true masses and tilts are known.",
      ["Named for the Greek god of nightmares", "Drawn at the size its mass suggests, 1.4 × Earth"]),
  ],
};

// ============================================================================= planet nurseries
// Stars young enough still to wear the discs their planets are forming from (or, round Beta
// Pictoris, the rubble left over). The dust is drawn where it has been imaged; each grain orbits
// at the speed the star's mass sets.

// ---- Beta Pictoris: orbits from GRAVITY astrometry (as tabulated on Wikipedia, December 2026).
// The tables give each time of periastron only as an offset in days from an unstated date, so
// planet b is tied to something seen directly: it passed in front of the star in late August
// 2017 (true anomaly 270° - ω here), which puts its periastron at 2013.75. Planet c's follows
// from the same pair of offsets.
const BPIC = dirFromRaDec(86.82121, -51.06651);
const BPIC_B = sky(BPIC, { aAU: 10.07, e: 0.1032, i: 88.914, node: 31.911, argp: 199.6, period: 23.62 * YEAR, tp: jdOfYear(2013.75) });
const BPIC_C = sky(BPIC, { aAU: 2.7, e: 0.45, i: 89.03, node: 30.87, argp: 76.8, period: 3.379 * YEAR, tp: jdOfYear(2013.75) + 1356 - 455 });
const giantPlanet = (id, name, parent, orbit, rJ, look, rows, text, facts, note, extra = {}) => ({
  id, name, type: "planet", parent, radius: rJ * R_JUP, color: look.color,
  typeLabel: `Exoplanet · orbits ${look.star}`,
  orbit, rot: spinAbout(orbit, 0.42),   // day length assumed
  surface: { ls: 0, limb: 0.4, procedural: { style: 1, base: look.base, alt: look.alt, params: [8, 0.8, 0, 0], emit: look.emit, seed: look.seed } },
  atmosphere: haze(rJ * R_JUP, [1.0, 0.62, 0.45], 0.04),
  info: { description: text, wiki: look.wiki, rows, facts, note },
  ...extra,
});
const NOTE_IMAGED = "Appearance: an artist's impression. It has been photographed, but only as a point of light; its orbit and brightness are measured, its size comes from models of how young giant planets cool.";

const BETA_PICTORIS = {
  id: "beta-pictoris", name: "Beta Pictoris", ra: 86.82121, dec: -51.06651, dist: 63.4, group: "nurseries",
  up: poleOf(BPIC_B).up, view: 260, color: 0xe6ecff, starSuffix: "",
  discs: [{ around: "beta-pictoris", mass: 1.76, rings: [[12, 16, 60], [26, 30, 40], [50, 54, 30], [80, 84, 24], [90, 450, 1], [450, 1800, 0.06]], count: 52000, thickness: 3.2, e: 0.03, color: [1.0, 0.8, 0.58], opacity: 0.26 }],
  info: {
    description: "A young white star, about 23 million years old, with a vast disc of dust and rubble seen exactly edge-on from Earth, and two giant planets circling inside it. This was the first such disc ever photographed, in 1984: the first sight of a planetary system in the making around another star.",
    wiki: "https://en.wikipedia.org/wiki/Beta_Pictoris",
    rows: [["Distance", "63.4 light-years"], ["Stars", "1"], ["Known planets", "2, both imaged"]],
    facts: ["The disc reaches 1,800 times the Earth–Sun distance from the star", "Comets have been seen falling into the star, by the hundreds", "Planet b passed almost in front of its star in 2017"],
  },
  bodies: [
    {
      id: "beta-pictoris", name: "Beta Pictoris", type: "star", parent: null, radius: 1.53 * R_SUN, color: 0xe6ecff,
      typeLabel: "Star · Beta Pictoris system",
      rot: spinAbout(BPIC_B, 0.6),   // it spins at 130 km/s: about once in 14 hours
      star: { kelvin: 8054, lum: 8.7, absMag: 2.42, gran: [20, 70, 0.3], corona: 0.25 },
      info: {
        description: "A white star nearly twice the Sun's mass and only a two-hundredth of its age. Its dusty disc is rubble: comets and asteroids grinding each other down, much as the young Solar System did.",
        wiki: "https://en.wikipedia.org/wiki/Beta_Pictoris",
        rows: [["Mass", "1.76 × Sun"], ["Diameter", "1.53 × Sun"], ["Luminosity", "8.7 × Sun"], ["Surface temp", "8,050 K"], ["Age", "about 23 million years"], ["Spectral type", "A6V"]],
        facts: ["Visible to the naked eye from the southern hemisphere", "Leads a loose family of young stars born together"],
        note: NOTE_STAR,
      },
    },
    giantPlanet("beta-pictoris-c", "Beta Pictoris c", "beta-pictoris", BPIC_C, 1.2,
      { color: 0xc86a48, star: "Beta Pictoris", base: [0.38, 0.22, 0.17], alt: [0.2, 0.12, 0.1], emit: [0.75, 0.2, 0.05], seed: 3.1, wiki: "https://en.wikipedia.org/wiki/Beta_Pictoris_c" },
      [["Mass", "about 8.5 × Jupiter"], ["Diameter", "about 1.2 × Jupiter"], ["Year", "3.4 years"], ["Distance from star", "2.7 AU, on a stretched orbit"], ["Temperature", "about 1,250 K"], ["Discovered", "2019, from the star's wobble (Lagrange et al.)", true]],
      "The inner of the two giants, found in 2019 from the wobble it gives its star and photographed a year later. Its orbit is strongly stretched, swinging it between 1.5 and 3.9 times the Earth–Sun distance.",
      ["The first planet both weighed by its star's wobble and seen directly", "Still glowing from its formation"], NOTE_IMAGED),
    giantPlanet("beta-pictoris-b", "Beta Pictoris b", "beta-pictoris", BPIC_B, 1.37,
      { color: 0xd8744c, star: "Beta Pictoris", base: [0.4, 0.22, 0.16], alt: [0.2, 0.11, 0.09], emit: [0.95, 0.26, 0.06], seed: 6.4, wiki: "https://en.wikipedia.org/wiki/Beta_Pictoris_b" },
      [["Mass", "about 12.6 × Jupiter"], ["Diameter", "about 1.4 × Jupiter"], ["Year", "23.6 years"], ["Distance from star", "10 AU, about Saturn's distance from the Sun"], ["Temperature", "about 1,600 K"], ["Day", "about 8 hours"], ["Discovered", "2008, imaged with the Very Large Telescope (Lagrange et al.)", true]],
      "A young giant thirteen times Jupiter's mass, first photographed in 2003 and followed since round nearly a whole orbit. It was the first exoplanet whose day was measured: about 8 hours, spinning at 25 km/s.",
      ["Its pull warps the inner part of the dust disc", "Hot enough to glow orange: it is only about 23 million years old"], NOTE_IMAGED),
  ],
};
BETA_PICTORIS.bodies[2].rot = spinAbout(BPIC_B, 8.1 / 24);   // measured: its spectral lines are smeared by a spin of 25 km/s

// ---- PDS 70: two planets caught still gathering gas, in the gap they have swept in the disc.
// The disc is tilted 51.7° with its long axis at position angle 156.7°, and turns clockwise on
// the sky. The planets are set on circles in that plane (GRAVITY Collaboration, Wang et al.
// 2021: 20.8 and 34.3 AU), at the position angles where they were imaged at the start of 2020,
// with the periods Kepler's law gives for a star of 0.88 Suns.
const PDS = dirFromRaDec(212.04231, -41.39794);
const PDS_PLANE = { i: 180 - 51.7, node: 156.7 };
const pdsOrbit = (aAU, pa) => {
  const d = (pa - PDS_PLANE.node) * DEG;
  const along = Math.atan2(Math.sin(d) / Math.cos(PDS_PLANE.i * DEG), Math.cos(d));
  return sky(PDS, { aAU, e: 0, ...PDS_PLANE, argp: 0, M: along / DEG, epoch: jdOfYear(2020.0), period: Math.sqrt(aAU ** 3 / 0.88) * YEAR });
};
const PDS_B = pdsOrbit(20.8, 143.4), PDS_C = pdsOrbit(34.3, 279.3);
const NOTE_PDS = "Appearance: an artist's impression. It has been photographed, glowing in the light of hydrogen falling onto it, but only as a point; its position is measured, its mass and size are estimates.";

const PDS_70 = {
  id: "pds-70", name: "PDS 70", ra: 212.04231, dec: -41.39794, dist: 366.6, group: "nurseries",
  up: poleOf(PDS_B).up, view: 330, color: 0xffc98a, starSuffix: "",
  discs: [{ around: "pds-70", mass: 0.88, rings: [[3, 10, 14], [52, 68, 0.7], [68, 84, 1.3], [84, 120, 0.45]], count: 44000, thickness: 4, color: [1.0, 0.72, 0.44], opacity: 0.26 }],
  info: {
    description: "A star about five million years old with a broad ring of dust around it and a great gap in the middle, and in the gap, two planets photographed while still growing. They are the clearest case yet of worlds caught in the act of forming.",
    wiki: "https://en.wikipedia.org/wiki/PDS_70",
    rows: [["Distance", "367 light-years"], ["Stars", "1"], ["Known planets", "2, both imaged"]],
    facts: ["The gap the planets have cleared is wider than the orbit of Neptune", "Gas can be seen falling onto both planets", "Planet c has a disc of its own, where moons may be forming"],
  },
  bodies: [
    {
      id: "pds-70", name: "PDS 70", type: "star", parent: null, radius: 1.14 * R_SUN, color: 0xffc98a,
      typeLabel: "Star · PDS 70 system",
      rot: spinAbout(PDS_B, 3.03),
      star: { kelvin: 4247, lum: 0.38, absMag: 6.95, gran: [14, 55, 1], spots: 0.6, corona: 0.9 },
      info: {
        description: "An orange star a little lighter than the Sun and a thousand times younger, not yet burning hydrogen steadily. Its disc of gas and dust is what its planets are being made from.",
        wiki: "https://en.wikipedia.org/wiki/PDS_70",
        rows: [["Mass", "about 0.9 × Sun"], ["Diameter", "1.1 × Sun"], ["Surface temp", "4,250 K"], ["Age", "about 5 million years"], ["Rotation", "3 days"], ["Spectral type", "K7"]],
        facts: ["A T Tauri star: young, spotted and restless", "In the constellation Centaurus"],
        note: NOTE_STAR,
      },
    },
    giantPlanet("pds-70-b", "PDS 70 b", "pds-70", PDS_B, 1.77,
      { color: 0xd8683f, star: "PDS 70", base: [0.4, 0.2, 0.14], alt: [0.2, 0.1, 0.08], emit: [0.9, 0.24, 0.06], seed: 2.2, wiki: "https://en.wikipedia.org/wiki/PDS_70b" },
      [["Mass", "a few × Jupiter (uncertain)"], ["Diameter", "about 1.8 × Jupiter"], ["Year", "about 100 years"], ["Distance from star", "about 21 AU, Uranus's distance from the Sun"], ["Temperature", "about 1,200 K"], ["Discovered", "2018, SPHERE at the Very Large Telescope (Keppler et al.)", true]],
      "The first planet photographed inside the gap of the disc it is forming from. It is swollen and red-hot, and gas is still raining onto it.",
      ["The first protoplanet imaged beyond doubt", "Its orbit is drawn as a circle: the true one is somewhat stretched"], NOTE_PDS),
    giantPlanet("pds-70-c", "PDS 70 c", "pds-70", PDS_C, 2.0,
      { color: 0xc8603c, star: "PDS 70", base: [0.38, 0.19, 0.14], alt: [0.19, 0.1, 0.08], emit: [0.8, 0.2, 0.05], seed: 7.5, wiki: "https://en.wikipedia.org/wiki/PDS_70c" },
      [["Mass", "a few × Jupiter (uncertain)"], ["Diameter", "about 2 × Jupiter"], ["Year", "about 210 years"], ["Distance from star", "about 34 AU, beyond Neptune's distance from the Sun"], ["Discovered", "2019, MUSE at the Very Large Telescope (Haffert et al.)", true]],
      "The outer planet, at the inner edge of the bright ring. In 2021 the ALMA radio telescopes found a disc of dust around the planet itself, about as wide as the Earth's orbit: the first seen around a planet beyond the Solar System, and the kind of place moons are made.",
      ["Takes about twice as long to orbit as planet b", "Its own disc holds enough dust for three moons the size of ours"], NOTE_PDS,
      // its own disc, drawn out to a tenth of the measured limit so that it can be told from the planet's glow
      { rings: { inner: 4e5, outer: 1.5e7, opacity: 1, color: [1.0, 0.7, 0.45], bands: [[2.5e6, 2.2e6, 0.5], [7.5e6, 4e6, 0.28], [1.25e7, 2e6, 0.12]] } }),
  ],
};

// ---- HL Tauri: the picture that showed planets forming. In 2014 the ALMA telescopes resolved
// its disc into bright rings parted by dark gaps (at 13, 32, 42, 50, 64, 74 and 91 AU: ALMA
// Partnership 2015, recalled from the paper), each gap probably swept by a planet no one has
// yet seen. Tilt 46.7°, long axis at position angle 138°.
const HLTAU = dirFromRaDec(67.91015, 18.23268);
const HL_PLANE = sky(HLTAU, { aAU: 1, e: 0, i: 46.72, node: 138.02, argp: 0, M: 0, epoch: J2000, period: 365 });

const HL_TAURI = {
  id: "hl-tauri", name: "HL Tauri", ra: 67.91015, dec: 18.23268, dist: 450, group: "nurseries",
  up: poleOf(HL_PLANE).up, view: 320, color: 0xffb070, starSuffix: "",
  discs: [{ around: "hl-tauri", mass: 1.7, rings: [[2, 10.5, 9], [16, 29, 3.2], [35.5, 40.5, 2.6], [43.5, 48.5, 2.3], [51.5, 59.5, 1.9], [68.5, 71, 1.7], [76.5, 87, 1.2], [95, 118, 0.6]], count: 56000, thickness: 1.6, e: 0.006, color: [1.0, 0.62, 0.36], opacity: 0.3 }],
  info: {
    description: "A star less than a million years old, still wrapped in the cloud it was born from, with a disc that ALMA's radio telescopes resolved in 2014 into a set of bright rings and dark gaps. The gaps are thought to be lanes swept clear by planets forming far sooner than anyone had expected.",
    wiki: "https://en.wikipedia.org/wiki/HL_Tauri",
    rows: [["Distance", "450 light-years"], ["Stars", "1"], ["Known planets", "none seen: seven gaps in the disc"]],
    facts: ["The disc is several times as wide as Neptune's orbit", "The image was among the sharpest ALMA had ever made", "In visible light the star is hidden by dust: the rings are seen by their own faint radio glow"],
  },
  bodies: [
    {
      id: "hl-tauri", name: "HL Tauri", type: "star", parent: null, radius: 3.5 * R_SUN, color: 0xffb070,
      typeLabel: "Star · HL Tauri system",
      rot: spinAbout(HL_PLANE, 6),
      // size and brightness are rough: the star is buried in dust and not seen directly
      star: { kelvin: 4000, lum: 2.8, absMag: 9, gran: [10, 40, 1.1], spots: 0.6, corona: 0.9 },
      info: {
        description: "A newborn star, still shrinking and swollen to several times the Sun's width. It is hidden from ordinary telescopes by the dusty cloud around it, so its size and brightness are only roughly known.",
        wiki: "https://en.wikipedia.org/wiki/HL_Tauri",
        rows: [["Mass", "about 1–2 × Sun"], ["Age", "under a million years"], ["Spectral type", "K"], ["Diameter", "not measured"]],
        facts: ["Drives a jet of gas along its poles", "In the Taurus star-forming clouds"],
        note: "Drawn from rough estimates: the star is hidden in dust and has not been measured directly. The rings of its disc are placed where they were imaged.",
      },
    },
  ],
};

// ============================================================================= giant stars
// Stars near the ends of their lives, swollen to the size of planetary systems. Round each, the
// orbits of two of our own planets are drawn as rulers, in the plane they have at home.
const ECLIPTIC_UP = [0, 1, 0];
const ruler = (parent, planet, aAU, days, color, phase) => ({
  id: `${parent}-${planet.toLowerCase()}-orbit`, name: `Orbit of ${planet}, for scale`, type: "scale", parent, radius: 0, color,
  orbit: { kind: "kepler", aAU, e: 0, i: 0, node: 0, argp: 0, M: phase, epoch: J2000, period: days },
});
const RULER = { Jupiter: [5.2, 4332.6, 0xd8b98c], Saturn: [9.58, 10759, 0xe8d5a3], Uranus: [19.2, 30687, 0x9fd8e6], Neptune: [30.07, 60190, 0x4f74e0] };
const rulers = (parent, names) => names.map((n, k) => ruler(parent, n, ...RULER[n], 40 + 150 * k));
const NOTE_GIANT = "Size and colour follow the star's measured radius and temperature (both uncertain by tens of per cent: its edge is not sharp). The surface, with its few enormous convection cells, is an impression.";
const giant = ({ id, name, ra, dec, dist, rSun, kelvin, lum, absMag, years, view, rulersFor, info, starInfo }) => ({
  id, name, ra, dec, dist, group: "giants", up: ECLIPTIC_UP, view, color: 0xff9a5c, starSuffix: "",
  info,
  bodies: [
    {
      id: id + "-star", name, type: "star", parent: null, radius: rSun * R_SUN, color: 0xff9a5c, viewRadii: 3.4,
      typeLabel: "Red supergiant",
      rot: { ra: 0, dec: 90, w0: 0, rate: 360 / (years * YEAR) },
      star: { kelvin, lum, absMag, gran: [2.6, 9, 1.5], spots: 0.75, corona: 0.55, gain: 0.5 },
      info: starInfo,
    },
    ...rulers(id + "-star", rulersFor),
  ],
});

const BETELGEUSE = giant({
  id: "betelgeuse", name: "Betelgeuse", ra: 88.79294, dec: 7.40706, dist: 548, rSun: 764, kelvin: 3600, lum: 87000, absMag: -5.68, years: 36, view: 32, rulersFor: ["Jupiter", "Saturn"],
  info: {
    description: "The red shoulder of Orion: a star so swollen that, put in place of the Sun, it would swallow Mercury, Venus, Earth, Mars and the asteroid belt, and reach most of the way to Jupiter. It is near the end of its life and will explode as a supernova, some time in the next hundred thousand years.",
    wiki: "https://en.wikipedia.org/wiki/Betelgeuse",
    rows: [["Distance", "about 550 light-years (uncertain)"], ["Stars", "1, with a small companion reported in 2025"], ["Known planets", "none"]],
    facts: ["The rings drawn round it are the orbits of Jupiter and Saturn, for scale", "In 2019–20 it faded by more than half, behind dust it had coughed out", "One of the few stars whose disc telescopes can resolve"],
  },
  starInfo: {
    description: "A red supergiant about 760 times the width of the Sun and 90,000 times as bright, though only about 15 times its mass: its outer layers are thinner than a laboratory vacuum. Its surface boils in a handful of convection cells, each larger than the orbit of the Earth.",
    wiki: "https://en.wikipedia.org/wiki/Betelgeuse",
    rows: [["Mass", "about 14–19 × Sun"], ["Diameter", "about 640–764 × Sun (shown: 764)"], ["Luminosity", "about 65,000–90,000 × Sun"], ["Surface temp", "about 3,600 K"], ["Rotation", "about 36 years"], ["Age", "about 10 million years"], ["Spectral type", "M1–2 Ia–ab"]],
    facts: ["Tenth-brightest star in the night sky, on average", "Varies in brightness over months and years", "When it explodes it will rival the full Moon for weeks"],
    note: NOTE_GIANT,
  },
});
const VY_CMA = giant({
  id: "vy-canis-majoris", name: "VY Canis Majoris", ra: 110.74304, dec: -25.76757, dist: 3820, rSun: 1420, kelvin: 3490, lum: 270000, absMag: -2.4, years: 300, view: 60, rulersFor: ["Saturn", "Uranus"],
  info: {
    description: "One of the largest stars known: about 1,400 times the width of the Sun. In the Sun's place its surface would lie beyond the orbit of Jupiter. It is shedding its outer layers in vast, lopsided eruptions, wrapping itself in a nebula of its own dust.",
    wiki: "https://en.wikipedia.org/wiki/VY_Canis_Majoris",
    rows: [["Distance", "3,820 light-years"], ["Stars", "1"], ["Known planets", "none"]],
    facts: ["The rings drawn round it are the orbits of Saturn and Uranus, for scale", "Light takes about six hours to travel round it", "Sheds an Earth's worth of gas and dust every few days"],
  },
  starInfo: {
    description: "A red hypergiant about 1,420 times the Sun's width and some 270,000 times its light, heavily dimmed by the dust it throws off. A passenger jet would need about 800 years to fly once around it.",
    wiki: "https://en.wikipedia.org/wiki/VY_Canis_Majoris",
    rows: [["Mass", "about 17 × Sun"], ["Diameter", "about 1,420 × Sun"], ["Luminosity", "about 180,000–270,000 × Sun"], ["Surface temp", "about 3,490 K"], ["Spectral type", "M3–M4.5"]],
    facts: ["Its light is dimmed to a hundredth by its own dust, as seen from Earth", "Its rotation is not measured"],
    note: NOTE_GIANT,
  },
});
const UY_SCUTI = giant({
  id: "uy-scuti", name: "UY Scuti", ra: 276.90222, dec: -12.46635, dist: 5871, rSun: 909, kelvin: 3550, lum: 124000, absMag: -1.9, years: 200, view: 40, rulersFor: ["Jupiter", "Saturn"],
  info: {
    description: "For years listed as the largest star known, at 1,700 times the Sun's width. Better distances have since shrunk it to about 900: still vast enough that in the Sun's place it would reach most of the way to Jupiter. The story is a fair picture of how hard such stars are to measure.",
    wiki: "https://en.wikipedia.org/wiki/UY_Scuti",
    rows: [["Distance", "about 5,900 light-years"], ["Stars", "1"], ["Known planets", "none"]],
    facts: ["The rings drawn round it are the orbits of Jupiter and Saturn, for scale", "Hidden behind the dust of the Milky Way: invisible to the naked eye", "Pulsates over about two years"],
  },
  starInfo: {
    description: "A red supergiant about 900 times the Sun's width and 120,000 times its light, by the 2023 measurement used here. An earlier estimate, made with a distance now thought too large, put it at 1,700.",
    wiki: "https://en.wikipedia.org/wiki/UY_Scuti",
    rows: [["Diameter", "about 909 × Sun (2023); 1,708 × Sun (2012)"], ["Luminosity", "about 124,000 × Sun"], ["Surface temp", "about 3,550 K"], ["Spectral type", "M2–M4 Ia"]],
    facts: ["Its rotation is not measured"],
    note: NOTE_GIANT,
  },
});

// ---- Eta Carinae: two enormous stars on a very stretched orbit, inside the nebula one of them
// threw off in the 1840s. Period, size and shape of the orbit are measured; its orientation
// (tilt 138°, the smaller star behind the larger at closest approach, the orbit's axis along
// the nebula's) is from models of the colliding winds (Madura et al. 2012). Closest approaches
// fall every 2,022.7 days from 2003.49 (Damineli et al. 2008).
const ETA = dirFromRaDec(161.26496, -59.68452);
const ETA_AB = { aAU: 15.4, e: 0.9, i: 138, node: 47, argp: 83, period: 2022.7, tp: 2452819.2 };
const [ETA_A, ETA_B] = pair(ETA, ETA_AB, 100, 40);

const ETA_CARINAE = {
  id: "eta-carinae", name: "Eta Carinae", ra: 161.26496, dec: -59.68452, dist: 7500, group: "giants",
  up: poleOf(ETA_B).up, view: 75, color: 0xdfe6ff, claimWithin: 0.01, claimAnyDistance: true,
  info: {
    description: "Two of the most massive stars known, locked in an orbit so stretched that every five and a half years they sweep past each other about as close as Mars is to the Sun. In the 1840s the larger one erupted, for a while becoming the second-brightest star in the sky, and threw off the hourglass cloud that now surrounds them: the Homunculus Nebula.",
    wiki: "https://en.wikipedia.org/wiki/Eta_Carinae",
    rows: [["Distance", "7,500 light-years"], ["Stars", "2"], ["Next closest approach", "every 5.54 years: 2025, 2031"]],
    facts: ["Together they shine with five million times the Sun's light", "Their winds collide at thousands of kilometres a second, glowing in X-rays", "Zoom out half a light-year to see the nebula around them"],
  },
  bodies: [
    {
      id: "eta-carinae-a", name: "Eta Carinae A", type: "star", parent: null, radius: 240 * R_SUN, color: 0xdfe6ff, viewRadii: 5,
      typeLabel: "Star · Eta Carinae", aliases: ["Eta Carinae"],
      orbit: ETA_A,
      star: { kelvin: 15000, lum: 4000000, absMag: -7.5, gran: [5, 18, 0.6], corona: 0.9 },
      info: {
        description: "A star of about a hundred Suns, four million times as bright, and so close to tearing itself apart that it has no proper surface: what is seen is the top of a dense wind streaming off it. It survived the eruption of the 1840s, in which it threw out more than ten Suns' worth of gas.",
        wiki: "https://en.wikipedia.org/wiki/Eta_Carinae",
        rows: [["Mass", "about 100 × Sun"], ["Diameter", "ill-defined: 130–740 × Sun (shown: 240)"], ["Luminosity", "about 4,000,000 × Sun"], ["Temperature", "9,500–23,000 K, depending on depth"], ["Type", "luminous blue variable"]],
        facts: ["Loses a Sun's mass every thousand years, even when quiet", "Will end as a supernova, possibly a very bright one"],
        note: "Drawn as a ball at an arbitrary depth in its wind: the star has no sharp surface. Its mass, light and orbit are measured or modelled.",
      },
    },
    {
      id: "eta-carinae-b", name: "Eta Carinae B", type: "star", parent: null, radius: 20 * R_SUN, color: 0xbcd0ff,
      typeLabel: "Star · Eta Carinae",
      orbit: ETA_B,
      star: { kelvin: 37200, lum: 400000, lumVis: 30000, gran: [20, 70, 0.15], corona: 0.4 },
      info: {
        description: "The companion: a hot blue star of thirty Suns or more, never seen directly because its partner's wind hides it. It is known from the clockwork changes it causes every 5.54 years as it plunges past the larger star.",
        wiki: "https://en.wikipedia.org/wiki/Eta_Carinae",
        rows: [["Mass", "about 30–80 × Sun"], ["Diameter", "about 14–24 × Sun"], ["Luminosity", "under 1,000,000 × Sun"], ["Surface temp", "about 37,000 K"]],
        facts: ["Its fast, thin wind carves a cavity in its partner's slow, dense one", "At its farthest it is 29 times the Earth–Sun distance from its partner"],
        note: "Never seen directly: its size, temperature and orbit are inferred from the system's light and X-rays.",
      },
    },
  ],
};

/** The systems, by kind and then nearest first. */
export const SYSTEMS = [
  ALPHA_CENTAURI, SIRIUS_SYSTEM, TRAPPIST_1, PEGASI_51, ALGOL_SYSTEM, HR_8799, KEPLER_16, PSR_B1257,
  BETA_PICTORIS, PDS_70, HL_TAURI,
  BETELGEUSE, VY_CMA, UY_SCUTI, ETA_CARINAE,
];

export const SYSTEM_CREDIT = "Positions, distances, masses and orbits are measured. Surfaces of planets beyond the Solar System are artist's impressions.";
