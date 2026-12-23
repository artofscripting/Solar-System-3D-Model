// The solar system catalogue: physical data, orbits, rotation models, textures and streaming
// imagery, plus the reference text shown in the info panel.
//
// Orbits
//   planets   JPL "Approximate Positions of the Planets" (Keplerian elements + rates, valid
//             1800-2050): https://ssd.jpl.nasa.gov/planets/approx_pos.html
//   others    JPL Small-Body Database osculating elements (heliocentric, ecliptic J2000)
//   moons     JPL Horizons osculating elements at JD 2461200.5 (2026-06-09), ecliptic J2000,
//             advanced with each moon's mean sidereal period
//   the Moon  analytic lunar theory (src/core/astro.js)
//   visitors  bodies from other stars on unbound paths (e > 1): JPL Small-Body Database, given
//             by perihelion distance and date instead of a period
// A body with a map shows that map. One without (most small moons and asteroids here) is drawn
// from its measured size, shape and colour with a generated surface; `info.note` says which of
// those have never been seen up close at all.
// Rotation: IAU WGCCRE pole (right ascension, declination) and prime meridian W = w0 + rate * d.
// Radii are in km; `radii` is [toward prime meridian, polar, sideways] for non-spherical bodies.

const TREK = (path, ext) => `https://trek.nasa.gov/tiles/${path}/1.0.0/default/default028mm/{z}/{y}/{x}.${ext}`;
const NASA_TREK = "NASA Solar System Treks";

const planetOrbit = (a, e, I, L, lp, ln) => ({ kind: "planet", a, e, I, L, lp, ln });
const kepler = (o) => ({ kind: "kepler", ...o });
const EPOCH = 2461200.5; // epoch of the Horizons moon elements and most SBDB elements
const moonOrbit = (a, e, i, node, argp, M, period) => kepler({ a, e, i, node, argp, M, epoch: EPOCH, period });
const spin = (hours, ra = 270, dec = 66.56, w0 = 0) => ({ ra, dec, w0, rate: (360 * 24) / hours });

const NOTE_GENERATED = "Surface: generated to match its measured size, shape and colour. Spacecraft have photographed it, but no map of it is included here.";
const NOTE_UNSEEN = "Surface: an artist's impression. It has never been seen as more than a point of light; its size and orbit are measured.";
const NOTE_DISTANT = "Surface: an artist's impression. Spacecraft have seen it only from far off, a few pixels across; its size and orbit are measured.";

/** Thin haze shell for bodies whose real atmosphere is too thin (or too deep) to raymarch literally. */
const haze = (radius, rgb, tau, { scale = 0.004, top = 0.03, g = 0.55 } = {}) => {
  const hM = radius * scale;
  return { top: radius * top, hR: hM, betaR: [0, 0, 0], hM, betaM: rgb.map((c) => (c * tau) / hM), betaMExt: rgb.map((c) => (c * tau * 1.05) / hM), g };
};

