// Black holes: real ones, at their catalogued positions, with their measured masses.
//
// `at`        where it is: { gc: true } = the centre of the Milky Way model, { ra, dec, ly }
//             (J2000 degrees, light-years) or { l, b, ly } (galactic degrees).
// `axis`      spin / disc axis as seen from the Sun: `incl` is the angle in degrees between
//             the axis and the direction from the hole toward us (0 = pointing straight at
//             us), `pa` the position angle of its projection on the sky, north through east.
//             Matter orbits counter-clockwise about it. Left out when a companion's orbit
//             defines the plane.
// `disk`      thin, luminous accretion disc (quasars, X-ray binaries). Radii are in
//             Schwarzschild radii; the inner edge is the innermost stable orbit at 3.
// `flow`      hot, puffed-up, faint accretion flow (Sgr A*, M87*): `h` = thickness / radius.
// `jet`       relativistic jets along both directions of the axis: length in light-years,
//             `beta` = speed / c.
// `glow`      how the unresolved source looks from far away: absolute magnitude, B-V, and
//             `maxVis`, the most magnitudes above the faintest visible star it is ever drawn at
//             (a stand-in for exposure: up close a quasar would otherwise white out the view).
// `host`      the galaxy around a distant hole, as a generated cloud (radius in light-years).
// `field`     the stars around it, as a statistical model: "nucleus" is the dense cusp of a
//             galactic centre, "disc" an ordinary patch of the Milky Way.
// `companion` a star in orbit: visual-binary elements in degrees, period in days, periastron
//             as a Julian date. Positions are of the star relative to the hole.
//
// On colour: the discs are rendered as thermal emitters, with the Doppler and gravitational
// shifts applied to their temperature. Real discs peak in the ultraviolet or X-rays, where the
// eye would see only blue-white, so `temp` compresses that scale into the visible range. The
// hot flows of Sgr A* and M87* shine by radio synchrotron emission; their orange is the
// conventional rendering used for the Event Horizon Telescope images.

export const SOLAR_RS_KM = 2.95325008; // Schwarzschild radius of one solar mass

