// Unusual things in the cosmos that are neither stars nor planets nor ordinary galaxies: the
// wreckage and outbursts of stars, the bubbles and streams of our own galaxy, and a few strange
// or record-holding galaxies. Each is placed at its measured position and built to its measured
// size and shape by a routine of the same name in src/scene/oddities.js.
//
// Position is given one of three ways:
//   ra, dec, dist     degrees (J2000) and light-years
//   ra, dec, z        degrees and redshift: the distance is then the comoving one, as for the
//                     rest of the far universe here
//   at                "gc" for the centre of the Milky Way, "sun" for here
// radius: what counts as the object's size, light-years. view: how far back to stand, light-years.
// beacon: [from, to] the widths of view (the camera's distance from what it is looking at,
//   light-years) at which a small marker and its name show where the object is, although it is
//   far too small to see: the galaxy-wide views for a supernova remnant, the widest for the
//   farthest galaxy.
//
// Colours follow the best-known pictures of each object. Several of those are false colour
// (X-rays, gamma rays and radio waves have none): the `note` says so where it matters.

export const ODDITY_SECTIONS = [
  ["stars", "Dying & violent stars"],
  ["galaxy", "Around the Milky Way"],
  ["far", "Strange & distant galaxies"],
];

export const ODDITIES = [
  // ------------------------------------------------------------------ dying and violent stars
  {
    id: "homunculus", name: "Homunculus Nebula", section: "stars", kind: "Nebula thrown off by Eta Carinae", color: [1.0, 0.68, 0.42],
    ra: 161.26496, dec: -59.68452, dist: 7500, radius: 0.42, view: 1.4, beacon: [200, 6e4],
    info: {
      description: "The hourglass of gas and dust that Eta Carinae threw off in its Great Eruption of the 1840s: two hollow lobes, each a third of a light-year long (hundreds of times the width of Neptune's orbit), flying apart at up to 670 km/s, with a ragged skirt of debris round the waist. The two stars that made it are at the centre.",
      wiki: "https://en.wikipedia.org/wiki/Homunculus_Nebula",
      facts: ["Holds at least ten Suns' worth of gas", "The lobe pointing our way is the south-eastern one", "Run the clock back to before 1843 and it is gone: it grows with the date"],
    },
    rows: [["Expansion", "up to 670 km/s"], ["Age", "about 180 years"]],
    note: "From too far away to make it out, or if the photograph cannot be fetched, a drawn model of the two lobes stands in, built from their measured shape, tilt and expansion.",
  },
  {
    id: "ss433", name: "SS 433", section: "stars", kind: "Microquasar with corkscrew jets", color: [0.72, 0.8, 1.0],
    ra: 287.9565, dec: 4.98272, dist: 18000, radius: 0.5, view: 1.5, beacon: [200, 6e4],
    info: {
      description: "A black hole or neutron star stripping gas from a giant companion faster than it can swallow it. The excess is fired out in two opposed jets at 26% of the speed of light, and because the whole system wobbles like a top every 162 days, the jets trace a pair of corkscrews across space.",
      wiki: "https://en.wikipedia.org/wiki/SS_433",
      facts: ["The first 'microquasar' discovered, in 1978", "Each bullet of gas flies straight: the spiral is only the pattern they make", "Run time fast to watch the corkscrews turn"],
    },
    rows: [["Jet speed", "26% of the speed of light"], ["Wobble", "once every 162.5 days"], ["Orbit of the pair", "13.1 days"]],
    note: "Jet speed, cone angle, tilt and period are measured. The phase of the wobble on a given date is approximate, and the picture ignores the time light takes to cross the jets.",
  },
  {
    id: "w50", name: "W50 (Manatee Nebula)", section: "stars", kind: "Supernova remnant", color: [1.0, 0.5, 0.42],
    ra: 287.9565, dec: 4.98272, dist: 18000, radius: 330, view: 1100,
    info: {
      description: "The bubble left by the supernova that made SS 433, some 20,000 years ago. The jets of SS 433, at its heart, have punched out both ends, stretching it into a shape more than 600 light-years long that radio astronomers named after a manatee.",
      wiki: "https://en.wikipedia.org/wiki/Westerhout_50",
      facts: ["One of the largest supernova remnants known", "The two 'ears' are where the jets break through"],
    },
    note: "Size and orientation from radio maps; the filaments are generated. Seen mainly by radio telescopes: the colour is false.",
  },
  {
    id: "casA", name: "Cassiopeia A", section: "stars", kind: "Supernova remnant", color: [0.7, 0.95, 0.8],
    // the point its knots fly from (Thorstensen, Fesen & van den Bergh 2001)
    ra: 350.86571, dec: 58.81372, dist: 11000, radius: 5.4, view: 17, beacon: [200, 1.2e5],
    info: {
      description: "The expanding wreck of a massive star whose explosion would have been seen from Earth in the late 1600s, though no certain record of it survives. The debris is now ten light-years across and still flying outward at 4,000 to 6,000 km/s, sorted into knots of oxygen, sulphur, silicon and iron forged in the star and its death.",
      wiki: "https://en.wikipedia.org/wiki/Cassiopeia_A",
      facts: ["The brightest radio source in the sky beyond the Solar System", "A neutron star sits at its centre", "It grows with the date: before about 1670 there is nothing here to see"],
    },
    rows: [["Expansion", "4,000–6,000 km/s"], ["Age", "about 350 years"]],
    note: "From too far away to make it out, or if the photograph cannot be fetched, a drawn model stands in: its knots are generated, and its blue outer rim marks the shock front seen in X-rays (false colour).",
  },
  {
    id: "sn1987a", name: "SN 1987A", section: "stars", kind: "Supernova with rings", color: [1.0, 0.72, 0.8],
    ra: 83.86679, dec: -69.26994, dist: 168000, radius: 2.2, view: 6.5, beacon: [2e4, 1.5e6],
    info: {
      description: "The nearest supernova seen since the telescope was invented: a blue supergiant star in the Large Magellanic Cloud that blew up on 23 February 1987 and was visible to the naked eye for months. Around it lie three rings of gas the star had shed thousands of years earlier, lit up by the flash; the innermost has been glowing in bright knots since the blast wave reached it.",
      wiki: "https://en.wikipedia.org/wiki/SN_1987A",
      facts: ["Neutrinos from the collapse were caught on Earth hours before the light", "The inner ring is 1.3 light-years across", "Nothing shows here before February 1987"],
    },
    rows: [["Seen from Earth", "23 February 1987"], ["Inner ring radius", "0.66 light-years"]],
    note: "The inner ring's size is measured; its tilt and the outer rings are placed from Hubble images. The rings appear on the day the supernova was seen.",
  },

  // ------------------------------------------------------------------ around the Milky Way
  {
    id: "localBubble", name: "Local Bubble", section: "galaxy", kind: "Cavity in the gas between the stars", color: [0.78, 0.7, 1.0],
    at: "sun", radius: 640, view: 2400,
    info: {
      description: "The Sun is passing through a cavity a thousand light-years wide, blown clear of gas by a string of supernovae that began about 14 million years ago. Nearly every nearby region where stars are forming lies on its surface, where the swept-up gas has piled up and collapsed. The Sun wandered in about five million years ago and is now near the middle.",
      wiki: "https://en.wikipedia.org/wiki/Local_Bubble",
      facts: ["About fifteen supernovae are thought to have made it", "It is taller than it is wide, open like a chimney toward the galaxy's halo", "The bright knots on its skin are the nearest star-forming clouds: Taurus, Ophiuchus, Lupus, Chamaeleon and others"],
    },
    note: "A sketch. The bubble is real and its rough size is measured from maps of interstellar dust, but its true surface is far more ragged than this.",
  },
  {
    id: "fermi", name: "Fermi Bubbles", section: "galaxy", kind: "Lobes of gamma rays", color: [0.82, 0.5, 1.0],
    at: "gc", radius: 27000, view: 95000,
    info: {
      description: "Two enormous lobes of hot gas and energetic particles standing 25,000 light-years above and below the centre of the Milky Way, found in 2010 in gamma rays by the Fermi telescope. They are the mark of an outburst from the galaxy's core a few million years ago: either a feast by the central black hole, or a burst of star formation.",
      wiki: "https://en.wikipedia.org/wiki/Fermi_bubbles",
      facts: ["End to end they are 50,000 light-years tall: half as tall as the galaxy's disc is wide", "Their edges are sharp, like a shock front", "Invisible to the eye: they shine in gamma rays and X-rays"],
    },
    note: "Height from the gamma-ray maps; the shape is simplified. They give off no visible light: the colour is false.",
  },
  {
    id: "sgrStream", name: "Sagittarius Stream", section: "galaxy", kind: "Stream of stars torn from a dwarf galaxy", color: [1.0, 0.9, 0.7],
    at: "gc", radius: 230000, view: 620000,
    info: {
      description: "The Sagittarius dwarf galaxy is being pulled apart by the Milky Way. Stars stripped from it over billions of years trail ahead of it and behind it along its orbit, wrapping right round our galaxy in a great loop that passes over the poles of the disc.",
      wiki: "https://en.wikipedia.org/wiki/Sagittarius_Stream",
      facts: ["The dwarf itself is on the far side of the galaxy's centre from us", "Stars from it have been found 300,000 light-years out", "Its repeated plunges through the disc may have triggered bursts of star formation, perhaps including the one that made the Sun"],
    },
    note: "A model, not a map: stars are followed forward and back from the dwarf galaxy's measured position and velocity in a simple model of the Milky Way's gravity. The real stream runs close to this, and its oldest, most distant debris is not shown.",
  },
  {
    id: "magStream", name: "Magellanic Stream", section: "galaxy", kind: "Stream of gas behind the Magellanic Clouds", color: [1.0, 0.6, 0.75],
    at: "sun", radius: 330000, view: 900000,
    info: {
      description: "A ribbon of hydrogen gas trailing behind the Large and Small Magellanic Clouds for more than half the way round the sky, with a shorter arm reaching ahead of them. It was pulled out of the two small galaxies as they fell toward the Milky Way and tugged at each other.",
      wiki: "https://en.wikipedia.org/wiki/Magellanic_Stream",
      facts: ["Discovered by radio telescopes in the 1970s", "Holds as much gas as a billion Suns or more", "One day it will rain onto the Milky Way and feed new stars"],
    },
    note: "Its path across the sky is measured, but its distance is not: it is drawn at the Clouds' distance near them, and farther along the tail, which is a guess. It shines only in radio waves: the colour is false.",
  },

  // ------------------------------------------------------------------ strange and distant galaxies
  {
    id: "hoag", name: "Hoag's Object", section: "far", kind: "Ring galaxy", color: [0.75, 0.84, 1.0],
    ra: 229.31003, dec: 21.58552, z: 0.04253, radius: 62000, view: 230000, beacon: [1e7, 8e9],
    info: {
      description: "A nearly perfect ring of young blue stars around a ball of old yellow ones, with what looks like empty space between. Found by Arthur Hoag in 1950, it is still not understood: there is no sign of the collision or the central bar that usually makes a ring.",
      wiki: "https://en.wikipedia.org/wiki/Hoag%27s_Object",
      facts: ["The ring is 120,000 light-years across, a little wider than the Milky Way", "By chance, another ring galaxy can be seen through the gap, far beyond", "Seen almost exactly face-on"],
    },
    rows: [["Ring", "75,000 to 121,000 light-years across"], ["Core", "17,000 light-years across"], ["Redshift", "0.0425"]],
    note: "Sizes measured from Hubble images; the stars are generated.",
  },
  {
    id: "stephan", name: "Stephan's Quintet", section: "far", kind: "Compact group of colliding galaxies", color: [0.86, 0.9, 1.0],
    ra: 338.98958, dec: 33.96, dist: 2.944e8, radius: 240000, view: 560000, beacon: [4e6, 6e9],
    info: {
      description: "Four galaxies locked in a slow collision, 290 million light-years away, pulling long tails of stars out of one another. One of them is falling through the group at nearly a thousand kilometres a second, driving a shock wave through the gas between them that is bigger than the Milky Way. The fifth galaxy of the 'quintet' is not part of it at all: NGC 7320 is seven times nearer and merely lies in front.",
      wiki: "https://en.wikipedia.org/wiki/Stephan%27s_Quintet",
      facts: ["The first compact galaxy group ever found, by Édouard Stephan in 1877", "One of the first images released from the James Webb telescope", "Fly here from home and watch the fifth galaxy drop out of the group on the way"],
    },
    rows: [["Members", "NGC 7317, 7318A, 7318B, 7319"], ["Foreground", "NGC 7320, 44 million light-years away"]],
    note: "Each galaxy is placed where it is seen on the sky and drawn at its measured size and type; their depths along the line of sight are not known. The stars, tails and shock front are generated after the images.",
  },
  {
    id: "bullet", name: "Bullet Cluster", section: "far", kind: "Colliding galaxy clusters", color: [1.0, 0.55, 0.75],
    ra: 104.6579, dec: -55.95, z: 0.296, radius: 4.2e6, view: 9.5e6, beacon: [1e8, 9e10],
    info: {
      description: "Two clusters of galaxies that passed through each other 150 million years before the light we see left them. The galaxies sailed through almost untouched. The hot gas between them, which holds most of the ordinary matter, collided and was left behind in the middle. Yet the gravity of each cluster, mapped by the way it bends the light of galaxies behind, has stayed with its galaxies: the best direct evidence that most of the mass is something unseen that does not collide, dark matter.",
      wiki: "https://en.wikipedia.org/wiki/Bullet_Cluster",
      facts: ["Pink: hot gas seen in X-rays, shaped into a bullet with a bow shock", "Blue: where the mass is, from gravitational lensing", "The clusters met at about 4,500 km/s"],
    },
    rows: [["Redshift", "0.296"], ["Light left", "about 3.5 billion years ago"]],
    note: "The layout follows the X-ray and lensing maps. Pink and blue are false colours for gas and for mass; the galaxies are generated.",
  },
  {
    id: "momz14", name: "MoM-z14", section: "far", kind: "Most distant galaxy known", color: [0.8, 0.88, 1.0],
    ra: 150.0933255, dec: 2.2731627, z: 14.44, radius: 480, view: 1700, beacon: [1e9, 5e11],
    info: {
      description: "The most distant galaxy yet confirmed, found with the James Webb telescope in 2025. Its light set out when the universe was 280 million years old, two per cent of its present age, and has been stretched more than fifteen-fold on the way. It is tiny, a few hundred light-years across, and far brighter than galaxies so early were expected to be.",
      wiki: "https://en.wikipedia.org/wiki/MoM-z14",
      facts: ["Its light has travelled for 13.5 billion years", "The space it crossed has since expanded: it is now about 34 billion light-years away", "It lies in the constellation Sextans"],
    },
    rows: [["Redshift", "14.44"], ["Seen as it was", "280 million years after the Big Bang"], ["Half-light radius", "about 240 light-years"]],
    note: "Position, redshift and size are measured (Naidu et al. 2025). Its distance is where it is now, as for everything else here. The stars are generated.",
  },
];