export const BODIES = [
  // =========================================================================== SUN
  {
    id: "sun", name: "Sun", type: "star", parent: null, radius: 695700, color: 0xffd27a,
    rot: { ra: 286.13, dec: 63.87, w0: 84.176, rate: 14.1844 },
    tex: { map: "sun.jpg" },
    info: {
      description: "The Sun is the star at the center of our Solar System. It is a nearly perfect ball of hot plasma that provides the energy necessary for life on Earth.",
      wiki: "https://en.wikipedia.org/wiki/Sun",
      mass: "1.989 × 10³⁰ kg", diameter: "1,392,700 km", surfaceTemp: "5,500°C", age: "4.6 billion years",
      composition: "73% Hydrogen, 25% Helium",
      facts: ["Contains 99.86% of the Solar System mass", "Light takes 8 minutes to reach Earth", "Core temperature is 15 million °C", "Will become a red giant in 5 billion years"],
    },
  },

  // =========================================================================== MERCURY
  {
    id: "mercury", name: "Mercury", type: "planet", parent: "sun", radius: 2439.7, color: 0xa8998a,
    orbit: planetOrbit([0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]),
    rot: { ra: 281.0103, dec: 61.4155, w0: 329.5988, rate: 6.1385108 },
    tex: { map: "mercury.jpg" },
    tiles: { layers: [{ url: TREK("Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m", "jpg"), max: 7 }], credit: `MESSENGER MDIS / ${NASA_TREK}` },
    surface: { ls: 0.75, gain: 1.35, tint: [1.0, 0.96, 0.9] },
    info: {
      description: "Mercury is the smallest planet and closest to the Sun. Despite being nearest to the Sun, it is not the hottest planet due to its lack of atmosphere.",
      wiki: "https://en.wikipedia.org/wiki/Mercury_(planet)",
      mass: "3.285 × 10²³ kg", diameter: "4,879 km", dayLength: "59 Earth days", yearLength: "88 Earth days", numMoons: "0", surfaceTemp: "-180°C to 430°C",
      facts: ["Smallest planet in our solar system", "Has no atmosphere to retain heat", "Most cratered planet", "Has ice in permanently shadowed craters"],
    },
  },

  // =========================================================================== VENUS
  {
    id: "venus", name: "Venus", type: "planet", parent: "sun", radius: 6051.8, color: 0xe8c78a,
    orbit: planetOrbit([0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]),
    rot: { ra: 272.76, dec: 67.16, w0: 160.2, rate: -1.4813688 },
    // What you see from space is the cloud deck, which super-rotates every ~4 days.
    tex: { map: "venus.jpg", hi: "venus_4k.jpg", drift: -360 / 4.2 },
    surface: { ls: 0, limb: 0.25, gain: 1.05 },
    atmosphere: { top: 110, hR: 6, betaR: [1.2e-3, 2.6e-3, 6.0e-3], hM: 7, betaM: [9e-3, 8.2e-3, 6.2e-3], betaMExt: [9.5e-3, 9.0e-3, 7.6e-3], g: 0.7 },
    info: {
      description: "Venus is the hottest planet in our solar system due to its thick atmosphere that traps heat. It rotates backwards compared to most planets.",
      wiki: "https://en.wikipedia.org/wiki/Venus",
      mass: "4.867 × 10²⁴ kg", diameter: "12,104 km", dayLength: "243 Earth days", yearLength: "225 Earth days", numMoons: "0", surfaceTemp: "465°C",
      facts: ["Hottest planet in the solar system", "Rotates backwards (retrograde)", "A day is longer than a year", "Atmospheric pressure 90x Earth"],
    },
  },

  // =========================================================================== EARTH
  {
    // Drawn as a sphere: Earth's 0.3% flattening is invisible, and a sphere keeps the surface,
    // the atmosphere maths and the camera's altitude in exact agreement down to ground level.
    id: "earth", name: "Earth", type: "planet", parent: "sun", radius: 6371.0, color: 0x5b9bd5,
    // Earth-Moon barycentre; the app offsets Earth itself by the Moon's pull.
    orbit: planetOrbit([1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]),
    barycenterOf: { moon: "moon", massRatio: 81.30057 },
    // W from Greenwich mean sidereal time, so the day/night line is where it really is right now.
    rot: { ra: 0, dec: 90, w0: 190.46061837, rate: 360.98564736629 },
    tex: { map: "earth.jpg", night: "earth_night.jpg", nightHi: "earth_night_8k.jpg", clouds: "earth_clouds.jpg", spec: "earth_spec.jpg", normal: "earth_normal.jpg" },
    // Esri World Imagery: global, Web Mercator, high-resolution aerial/satellite down to ~0.3 m
    // per pixel over US metros (Maxar + USDA NAIP), so you can read parking lots over Houston.
    // The cloudless Sentinel-2 base map (earth.jpg) still fills the polar caps and loads first.
    tiles: {
      scheme: "mercator",
      layers: [{ url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", max: 19 }],
      credit: "Esri World Imagery — Esri, Maxar, Earthstar Geographics, USDA FSA, USGS, NAIP",
      creditUrl: "https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9",
    },
    // NASA GIBS daily global mosaic (VIIRS/NOAA-20 true colour): the real clouds, weather and sea
    // ice for the date on the clock, as seen from space. Web Mercator, so it stacks under the Esri
    // base (which takes over up close); {t} is the date, filled every frame from the clock. Used
    // only when the "Today's Earth" layer is on. VIIRS has a wide enough swath to cover the equator
    // seamlessly each day (MODIS leaves orbit gaps there); its archive runs from 2018 to a day or
    // two ago, and earlier dates fall back to the base map.
    liveTiles: {
      layer: { url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/{t}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg", max: 8, time: true },
      credit: "NASA GIBS — VIIRS/NOAA-20 Corrected Reflectance (True Color)",
      creditUrl: "https://www.earthdata.nasa.gov/engage/open-data-services-and-software/api/gibs",
    },
    // The Sentinel-2 mosaic is tuned dark (forests near black); lift it a little.
    surface: { ls: 0, earth: true, gain: 1.22 },
    atmosphere: { top: 100, hR: 8.0, betaR: [5.8e-3, 13.5e-3, 33.1e-3], hM: 1.2, betaM: [4.0e-3, 4.0e-3, 4.0e-3], betaMExt: [4.4e-3, 4.4e-3, 4.4e-3], g: 0.76 },
    info: {
      description: "Earth is our home planet and the only known place in the universe where life exists. It has liquid water on its surface and a protective magnetic field.",
      wiki: "https://en.wikipedia.org/wiki/Earth",
      mass: "5.972 × 10²⁴ kg", diameter: "12,742 km", dayLength: "24 hours", yearLength: "365.25 days", numMoons: "1", surfaceTemp: "-89°C to 57°C",
      facts: ["Only planet known to harbor life", "71% of surface is water", "Has a magnetic field protecting from solar wind", "Tilted 23.5° creating seasons"],
    },
  },
  {
    id: "moon", name: "Moon", type: "moon", parent: "earth", radius: 1737.4, color: 0xbdbdbd,
    orbit: { kind: "moon" }, periodDays: 27.321661,
    rot: { sync: true },
    tex: { map: "moon.jpg" },
    tiles: {
      layers: [
        { url: TREK("Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02", "jpg"), max: 8 },
        { url: TREK("Moon/EQ/Kaguya_TCortho_Mosaic_Global_4096ppd", "png"), min: 9, max: 10 },
      ],
      credit: `LRO WAC, Kaguya TC / ${NASA_TREK}`,
    },
    surface: { ls: 0.8, gain: 1.15, tint: [1.0, 0.97, 0.93] },
    info: {
      description: "The Moon is Earth's only natural satellite. It is the fifth largest moon in the Solar System.",
      wiki: "https://en.wikipedia.org/wiki/Moon", diameter: "3,474 km", orbitalPeriod: "27.3 days",
      facts: ["Causes tides on Earth", "Same side always faces Earth", "12 humans have walked on it"],
    },
  },

  // =========================================================================== MARS
  {
    id: "mars", name: "Mars", type: "planet", parent: "sun", radius: 3389.5, color: 0xd0623a,
    orbit: planetOrbit([1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]),
    rot: { ra: 317.68143, dec: 52.8865, w0: 176.63, rate: 350.89198226 },
    tex: { map: "mars.jpg" },
    tiles: {
      layers: [
        { url: TREK("Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m", "jpg"), max: 7 },
        // 5 m/px global mosaic; panchromatic, so it is tinted to sit with the Viking colour.
        { url: "https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX/MapServer/tile/{z}/{y}/{x}", min: 8, max: 12, size: 512, tint: [1.12, 0.74, 0.52] },
      ],
      credit: `Viking MDIM 2.1, MRO CTX (Caltech Murray Lab) / ${NASA_TREK}`,
    },
    surface: { ls: 0.15, gain: 1.05 },
    atmosphere: { top: 120, hR: 11, betaR: [2.0e-4, 1.2e-4, 0.8e-4], hM: 11, betaM: [1.0e-2, 7.2e-3, 4.6e-3], betaMExt: [1.08e-2, 9.0e-3, 8.2e-3], g: 0.7 },
    info: {
      description: "Mars is known as the Red Planet due to iron oxide on its surface. It has the largest volcano and canyon system in the solar system.",
      wiki: "https://en.wikipedia.org/wiki/Mars",
      mass: "6.39 × 10²³ kg", diameter: "6,779 km", dayLength: "24.6 hours", yearLength: "687 Earth days", numMoons: "2", surfaceTemp: "-140°C to 20°C",
      facts: ["Has the largest volcano: Olympus Mons", "Valles Marineris is 4,000 km long", "Has seasons like Earth", "Multiple rovers have explored it"],
    },
  },
  {
    id: "phobos", name: "Phobos", type: "moon", parent: "mars", radius: 11.1, radii: [13.0, 9.1, 11.4], color: 0x8b7355,
    orbit: moonOrbit(9377.78, 0.014808, 26.19845, 80.71951, 229.24224, 148.46904, 0.31891023),
    rot: { sync: true },
    tex: { map: "phobos.jpg" },
    tiles: { layers: [{ url: TREK("Phobos/EQ/Phobos_Viking_Mosaic_40ppd_DLRcontrol", "jpg"), max: 5 }], credit: `Viking Orbiter / ${NASA_TREK}` },
    surface: { ls: 0.8, gain: 0.95, tint: [1.0, 0.9, 0.8] },
    info: {
      description: "Phobos is the larger of Mars' two moons. It orbits so close that it will eventually crash into Mars.",
      wiki: "https://en.wikipedia.org/wiki/Phobos_(moon)", diameter: "22.4 km", orbitalPeriod: "7.7 hours",
      facts: ["Will crash into Mars in 50 million years", "Orbits 3 times per Martian day"],
    },
  },
  {
    id: "deimos", name: "Deimos", type: "moon", parent: "mars", radius: 6.2, radii: [7.8, 5.1, 6.0], color: 0x9b8b7a,
    orbit: moonOrbit(23458.68, 0.000326, 24.12079, 81.34497, 23.3712, 296.43226, 1.2624407),
    rot: { sync: true },
    surface: { ls: 0.8, procedural: { base: [0.5, 0.44, 0.38], seed: 3.1 }, lumpy: 0.1 },
    info: {
      description: "Deimos is the smaller and outermost of Mars' two moons. It is slowly spiraling away from Mars.",
      wiki: "https://en.wikipedia.org/wiki/Deimos_(moon)", diameter: "12.4 km", orbitalPeriod: "30.3 hours",
      facts: ["Smallest known moon in solar system", "Slowly moving away from Mars"],
    },
  },

  // =========================================================================== JUPITER
  {
    id: "jupiter", name: "Jupiter", type: "planet", parent: "sun", radius: 69911, radii: [71492, 66854, 71492], color: 0xd8b98c,
    orbit: planetOrbit([5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]),
    rot: { ra: 268.056595, dec: 64.495303, w0: 284.95, rate: 870.536 },
    tex: { map: "jupiter.jpg", hi: "jupiter_8k.jpg" },
    surface: { ls: 0, limb: 0.45, gain: 1.05 },
    atmosphere: haze(71492, [0.75, 0.82, 1.0], 0.05),
    // Faint rings of dust knocked off the small inner moons: the halo, the narrow main ring, and
    // the two wide gossamer rings that reach out to the orbits of Amalthea and Thebe. They are
    // drawn thousands of times denser than they are (the real ones block a few millionths of
    // the light), or they would not show at all.
    rings: { inner: 92000, outer: 226000, opacity: 1, color: [0.8, 0.68, 0.56], bands: [[107000, 14000, 0.014], [125800, 3200, 0.085], [156000, 26000, 0.012], [203000, 22000, 0.007]] },
    info: {
      description: "Jupiter is the largest planet in our solar system. Its Great Red Spot is a storm larger than Earth that has been raging for centuries.",
      wiki: "https://en.wikipedia.org/wiki/Jupiter",
      mass: "1.898 × 10²⁷ kg", diameter: "139,820 km", dayLength: "9.9 hours", yearLength: "12 Earth years", numMoons: "95", surfaceTemp: "-145°C (cloud tops)",
      facts: ["Largest planet in solar system", "Great Red Spot is 1.3x Earth size", "Has the strongest magnetic field", "Could fit 1,300 Earths inside"],
    },
  },
  {
    id: "io", name: "Io", type: "moon", parent: "jupiter", radius: 1821.6, color: 0xe8d36a,
    orbit: moonOrbit(422021.3, 0.003485, 2.21965, 338.49059, 127.78547, 179.53851, 1.769137786),
    rot: { sync: true }, tex: { map: "io.jpg" },
    tiles: { layers: [{ url: TREK("Io/EQ/Io_GalileoSSI_Voyager_Global_Mosaic_ClrMerge_1km", "png"), max: 4 }], credit: `Galileo SSI, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.4, gain: 1.1 },
    info: {
      description: "Io is the most volcanically active body in the Solar System, with over 400 active volcanoes.",
      wiki: "https://en.wikipedia.org/wiki/Io_(moon)", diameter: "3,643 km", orbitalPeriod: "1.77 days",
      facts: ["Over 400 active volcanoes", "Sulfur gives it yellow color", "Tidally heated by Jupiter"],
    },
  },
  {
    id: "europa", name: "Europa", type: "moon", parent: "jupiter", radius: 1560.8, color: 0xd9c8a8,
    orbit: moonOrbit(671275.4, 0.009492, 2.10679, 326.0017, 319.00592, 271.29561, 3.551181041),
    rot: { sync: true }, tex: { map: "europa.jpg" },
    tiles: { layers: [{ url: TREK("Europa/EQ/20150218_europa_global_map_20000x10000", "png"), max: 5 }], credit: `Galileo SSI, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.35, gain: 1.15 },
    info: {
      description: "Europa has a subsurface ocean that may contain more water than all of Earth's oceans combined.",
      wiki: "https://en.wikipedia.org/wiki/Europa_(moon)", diameter: "3,122 km", orbitalPeriod: "3.55 days",
      facts: ["May have 2x Earth's water", "Possible habitat for life", "Ice shell is 15-25 km thick"],
    },
  },
  {
    id: "ganymede", name: "Ganymede", type: "moon", parent: "jupiter", radius: 2634.1, color: 0xa39c92,
    orbit: moonOrbit(1070406.6, 0.001623, 2.34197, 339.14096, 20.86027, 61.67545, 7.15455296),
    rot: { sync: true }, tex: { map: "ganymede.jpg" },
    tiles: { layers: [{ url: TREK("Ganymede/EQ/Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m", "png"), max: 4 }], credit: `Galileo SSI, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.4, gain: 1.1 },
    info: {
      description: "Ganymede is the largest moon in the Solar System, even larger than the planet Mercury.",
      wiki: "https://en.wikipedia.org/wiki/Ganymede_(moon)", diameter: "5,268 km", orbitalPeriod: "7.15 days",
      facts: ["Largest moon in solar system", "Has its own magnetic field", "Larger than Mercury"],
    },
  },
  {
    id: "callisto", name: "Callisto", type: "moon", parent: "jupiter", radius: 2410.3, color: 0x7a6f60,
    orbit: moonOrbit(1883140.0, 0.007246, 1.95233, 336.71781, 31.26574, 270.68281, 16.6890184),
    rot: { sync: true }, tex: { map: "callisto.jpg" },
    tiles: { layers: [{ url: TREK("Callisto/EQ/Callisto_Voyager_GalileoSSI_global_mosaic_1km", "png"), max: 5 }], credit: `Galileo SSI, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.5, gain: 1.0, tint: [1.0, 0.93, 0.84] },
    info: {
      description: "Callisto is the most heavily cratered object in the Solar System and may have a subsurface ocean.",
      wiki: "https://en.wikipedia.org/wiki/Callisto_(moon)", diameter: "4,821 km", orbitalPeriod: "16.7 days",
      facts: ["Most cratered object known", "May have subsurface ocean", "Ancient, unchanged surface"],
    },
  },

  {
    id: "amalthea", name: "Amalthea", type: "moon", parent: "jupiter", radius: 83.5, radii: [125, 64, 73], color: 0xb0624a,
    orbit: moonOrbit(181998.8, 0.006727, 2.039, 328.84193, 287.45868, 6.08889, 0.4981791),
    rot: { sync: true },
    surface: { ls: 0.8, procedural: { base: [0.5, 0.26, 0.18], seed: 4.4 }, lumpy: 0.09 },
    info: {
      description: "Amalthea is the largest of Jupiter's small inner moons and one of the reddest bodies in the Solar System, dusted with sulphur thrown out by Io's volcanoes. It circles inside Io's orbit in half a day.",
      wiki: "https://en.wikipedia.org/wiki/Amalthea_(moon)", diameter: "250 × 146 × 128 km", orbitalPeriod: "12 hours", discoveredBy: "E. E. Barnard (1892)",
      facts: ["The last moon discovered by eye at a telescope", "Dust knocked off it feeds one of Jupiter's gossamer rings", "So light for its size that it must be a loose pile of ice and rubble"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "thebe", name: "Thebe", type: "moon", parent: "jupiter", radius: 49.3, radii: [58, 42, 49], color: 0x9c7a68,
    orbit: moonOrbit(222392.1, 0.015481, 2.94415, 320.19597, 120.17306, 209.90675, 0.674536),
    rot: { sync: true },
    surface: { ls: 0.8, procedural: { base: [0.42, 0.3, 0.25], seed: 6.2 }, lumpy: 0.1 },
    info: {
      description: "Thebe is a small inner moon of Jupiter, orbiting between Amalthea and Io. Dust from its surface makes the outermost and faintest of Jupiter's rings, which ends at its orbit.",
      wiki: "https://en.wikipedia.org/wiki/Thebe_(moon)", diameter: "116 × 98 × 84 km", orbitalPeriod: "16.2 hours", discoveredBy: "Voyager 1 (1979)",
      facts: ["Marks the outer edge of Jupiter's ring system", "Photographed by the Galileo orbiter"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "himalia", name: "Himalia", type: "moon", parent: "jupiter", radius: 70, radii: [75, 60, 60], color: 0x8f8f8f,
    orbit: moonOrbit(11500207.0, 0.154093, 28.48958, 35.40256, 49.48698, 210.95479, 250.56),
    rot: spin(7.782),
    surface: { ls: 0.8, procedural: { base: [0.3, 0.3, 0.3], seed: 8.9 }, lumpy: 0.08 },
    info: {
      description: "Himalia is the largest of Jupiter's irregular moons: a captured asteroid on a wide, tilted orbit 11.5 million km out, 27 times farther than Io. It leads a family of smaller moons that share its orbit and were probably chipped from it.",
      wiki: "https://en.wikipedia.org/wiki/Himalia_(moon)", diameter: "about 140 km", orbitalPeriod: "250 days", discoveredBy: "Charles Perrine (1904)",
      facts: ["Takes 250 days to circle Jupiter", "Orbit tilted 28° to the paths of the big moons"],
      note: NOTE_DISTANT,
    },
  },

  // =========================================================================== SATURN
  {
    id: "saturn", name: "Saturn", type: "planet", parent: "sun", radius: 58232, radii: [60268, 54364, 60268], color: 0xe8d5a3,
    orbit: planetOrbit([9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]),
    rot: { ra: 40.589, dec: 83.537, w0: 38.9, rate: 810.7939024 },
    tex: { map: "saturn.jpg", hi: "saturn_8k.jpg" },
    surface: { ls: 0, limb: 0.4, gain: 1.05 },
    atmosphere: haze(60268, [0.95, 0.9, 0.75], 0.04),
    // The texture strip runs from the inner edge of the D ring to just outside the F ring.
    rings: { inner: 66900, outer: 140220, tex: "saturn_ring.png", opacity: 1.0 },
    info: {
      description: "Saturn is famous for its stunning ring system, made mostly of ice particles with some rocky debris and dust.",
      wiki: "https://en.wikipedia.org/wiki/Saturn",
      mass: "5.683 × 10²⁶ kg", diameter: "116,460 km", dayLength: "10.7 hours", yearLength: "29 Earth years", numMoons: "146", surfaceTemp: "-178°C (cloud tops)",
      facts: ["Rings span 282,000 km", "Less dense than water", "Has 146 known moons", "Winds reach 1,800 km/h"],
    },
  },
  {
    id: "mimas", name: "Mimas", type: "moon", parent: "saturn", radius: 198.2, color: 0xcccccc,
    orbit: moonOrbit(186002.4, 0.016899, 26.60216, 168.16638, 51.99154, 174.78196, 0.942421959),
    rot: { sync: true }, tex: { map: "mimas.jpg" },
    tiles: { layers: [{ url: TREK("Mimas/EQ/MI_170630_DLR_basemap", "jpg"), max: 4 }], credit: `Cassini ISS (DLR) / ${NASA_TREK}` },
    surface: { ls: 0.4, gain: 1.45 },
    info: {
      description: "Mimas has a giant crater that makes it look like the Death Star from Star Wars.",
      wiki: "https://en.wikipedia.org/wiki/Mimas_(moon)", diameter: "396 km", orbitalPeriod: "22.6 hours",
      facts: ["Looks like the Death Star", "Herschel crater is 130 km wide", "Smallest spherical moon"],
    },
  },
  {
    id: "enceladus", name: "Enceladus", type: "moon", parent: "saturn", radius: 252.1, color: 0xffffff,
    orbit: moonOrbit(238413.3, 0.003962, 28.04577, 169.51746, 135.31701, 254.50538, 1.370218093),
    rot: { sync: true }, tex: { map: "enceladus.jpg" },
    tiles: { layers: [{ url: TREK("Enceladus/EQ/Enceladus_Cassini_ISS_Global_Mosaic_100m_HPF", "png"), max: 5 }], credit: `Cassini ISS / ${NASA_TREK}` },
    surface: { ls: 0.3, gain: 1.75, tint: [0.97, 0.99, 1.0] },
    info: {
      description: "Enceladus has geysers that shoot water ice into space, suggesting a subsurface ocean.",
      wiki: "https://en.wikipedia.org/wiki/Enceladus", diameter: "504 km", orbitalPeriod: "1.4 days",
      facts: ["Geysers shoot ice into space", "Has hydrothermal vents", "Top candidate for life"],
    },
  },
  {
    id: "tethys", name: "Tethys", type: "moon", parent: "saturn", radius: 531.1, color: 0xd8d8d8,
    orbit: moonOrbit(294972.0, 0.00118, 27.70339, 171.73656, 27.54496, 4.67116, 1.887802537),
    rot: { sync: true }, tex: { map: "tethys.jpg" },
    tiles: { layers: [{ url: TREK("Tethys/EQ/Tethys_Cassini_mosaic_global_293m", "jpg"), max: 4 }], credit: `Cassini ISS / ${NASA_TREK}` },
    surface: { ls: 0.35, gain: 1.55 },
    info: {
      description: "Tethys is an icy moon scarred by Odysseus, a crater two-fifths of its own diameter, and Ithaca Chasma, a canyon that runs three-quarters of the way around it.",
      wiki: "https://en.wikipedia.org/wiki/Tethys_(moon)", diameter: "1,062 km", orbitalPeriod: "1.89 days",
      facts: ["Almost pure water ice", "Odysseus crater is 445 km wide", "Shares its orbit with two tiny Trojan moons"],
    },
  },
  {
    id: "dione", name: "Dione", type: "moon", parent: "saturn", radius: 561.4, color: 0xd0d0d0,
    orbit: moonOrbit(377644.7, 0.001631, 28.02478, 169.54062, 260.66588, 191.82367, 2.736915571),
    rot: { sync: true }, tex: { map: "dione.jpg" },
    tiles: { layers: [{ url: TREK("Dione/EQ/Dione_Cassini_Voyageglobal_154m", "jpg"), max: 5 }], credit: `Cassini ISS, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.35, gain: 1.45 },
    info: {
      description: "Dione's trailing hemisphere is laced with bright ice cliffs, the walls of tectonic fractures hundreds of kilometres long.",
      wiki: "https://en.wikipedia.org/wiki/Dione_(moon)", diameter: "1,123 km", orbitalPeriod: "2.74 days",
      facts: ["Bright 'wispy terrain' is ice cliffs", "About one-third rock, two-thirds ice", "May hide a subsurface ocean"],
    },
  },
  {
    id: "rhea", name: "Rhea", type: "moon", parent: "saturn", radius: 763.8, color: 0xcfcfcf,
    orbit: moonOrbit(527267.6, 0.001431, 28.26084, 169.99819, 163.57058, 335.46992, 4.51750273),
    rot: { sync: true }, tex: { map: "rhea.jpg" },
    tiles: { layers: [{ url: TREK("Rhea/EQ/RH_120803_DLR_basemap", "jpg"), max: 4 }], credit: `Cassini ISS (DLR) / ${NASA_TREK}` },
    surface: { ls: 0.35, gain: 1.45 },
    info: {
      description: "Rhea is Saturn's second-largest moon, a heavily cratered ball of ice and rock with a wisp-thin oxygen and carbon dioxide exosphere.",
      wiki: "https://en.wikipedia.org/wiki/Rhea_(moon)", diameter: "1,528 km", orbitalPeriod: "4.52 days",
      facts: ["Second-largest moon of Saturn", "First moon found to have an oxygen exosphere", "Surface temperature about -180°C"],
    },
  },
  {
    id: "titan", name: "Titan", type: "moon", parent: "saturn", radius: 2574.7, color: 0xe8a84d,
    orbit: moonOrbit(1221970.6, 0.02882, 27.70723, 169.07948, 178.15618, 341.83274, 15.94544758),
    rot: { sync: true },
    // Cassini's near-infrared map shows the surface the orange smog hides in visible light, so the
    // surface is mostly veiled here; zoom in and the haze thins to reveal it.
    tex: { map: "titan.jpg", lonCenter: 180 },
    tiles: { layers: [{ url: TREK("Titan/EQ/Titan_ISS_P19658_Mosaic_Global_4km", "png"), max: 3 }], lonWest: 0, credit: `Cassini ISS / ${NASA_TREK}` },
    surface: { ls: 0, limb: 0.35, gain: 1.0, veil: { color: [0.86, 0.58, 0.24], amount: 0.86 } },
    atmosphere: { top: 520, hR: 70, betaR: [0.4e-4, 1.0e-4, 2.6e-4], hM: 62, betaM: [5.2e-3, 3.9e-3, 1.9e-3], betaMExt: [5.6e-3, 5.2e-3, 5.4e-3], g: 0.6 },
    info: {
      description: "Titan is the only moon with a dense atmosphere and the only place besides Earth with surface lakes and seas.",
      wiki: "https://en.wikipedia.org/wiki/Titan_(moon)", diameter: "5,150 km", orbitalPeriod: "16 days",
      facts: ["Has lakes of liquid methane", "Dense nitrogen atmosphere", "Larger than Mercury"],
    },
  },
  {
    id: "iapetus", name: "Iapetus", type: "moon", parent: "saturn", radius: 734.5, color: 0xa89c8a,
    orbit: moonOrbit(3558376.8, 0.029089, 16.98344, 138.88013, 230.92534, 103.73948, 79.33112),
    rot: { sync: true }, tex: { map: "iapetus.jpg" },
    tiles: { layers: [{ url: TREK("Iapetus/EQ/Iapetus_Cassini_Voyager_mosaic_global_783m", "jpg"), max: 3 }], credit: `Cassini ISS, Voyager / ${NASA_TREK}` },
    surface: { ls: 0.4, gain: 1.35 },
    info: {
      description: "Iapetus is the two-faced moon: its leading hemisphere is as dark as coal, its trailing hemisphere as bright as snow, and a 13 km-high ridge runs along its equator.",
      wiki: "https://en.wikipedia.org/wiki/Iapetus_(moon)", diameter: "1,469 km", orbitalPeriod: "79.3 days",
      facts: ["One side ten times darker than the other", "Equatorial ridge taller than Everest", "Orbit is tilted 15° to Saturn's rings"],
    },
  },

  {
    id: "hyperion", name: "Hyperion", type: "moon", parent: "saturn", radius: 135, radii: [180, 102.5, 133], color: 0xb9a58c,
    orbit: moonOrbit(1484889.2, 0.095952, 27.05395, 169.52312, 74.1822, 112.72988, 21.276609),
    rot: spin(312, 30, 20),   // it tumbles chaotically: no axis or period holds for long
    surface: { ls: 0.8, procedural: { base: [0.5, 0.43, 0.35], seed: 5.7 }, lumpy: 0.16 },
    info: {
      description: "Hyperion is one of the largest moons known to be thoroughly irregular in shape, and it tumbles chaotically: its spin axis wanders so much that its orientation cannot be predicted. Cassini found it riddled with deep, sharp-edged craters, like a sponge.",
      wiki: "https://en.wikipedia.org/wiki/Hyperion_(moon)", diameter: "360 × 266 × 205 km", orbitalPeriod: "21.3 days", discoveredBy: "Bond, Bond & Lassell (1848)",
      facts: ["Little more than half as dense as water ice: full of empty space inside", "Kept in step with Titan: four of Titan's orbits to three of its own"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "phoebe", name: "Phoebe", type: "moon", parent: "saturn", radius: 106.5, color: 0x4a443e,
    orbit: moonOrbit(12968392.2, 0.173367, 172.84461, 271.04504, 9.90538, 247.51665, 550.31),
    rot: spin(9.2735, 356.9, 77.8),
    surface: { ls: 0.8, procedural: { base: [0.12, 0.11, 0.1], seed: 1.6 }, lumpy: 0.05 },
    info: {
      description: "Phoebe circles Saturn backwards, 13 million km out: a dark, battered body captured long ago, probably from the Kuiper belt. Dust knocked off it forms a vast, faint ring and drifts inward to stain the leading face of Iapetus.",
      wiki: "https://en.wikipedia.org/wiki/Phoebe_(moon)", diameter: "213 km", orbitalPeriod: "550 days (retrograde)", discoveredBy: "W. H. Pickering (1899)",
      facts: ["The first moon discovered by photography", "Cassini flew past it in June 2004", "Reflects only 6% of the light that falls on it"],
      note: NOTE_GENERATED,
    },
  },
  // Janus and Epimetheus share an orbit: every four years the inner one catches the other up and
  // they trade places. That exchange is not modelled; these are their orbits after the swap of 2026.
  {
    id: "janus", name: "Janus", type: "moon", parent: "saturn", radius: 89.5, radii: [101.5, 76.3, 92.5], color: 0xbfbab2,
    orbit: moonOrbit(152053.3, 0.005421, 27.8924, 169.61725, 192.3532, 92.09535, 0.6946598),
    rot: { sync: true },
    surface: { ls: 0.7, procedural: { base: [0.55, 0.53, 0.5], seed: 2.5 }, lumpy: 0.07 },
    info: {
      description: "Janus shares its orbit with Epimetheus, just beyond the main rings. The two circle Saturn only 50 km apart in distance; about every four years the inner one catches the outer one up, and instead of colliding they swap orbits.",
      wiki: "https://en.wikipedia.org/wiki/Janus_(moon)", diameter: "203 × 185 × 153 km", orbitalPeriod: "16.7 hours", discoveredBy: "Audouin Dollfus (1966)",
      facts: ["Last traded places with Epimetheus in January 2026", "The exchange itself is not shown here: these are the orbits they hold until 2030"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "epimetheus", name: "Epimetheus", type: "moon", parent: "saturn", radius: 58.1, radii: [64.9, 53.1, 57], color: 0xb4afa8,
    orbit: moonOrbit(152017.4, 0.012441, 27.72603, 169.22887, 282.31627, 35.05361, 0.6943362),
    rot: { sync: true },
    surface: { ls: 0.7, procedural: { base: [0.52, 0.5, 0.47], seed: 7.4 }, lumpy: 0.1 },
    info: {
      description: "Epimetheus is the smaller of Saturn's two co-orbital moons. It and Janus were long mistaken for a single body, until Voyager 1 showed two moons on almost the same path.",
      wiki: "https://en.wikipedia.org/wiki/Epimetheus_(moon)", diameter: "130 × 114 × 106 km", orbitalPeriod: "16.7 hours", discoveredBy: "Richard Walker (1966); confirmed 1980",
      facts: ["Shares its orbit with Janus", "The two swap places about every four years"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "prometheus", name: "Prometheus", type: "moon", parent: "saturn", radius: 43.1, radii: [67.8, 29.7, 39.7], color: 0xc4bfb6,
    orbit: moonOrbit(140028.1, 0.005768, 28.05657, 169.53705, 255.78623, 338.76161, 0.612986),
    rot: { sync: true },
    surface: { ls: 0.7, procedural: { base: [0.58, 0.56, 0.52], seed: 3.8 }, lumpy: 0.09 },
    info: {
      description: "Prometheus is the inner shepherd of Saturn's narrow F ring. Each orbit it dips toward the ring and its pull draws out a streamer of ice, leaving dark channels behind.",
      wiki: "https://en.wikipedia.org/wiki/Prometheus_(moon)", diameter: "136 × 79 × 59 km", orbitalPeriod: "14.7 hours", discoveredBy: "Voyager 1 (1980)",
      facts: ["Sculpts the F ring just outside it", "A long, potato-shaped pile of ice"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "pandora", name: "Pandora", type: "moon", parent: "saturn", radius: 40.7, radii: [52, 32, 40.5], color: 0xc8c4bc,
    orbit: moonOrbit(142351.9, 0.005887, 28.0888, 169.45287, 124.64024, 44.96319, 0.6285111),
    rot: { sync: true },
    surface: { ls: 0.7, procedural: { base: [0.6, 0.58, 0.55], seed: 9.1 }, lumpy: 0.08 },
    info: {
      description: "Pandora circles just outside Saturn's F ring, opposite Prometheus on the inside. Its surface is softened by a deep blanket of fine ice.",
      wiki: "https://en.wikipedia.org/wiki/Pandora_(moon)", diameter: "104 × 81 × 64 km", orbitalPeriod: "15.1 hours", discoveredBy: "Voyager 1 (1980)",
      facts: ["Orbits just outside the F ring", "Its craters are half-buried in icy dust"],
      note: NOTE_GENERATED,
    },
  },

  // =========================================================================== URANUS
  {
    id: "uranus", name: "Uranus", type: "planet", parent: "sun", radius: 25362, radii: [25559, 24973, 25559], color: 0x9fd8e0,
    orbit: planetOrbit([19.18916464, -0.00196176], [0.04725744, -0.00004397], [0.77263783, -0.00242939], [313.23810451, 428.48202785], [170.9542763, 0.40805281], [74.01692503, 0.04240589]),
    rot: { ra: 257.311, dec: -15.175, w0: 203.81, rate: -501.1600928 },
    tex: { map: "uranus.jpg" },
    surface: { ls: 0, limb: 0.5, gain: 1.05 },
    atmosphere: haze(25559, [0.55, 0.9, 1.0], 0.09, { scale: 0.006, top: 0.045 }),
    rings: { inner: 37000, outer: 52500, opacity: 0.55, color: [0.62, 0.66, 0.7],
      bands: [[41837, 120, 0.35], [42234, 120, 0.35], [42571, 120, 0.35], [44718, 160, 0.5], [45661, 160, 0.5], [47176, 110, 0.3], [47627, 150, 0.5], [48300, 150, 0.45], [51149, 320, 1.0]] },
    info: {
      description: "Uranus rotates on its side at a 98° tilt, making it unique among the planets. Its blue-green color comes from methane in its atmosphere.",
      wiki: "https://en.wikipedia.org/wiki/Uranus",
      mass: "8.681 × 10²⁵ kg", diameter: "50,724 km", dayLength: "17.2 hours", yearLength: "84 Earth years", numMoons: "28", surfaceTemp: "-224°C",
      facts: ["Rotates on its side (98° tilt)", "Coldest planetary atmosphere", "Has 13 known rings", "First planet discovered by telescope"],
    },
  },
  {
    id: "miranda", name: "Miranda", type: "moon", parent: "uranus", radius: 235.8, color: 0xb8b8b8,
    orbit: moonOrbit(129872.7, 0.001234, 98.52835, 163.25014, 51.18792, 277.39308, 1.413479),
    rot: { sync: true },
    surface: { ls: 0.4, procedural: { base: [0.62, 0.62, 0.63], seed: 7.7 } },
    info: {
      description: "Miranda looks like it was shattered and reassembled: a patchwork of grooved terrain, craters and Verona Rupes, a cliff some 20 km high.",
      wiki: "https://en.wikipedia.org/wiki/Miranda_(moon)", diameter: "472 km", orbitalPeriod: "1.41 days",
      facts: ["Has the tallest known cliff in the Solar System", "Only its southern half has been imaged", "Surface drawn here is illustrative"],
    },
  },
  {
    id: "ariel", name: "Ariel", type: "moon", parent: "uranus", radius: 578.9, color: 0xc4c4c4,
    orbit: moonOrbit(190950.1, 0.000524, 97.71677, 167.66539, 242.10242, 305.59339, 2.520379),
    rot: { sync: true },
    surface: { ls: 0.4, procedural: { base: [0.66, 0.66, 0.67], seed: 1.9 } },
    info: {
      description: "Ariel is the brightest of Uranus's moons, with a young surface cut by a network of fault valleys.",
      wiki: "https://en.wikipedia.org/wiki/Ariel_(moon)", diameter: "1,158 km", orbitalPeriod: "2.52 days",
      facts: ["Brightest Uranian moon", "Seen up close only by Voyager 2 in 1986", "Surface drawn here is illustrative"],
    },
  },
  {
    id: "umbriel", name: "Umbriel", type: "moon", parent: "uranus", radius: 584.7, color: 0x7d7d7d,
    orbit: moonOrbit(266000.2, 0.004322, 97.71311, 167.72483, 62.25902, 146.34833, 4.144176),
    rot: { sync: true },
    surface: { ls: 0.4, procedural: { base: [0.36, 0.36, 0.37], seed: 5.3 } },
    info: {
      description: "Umbriel is the darkest of Uranus's large moons, an ancient cratered world with a mysterious bright ring on the floor of the crater Wunda.",
      wiki: "https://en.wikipedia.org/wiki/Umbriel", diameter: "1,169 km", orbitalPeriod: "4.14 days",
      facts: ["Darkest of Uranus's large moons", "Reflects only 16% of sunlight", "Surface drawn here is illustrative"],
    },
  },
  {
    id: "titania", name: "Titania", type: "moon", parent: "uranus", radius: 788.4, color: 0xaabbcc,
    orbit: moonOrbit(436267.4, 0.002544, 97.76263, 167.64304, 263.37839, 41.71688, 8.705867),
    rot: { sync: true }, tex: { map: "titania.jpg" },
    surface: { ls: 0.4, gain: 1.15 },
    info: {
      description: "Titania is the largest moon of Uranus and has canyons and scarps on its surface.",
      wiki: "https://en.wikipedia.org/wiki/Titania_(moon)", diameter: "1,578 km", orbitalPeriod: "8.7 days",
      facts: ["Largest moon of Uranus", "Has enormous canyons", "May have subsurface ocean"],
    },
  },
  {
    id: "oberon", name: "Oberon", type: "moon", parent: "uranus", radius: 761.4, color: 0x998877,
    orbit: moonOrbit(583465.6, 0.001729, 97.90568, 167.70893, 156.47293, 254.08311, 13.463234),
    rot: { sync: true }, tex: { map: "oberon.jpg" },
    surface: { ls: 0.4, gain: 1.1, tint: [1.0, 0.95, 0.9] },
    info: {
      description: "Oberon is the second largest moon of Uranus, with a heavily cratered and ancient surface.",
      wiki: "https://en.wikipedia.org/wiki/Oberon_(moon)", diameter: "1,523 km", orbitalPeriod: "13.5 days",
      facts: ["Second largest Uranian moon", "Very heavily cratered", "Has a large mountain"],
    },
  },

  {
    id: "puck", name: "Puck", type: "moon", parent: "uranus", radius: 81, color: 0x7d7d80,
    orbit: moonOrbit(86052.5, 0.009306, 98.66405, 167.15919, 219.15551, 56.43736, 0.7618278),
    rot: { sync: true },
    surface: { ls: 0.6, procedural: { base: [0.3, 0.3, 0.31], seed: 4.1 }, lumpy: 0.03 },
    info: {
      description: "Puck is the largest of Uranus's small inner moons, a dark body circling between the rings and Miranda. Voyager 2 found it in time to turn a camera on it: the only one of the inner moons seen as more than a dot.",
      wiki: "https://en.wikipedia.org/wiki/Puck_(moon)", diameter: "162 km", orbitalPeriod: "18.3 hours", discoveredBy: "Voyager 2 (1985)",
      facts: ["Named after the sprite in A Midsummer Night's Dream", "As dark as coal"],
      note: NOTE_GENERATED,
    },
  },

  // =========================================================================== NEPTUNE
  {
    id: "neptune", name: "Neptune", type: "planet", parent: "sun", radius: 24622, radii: [24764, 24341, 24764], color: 0x4a6fe3,
    orbit: planetOrbit([30.06992276, 0.00026291], [0.00859048, 0.00005105], [1.77004347, 0.00035372], [-55.12002969, 218.45945325], [44.96476227, -0.32241464], [131.78422574, -0.00508664]),
    rot: { ra: 299.36, dec: 43.46, w0: 249.978, rate: 541.1397757 },
    tex: { map: "neptune.jpg" },
    surface: { ls: 0, limb: 0.5, gain: 1.05 },
    atmosphere: haze(24764, [0.4, 0.62, 1.0], 0.09, { scale: 0.006, top: 0.045 }),
    rings: { inner: 40000, outer: 64000, opacity: 0.3, color: [0.6, 0.62, 0.68], bands: [[41900, 1500, 0.15], [53200, 250, 0.5], [55200, 3600, 0.08], [62933, 220, 1.0]] },
    info: {
      description: "Neptune is the windiest planet, with winds reaching speeds of 2,100 km/h. It was the first planet found by mathematical prediction.",
      wiki: "https://en.wikipedia.org/wiki/Neptune",
      mass: "1.024 × 10²⁶ kg", diameter: "49,244 km", dayLength: "16 hours", yearLength: "165 Earth years", numMoons: "16", surfaceTemp: "-218°C",
      facts: ["Strongest winds in solar system", "Found by math before observation", "Has 5 main rings", "Great Dark Spot was Earth-sized"],
    },
  },
  {
    id: "triton", name: "Triton", type: "moon", parent: "neptune", radius: 1353.4, color: 0xd4c4b0,
    orbit: moonOrbit(354765.9, 0.000142, 129.13613, 222.77676, 104.61227, 325.02934, 5.876854),
    rot: { sync: true }, tex: { map: "triton.jpg" },
    surface: { ls: 0.3, gain: 1.2 },
    info: {
      description: "Triton orbits Neptune backwards and is slowly spiraling inward. It has geysers of nitrogen gas.",
      wiki: "https://en.wikipedia.org/wiki/Triton_(moon)", diameter: "2,707 km", orbitalPeriod: "5.9 days (retrograde)",
      facts: ["Orbits backwards", "Has nitrogen geysers", "Will be destroyed in 3.6 billion years"],
    },
  },

  {
    id: "proteus", name: "Proteus", type: "moon", parent: "neptune", radius: 210, radii: [218, 201, 208], color: 0x6f6f72,
    orbit: moonOrbit(117674.7, 0.000652, 29.0527, 48.71797, 0.55806, 322.06699, 1.1223147),
    rot: { sync: true },
    surface: { ls: 0.7, procedural: { base: [0.25, 0.25, 0.26], seed: 6.6 }, lumpy: 0.035 },
    info: {
      description: "Proteus is Neptune's second-largest moon, yet it is so dark and so close to the planet that nobody saw it until Voyager 2 arrived. It is about as big as a body can be without its own gravity pulling it round.",
      wiki: "https://en.wikipedia.org/wiki/Proteus_(moon)", diameter: "424 × 390 × 396 km", orbitalPeriod: "26.9 hours", discoveredBy: "Voyager 2 (1989)",
      facts: ["Larger than Nereid, which was found 40 years earlier", "Scarred by a crater nearly half its own width"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "nereid", name: "Nereid", type: "moon", parent: "neptune", radius: 178.5, color: 0x9a9a9a,
    orbit: moonOrbit(5514319.7, 0.746116, 5.03631, 319.5986, 296.51419, 148.82975, 360.13619),
    rot: spin(11.52),
    surface: { ls: 0.6, procedural: { base: [0.42, 0.42, 0.42], seed: 2.9 }, lumpy: 0.03 },
    info: {
      description: "Nereid has one of the most stretched orbits of any moon: it swings in to 1.4 million km from Neptune and out to nearly 10 million, taking almost a year. It may have been flung there when Neptune captured Triton.",
      wiki: "https://en.wikipedia.org/wiki/Nereid_(moon)", diameter: "about 357 km", orbitalPeriod: "360 days", discoveredBy: "Gerard Kuiper (1949)",
      facts: ["Seven times farther from Neptune at its farthest than at its nearest", "Voyager 2 saw it only from a distance, as a few pixels"],
      note: NOTE_DISTANT,
    },
  },

  // =========================================================================== DWARF PLANETS
  {
    id: "ceres", name: "Ceres", type: "dwarf", parent: "sun", radius: 469.7, radii: [482.1, 445.9, 482.1], color: 0x9a9388,
    orbit: kepler({ aAU: 2.765552595, e: 0.0796922951, i: 10.5880278, node: 80.2486268, argp: 73.2942145, M: 274.4193464, epoch: EPOCH, period: 1679.8531198 }),
    rot: { ra: 291.418, dec: 66.764, w0: 170.65, rate: 952.1532 },
    tex: { map: "ceres.jpg" },
    tiles: { layers: [{ url: TREK("Ceres/EQ/Ceres_Dawn_FC_DLR_global_59ppd_Feb2016", "jpg"), max: 5 }], credit: `Dawn FC (DLR) / ${NASA_TREK}` },
    surface: { ls: 0.7, gain: 0.95, tint: [1.0, 0.97, 0.93] },
    info: {
      description: "Ceres is the largest object in the asteroid belt and the only dwarf planet located in the inner solar system.",
      wiki: "https://en.wikipedia.org/wiki/Ceres_(dwarf_planet)",
      mass: "9.39 × 10²⁰ kg", diameter: "940 km", dayLength: "9 hours", yearLength: "4.6 Earth years", discoveredBy: "Giuseppe Piazzi (1801)",
      facts: ["Largest object in asteroid belt", "Has subsurface ocean", "Bright spots are salt deposits", "Visited by Dawn spacecraft"],
    },
  },
  {
    id: "pluto", name: "Pluto", type: "dwarf", parent: "sun", radius: 1188.3, color: 0xddc3a8,
    orbit: kepler({ aAU: 39.58862939, e: 0.2518378779, i: 17.1477114, node: 110.2923841, argp: 113.7090015, M: 38.6836635, epoch: 2457588.5, period: 90981.7164772 }),
    barycenterOf: { moon: "charon", massRatio: 8.19 },
    // Mutually tide-locked with Charon. New Horizons maps use the right-hand-rule pole.
    rot: { sync: "charon", poleRHR: true },
    tex: { map: "pluto.jpg", lonCenter: 180 },
    surface: { ls: 0.3, gain: 1.1 },
    atmosphere: { top: 300, hR: 60, betaR: [0, 0, 0], hM: 55, betaM: [2.2e-4, 4.0e-4, 8.5e-4], betaMExt: [2.4e-4, 4.3e-4, 9.0e-4], g: 0.78 },
    info: {
      description: "Pluto was considered the ninth planet until 2006. It has a heart-shaped nitrogen ice glacier called Tombaugh Regio.",
      wiki: "https://en.wikipedia.org/wiki/Pluto",
      mass: "1.31 × 10²² kg", diameter: "2,377 km", dayLength: "6.4 Earth days", yearLength: "248 Earth years", numMoons: "5", discoveredBy: "Clyde Tombaugh (1930)",
      facts: ["Has 5 moons", "Heart-shaped glacier", "Has blue skies and red snow", "Smaller than Earth's Moon"],
    },
  },
  {
    id: "charon", name: "Charon", type: "moon", parent: "pluto", radius: 606.0, color: 0x9a9a9a,
    orbit: moonOrbit(19595.76, 0.00016, 112.88779, 227.39305, 172.30863, 37.35634, 6.38723),
    rot: { sync: true, poleRHR: true }, tex: { map: "charon.jpg" },
    surface: { ls: 0.4, gain: 1.1, tint: [1.0, 0.97, 0.94] },
    info: {
      description: "Charon is so large relative to Pluto that they orbit a common center of gravity between them.",
      wiki: "https://en.wikipedia.org/wiki/Charon_(moon)", diameter: "1,212 km", orbitalPeriod: "6.4 days",
      facts: ["Half the size of Pluto", "Tidally locked to Pluto", "May have had subsurface ocean"],
    },
  },
  // Pluto's four small moons circle the centre of mass of Pluto and Charon, which lies outside
  // Pluto. Elements about that point (Horizons); periods from Showalter & Hamilton 2015.
  {
    id: "styx", name: "Styx", type: "moon", parent: "pluto", radius: 5.2, radii: [8, 4, 4.5], color: 0xc9c9c9,
    orbit: moonOrbit(43131.6, 0.029384, 112.84872, 227.35664, 231.07713, 302.42815, 20.16155), aboutBarycenter: true,
    rot: spin(77.8),
    surface: { ls: 0.5, procedural: { base: [0.6, 0.6, 0.6], seed: 1.2 }, lumpy: 0.1 },
    info: {
      description: "Styx is the innermost and faintest of Pluto's four small moons, found during the search for hazards ahead of the New Horizons flyby.",
      wiki: "https://en.wikipedia.org/wiki/Styx_(moon)", diameter: "16 × 8 × 9 km", orbitalPeriod: "20.2 days", discoveredBy: "Hubble Space Telescope (2012)",
      facts: ["Orbits the Pluto–Charon pair, not Pluto alone", "Spins once every 3.2 days, far faster than it orbits"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "nix", name: "Nix", type: "moon", parent: "pluto", radius: 19.5, radii: [24.9, 15.6, 16.6], color: 0xc9c9c9,
    orbit: moonOrbit(49732.5, 0.02375, 112.87249, 227.37637, 258.92206, 21.517, 24.85463), aboutBarycenter: true,
    rot: spin(43.9),
    surface: { ls: 0.5, procedural: { base: [0.6, 0.6, 0.6], seed: 3.4 }, lumpy: 0.1 },
    info: {
      description: "Nix is a bright, icy, elongated moon of Pluto and Charon. New Horizons photographed a reddish patch around a large crater on it.",
      wiki: "https://en.wikipedia.org/wiki/Nix_(moon)", diameter: "49.8 × 31.2 × 33.2 km", orbitalPeriod: "24.9 days", discoveredBy: "Hubble Space Telescope (2005)",
      facts: ["Tumbles: its spin is not locked to its orbit", "Its orbit takes almost exactly four times as long as Charon's"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "kerberos", name: "Kerberos", type: "moon", parent: "pluto", radius: 6, radii: [9.5, 4.5, 5], color: 0xc9c9c9,
    orbit: moonOrbit(58291.3, 0.010743, 113.3096, 227.39286, 12.97136, 329.49853, 32.16756), aboutBarycenter: true,
    rot: spin(127.4),
    surface: { ls: 0.5, procedural: { base: [0.6, 0.6, 0.6], seed: 5.6 }, lumpy: 0.1 },
    info: {
      description: "Kerberos is a small double-lobed moon of Pluto and Charon, perhaps two bodies stuck together. It turned out brighter and smaller than had been predicted.",
      wiki: "https://en.wikipedia.org/wiki/Kerberos_(moon)", diameter: "19 × 9 × 10 km", orbitalPeriod: "32.2 days", discoveredBy: "Hubble Space Telescope (2011)",
      facts: ["Named for the three-headed dog of the underworld", "Its orbit takes five times as long as Charon's"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "hydra", name: "Hydra", type: "moon", parent: "pluto", radius: 19.3, radii: [25.5, 15.5, 18], color: 0xc9c9c9,
    orbit: moonOrbit(65248.6, 0.012717, 112.61212, 227.44452, 200.41563, 319.45208, 38.20177), aboutBarycenter: true,
    rot: spin(10.31),
    surface: { ls: 0.5, procedural: { base: [0.6, 0.6, 0.6], seed: 7.8 }, lumpy: 0.1 },
    info: {
      description: "Hydra is the outermost of Pluto's moons, a bright body of nearly pure water ice that spins once every 10 hours.",
      wiki: "https://en.wikipedia.org/wiki/Hydra_(moon)", diameter: "51 × 31 × 36 km", orbitalPeriod: "38.2 days", discoveredBy: "Hubble Space Telescope (2005)",
      facts: ["Turns 89 times in every orbit", "Its orbit takes six times as long as Charon's"],
      note: NOTE_GENERATED,
    },
  },

  {
    id: "haumea", name: "Haumea", type: "dwarf", parent: "sun", radius: 780, radii: [1050, 537, 840], color: 0xeeeeee,
    orbit: kepler({ aAU: 43.06029024, e: 0.1944430149, i: 28.2084739, node: 121.7860561, argp: 240.6905473, M: 223.2104119, epoch: EPOCH, period: 103208.11734 }),
    rot: spin(3.9154, 282.6, -13.0),
    tex: { map: "haumea.jpg" },
    surface: { ls: 0.3, gain: 1.15 },
    rings: { inner: 2180, outer: 2400, opacity: 0.45, color: [0.75, 0.75, 0.78], bands: [[2287, 70, 1.0]] },
    info: {
      description: "Haumea has an extremely elongated shape due to its incredibly rapid rotation, completing a day in just 4 hours.",
      wiki: "https://en.wikipedia.org/wiki/Haumea",
      mass: "4.01 × 10²¹ kg", diameter: "1,632 km (longest axis)", dayLength: "3.9 hours", yearLength: "284 Earth years", numMoons: "2", discoveredBy: "Brown, Rabinowitz, Trujillo (2004)",
      facts: ["Fastest rotating dwarf planet", "Has two small moons", "Shaped like an ellipsoid", "Has a ring system"],
    },
  },
  // Haumea's moons: orbits from the Wikipedia tables (after Ragozzine & Brown 2009 and later
  // work), ecliptic J2000, at JD 2454615.0. Both lie within a degree or so of Haumea's equator.
  {
    id: "hiiaka", name: "Hiʻiaka", type: "moon", parent: "haumea", radius: 185, radii: [240, 143, 180], color: 0xe8eef2,
    orbit: kepler({ a: 49371, e: 0.0542, i: 77.394, node: 13.11, argp: 98.34, M: 154.53, epoch: 2454615.0, period: 49.462 }),
    rot: spin(9.68, 282.6, -13.0),
    surface: { ls: 0.4, procedural: { base: [0.78, 0.8, 0.82], seed: 3.1 }, lumpy: 0.04 },
    info: {
      description: "Hiʻiaka is the larger, outer moon of Haumea: a ball of nearly pure water ice, probably a fragment of the ancient collision that set Haumea spinning.",
      wiki: "https://en.wikipedia.org/wiki/Hi%CA%BBiaka_(moon)", diameter: "about 370 km", orbitalPeriod: "49.5 days", discoveredBy: "Mike Brown's team (2005)",
      facts: ["Named for the Hawaiian goddess of hula", "Spins in under ten hours, more than a hundred times per orbit"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "namaka", name: "Namaka", type: "moon", parent: "haumea", radius: 75, color: 0xdfe5ea,
    orbit: kepler({ a: 25506, e: 0.2179, i: 69.005, node: 23.725, argp: 118.35, M: 185.19, epoch: 2454615.0, period: 18.2783 }),
    rot: { sync: true },   // unknown, probably tumbling
    surface: { ls: 0.4, procedural: { base: [0.74, 0.76, 0.79], seed: 8.3 }, lumpy: 0.05 },
    info: {
      description: "Namaka is the smaller, inner moon of Haumea. Its orbit is tilted and stretched by the pull of its bigger sister Hiʻiaka.",
      wiki: "https://en.wikipedia.org/wiki/Namaka_(moon)", diameter: "about 150 km", orbitalPeriod: "18.3 days", discoveredBy: "Mike Brown's team (2005)",
      facts: ["Named for a Hawaiian water spirit", "Its orbit is tipped 13° to Hiʻiaka's"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "makemake", name: "Makemake", type: "dwarf", parent: "sun", radius: 715, color: 0xcc9966,
    orbit: kepler({ aAU: 45.57093317, e: 0.1588889954, i: 29.027856, node: 79.2948338, argp: 297.0922733, M: 169.9379962, epoch: EPOCH, period: 112364.80688 }),
    rot: spin(22.8266),
    tex: { map: "makemake.jpg" },
    surface: { ls: 0.3, gain: 1.1 },
    info: {
      description: "Makemake is one of the brightest objects in the Kuiper Belt and was named after the creation god of the Rapa Nui people.",
      wiki: "https://en.wikipedia.org/wiki/Makemake",
      mass: "3.1 × 10²¹ kg", diameter: "1,430 km", dayLength: "22.5 hours", yearLength: "306 Earth years", numMoons: "1", discoveredBy: "Michael Brown (2005)",
      facts: ["Second brightest Kuiper Belt object", "Named after Easter Island god", "Has one known moon", "Extremely cold: -240°C"],
    },
  },
  {
    id: "eris", name: "Eris", type: "dwarf", parent: "sun", radius: 1163, color: 0xd9d9d9,
    orbit: kepler({ aAU: 67.93394688, e: 0.4382385348, i: 43.9258279, node: 36.0047704, argp: 150.7949236, M: 211.7744343, epoch: EPOCH, period: 204516.66294 }),
    rot: spin(378.86),
    tex: { map: "eris.jpg" },
    surface: { ls: 0.3, gain: 1.15 },
    info: {
      description: "Eris is the most massive known dwarf planet. Its discovery in 2005 led to the reclassification of Pluto.",
      wiki: "https://en.wikipedia.org/wiki/Eris_(dwarf_planet)",
      mass: "1.66 × 10²² kg", diameter: "2,326 km", dayLength: "15.8 Earth days", yearLength: "558 Earth years", numMoons: "1", discoveredBy: "Michael Brown (2005)",
      facts: ["Most massive dwarf planet", "Named after goddess of discord", "Caused Pluto's reclassification", "Three times farther than Pluto"],
    },
  },
  {
    id: "dysnomia", name: "Dysnomia", type: "moon", parent: "eris", radius: 350, color: 0x777777,
    // Orbit size and period are measured; its orientation here is approximate.
    orbit: moonOrbit(37273, 0.0062, 61.6, 126.2, 180, 0, 15.785899),
    rot: { sync: true },
    surface: { ls: 0.5, procedural: { base: [0.2, 0.19, 0.19], seed: 9.4 } },
    info: {
      description: "Dysnomia is the only known moon of Eris, named after the daughter of the Greek goddess Eris.",
      wiki: "https://en.wikipedia.org/wiki/Dysnomia_(moon)", diameter: "700 km", orbitalPeriod: "15.8 days",
      facts: ["Named after spirit of lawlessness", "Used to measure Eris's mass"],
    },
  },
  {
    id: "sedna", name: "Sedna", type: "dwarf", parent: "sun", radius: 453, color: 0xc8553d,
    orbit: kepler({ aAU: 543.7195289, e: 0.8598824585, i: 11.9252758, node: 144.5061663, argp: 311.0987726, M: 358.5956944, epoch: EPOCH, period: 4630851.18359 }),
    rot: spin(10.273),
    surface: { ls: 0.4, procedural: { base: [0.62, 0.3, 0.22], seed: 4.2 } },
    info: {
      description: "Sedna is one of the most distant known objects in the Solar System. Its 11,400-year orbit carries it out to more than 900 times the Earth-Sun distance, far beyond the Kuiper Belt.",
      wiki: "https://en.wikipedia.org/wiki/Sedna_(dwarf_planet)",
      diameter: "~906 km", dayLength: "10.3 hours", yearLength: "~11,400 Earth years", discoveredBy: "Brown, Trujillo, Rabinowitz (2003)",
      facts: ["Among the reddest objects in the Solar System", "Reaches perihelion in 2076", "Farthest point is ~937 AU from the Sun", "Never comes closer than 76 AU"],
    },
  },

  {
    id: "orcus", name: "Orcus", type: "dwarf", parent: "sun", radius: 455, color: 0xb9bcc4,
    orbit: kepler({ aAU: 39.376865379, e: 0.2205240628, i: 20.5568102, node: 268.4053519, argp: 73.5684861, M: 189.0972914, epoch: EPOCH, period: 90252.6865069 }),
    barycenterOf: { moon: "vanth", massRatio: 6.25 },
    rot: spin(10.5),   // uncertain: about 10 hours, unless it keeps one face to Vanth
    surface: { ls: 0.4, procedural: { base: [0.55, 0.56, 0.6], seed: 6.8 } },
    info: {
      description: "Orcus is sometimes called the anti-Pluto: it circles the Sun in the same time as Pluto, in step with Neptune, but always on the opposite side of its orbit. With its large moon Vanth it is nearly a double world, like Pluto and Charon.",
      wiki: "https://en.wikipedia.org/wiki/Orcus_(dwarf_planet)", diameter: "about 910 km", yearLength: "247 Earth years", numMoons: "1", discoveredBy: "Brown, Trujillo, Rabinowitz (2004)",
      facts: ["Two of its orbits for every three of Neptune's", "Its surface shows fresh water ice", "The balance point of Orcus and Vanth lies outside Orcus"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "vanth", name: "Vanth", type: "moon", parent: "orcus", radius: 221, color: 0x8a7a70,
    // size, shape and tilt of the orbit are measured (ecliptic J2000); where Vanth is on it today is not given
    orbit: kepler({ a: 8999.8, e: 0.00091, i: 90.54, node: 53.49, argp: 274.51, M: 0, epoch: 2454000.0, period: 9.539154 }),
    rot: { sync: true },
    surface: { ls: 0.5, procedural: { base: [0.36, 0.3, 0.27], seed: 2.3 } },
    info: {
      description: "Vanth is the moon of Orcus, nearly half its width. The two keep the same faces toward each other, circling a point between them every 9.5 days.",
      wiki: "https://en.wikipedia.org/wiki/Vanth_(moon)", diameter: "about 440 km", orbitalPeriod: "9.5 days", discoveredBy: "Brown & Suer (2005)",
      facts: ["One of the largest moons, compared with its planet, known", "Redder than Orcus, so perhaps captured rather than born from it"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "quaoar", name: "Quaoar", type: "dwarf", parent: "sun", radius: 558, radii: [620.7, 511.5, 546.5], color: 0xb07a5a,
    orbit: kepler({ aAU: 43.156176227, e: 0.0352001926, i: 7.9915758, node: 188.9191248, argp: 163.2090461, M: 292.8487575, epoch: EPOCH, period: 103553.0425469 }),
    rot: spin(17.6792, 259.6, 53.1),
    surface: { ls: 0.4, procedural: { base: [0.5, 0.33, 0.24], seed: 5.2 } },
    // Two rings found in 2023, both far outside the distance where rings are expected to gather
    // into moons. The outer one is lumpy: nearly transparent in places, dense in others.
    rings: { inner: 2400, outer: 4250, opacity: 1, color: [0.8, 0.78, 0.76], bands: [[2520, 12, 0.1], [4057, 45, 0.5]] },
    info: {
      description: "Quaoar is a dwarf planet half the width of Pluto in the Kuiper belt, and it has rings that should not be there: both lie outside the limit within which rings are thought able to survive without clumping into moons, the outer one more than twice as far out.",
      wiki: "https://en.wikipedia.org/wiki/Quaoar", diameter: "about 1,116 km", dayLength: "17.7 hours", yearLength: "284 Earth years", numMoons: "1", discoveredBy: "Trujillo & Brown (2002)",
      facts: ["Its rings were found in 2023, by watching stars wink out behind them", "Named for a creator god of the Tongva people of Los Angeles", "Reddish, with patches of frozen methane"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "weywot", name: "Weywot", type: "moon", parent: "quaoar", radius: 73, color: 0x8d8a86,
    orbit: kepler({ a: 13329, e: 0.01111, i: 13.62, node: 353.3, argp: 97, M: 79, epoch: 2454000.0, period: 12.42727 }),
    rot: { sync: true },
    surface: { ls: 0.6, procedural: { base: [0.3, 0.29, 0.28], seed: 9.9 }, lumpy: 0.04 },
    info: {
      description: "Weywot is the small moon of Quaoar, circling well outside its rings every 12.4 days. Its pull may help hold the outer ring together.",
      wiki: "https://en.wikipedia.org/wiki/Weywot", diameter: "about 146 km", orbitalPeriod: "12.4 days", discoveredBy: "Mike Brown (2007)",
      facts: ["Named for the sky god, son of Quaoar, in Tongva tradition", "The outer ring circles almost exactly six times for each orbit of Weywot"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "gonggong", name: "Gonggong", type: "dwarf", parent: "sun", radius: 615, color: 0xa5503a,
    orbit: kepler({ aAU: 66.866665678, e: 0.504251, i: 30.8990672, node: 336.8383156, argp: 206.623284, M: 111.6645416, epoch: EPOCH, period: 199716.0317096 }),
    rot: spin(22.4),
    surface: { ls: 0.4, procedural: { base: [0.5, 0.24, 0.17], seed: 1.8 } },
    info: {
      description: "Gonggong is one of the largest and reddest bodies beyond Neptune, about half the width of Pluto, on a stretched orbit that carries it from 33 to 101 times the Earth–Sun distance over 550 years.",
      wiki: "https://en.wikipedia.org/wiki/Gonggong_(dwarf_planet)", diameter: "about 1,230 km", dayLength: "22.4 hours", yearLength: "about 550 Earth years", numMoons: "1", discoveredBy: "Schwamb, Brown, Rabinowitz (2007)",
      facts: ["Named for a Chinese water god, by public vote in 2019", "Its red colour comes from methane frost altered by sunlight"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "xiangliu", name: "Xiangliu", type: "moon", parent: "gonggong", radius: 40, color: 0x8f8a86,
    // size, shape and tilt of the orbit are measured (ecliptic J2000); where the moon is on it today is not given
    orbit: kepler({ a: 24021, e: 0.2908, i: 83.08, node: 31.99, argp: 0, M: 0, epoch: 2457000.0, period: 25.22073 }),
    rot: { sync: true },
    surface: { ls: 0.6, procedural: { base: [0.3, 0.29, 0.28], seed: 4.8 }, lumpy: 0.05 },
    info: {
      description: "Xiangliu is the moon of Gonggong, found in old Hubble pictures in 2016. Its orbit is surprisingly stretched for a moon so close to its planet.",
      wiki: "https://en.wikipedia.org/wiki/Xiangliu_(moon)", diameter: "under 100 km", orbitalPeriod: "25.2 days", discoveredBy: "Kiss, Marton and colleagues (2016)",
      facts: ["Named for the nine-headed serpent that attended Gonggong"],
      note: NOTE_UNSEEN,
    },
  },

  // =========================================================================== ASTEROIDS
  {
    id: "vesta", name: "Vesta", type: "asteroid", parent: "sun", radius: 262.7, radii: [284.6, 226.3, 277.2], color: 0xb0a898,
    orbit: kepler({ aAU: 2.361365965, e: 0.0902037438, i: 7.1439255, node: 103.7012933, argp: 151.4686478, M: 81.1901561, epoch: EPOCH, period: 1325.3890429 }),
    rot: { ra: 309.031, dec: 42.235, w0: 285.39, rate: 1617.3329428 },
    tex: { map: "vesta.jpg" },
    tiles: { layers: [{ url: TREK("Vesta/EQ/Vesta_Dawn_HAMO_TrueClr_DLR_global_74ppd_IAU", "png"), max: 6 }], credit: `Dawn FC (DLR) / ${NASA_TREK}` },
    surface: { ls: 0.7, gain: 0.9 },
    info: {
      description: "Vesta is the second-largest asteroid in the asteroid belt and was visited by NASA's Dawn spacecraft.",
      wiki: "https://en.wikipedia.org/wiki/4_Vesta", diameter: "525 km", mass: "2.59 × 10²⁰ kg", discoveredBy: "Heinrich Olbers (1807)",
      facts: ["Second largest asteroid", "Has a giant south pole crater", "Visited by Dawn spacecraft", "Source of HED meteorites"],
    },
  },
  {
    id: "pallas", name: "Pallas", type: "asteroid", parent: "sun", radius: 256.5, radii: [284, 224, 266], color: 0x8f8f80,
    orbit: kepler({ aAU: 2.769559011, e: 0.2307000996, i: 34.9327932, node: 172.8866193, argp: 310.9699162, M: 254.2496522, epoch: EPOCH, period: 1683.5048096 }),
    rot: spin(7.8132214, 33, -3),
    surface: { ls: 0.8, procedural: { base: [0.42, 0.42, 0.4], seed: 2.2 }, lumpy: 0.06 },
    info: {
      description: "Pallas has one of the most inclined orbits of any asteroid, tilted 34.8° to the ecliptic.",
      wiki: "https://en.wikipedia.org/wiki/2_Pallas", diameter: "512 km", mass: "2.04 × 10²⁰ kg", discoveredBy: "Heinrich Olbers (1802)",
      facts: ["Third largest asteroid", "Highly inclined orbit", "Never been visited by spacecraft", "Named after Athena Pallas"],
    },
  },
  {
    id: "hygiea", name: "Hygiea", type: "asteroid", parent: "sun", radius: 203.6, color: 0x6e6e60,
    orbit: kepler({ aAU: 3.150974034, e: 0.1067092741, i: 3.8295299, node: 283.1198928, argp: 312.4242387, M: 252.0344242, epoch: EPOCH, period: 2042.9872833 }),
    rot: spin(13.828),
    surface: { ls: 0.8, procedural: { base: [0.3, 0.3, 0.29], seed: 6.1 }, lumpy: 0.04 },
    info: {
      description: "Hygiea may be reclassified as a dwarf planet due to its nearly spherical shape.",
      wiki: "https://en.wikipedia.org/wiki/10_Hygiea", diameter: "434 km", mass: "8.7 × 10¹⁹ kg", discoveredBy: "Annibale de Gasparis (1849)",
      facts: ["Fourth largest asteroid", "Nearly spherical shape", "May be a dwarf planet", "Named after goddess of health"],
    },
  },
  {
    id: "interamnia", name: "Interamnia", type: "asteroid", parent: "sun", radius: 153.2, color: 0x7b7b6b,
    orbit: kepler({ aAU: 3.056811711, e: 0.1550586536, i: 17.3152818, node: 280.1672242, argp: 94.061726, M: 221.1448484, epoch: EPOCH, period: 1952.0972952 }),
    rot: spin(8.727),
    surface: { ls: 0.8, procedural: { base: [0.33, 0.33, 0.31], seed: 8.8 }, lumpy: 0.07 },
    info: {
      description: "Interamnia is one of the largest asteroids in the main belt, with a diameter of about 330 km.",
      wiki: "https://en.wikipedia.org/wiki/704_Interamnia", diameter: "332 km", mass: "3.9 × 10¹⁹ kg", discoveredBy: "Vincenzo Cerulli (1910)",
      facts: ["Fifth largest asteroid", "F-type asteroid", "Named after Latin name for Teramo", "Very dark surface"],
    },
  },
  {
    id: "europa52", name: "Europa (Asteroid)", type: "asteroid", parent: "sun", radius: 152, color: 0x9b9b8b,
    orbit: kepler({ aAU: 3.09413586, e: 0.1124826699, i: 7.4815046, node: 128.5733919, argp: 342.803996, M: 348.9227964, epoch: EPOCH, period: 1987.9593314 }),
    rot: spin(5.6304),
    surface: { ls: 0.8, procedural: { base: [0.29, 0.29, 0.28], seed: 5.9 }, lumpy: 0.09 },
    info: {
      description: "Asteroid 52 Europa is not to be confused with Jupiter's moon. It's a large C-type asteroid.",
      wiki: "https://en.wikipedia.org/wiki/52_Europa", diameter: "303 km", mass: "2.4 × 10¹⁹ kg", discoveredBy: "Hermann Goldschmidt (1858)",
      facts: ["Sixth largest asteroid", "C-type (carbonaceous)", "Named after mythological Europa", "Has irregular shape"],
    },
  },
  {
    id: "davida", name: "Davida", type: "asteroid", parent: "sun", radius: 135.2, color: 0x8c8c7c,
    orbit: kepler({ aAU: 3.161792847, e: 0.1893732654, i: 15.9498016, node: 107.5541378, argp: 336.529851, M: 70.4360382, epoch: EPOCH, period: 2053.5181502 }),
    rot: spin(5.1297),
    surface: { ls: 0.8, procedural: { base: [0.31, 0.31, 0.3], seed: 1.3 }, lumpy: 0.1 },
    info: {
      description: "Davida is one of the largest main-belt asteroids, discovered in 1903.",
      wiki: "https://en.wikipedia.org/wiki/511_Davida", diameter: "289 km", mass: "3.6 × 10¹⁹ kg", discoveredBy: "Raymond Dugan (1903)",
      facts: ["Seventh largest asteroid", "C-type asteroid", "Named after David P. Todd", "Very low density"],
    },
  },
  {
    id: "eros", name: "Eros", type: "asteroid", parent: "sun", radius: 8.42, radii: [17.2, 5.6, 5.6], color: 0xaa9988,
    orbit: kepler({ aAU: 1.458243717, e: 0.2228779628, i: 10.8285441, node: 304.2679713, argp: 178.9181319, M: 62.511455, epoch: EPOCH, period: 643.1963891 }),
    rot: { ra: 11.35, dec: 17.22, w0: 326.07, rate: 1639.38864745 },
    surface: { ls: 0.8, procedural: { base: [0.5, 0.43, 0.36], seed: 3.7 }, lumpy: 0.16 },
    info: {
      description: "Eros was the first asteroid to be orbited and landed on by a spacecraft.",
      wiki: "https://en.wikipedia.org/wiki/433_Eros", diameter: "16.8 km", mass: "6.69 × 10¹⁵ kg", discoveredBy: "Carl Witt (1898)",
      facts: ["First near-Earth asteroid discovered", "NEAR Shoemaker landed on it", "Peanut-shaped", "Named after god of love"],
    },
  },
  {
    id: "bennu", name: "Bennu", type: "asteroid", parent: "sun", radius: 0.2449, radii: [0.2524, 0.2284, 0.2459], color: 0x666655,
    orbit: kepler({ aAU: 1.126391026, e: 0.2037450762, i: 6.0349438, node: 2.0608662, argp: 66.2230608, M: 101.703952, epoch: 2455562.5, period: 436.6487281 }),
    rot: spin(4.296061, 85.4522, -60.3678),
    surface: { ls: 0.8, procedural: { base: [0.2, 0.2, 0.19], seed: 0.7 }, lumpy: 0.07, spinTop: true },
    info: {
      description: "Bennu is a near-Earth asteroid from which OSIRIS-REx collected and returned samples to Earth in 2023.",
      wiki: "https://en.wikipedia.org/wiki/101955_Bennu", diameter: "490 m", mass: "7.3 × 10¹⁰ kg", discoveredBy: "LINEAR (1999)",
      facts: ["Samples returned to Earth", "Rubble pile asteroid", "Potentially hazardous", "Named via student contest"],
    },
  },
  {
    id: "apophis", name: "Apophis", type: "asteroid", parent: "sun", radius: 0.17, radii: [0.225, 0.15, 0.17], color: 0x777766,
    orbit: kepler({ aAU: 0.9223592207, e: 0.191149228, i: 3.3409969, node: 203.8936514, argp: 126.6795707, M: 175.3304027, epoch: EPOCH, period: 323.5553367 }),
    rot: spin(30.56),
    surface: { ls: 0.8, procedural: { base: [0.42, 0.39, 0.35], seed: 2.9 }, lumpy: 0.14 },
    info: {
      description: "Apophis will pass extremely close to Earth on April 13, 2029, visible to the naked eye.",
      wiki: "https://en.wikipedia.org/wiki/99942_Apophis", diameter: "370 m", mass: "2.7 × 10¹⁰ kg", discoveredBy: "R. Tucker, D. Tholen, F. Bernardi (2004)",
      facts: ["Will pass within 31,000 km in 2029", "Named after Egyptian god of chaos", "Visible to naked eye in 2029", "No impact risk for 100+ years"],
    },
  },
  {
    id: "itokawa", name: "Itokawa", type: "asteroid", parent: "sun", radius: 0.165, radii: [0.2675, 0.1045, 0.147], color: 0x998877,
    orbit: kepler({ aAU: 1.324052284, e: 0.2801776415, i: 1.6209408, node: 69.0744975, argp: 162.8409022, M: 170.6539059, epoch: EPOCH, period: 556.4884171 }),
    rot: spin(12.132, 90.53, -66.3),
    surface: { ls: 0.8, procedural: { base: [0.47, 0.42, 0.36], seed: 4.6 }, lumpy: 0.2 },
    info: {
      description: "Itokawa is a peanut-shaped near-Earth asteroid visited by Japan's Hayabusa spacecraft.",
      wiki: "https://en.wikipedia.org/wiki/25143_Itokawa", diameter: "535 m", mass: "3.5 × 10¹⁰ kg", discoveredBy: "LINEAR (1998)",
      facts: ["First asteroid sample return", "Rubble pile structure", "Named after Hideo Itokawa", "Hayabusa returned samples"],
    },
  },

  {
    id: "psyche", name: "Psyche", type: "asteroid", parent: "sun", radius: 111, radii: [139, 85.5, 119], color: 0x9a958c,
    orbit: kepler({ aAU: 2.925720466, e: 0.1349324738, i: 3.0987491, node: 149.9753859, argp: 230.0326783, M: 79.7693951, epoch: EPOCH, period: 1827.8799602 }),
    rot: spin(4.196),
    surface: { ls: 0.7, procedural: { base: [0.4, 0.39, 0.37], seed: 4.3 }, lumpy: 0.05 },
    info: {
      description: "Psyche is the largest metal-rich asteroid, perhaps part of the exposed iron core of a small planet that was smashed apart early in the Solar System's history. A NASA spacecraft of the same name, launched in 2023, is due to reach it in 2029.",
      wiki: "https://en.wikipedia.org/wiki/16_Psyche", diameter: "278 × 238 × 171 km", dayLength: "4.2 hours", yearLength: "5 Earth years", discoveredBy: "Annibale de Gasparis (1852)",
      facts: ["The sixteenth asteroid ever found", "Dense enough to be a mix of rock and metal", "No spacecraft has yet seen it up close"],
      note: "Surface: an artist's impression. Telescopes and radar show its shape but no detail; its size and orbit are measured.",
    },
  },
  {
    id: "ryugu", name: "Ryugu", type: "asteroid", parent: "sun", radius: 0.448, color: 0x4a4744,
    orbit: kepler({ aAU: 1.190918933, e: 0.1910730046, i: 5.8664425, node: 251.2897124, argp: 211.6089938, M: 62.3406741, epoch: EPOCH, period: 474.7027265 }),
    rot: spin(7.63262, 96.3956, -66.3937),
    surface: { ls: 0.8, procedural: { base: [0.17, 0.16, 0.155], seed: 5.5 }, lumpy: 0.06, spinTop: true },
    info: {
      description: "Ryugu is a dark, diamond-shaped pile of rubble less than a kilometre across. Japan's Hayabusa2 spacecraft touched down on it twice in 2019 and brought five grams of it back to Earth.",
      wiki: "https://en.wikipedia.org/wiki/162173_Ryugu", diameter: "about 900 m", dayLength: "7.6 hours", yearLength: "1.3 Earth years", discoveredBy: "LINEAR (1999)",
      facts: ["Its samples contain amino acids and water-altered minerals", "Spins backwards, with its pole pointing almost straight down", "Named for the dragon's palace under the sea"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "didymos", name: "Didymos", type: "asteroid", parent: "sun", radius: 0.3825, radii: [0.425, 0.31, 0.425], color: 0x8d8980,
    orbit: kepler({ aAU: 1.642709609, e: 0.3831233243, i: 3.4138765, node: 72.9858236, argp: 319.5807001, M: 260.8612886, epoch: EPOCH, period: 769.0235208 }),
    rot: spin(2.26, 78, -71),
    surface: { ls: 0.8, procedural: { base: [0.4, 0.38, 0.35], seed: 2.7 }, lumpy: 0.05 },
    info: {
      description: "Didymos is a small near-Earth asteroid with a moon, Dimorphos. In 2022 NASA's DART spacecraft was flown into that moon on purpose, the first test of knocking an asteroid off course.",
      wiki: "https://en.wikipedia.org/wiki/65803_Didymos", diameter: "about 765 m", dayLength: "2.26 hours", yearLength: "2.1 Earth years", numMoons: "1", discoveredBy: "Spacewatch (1996)",
      facts: ["Spins so fast that loose rock at its equator is close to flying off", "Europe's Hera spacecraft was launched in 2024 to survey the result", "Its name is Greek for 'twin'"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "dimorphos", name: "Dimorphos", type: "moon", parent: "didymos", radius: 0.075, radii: [0.096, 0.059, 0.074], color: 0x8f8b84,
    // The orbit as it has been since DART struck: 33 minutes shorter than before. It lies in
    // Didymos's equator, backwards relative to the planets; the moon's place on it today is not modelled.
    orbit: kepler({ a: 1.152, e: 0.0274, i: 173.81, node: 38.89, argp: 0, M: 0, epoch: EPOCH, period: 0.4736458 }),
    rot: { sync: true },
    surface: { ls: 0.8, procedural: { base: [0.4, 0.38, 0.36], seed: 8.6 }, lumpy: 0.08 },
    info: {
      description: "Dimorphos is the 150-metre moon of Didymos, and the first body in space whose orbit humans have changed. On 26 September 2022 the DART spacecraft hit it at 6 km/s, shortening its 11.9-hour orbit by 33 minutes.",
      wiki: "https://en.wikipedia.org/wiki/Dimorphos", diameter: "about 150 m", orbitalPeriod: "11.4 hours (11.9 before the impact)", discoveredBy: "Petr Pravec and colleagues (2003)",
      facts: ["A loose pile of boulders", "The impact threw out a tail of debris 10,000 km long", "Reshaped by the collision"],
      note: NOTE_GENERATED,
    },
  },
  {
    id: "chariklo", name: "Chariklo", type: "asteroid", parent: "sun", radius: 124.8, radii: [143.8, 99.1, 135.2], color: 0x6b5f58,
    typeLabel: "Centaur",
    orbit: kepler({ aAU: 15.734373321, e: 0.1708195854, i: 23.4319043, node: 300.476891, argp: 241.2066068, M: 130.0890828, epoch: EPOCH, period: 22796.7324482 }),
    rot: spin(7.004, 151.03, 41.81),
    surface: { ls: 0.7, procedural: { base: [0.2, 0.18, 0.165], seed: 7.1 }, lumpy: 0.03 },
    rings: { inner: 376, outer: 410, opacity: 1, color: [0.78, 0.78, 0.8], bands: [[385.9, 7, 0.5], [399.8, 1.2, 0.2]] },
    info: {
      description: "Chariklo is the largest centaur, a body circling between Saturn and Uranus, and in 2013 it became the first small world found to have rings: two narrow, dense bands, discovered as they blinked a star off and on from seven observatories in South America.",
      wiki: "https://en.wikipedia.org/wiki/10199_Chariklo", diameter: "about 250 km", dayLength: "7 hours", yearLength: "62 Earth years", discoveredBy: "Spacewatch (1997)",
      facts: ["The first rings found around anything but a giant planet", "The rings are 7 km and about 1 km wide, with a gap between", "Their sharp edges suggest small shepherd moons not yet seen"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "chiron", name: "Chiron", type: "asteroid", parent: "sun", radius: 98, radii: [126, 68, 109], color: 0x8a8a90,
    typeLabel: "Centaur",
    orbit: kepler({ aAU: 13.684267609, e: 0.3797656311, i: 6.9305745, node: 209.2961259, argp: 339.2878327, M: 216.7198966, epoch: EPOCH, period: 18489.7383223 }),
    rot: spin(5.918, 160.2, 27.8),
    surface: { ls: 0.7, procedural: { base: [0.3, 0.3, 0.32], seed: 3.6 }, lumpy: 0.03 },
    rings: { inner: 255, outer: 800, opacity: 1, color: [0.76, 0.76, 0.8], bands: [[273, 5, 0.12], [325, 6, 0.3], [438, 22, 0.16], [600, 150, 0.02]] },
    info: {
      description: "Chiron was the first centaur found: half asteroid, half comet, wandering between Saturn and Uranus and now and then growing a coma. Starlight passing it shows rings of material that have changed from one observation to the next, perhaps a ring system caught in the act of forming.",
      wiki: "https://en.wikipedia.org/wiki/2060_Chiron", diameter: "about 196 km", dayLength: "5.9 hours", yearLength: "50.6 Earth years", discoveredBy: "Charles Kowal (1977)",
      facts: ["Also catalogued as comet 95P/Chiron", "Three narrow rings and a wide disc of dust have been reported", "Its orbit is unstable: in a few million years the giant planets will fling it elsewhere"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "arrokoth", name: "Arrokoth", type: "asteroid", parent: "sun", radius: 9.9, radii: [17.27, 11.77, 17.01], color: 0x8a4a35, viewRadii: 6,
    typeLabel: "Kuiper belt object",
    orbit: kepler({ aAU: 44.05257836, e: 0.0355571765, i: 2.4506139, node: 159.0377268, argp: 188.8507463, M: 310.983931, epoch: EPOCH, period: 106796.1078945 }),
    rot: spin(15.938, 319.37, -25.588),
    // two lobes, 20 and 15 km across, that came together gently and stuck
    surface: { ls: 0.8, procedural: { base: [0.42, 0.22, 0.15], seed: 3.3 }, bilobed: [0.583, 0.4354], lumpy: 0.02 },
    info: {
      description: "Arrokoth is the most distant and most primitive body ever visited. New Horizons flew past it on New Year's Day 2019 and found two reddish lobes that drifted together at walking pace and stuck, unchanged since the planets were forming.",
      wiki: "https://en.wikipedia.org/wiki/486958_Arrokoth", diameter: "35 × 20 × 14 km", dayLength: "15.9 hours", yearLength: "about 295 Earth years", discoveredBy: "New Horizons search team, with Hubble (2014)",
      facts: ["6.5 billion km from the Sun when visited", "Its name means 'sky' in the Powhatan language", "Its gentle joining showed how the building blocks of planets were made"],
      note: NOTE_GENERATED,
    },
  },

  // =========================================================================== COMETS
  {
    id: "halley", name: "Halley's Comet", type: "comet", parent: "sun", radius: 5.5, radii: [7.45, 4.0, 4.1], color: 0xaaddff,
    orbit: kepler({ aAU: 17.92863505, e: 0.9679359957, i: 162.19053, node: 59.0989472, argp: 112.2414315, M: 274.3823371, epoch: 2439875.5, period: 27728.0460879 }),
    rot: spin(52.8), comet: { activity: 1.0 },
    surface: { ls: 0.8, procedural: { base: [0.09, 0.085, 0.08], seed: 1.1 }, lumpy: 0.2 },
    info: {
      description: "Halley's Comet is the most famous periodic comet, visible from Earth every 75-79 years.",
      wiki: "https://en.wikipedia.org/wiki/Halley%27s_Comet", orbitalPeriod: "75-79 years", lastPerihelion: "1986", nextPerihelion: "2061", nucleus: "15 × 8 km", discoveredBy: "Edmond Halley (predicted 1705)",
      facts: ["Observed since 240 BCE", "Returns in 2061", "Nucleus is potato-shaped", "Source of two meteor showers"],
    },
  },
  {
    id: "halebopp", name: "Hale-Bopp", type: "comet", parent: "sun", radius: 30, color: 0xccffff,
    orbit: kepler({ aAU: 177.4333839, e: 0.9949810028, i: 89.2875942, node: 282.7334214, argp: 130.4146671, M: 3.8783863, epoch: 2459837.5, period: 863279.50349 }),
    rot: spin(11.35), comet: { activity: 2.2 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 2.4 }, lumpy: 0.12 },
    info: {
      description: "Comet Hale-Bopp was one of the most widely observed comets of the 20th century.",
      wiki: "https://en.wikipedia.org/wiki/Comet_Hale%E2%80%93Bopp", orbitalPeriod: "2,533 years", lastPerihelion: "1997", nextPerihelion: "~4530", nucleus: "40-80 km", discoveredBy: "Alan Hale & Thomas Bopp (1995)",
      facts: ["Visible for 18 months", "One of the brightest ever seen", "Has two distinct tails", "Next return in ~4530"],
    },
  },
  {
    id: "encke", name: "Encke", type: "comet", parent: "sun", radius: 2.4, color: 0x88ccff,
    orbit: kepler({ aAU: 2.218337382, e: 0.8469969226, i: 11.3396124, node: 334.0138094, argp: 187.2834305, M: 108.42401, epoch: 2460603.5, period: 1206.8125654 }),
    rot: spin(11.083), comet: { activity: 0.45 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 3.3 }, lumpy: 0.18 },
    info: {
      description: "Comet Encke has the shortest orbital period of any known comet at just 3.3 years.",
      wiki: "https://en.wikipedia.org/wiki/Comet_Encke", orbitalPeriod: "3.3 years", lastPerihelion: "2023", nextPerihelion: "2027", nucleus: "4.8 km", discoveredBy: "Pierre Méchain (1786)",
      facts: ["Shortest orbital period", "Source of Taurid meteors", "Losing mass rapidly", "Observed 63+ times"],
    },
  },
  {
    id: "tempel1", name: "Tempel 1", type: "comet", parent: "sun", radius: 3.0, radii: [3.8, 2.45, 2.45], color: 0x99bbff,
    orbit: kepler({ aAU: 3.146133759, e: 0.5097028327, i: 10.4734282, node: 68.7535747, argp: 179.1972754, M: 336.5854439, epoch: 2457470.5, period: 2038.2816804 }),
    rot: spin(40.7), comet: { activity: 0.4 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 4.9 }, lumpy: 0.15 },
    info: {
      description: "Comet Tempel 1 was the target of NASA's Deep Impact mission which crashed an impactor into it.",
      wiki: "https://en.wikipedia.org/wiki/9P/Tempel", orbitalPeriod: "5.5 years", lastPerihelion: "2022", nextPerihelion: "2028", nucleus: "7.6 × 4.9 km", discoveredBy: "Ernst Tempel (1867)",
      facts: ["Deep Impact target", "Impactor hit at 10 km/s", "Stardust-NExT flew by", "Water ice confirmed"],
    },
  },
  {
    id: "67p", name: "Churyumov-Gerasimenko", type: "comet", parent: "sun", radius: 1.7, radii: [2.15, 1.3, 1.6], color: 0xaabbdd,
    orbit: kepler({ aAU: 3.46224949, e: 0.6409081309, i: 7.0402949, node: 50.1355738, argp: 12.7982497, M: 8.8599274, epoch: 2457305.5, period: 2353.0760679 }),
    rot: spin(12.76129, 69.3, 64.1), comet: { activity: 0.4 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 6.7 }, lumpy: 0.3 },
    info: {
      description: "67P/Churyumov-Gerasimenko was studied in detail by ESA's Rosetta mission.",
      wiki: "https://en.wikipedia.org/wiki/67P/Churyumov%E2%80%93Gerasimenko", orbitalPeriod: "6.4 years", lastPerihelion: "2021", nextPerihelion: "2028", nucleus: "4.3 × 4.1 km", discoveredBy: "Klim Churyumov (1969)",
      facts: ["Rosetta orbited for 2 years", "Philae lander touched down", "Rubber duck shape", "Organic molecules found"],
    },
  },
  {
    id: "neowise", name: "NEOWISE", type: "comet", parent: "sun", radius: 2.5, color: 0xffffff,
    orbit: kepler({ aAU: 358.4679566, e: 0.9991780263, i: 128.9375028, node: 61.0104282, argp: 37.2786584, M: 0.0003370721, epoch: 2459036.5, period: 2478985.218 }),
    rot: spin(7.58), comet: { activity: 1.0 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 7.2 }, lumpy: 0.15 },
    info: {
      description: "Comet NEOWISE was discovered in 2020 and became one of the brightest comets in decades.",
      wiki: "https://en.wikipedia.org/wiki/Comet_NEOWISE", orbitalPeriod: "~6,800 years", lastPerihelion: "2020", nextPerihelion: "~8800", nucleus: "5 km", discoveredBy: "NEOWISE telescope (2020)",
      facts: ["Brightest since Hale-Bopp", "Visible to naked eye", "Long orbital period", "Survived close Sun approach"],
    },
  },
  {
    id: "wild2", name: "Wild 2", type: "comet", parent: "sun", radius: 2.0, radii: [2.75, 1.65, 2.0], color: 0x88aacc,
    orbit: kepler({ aAU: 3.449745577, e: 0.5373989074, i: 3.2370042, node: 136.1102209, argp: 41.7252309, M: 187.5966814, epoch: 2458808.5, period: 2340.3403835 }),
    rot: spin(13.5), comet: { activity: 0.4 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 8.1 }, lumpy: 0.15 },
    info: {
      description: "Comet Wild 2 was visited by NASA's Stardust mission, which returned samples to Earth.",
      wiki: "https://en.wikipedia.org/wiki/81P/Wild", orbitalPeriod: "6.4 years", lastPerihelion: "2022", nextPerihelion: "2029", nucleus: "5.5 × 4.0 km", discoveredBy: "Paul Wild (1978)",
      facts: ["Stardust collected samples", "Samples returned 2006", "Amino acids found", "Jupiter encounter changed orbit"],
    },
  },

  // =========================================================================== INTERSTELLAR VISITORS
  // Bodies from other stars, passing through once on open (hyperbolic) paths and never returning.
  {
    id: "oumuamua", name: "ʻOumuamua", type: "asteroid", parent: "sun", radius: 0.06, radii: [0.2, 0.02, 0.022], color: 0x9a6650, viewRadii: 14,
    typeLabel: "Interstellar object", group: "interstellar", aliases: ["Oumuamua", "1I/2017 U1"],
    orbit: kepler({ qAU: 0.2559115813, e: 1.2011337961, i: 122.7417063, node: 24.5969096, argp: 241.810536, tp: 2458006.0073214 }),
    rot: spin(7.937, 40, 30),   // it tumbles; the axis is not known
    surface: { ls: 0.8, procedural: { base: [0.36, 0.21, 0.16], seed: 1.7 }, lumpy: 0.06 },
    info: {
      description: "ʻOumuamua was the first object ever seen passing through the Solar System from another star. Spotted in October 2017, already on its way out, it was small, reddish and tumbling, and it sped up slightly as it left without showing any tail. It came from the direction of the constellation Lyra and will never return.",
      wiki: "https://en.wikipedia.org/wiki/%CA%BBOumuamua", diameter: "roughly 100–400 m long", discoveredBy: "Robert Weryk, Pan-STARRS (2017)", lastPerihelion: "9 September 2017",
      facts: ["Arrived at 26 km/s, faster than anything bound to the Sun", "Its name is Hawaiian for 'a messenger from afar arriving first'", "Its brightness varied tenfold: it is either very long or very flat"],
      note: "Appearance: an artist's impression. It was never seen as more than a point of light. Its shape is inferred from how its brightness changed as it tumbled, which fits either a long cigar (shown) or a flat disc. Its path is measured.",
    },
  },
  {
    id: "borisov", name: "2I/Borisov", type: "comet", parent: "sun", radius: 0.4, color: 0xa8d8ff,
    typeLabel: "Interstellar comet", group: "interstellar", aliases: ["Borisov", "C/2019 Q4"],
    orbit: kepler({ qAU: 2.0065208785, e: 3.3564757827, i: 44.0526425, node: 308.1477292, argp: 209.1236864, tp: 2458826.0528459 }),
    rot: spin(10.2), comet: { activity: 0.55 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 5.8 }, lumpy: 0.15 },
    info: {
      description: "Borisov was the second interstellar visitor and the first that was plainly a comet, with a coma and tail like those of our own. It was found by Gennadiy Borisov, an amateur astronomer in Crimea, with a telescope he built himself.",
      wiki: "https://en.wikipedia.org/wiki/2I/Borisov", nucleus: "under 1 km", discoveredBy: "Gennadiy Borisov (2019)", lastPerihelion: "8 December 2019",
      facts: ["Its path barely bends as it passes the Sun: it is moving far too fast to be captured", "Unusually rich in carbon monoxide: it formed somewhere very cold", "Its nucleus began to break up as it left"],
      note: NOTE_UNSEEN,
    },
  },
  {
    id: "atlas3i", name: "3I/ATLAS", type: "comet", parent: "sun", radius: 1.0, color: 0xb8e6d8,
    typeLabel: "Interstellar comet", group: "interstellar", aliases: ["ATLAS", "C/2025 N1"],
    orbit: kepler({ qAU: 1.3519986194, e: 6.1234673945, i: 175.2403122, node: 323.0251782, argp: 128.7969426, tp: 2460977.9417959 }),
    rot: spin(16.2), comet: { activity: 1.1 },
    surface: { ls: 0.8, procedural: { base: [0.1, 0.095, 0.09], seed: 9.3 }, lumpy: 0.12 },
    info: {
      description: "3I/ATLAS is the third interstellar visitor, found in July 2025 by the ATLAS survey telescope in Chile. It is the fastest of the three, crossing the Solar System at 58 km/s on a path almost in the plane of the planets but running the opposite way. It rounded the Sun in October 2025 and is now leaving for good.",
      wiki: "https://en.wikipedia.org/wiki/3I/ATLAS", nucleus: "under 6 km", discoveredBy: "ATLAS, Chile (2025)", lastPerihelion: "29 October 2025",
      facts: ["May be older than the Solar System", "Rich in carbon dioxide", "Passed inside the orbit of Mars"],
      note: NOTE_UNSEEN,
    },
  },
];

export const BODY_BY_ID = Object.fromEntries(BODIES.map((b) => [b.id, b]));

export const TYPE_LABELS = {
  star: "Star", planet: "Planet", dwarf: "Dwarf Planet", asteroid: "Asteroid", comet: "Comet", moon: "Moon",
};