export const BLACK_HOLES = [
  {
    id: "sgr-a", name: "Sagittarius A*", cls: "Supermassive black hole", massSun: 4.297e6, at: { gc: true },
    axis: { incl: 155, pa: 120 }, viewEl: 58,
    flow: { rOut: 12, h: 0.38, temp: 4200, gain: 1.0 },
    glow: { absMag: 2, bv: 1.3, maxVis: 3.2 },
    field: { kind: "nucleus", n: 16000, radius: 45, rMin: 0.04, young: 0.12, expo: 9.5 },
    sStars: true, labelRange: 6e4,
    info: {
      description: "Sagittarius A* is the black hole at the centre of the Milky Way: 4.3 million solar masses in a region smaller than Mercury's orbit. It was weighed by tracking the stars that whip around it, and imaged by the Event Horizon Telescope in 2022. It feeds on only a trickle of hot gas, so it glows faintly.",
      facts: ["Its event horizon is about 25 million km across", "The star S2 orbits it every 16 years, reaching 2.5% of the speed of light", "Its discovery earned the 2020 Nobel Prize in Physics"],
      wiki: "https://en.wikipedia.org/wiki/Sagittarius_A*",
    },
  },
  {
    id: "cyg-x1", name: "Cygnus X-1", cls: "Stellar black hole · X-ray binary", massSun: 17.5, at: { ra: 299.590316, dec: 35.201607, ly: 7300 },
    disk: { rOut: 34, temp: 9000, gain: 1.0 },
    glow: { absMag: -2, bv: 0.0, maxVis: 7 },
    field: { kind: "disc", n: 36000 },
    companion: { id: "hde226868", name: "HDE 226868", cls: "Blue supergiant · companion of Cygnus X-1", radiusSun: 22.9, temp: 28500, absMag: -6.5, bv: -0.2, periodDays: 5.599829, e: 0.018, aAU: 0.222, i: 30, node: 64, argp: 0, epoch: 2441163.5,
      info: { description: "HDE 226868 is the blue supergiant that Cygnus X-1 orbits: nearly thirty times the mass of the Sun and hundreds of thousands of times as luminous. The black hole circles it every 5.6 days, closer than Mercury is to the Sun, pulling gas from the star's wind into its disc.", facts: ["Spectral type O9.7 Iab", "About 23 times the Sun's radius", "Loses mass in a fierce stellar wind that feeds the black hole"], wiki: "https://en.wikipedia.org/wiki/HDE_226868" } },
    labelRange: 1.2e4,
    info: {
      description: "Cygnus X-1 was the first object widely accepted to be a black hole. It orbits a blue supergiant star every 5.6 days, pulling gas from the star's wind into a disc heated to millions of degrees that blazes in X-rays.",
      facts: ["Discovered in 1964 as an X-ray source", "Subject of a famous bet between Stephen Hawking and Kip Thorne, which Hawking conceded in 1990", "Mass estimates range from about 14 to 21 Suns"],
      wiki: "https://en.wikipedia.org/wiki/Cygnus_X-1",
    },
  },
  {
    id: "gaia-bh1", name: "Gaia BH1", cls: "Stellar black hole · dormant", massSun: 9.27, at: { ra: 262.171236, dec: -0.580979, ly: 1560 },
    field: { kind: "disc", n: 36000 },
    companion: { id: "gaia-bh1-star", name: "Gaia BH1's star", cls: "Sun-like star · companion of Gaia BH1", radiusSun: 0.99, temp: 5850, absMag: 4.6, bv: 0.64, periodDays: 185.387, e: 0.4323, aAU: 1.4, i: 126.8, node: 97.0, argp: 16.509, epoch: 2457387.9,
      info: { description: "A near-twin of the Sun that orbits a black hole. Its 185-day wobble, measured by the Gaia spacecraft, is the only evidence that the black hole is there at all: the star itself is entirely ordinary.", facts: ["0.93 solar masses, 5,850 K", "Orbits at about the distance of Mars from the Sun", "How it survived its companion's collapse is not understood"], wiki: "https://en.wikipedia.org/wiki/Gaia_BH1" } },
    labelRange: 6000,
    info: {
      description: "Gaia BH1 is the nearest known black hole, 1,560 light-years away in Ophiuchus. It was found in 2022 not by any light of its own but by the wobble of a Sun-like star that orbits it every 185 days. With nothing falling in it is completely dark: only the bending of starlight gives it away.",
      facts: ["The nearest known black hole to Earth", "About 9 solar masses, with an event horizon 55 km across", "Dormant: no accretion disc, no X-rays"],
      wiki: "https://en.wikipedia.org/wiki/Gaia_BH1",
    },
  },
  {
    id: "m31", name: "Andromeda's black hole (M31*)", cls: "Supermassive black hole", massSun: 1.4e8, at: { l: 121.17, b: -21.57, ly: 2.54e6 },
    axis: { incl: 55, pa: 55 }, viewEl: 50,
    flow: { rOut: 11, h: 0.4, temp: 3900, gain: 0.22 },
    glow: { absMag: 6, bv: 1.4, maxVis: 2.4 },
    field: { kind: "nucleus", n: 12000, radius: 60, rMin: 0.3, young: 0.1, expo: 8.0 },
    labelRange: 4e5,
    info: {
      description: "At the centre of the Andromeda Galaxy sits a black hole of more than a hundred million solar masses, some thirty times heavier than the Milky Way's. It is remarkably quiet, wrapped in a dense cluster of stars.",
      facts: ["About 140 million solar masses", "Ringed by a compact disc of young blue stars", "Expected to merge with Sagittarius A* after the two galaxies collide"],
      wiki: "https://en.wikipedia.org/wiki/Andromeda_Galaxy",
    },
  },
  {
    id: "cen-a", name: "Centaurus A's black hole", cls: "Supermassive black hole · active nucleus", massSun: 5.5e7, at: { l: 309.5, b: 19.4, ly: 12.4e6 },
    axis: { incl: 50, pa: 51 }, viewEl: 40,
    flow: { rOut: 12, h: 0.36, temp: 4500, gain: 1.1 },
    glow: { absMag: -5, bv: 1.2, maxVis: 3.6 },
    jet: { ly: 19000, beta: 0.5 },
    host: { radius: 45000, n: 6000, color: [1.0, 0.85, 0.68] },
    field: { kind: "nucleus", n: 11000, radius: 120, rMin: 0.3, young: 0.05, expo: 7.6 },
    labelRange: 3e6,
    info: {
      description: "The black hole in Centaurus A, the nearest giant radio galaxy: 55 million solar masses, feeding on the remains of a spiral galaxy its host swallowed and driving jets that have inflated lobes of radio-emitting plasma a million light-years across.",
      facts: ["55 million solar masses", "Its jet moves at about half the speed of light", "Its radio lobes span some 8 degrees of our sky"],
      wiki: "https://en.wikipedia.org/wiki/Centaurus_A",
    },
  },
  {
    id: "m87", name: "M87*", cls: "Supermassive black hole · active nucleus", massSun: 6.5e9, at: { l: 283.78, b: 74.49, ly: 53.8e6 },
    axis: { incl: 163, pa: 108 }, viewEl: 62,
    flow: { rOut: 12, h: 0.36, temp: 4000, gain: 1.4 },
    glow: { absMag: -14, bv: 1.1, maxVis: 4.2 },
    jet: { ly: 16000, beta: 0.9 },
    host: { radius: 60000, n: 7000, color: [1.0, 0.86, 0.66] },
    field: { kind: "nucleus", n: 12000, radius: 400, rMin: 1.5, young: 0.02, expo: 6.2 },
    labelRange: 5e6,
    info: {
      description: "M87* is the giant black hole at the heart of the galaxy Messier 87: 6.5 billion solar masses, with an event horizon three times the width of Pluto's orbit. In 2019 it became the first black hole ever imaged. It launches a jet of plasma thousands of light-years long at nearly the speed of light.",
      facts: ["The first black hole ever photographed (Event Horizon Telescope, 2019)", "Its event horizon is about 260 AU across", "Its jet reaches 5,000 light-years from the core as we see it"],
      wiki: "https://en.wikipedia.org/wiki/Messier_87",
    },
  },
  {
    id: "3c273", name: "3C 273", cls: "Quasar", massSun: 8.86e8, at: { ra: 187.27792, dec: 2.05239, ly: 2.11e9 },
    axis: { incl: 20, pa: 222 },
    disk: { rOut: 30, temp: 5200, gain: 1.0 },
    jet: { ly: 5.5e5, beta: 0.9 },
    host: { radius: 50000, n: 5000, color: [1.0, 0.88, 0.72], gain: 0.6 },
    glow: { absMag: -26.7, bv: 0.1 },
    field: { kind: "nucleus", n: 9000, radius: 400, rMin: 3, young: 0.05, expo: 5.6 },
    labelRange: 4e8,
    info: {
      description: "3C 273 was the first quasar ever identified, in 1963: a black hole of nearly 900 million solar masses whose accretion disc outshines the hundreds of billions of stars of its host galaxy. It is the brightest quasar in our sky, and fires a jet 200,000 light-years long.",
      facts: ["First quasar identified (Maarten Schmidt, 1963)", "Four trillion times the Sun's luminosity", "Visible in a backyard telescope from 2.4 billion light-years away"],
      wiki: "https://en.wikipedia.org/wiki/3C_273",
    },
  },
  {
    id: "ton618", name: "TON 618", cls: "Quasar · ultramassive black hole", massSun: 4.07e10, at: { ra: 187.10375, dec: 31.47722, ly: 1.82e10 },
    axis: { incl: 35, pa: 70 },
    disk: { rOut: 32, temp: 6000, gain: 1.0 },
    glow: { absMag: -30.7, bv: 0.0 },
    field: { kind: "nucleus", n: 9000, radius: 600, rMin: 8, young: 0.05, expo: 5.0 },
    labelRange: 1.5e9,
    info: {
      description: "TON 618 holds one of the most massive black holes known: about 40 billion solar masses, with an event horizon some 1,600 AU across, more than 25 times the width of Neptune's orbit. Its accretion disc shines with the light of 140 trillion Suns. We see it as it was 10.8 billion years ago.",
      facts: ["About 40 billion solar masses (estimates run to 66 billion)", "140 trillion times the Sun's luminosity", "Its light has travelled for 10.8 billion years"],
      wiki: "https://en.wikipedia.org/wiki/TON_618",
    },
  },
];

