// Deep-sky points of interest inside the Milky Way: nebulae and star clusters.
//
// Each is placed at its real 3-D position from right ascension / declination (degrees) and
// distance (light-years), with a physical diameter (light-years) so it grows as you approach.
// These are the famous naked-eye and small-telescope showpieces, flyable and labelled.
//
// The nebulae are shown by real photographs once the camera is on its way to them (see
// tools/build_assets.py for which, and src/data/nebula_images.js for where each sits on the
// sky). A photographed nebula is centred on its photograph, not on the `ra`/`dec` given here.
//
// `kind`: emission | planetary | supernova | reflection | darkneb | open | globular
// `color`: approximate visual/photographic hue. `size`: diameter in light-years.

export const POIS = [
  // ---- nebulae ----
  { name: "Orion Nebula (M42)", ra: 83.82, dec: -5.39, dist: 1344, size: 24, kind: "emission", color: [1.0, 0.5, 0.55], tier: 0,
    info: { description: "The Orion Nebula is the nearest large star-forming region, a glowing cloud of gas 24 light-years across where more than a thousand stars are being born. It is faintly visible to the naked eye as the middle 'star' of Orion's sword.", facts: ["1,344 light-years away", "Visible to the naked eye", "A stellar nursery lit by the Trapezium cluster"], wiki: "https://en.wikipedia.org/wiki/Orion_Nebula" } },
  // (at the distance of Eta Carinae, which lies inside it: 2.3 kpc, Smith 2006; two degrees across)
  { name: "Carina Nebula", ra: 161.27, dec: -59.87, dist: 7500, size: 260, kind: "emission", color: [1.0, 0.45, 0.5], tier: 0,
    info: { description: "The Carina Nebula is one of the largest and brightest nebulae in the sky, home to the unstable supergiant Eta Carinae and some of the most massive stars known. The photograph shows its heart, with Eta Carinae a little above the middle.", facts: ["Four times the width of the full Moon on the sky", "Contains Eta Carinae, a future supernova", "Visible from the southern hemisphere"], wiki: "https://en.wikipedia.org/wiki/Carina_Nebula" } },
  { name: "Eagle Nebula (M16)", ra: 274.70, dec: -13.78, dist: 7000, size: 70, kind: "emission", color: [1.0, 0.55, 0.5], tier: 1,
    info: { description: "The Eagle Nebula contains the Pillars of Creation, towering columns of gas and dust captured in a famous Hubble image, where new stars are forming.", facts: ["Home of the 'Pillars of Creation'", "An active stellar nursery"], wiki: "https://en.wikipedia.org/wiki/Eagle_Nebula" } },
  { name: "Lagoon Nebula (M8)", ra: 270.92, dec: -24.38, dist: 4100, size: 110, kind: "emission", color: [1.0, 0.5, 0.55], tier: 1,
    info: { description: "The Lagoon Nebula is a huge cloud of glowing hydrogen in Sagittarius where stars are forming, bright enough to see without a telescope from a dark site. A dark lane of dust crosses it like a lagoon between sandbars, which gave it its name.", facts: ["Home of the young star cluster NGC 6530", "Its brightest part is called the Hourglass"], wiki: "https://en.wikipedia.org/wiki/Lagoon_Nebula" } },
  { name: "Trifid Nebula (M20)", ra: 270.63, dec: -22.97, dist: 5200, size: 42, kind: "emission", color: [1.0, 0.55, 0.7], tier: 2,
    info: { description: "The Trifid Nebula is three kinds of nebula in one: glowing red hydrogen, a blue cloud of dust that reflects starlight, and the dark lanes that split the red part in three and give it its name.", facts: ["'Trifid' means divided into three lobes", "Lit by stars only a few hundred thousand years old"], wiki: "https://en.wikipedia.org/wiki/Trifid_Nebula" } },
  { name: "Ring Nebula (M57)", ra: 283.40, dec: 33.03, dist: 2567, size: 2.3, kind: "planetary", color: [0.5, 0.95, 0.85], tier: 1,
    info: { description: "The Ring Nebula is a planetary nebula: the glowing, cast-off outer layers of a dying Sun-like star, with the hot white-dwarf core at its centre.", facts: ["A preview of the Sun's fate", "The ring is a tube of gas seen end-on"], wiki: "https://en.wikipedia.org/wiki/Ring_Nebula" } },
  { name: "Helix Nebula", ra: 337.41, dec: -20.84, dist: 650, size: 2.9, kind: "planetary", color: [0.5, 0.9, 0.95], tier: 1,
    info: { description: "The Helix Nebula is one of the nearest planetary nebulae, sometimes called the 'Eye of God'. Its dying central star is shedding glowing shells of gas.", facts: ["650 light-years away, one of the closest planetary nebulae", "Spans about half the width of the full Moon"], wiki: "https://en.wikipedia.org/wiki/Helix_Nebula" } },
  { name: "Crab Nebula (M1)", ra: 83.63, dec: 22.01, dist: 6500, size: 11, kind: "supernova", color: [0.75, 0.85, 0.7], tier: 1,
    info: { description: "The Crab Nebula is the expanding wreckage of a supernova that Chinese astronomers recorded exploding in 1054 AD. A spinning neutron star at its heart flashes 30 times a second.", facts: ["Supernova seen in 1054 AD", "Contains the Crab Pulsar", "Still expanding at 1,500 km/s"], wiki: "https://en.wikipedia.org/wiki/Crab_Nebula" } },
  { name: "Veil Nebula", ra: 311.65, dec: 30.72, dist: 2400, size: 110, kind: "supernova", color: [0.5, 0.9, 0.8], tier: 2,
    info: { description: "The Veil Nebula is the visible part of the Cygnus Loop, the expanding shell of a star that exploded some 10,000 to 20,000 years ago. Where the blast wave runs into the gas between the stars, the gas lights up as thin glowing filaments.", facts: ["The whole loop is about six times the width of the full Moon", "Still expanding, long after the explosion faded"], wiki: "https://en.wikipedia.org/wiki/Veil_Nebula" } },
  { name: "Dumbbell Nebula (M27)", ra: 299.90, dec: 22.72, dist: 1360, size: 2.9, kind: "planetary", color: [0.55, 0.95, 0.8], tier: 2,
    info: { description: "The Dumbbell Nebula is the shell of gas thrown off by a dying star like the Sun, lit by the hot white dwarf left at its centre. It was the first planetary nebula ever found, by Charles Messier in 1764.", facts: ["The first planetary nebula discovered", "Bright enough to find with binoculars"], wiki: "https://en.wikipedia.org/wiki/Dumbbell_Nebula" } },
  { name: "Cat's Eye Nebula", ra: 269.64, dec: 66.63, dist: 3300, size: 0.5, kind: "planetary", color: [0.55, 0.95, 0.85], tier: 2,
    info: { description: "The Cat's Eye Nebula is one of the most intricate planetary nebulae known: shells, jets and knots of gas thrown off by a dying star, wrapped in fainter rings that it shed at intervals of about 1,500 years.", facts: ["Its light, split into colours in 1864, first showed that such nebulae are glowing gas", "Lies almost exactly at the north pole of the ecliptic"], wiki: "https://en.wikipedia.org/wiki/Cat%27s_Eye_Nebula" } },
  { name: "Rosette Nebula", ra: 97.95, dec: 4.95, dist: 5200, size: 130, kind: "emission", color: [1.0, 0.45, 0.5], tier: 2,
    info: { description: "The Rosette Nebula is a great ring of glowing hydrogen around a cluster of hot young stars. Their light makes the gas glow, and their winds have blown out the hole in its middle.", facts: ["The star cluster at its centre is NGC 2244", "More than twice the width of the full Moon on the sky"], wiki: "https://en.wikipedia.org/wiki/Rosette_Nebula" } },
  { name: "North America Nebula", ra: 314.74, dec: 44.52, dist: 1800, size: 90, kind: "emission", color: [1.0, 0.5, 0.5], tier: 2,
    info: { description: "The North America Nebula is a cloud of glowing hydrogen near the bright star Deneb, shaped like the continent it is named after. A dark cloud of dust in front of it makes the 'Gulf of Mexico' and divides it from the Pelican Nebula, part of the same cloud, which begins at the right-hand edge of the photograph.", facts: ["About four times the width of the full Moon", "Named by Max Wolf, who photographed it in 1890"], wiki: "https://en.wikipedia.org/wiki/North_America_Nebula" } },
  { name: "Horsehead Nebula", ra: 85.24, dec: -2.46, dist: 1375, size: 7, kind: "darkneb", color: [0.9, 0.4, 0.42], tier: 1,
    info: { description: "The Horsehead Nebula is a dark column of dust silhouetted against glowing hydrogen in Orion, one of the most recognisable shapes in the sky.", facts: ["A dark nebula seen against a bright background", "Near the star Alnitak in Orion's Belt"], wiki: "https://en.wikipedia.org/wiki/Horsehead_Nebula" } },

  // ---- star clusters ----
  { name: "Pleiades (M45)", ra: 56.75, dec: 24.12, dist: 444, size: 14, kind: "open", color: [0.7, 0.82, 1.0], tier: 0,
    info: { description: "The Pleiades, or Seven Sisters, is the most famous open star cluster: a few hundred hot blue stars born together about 100 million years ago, draped in wispy blue reflection nebulosity.", facts: ["444 light-years away", "Visible to the naked eye as a tiny dipper", "Known to cultures worldwide for millennia"], wiki: "https://en.wikipedia.org/wiki/Pleiades" } },
  { name: "Hyades", ra: 66.75, dec: 15.87, dist: 153, size: 18, kind: "open", color: [1.0, 0.92, 0.78], tier: 1,
    info: { description: "The Hyades is the nearest open star cluster, forming the V-shaped face of Taurus the Bull (the bright star Aldebaran is a foreground star, not a member).", facts: ["The closest star cluster to the Sun", "About 625 million years old"], wiki: "https://en.wikipedia.org/wiki/Hyades_(star_cluster)" } },
  { name: "Beehive Cluster (M44)", ra: 130.10, dec: 19.67, dist: 577, size: 23, kind: "open", color: [0.85, 0.9, 1.0], tier: 2 },
  { name: "Double Cluster", ra: 34.74, dec: 57.14, dist: 7500, size: 140, kind: "open", color: [0.8, 0.86, 1.0], tier: 2 },
  { name: "Wild Duck Cluster (M11)", ra: 282.77, dec: -6.27, dist: 6200, size: 50, kind: "open", color: [0.9, 0.92, 1.0], tier: 3 },
  { name: "Omega Centauri", ra: 201.70, dec: -47.48, dist: 17000, size: 150, kind: "globular", color: [1.0, 0.95, 0.82], tier: 0,
    info: { description: "Omega Centauri is the largest and brightest globular cluster in the Milky Way: roughly ten million ancient stars packed into a ball 150 light-years across. It may be the stripped core of a swallowed dwarf galaxy.", facts: ["About 10 million stars", "The brightest globular cluster in the sky", "Nearly as old as the universe"], wiki: "https://en.wikipedia.org/wiki/Omega_Centauri" } },
  { name: "47 Tucanae", ra: 6.02, dec: -72.08, dist: 13000, size: 120, kind: "globular", color: [1.0, 0.94, 0.8], tier: 1,
    info: { description: "47 Tucanae is the second-brightest globular cluster, a dense swarm of millions of old stars with a core so crowded that stars collide and merge.", facts: ["Visible to the naked eye", "Contains thousands of exotic stars in its core"], wiki: "https://en.wikipedia.org/wiki/47_Tucanae" } },
  { name: "Hercules Cluster (M13)", ra: 250.42, dec: 36.46, dist: 22000, size: 145, kind: "globular", color: [1.0, 0.93, 0.82], tier: 1,
    info: { description: "The Great Globular Cluster in Hercules holds several hundred thousand stars. In 1974 the Arecibo radio message was beamed toward it as a greeting to any civilisation there.", facts: ["Several hundred thousand stars", "Target of the 1974 Arecibo message"], wiki: "https://en.wikipedia.org/wiki/Messier_13" } },
  { name: "Ptolemy Cluster (M7)", ra: 268.46, dec: -34.79, dist: 980, size: 25, kind: "open", color: [0.9, 0.92, 1.0], tier: 3 },
];
