// Pulsars: spinning neutron stars, the collapsed cores left by supernovae, placed at their real
// 3-D positions from right ascension / declination (degrees) and distance (light-years).
//
// A pulsar sweeps twin beams of radiation from its magnetic poles; if a beam crosses Earth we
// see a pulse once per rotation, as regular as a clock. Rotation periods here are real, in
// seconds, and drive how fast each one spins in the view (slowed to a visible rate). The
// orientation of each star's spin and beam axes is largely unmeasured, so it is drawn
// schematically — the lighthouse is illustrative, the position, distance and timing are not.
//
// `kind`:  young (fresh from a supernova, slowing fast) | normal | millisecond (ancient, spun
//          back up by a companion, now ticking hundreds of times a second)
// `period`: rotation period in seconds. `color`: approximate blue-white hue of the beams.

export const PULSARS = [
  {
    name: "Crab Pulsar", psr: "PSR B0531+21", ra: 83.6332, dec: 22.0145, dist: 6500, period: 0.0334,
    kind: "young", color: [0.62, 0.82, 1.0], tier: 0,
    info: {
      description: "The Crab Pulsar is the neutron star at the heart of the Crab Nebula: the crushed core of a star whose explosion was recorded by Chinese astronomers in 1054 AD. Barely 20 km across but heavier than the Sun, it spins 30 times a second, lighting the whole nebula with its wind. It is one of the few pulsars seen to flash in visible light.",
      facts: ["Spins about 30 times per second", "The wreckage of the supernova of 1054 AD", "Slowing by 38 nanoseconds a day as it pumps energy into the nebula"],
      wiki: "https://en.wikipedia.org/wiki/Crab_Pulsar",
    },
  },
  {
    name: "Vela Pulsar", psr: "PSR B0833-45", ra: 128.8360, dec: -45.1764, dist: 960, period: 0.0893,
    kind: "young", color: [0.6, 0.8, 1.0], tier: 0,
    info: {
      description: "The Vela Pulsar is the brightest persistent source of gamma rays in our sky, the core of a supernova that went off about 11,000 years ago. It is famous for 'glitches': sudden tiny speed-ups in its spin, thought to be starquakes in its crust or the unpinning of a superfluid interior.",
      facts: ["Spins about 11 times per second", "About 960 light-years away, one of the nearest young pulsars", "Its glitches are a rare window into neutron-star interiors"],
      wiki: "https://en.wikipedia.org/wiki/Vela_Pulsar",
    },
  },
  {
    name: "PSR B1919+21", psr: "PSR B1919+21", ra: 290.3337, dec: 21.8838, dist: 1000, period: 1.3373,
    kind: "normal", color: [0.7, 0.85, 1.0], tier: 0,
    info: {
      description: "This was the first pulsar ever found. In 1967 Jocelyn Bell Burnell picked out a signal pulsing every 1.337 seconds, so regular it was half-jokingly tagged 'LGM-1' for 'Little Green Men' before it was understood to be a spinning neutron star. The discovery opened a new branch of astronomy.",
      facts: ["The first pulsar discovered (1967)", "Pulses every 1.337 seconds", "Its signal inspired the album cover of Joy Division's 'Unknown Pleasures'"],
      wiki: "https://en.wikipedia.org/wiki/PSR_B1919%2B21",
    },
  },
  {
    name: "Geminga", psr: "PSR J0633+1746", ra: 98.4757, dec: 17.7703, dist: 800, period: 0.2371,
    kind: "young", color: [0.64, 0.82, 1.0], tier: 1,
    info: {
      description: "Geminga is one of the nearest pulsars and the second-brightest gamma-ray source in the sky, yet it is almost silent in radio — its beam seems to miss the Earth. For twenty years it was an unidentified gamma-ray glow before its 0.24-second spin was found. A nearby supernova that left it may have cleared the bubble of thin gas the Sun now sits in.",
      facts: ["About 800 light-years away", "Nearly radio-silent: known mainly in gamma rays", "The name puns on a Milanese dialect phrase for 'it's not there'"],
      wiki: "https://en.wikipedia.org/wiki/Geminga",
    },
  },
  {
    name: "PSR J0437-4715", psr: "PSR J0437-4715", ra: 69.3165, dec: -47.2525, dist: 512, period: 0.005757,
    kind: "millisecond", color: [0.82, 0.9, 1.0], tier: 1,
    info: {
      description: "The nearest and brightest millisecond pulsar, just 512 light-years away, spinning 174 times a second. It orbits a white-dwarf companion every 5.7 days and keeps time so precisely that it is a cornerstone of the pulsar-timing arrays now listening for gravitational waves from supermassive black holes.",
      facts: ["Spins 174 times per second", "The closest millisecond pulsar to Earth", "A natural clock accurate to better than a microsecond"],
      wiki: "https://en.wikipedia.org/wiki/PSR_J0437-4715",
    },
  },
  {
    name: "PSR B1257+12", psr: "PSR B1257+12", ra: 195.01295, dec: 12.68199, dist: 2300, period: 0.006219,
    kind: "millisecond", color: [0.8, 0.9, 1.0], tier: 0,
    info: {
      description: "Around this millisecond pulsar, in 1992, the first planets ever confirmed beyond the Sun were found — three years before any planet around a star like the Sun. Three small worlds orbit it, detected by the way their pull nudges the pulsar's otherwise perfect ticking. They are bathed in lethal radiation: the universe's first known, and strangest, exoplanet system.",
      facts: ["Hosts the first confirmed exoplanets (1992)", "Three planets, found by timing the pulses", "Pulsar and planets are named Lich, Draugr, Poltergeist and Phobetor: fly on in to see them"],
      wiki: "https://en.wikipedia.org/wiki/PSR_B1257%2B12",
    },
  },
  {
    name: "PSR B1937+21", psr: "PSR B1937+21", ra: 294.9107, dec: 21.5832, dist: 11000, period: 0.0015578,
    kind: "millisecond", color: [0.84, 0.91, 1.0], tier: 1,
    info: {
      description: "The first millisecond pulsar discovered, in 1982, and for over two decades the fastest known: it spins 642 times every second, its equator moving at a seventh of the speed of light. It is an ancient, dead pulsar 'recycled' back to life by matter falling from a long-gone companion.",
      facts: ["Spins 642 times per second", "The first millisecond pulsar found (1982)", "Its surface races at about 15% of the speed of light"],
      wiki: "https://en.wikipedia.org/wiki/PSR_B1937%2B21",
    },
  },
  {
    name: "Double Pulsar", psr: "PSR J0737-3039", ra: 114.4635, dec: -30.6609, dist: 3600, period: 0.02269,
    kind: "millisecond", color: [0.78, 0.89, 1.0], tier: 0,
    info: {
      description: "The only known system of two pulsars orbiting each other: a recycled pulsar spinning 44 times a second paired with a young one turning every 2.8 seconds, circling in just 2.4 hours. Their tight, fast orbit is the finest natural laboratory for Einstein's general relativity, and the two are spiralling together, due to collide in about 85 million years.",
      facts: ["Two pulsars in a 2.4-hour orbit", "The best test of general relativity in a strong field", "Their orbit shrinks by 7 mm a day as they radiate gravitational waves"],
      wiki: "https://en.wikipedia.org/wiki/PSR_J0737%E2%88%923039",
    },
  },
  {
    name: "PSR J0740+6620", psr: "PSR J0740+6620", ra: 115.1875, dec: 66.3425, dist: 2900, period: 0.002886,
    kind: "millisecond", color: [0.83, 0.9, 1.0], tier: 1,
    info: {
      description: "The most massive neutron star reliably weighed: about 2.08 times the mass of the Sun packed into a sphere some 25 km across, right at the edge of what is thought possible before collapse into a black hole. Measuring its size with NASA's NICER telescope is helping pin down how matter behaves when crushed denser than an atomic nucleus.",
      facts: ["About 2.08 solar masses, the heaviest neutron star measured", "Only around 25 km across", "A benchmark for the physics of ultra-dense matter"],
      wiki: "https://en.wikipedia.org/wiki/PSR_J0740%2B6620",
    },
  },
];

// A magnetar: slow-spinning, with a magnetic field a thousand times a pulsar's. (Its place in the
// list above is at the end; it is drawn like the others, with a brighter field and its true spin.)
PULSARS.push({
  name: "SGR 1806−20", psr: "SGR 1806−20", ra: 272.16383, dec: -20.41097, dist: 42000, period: 7.55592,
  kind: "magnetar", color: [1.0, 0.74, 0.96], tier: 0,
  info: {
    description: "A magnetar: a neutron star with the strongest magnetic field known, a thousand million million times Earth's. On 27 December 2004 a starquake on it released more energy in a tenth of a second than the Sun gives out in a hundred thousand years. The flash, from the far side of the galaxy, briefly disturbed Earth's upper atmosphere.",
    facts: ["Turns once every 7.56 seconds: the spin shown here is the real one", "Its field would wipe a credit card from half the distance to the Moon", "The flares shown are for illustration: the great one was in 2004"],
    wiki: "https://en.wikipedia.org/wiki/SGR_1806%E2%88%9220",
  },
});

export const PULSAR_KIND_LABEL = {
  magnetar: "Magnetar",
  young: "Young pulsar",
  normal: "Pulsar",
  millisecond: "Millisecond pulsar",
};