// The S-stars: young stars on tight orbits around Sagittarius A*, the measurement that proved
// it is a black hole. Elements from Gillessen et al. 2017 (ApJ 837, 30); S2 from the GRAVITY
// Collaboration. Columns: name, semi-major axis (arcsec), eccentricity, inclination, position
// angle of the ascending node, argument of periapsis (degrees), periapsis passage (year),
// period (years), K-band magnitude.
export const S_STARS = [
  ["S1", 0.595, 0.556, 119.14, 342.04, 122.3, 2001.8, 166.0, 14.7],
  ["S2", 0.1251, 0.8843, 133.91, 228.07, 66.25, 2018.379, 16.0518, 13.95],
  ["S4", 0.357, 0.3905, 80.33, 258.84, 290.8, 1957.4, 77.0, 14.4],
  ["S6", 0.6574, 0.84, 87.24, 85.07, 116.23, 2108.61, 192.0, 15.4],
  ["S8", 0.4047, 0.8031, 74.37, 315.43, 346.7, 1983.64, 92.9, 14.5],
  ["S9", 0.2724, 0.644, 82.41, 156.6, 150.6, 1976.71, 51.3, 15.1],
  ["S12", 0.2987, 0.8883, 33.56, 230.1, 317.9, 1995.59, 58.9, 15.5],
  ["S13", 0.2641, 0.425, 24.7, 74.5, 245.2, 2004.86, 49.0, 15.8],
  ["S14", 0.2863, 0.9761, 100.59, 226.38, 334.59, 2000.12, 55.3, 15.7],
  ["S17", 0.3559, 0.397, 96.83, 191.62, 326.0, 1991.19, 76.6, 15.3],
  ["S18", 0.2379, 0.471, 110.67, 49.11, 349.46, 1993.86, 41.9, 16.7],
  ["S19", 0.52, 0.75, 71.96, 344.6, 155.2, 2005.39, 135.0, 16.0],
  ["S21", 0.219, 0.764, 58.8, 259.64, 166.4, 2027.4, 37.0, 16.9],
  ["S23", 0.253, 0.56, 48.0, 249.0, 39.0, 2024.7, 45.8, 17.8],
  ["S29", 0.428, 0.728, 105.8, 161.96, 346.5, 2025.96, 101.0, 16.7],
  ["S31", 0.449, 0.5497, 109.03, 137.16, 308.0, 2018.07, 108.0, 15.7],
  ["S33", 0.657, 0.608, 60.5, 100.1, 303.7, 1928.0, 192.0, 16.0],
  ["S38", 0.1416, 0.8201, 171.1, 101.06, 17.99, 2003.19, 19.2, 17.0],
  ["S39", 0.37, 0.9236, 89.36, 159.03, 23.3, 2000.06, 81.1, 16.8],
  ["S55", 0.1078, 0.7209, 150.1, 325.5, 331.5, 2009.34, 12.8, 17.5],
  ["S60", 0.3877, 0.7179, 126.87, 170.54, 29.37, 2023.89, 87.1, 16.3],
  ["S175", 0.414, 0.9867, 88.53, 326.83, 68.52, 2009.51, 96.2, 17.5],
];

export const S2_INFO = {
  description: "S2 is the star that proved Sagittarius A* is a black hole. It loops around the galactic centre every 16 years on a stretched orbit that takes it within 120 AU of the hole, where it reaches 7,700 km/s. Its 2018 close pass confirmed two predictions of general relativity: gravitational redshift, and the slow rotation of the orbit itself.",
  facts: ["Orbital period 16.05 years", "Closest approach about 120 AU, four times Neptune's distance from the Sun", "Its last close pass was in May 2018; the next is in 2034"],
  wiki: "https://en.wikipedia.org/wiki/S2_(star)",
};
