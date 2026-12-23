// Beyond the solar system: galaxies, clusters and the landmarks of the cosmic zoom.
//
// Positions are galactic longitude / latitude (degrees) and distance from the Sun. Distances to
// galaxies are uncertain at the 5-10% level; the superclusters are positioned to their
// approximate centres. `kly` = thousand light-years, `mly` = million light-years.

export const R0_KLY = 26.66; // Sun -> galactic centre (8.178 kpc, GRAVITY Collaboration 2019)
// R. Hurt's face-on map puts the Sun 19.11% of the frame height below the centre.
export const GALAXY_IMAGE_SPAN_KLY = R0_KLY / 0.1911;

/** Local Group members. `d` in kly, `size` = diameter in kly, type: spiral | irregular | dwarf | elliptical. */
export const LOCAL_GROUP = [
  { name: "Large Magellanic Cloud", l: 280.47, b: -32.89, d: 163, size: 32, type: "irregular", color: [0.82, 0.88, 1.0], stars: 9000, label: 1,
    info: { description: "The Large Magellanic Cloud is a satellite galaxy of the Milky Way, visible to the naked eye from the southern hemisphere. It hosts the Tarantula Nebula, the most active star-forming region in the Local Group.", facts: ["About 30 billion stars", "Site of supernova 1987A", "Falling toward the Milky Way for the first time"], wiki: "https://en.wikipedia.org/wiki/Large_Magellanic_Cloud" } },
  { name: "Small Magellanic Cloud", l: 302.81, b: -44.33, d: 203, size: 19, type: "irregular", color: [0.8, 0.86, 1.0], stars: 5000, label: 1,
    info: { description: "The Small Magellanic Cloud is a dwarf irregular galaxy orbiting the Milky Way alongside its larger companion, joined to it by a bridge of gas.", facts: ["Several hundred million stars", "Used by Henrietta Leavitt to discover the Cepheid period-luminosity law"], wiki: "https://en.wikipedia.org/wiki/Small_Magellanic_Cloud" } },
  { name: "Andromeda Galaxy (M31)", l: 121.17, b: -21.57, d: 2540, size: 200, type: "spiral", color: [1.0, 0.93, 0.82], stars: 60000, label: 0, tilt: [77, 38], arms: 2, bulge: 0.32,
    info: { description: "Andromeda is the nearest large galaxy and the most distant thing you can see with the naked eye. It holds roughly a trillion stars and is approaching the Milky Way at 110 km/s.", facts: ["2.5 million light-years away", "Will merge with the Milky Way in ~4.5 billion years", "Light you see left before our genus existed"], wiki: "https://en.wikipedia.org/wiki/Andromeda_Galaxy" } },
  { name: "Triangulum Galaxy (M33)", l: 133.61, b: -31.33, d: 2730, size: 61, type: "spiral", color: [0.8, 0.88, 1.0], stars: 22000, label: 1, tilt: [54, 23], arms: 3, bulge: 0.08,
    info: { description: "Triangulum is the third-largest galaxy in the Local Group, a loose spiral that may be a satellite of Andromeda.", facts: ["About 40 billion stars", "Contains NGC 604, a giant stellar nursery"], wiki: "https://en.wikipedia.org/wiki/Triangulum_Galaxy" } },
  { name: "Sagittarius Dwarf", l: 5.6, b: -14.1, d: 70, size: 10, type: "dwarf", color: [1.0, 0.88, 0.7], stars: 1200, label: 2 },
  { name: "Ursa Minor Dwarf", l: 105.0, b: 44.8, d: 225, size: 2, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 300, label: 3 },
  { name: "Draco Dwarf", l: 86.4, b: 34.7, d: 260, size: 2, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 300, label: 3 },
  { name: "Sculptor Dwarf", l: 287.5, b: -83.2, d: 290, size: 3, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 350, label: 3 },
  { name: "Sextans Dwarf", l: 243.5, b: 42.3, d: 290, size: 3, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 300, label: 3 },
  { name: "Carina Dwarf", l: 260.1, b: -22.2, d: 330, size: 2, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 300, label: 3 },
  { name: "Fornax Dwarf", l: 237.1, b: -65.7, d: 460, size: 6, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 500, label: 3 },
  { name: "Leo II", l: 220.2, b: 67.2, d: 690, size: 3, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 300, label: 3 },
  { name: "Leo I", l: 226.0, b: 49.1, d: 820, size: 3, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 350, label: 3 },
  { name: "Phoenix Dwarf", l: 272.2, b: -68.9, d: 1440, size: 2, type: "dwarf", color: [0.9, 0.9, 1.0], stars: 250, label: 3 },
  { name: "Barnard's Galaxy (NGC 6822)", l: 25.3, b: -18.4, d: 1630, size: 7, type: "irregular", color: [0.82, 0.88, 1.0], stars: 900, label: 2 },
  { name: "NGC 185", l: 120.8, b: -14.5, d: 2050, size: 8, type: "elliptical", color: [1.0, 0.88, 0.7], stars: 600, label: 3 },
  { name: "NGC 147", l: 119.8, b: -14.3, d: 2530, size: 10, type: "elliptical", color: [1.0, 0.88, 0.7], stars: 600, label: 3 },
  { name: "IC 10", l: 119.0, b: -3.3, d: 2500, size: 5, type: "irregular", color: [0.82, 0.88, 1.0], stars: 600, label: 3 },
  { name: "M32", l: 121.15, b: -21.98, d: 2490, size: 8, type: "elliptical", color: [1.0, 0.88, 0.7], stars: 900, label: 3 },
  { name: "M110", l: 120.72, b: -21.14, d: 2690, size: 17, type: "elliptical", color: [1.0, 0.88, 0.7], stars: 1100, label: 3 },
  { name: "IC 1613", l: 129.7, b: -60.6, d: 2380, size: 10, type: "irregular", color: [0.82, 0.88, 1.0], stars: 700, label: 3 },
  { name: "Cetus Dwarf", l: 101.4, b: -72.9, d: 2460, size: 3, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 250, label: 3 },
  { name: "Leo A", l: 196.9, b: 52.4, d: 2600, size: 4, type: "irregular", color: [0.82, 0.88, 1.0], stars: 350, label: 3 },
  { name: "Tucana Dwarf", l: 322.9, b: -47.4, d: 2900, size: 2, type: "dwarf", color: [1.0, 0.9, 0.75], stars: 250, label: 3 },
  { name: "Pegasus Dwarf", l: 94.8, b: -43.6, d: 3000, size: 4, type: "irregular", color: [0.86, 0.9, 1.0], stars: 350, label: 3 },
  { name: "Wolf-Lundmark-Melotte", l: 75.9, b: -73.6, d: 3040, size: 8, type: "irregular", color: [0.82, 0.88, 1.0], stars: 600, label: 3 },
  { name: "Aquarius Dwarf", l: 34.0, b: -31.3, d: 3200, size: 3, type: "irregular", color: [0.86, 0.9, 1.0], stars: 250, label: 3 },
  { name: "Sagittarius Dwarf Irregular", l: 21.1, b: -16.3, d: 3400, size: 3, type: "irregular", color: [0.86, 0.9, 1.0], stars: 250, label: 3 },
  { name: "NGC 3109", l: 262.1, b: 23.1, d: 4300, size: 25, type: "irregular", color: [0.82, 0.88, 1.0], stars: 900, label: 3 },
  { name: "Sextans A", l: 246.2, b: 39.9, d: 4300, size: 8, type: "irregular", color: [0.82, 0.88, 1.0], stars: 500, label: 3 },
  { name: "Sextans B", l: 233.2, b: 43.8, d: 4400, size: 8, type: "irregular", color: [0.82, 0.88, 1.0], stars: 500, label: 3 },
];

/** Galaxies and groups of the Local Volume and beyond. `d` in Mly, `size` in kly. */
export const NEARBY_GALAXIES = [
  { name: "Maffei Group / IC 342", l: 138.2, b: 10.6, d: 10.7, size: 75, type: "spiral", label: 2 },
  { name: "NGC 7320", l: 93.267, b: -21.01, d: 44, size: 28, type: "spiral", label: 3, tilt: [59, 132],
    info: { description: "A small spiral galaxy that, seen from Earth, sits among the four galaxies of Stephan's Quintet and gave the group its fifth member. It has nothing to do with them: it is 44 million light-years away and they are 290 million. Its far lower redshift gave the game away.", facts: ["The 'fifth' galaxy of Stephan's Quintet", "About a quarter the width of the Milky Way"], wiki: "https://en.wikipedia.org/wiki/NGC_7320" } },
  { name: "Sculptor Galaxy (NGC 253)", l: 97.4, b: -88.0, d: 11.4, size: 90, type: "spiral", label: 1, tilt: [78, 52] },
  { name: "M81 Group (Bode's Galaxy)", l: 142.1, b: 40.9, d: 11.8, size: 90, type: "spiral", label: 1, tilt: [59, 157] },
  { name: "Centaurus A", l: 309.5, b: 19.4, d: 12.4, size: 97, type: "elliptical", label: 1,
    info: { description: "Centaurus A is the nearest giant radio galaxy: an elliptical cut by a dark dust lane, the wreck of a spiral it swallowed, with jets blasting a million light-years out from its central black hole.", facts: ["Fifth-brightest galaxy in the sky", "Black hole of 55 million solar masses"], wiki: "https://en.wikipedia.org/wiki/Centaurus_A" } },
  { name: "Southern Pinwheel (M83)", l: 314.6, b: 32.0, d: 15.2, size: 55, type: "spiral", label: 2, tilt: [24, 45] },
  { name: "M94 (Canes Venatici I)", l: 123.4, b: 76.0, d: 16.0, size: 50, type: "spiral", label: 2 },
  { name: "Pinwheel Galaxy (M101)", l: 102.0, b: 59.8, d: 21.0, size: 170, type: "spiral", label: 1, tilt: [18, 39] },
  { name: "Whirlpool Galaxy (M51)", l: 104.9, b: 68.6, d: 28.0, size: 76, type: "spiral", label: 1, tilt: [22, 173] },
  { name: "Sombrero Galaxy (M104)", l: 298.5, b: 51.1, d: 31.1, size: 94, type: "spiral", label: 1, tilt: [84, 90] },
  { name: "Leo Triplet", l: 241.9, b: 64.4, d: 35.0, size: 90, type: "spiral", label: 2 },
  { name: "Cigar Galaxy (M82)", l: 141.41, b: 40.57, d: 11.5, size: 37, type: "irregular", label: 1, tilt: [80, 25],
    info: { description: "The Cigar Galaxy is the nearest starburst galaxy, forming stars ten times faster than the Milky Way after a close encounter with its neighbour M81. Superwinds of hot gas erupt from its core.", facts: ["A starburst galaxy", "Gravitationally disturbed by M81"], wiki: "https://en.wikipedia.org/wiki/Messier_82" } },
  { name: "Messier 106", l: 138.3, b: 68.8, d: 23.7, size: 135, type: "spiral", label: 2, tilt: [65, 150] },
  { name: "Sunflower Galaxy (M63)", l: 97.5, b: 75.2, d: 29.3, size: 98, type: "spiral", label: 2, tilt: [55, 105] },
  { name: "Black Eye Galaxy (M64)", l: 315.7, b: 84.4, d: 17.3, size: 54, type: "spiral", label: 2, tilt: [60, 115] },
  { name: "Needle Galaxy (NGC 4565)", l: 230.8, b: 86.4, d: 43.0, size: 130, type: "spiral", label: 2, tilt: [87, 46] },
  { name: "Antennae Galaxies", l: 287.0, b: 52.3, d: 45.0, size: 50, type: "irregular", label: 2,
    info: { description: "The Antennae are two spiral galaxies in the midst of a collision, their shapes torn into long tidal tails of stars and triggering a firestorm of new star formation. A glimpse of the Milky Way and Andromeda's future.", facts: ["Two colliding galaxies", "Tidal tails span 500,000 light-years"], wiki: "https://en.wikipedia.org/wiki/Antennae_Galaxies" } },
  { name: "Messier 77", l: 172.1, b: -51.9, d: 47.0, size: 95, type: "spiral", label: 3, tilt: [30, 60] },
  { name: "Messier 61", l: 295.0, b: 68.4, d: 52.5, size: 78, type: "spiral", label: 3 },
  { name: "Sculptor Filament (NGC 55)", l: 332.9, b: -75.7, d: 6.5, size: 60, type: "irregular", label: 2, tilt: [80, 110] },
  { name: "NGC 1023 Group", l: 145.0, b: -19.1, d: 34.0, size: 70, type: "spiral", label: 3 },
  { name: "Virgo Cluster (M87)", l: 283.8, b: 74.5, d: 53.8, size: 9000, type: "cluster", members: 380, label: 0,
    info: { description: "The Virgo Cluster is the nearest great cluster of galaxies, some 1,300 of them, and the gravitational heart of our corner of the universe. Its giant elliptical M87 hosts the first black hole ever imaged.", facts: ["About 54 million light-years away", "Mass of a quadrillion Suns", "M87's black hole weighs 6.5 billion Suns"], wiki: "https://en.wikipedia.org/wiki/Virgo_Cluster" } },
  { name: "Messier 87 (Virgo A)", l: 283.78, b: 74.49, d: 53.8, size: 130, type: "elliptical", label: 2,
    info: { description: "Messier 87 is the giant elliptical galaxy at the heart of the Virgo Cluster: several trillion stars in a featureless golden swarm, some 12,000 globular clusters, and at its centre the black hole M87*, whose jet reaches thousands of light-years out of the core.", facts: ["Home of M87*, the first black hole ever imaged", "About 130,000 light-years across", "Its jet is visible in ordinary telescopes"], wiki: "https://en.wikipedia.org/wiki/Messier_87" } },
  { name: "Fornax Cluster", l: 236.7, b: -53.6, d: 62.0, size: 4000, type: "cluster", members: 120, label: 1 },
  { name: "Ursa Major Cluster", l: 145.0, b: 66.0, d: 60.0, size: 5000, type: "cluster", members: 70, label: 2 },
  { name: "Eridanus Cluster", l: 213.0, b: -52.0, d: 75.0, size: 5000, type: "cluster", members: 70, label: 3 },
  { name: "Antlia Cluster", l: 272.9, b: 19.2, d: 133.0, size: 5000, type: "cluster", members: 90, label: 3 },
];

/** Great clusters and superclusters. `d` in Mly, `size` (diameter) in Mly. */
export const LARGE_SCALE = [
  { name: "Centaurus Cluster", l: 302.4, b: 21.6, d: 170, size: 20, members: 200, label: 2 },
  { name: "Hydra Cluster", l: 269.6, b: 26.5, d: 190, size: 20, members: 200, label: 2 },
  { name: "Great Attractor (Norma Cluster)", l: 325.3, b: -7.2, d: 220, size: 30, members: 320, label: 1,
    info: { description: "The Great Attractor is the gravitational focus of the Laniakea Supercluster: the valley toward which the Milky Way and about 100,000 other galaxies are flowing. It lies behind the plane of our own galaxy, which hid it from view until X-ray and radio surveys found the Norma Cluster at its heart.", facts: ["About 220 million light-years away", "The Milky Way falls toward it at ~600 km/s"], wiki: "https://en.wikipedia.org/wiki/Great_Attractor" } },
  { name: "Pavo-Indus Supercluster", l: 332.0, b: -24.0, d: 230, size: 60, members: 220, label: 3 },
  { name: "Perseus-Pisces Supercluster", l: 150.6, b: -13.3, d: 240, size: 110, members: 420, label: 1 },
  { name: "Leo Cluster", l: 235.1, b: 73.0, d: 300, size: 25, members: 180, label: 3 },
  { name: "Coma Cluster", l: 58.1, b: 88.0, d: 321, size: 25, members: 420, label: 1,
    info: { description: "The Coma Cluster packs more than a thousand galaxies into a ball 20 million light-years across. In 1933 Fritz Zwicky found its galaxies moving too fast for their visible mass to hold: the first evidence of dark matter.", facts: ["Over 1,000 identified galaxies", "Where dark matter was first inferred"], wiki: "https://en.wikipedia.org/wiki/Coma_Cluster" } },
  { name: "Hercules Supercluster", l: 31.6, b: 44.5, d: 500, size: 110, members: 380, label: 2 },
  { name: "Boötes Void", l: 79.0, b: 60.0, d: 700, size: 330, members: 0, label: 2, void: true,
    info: { description: "The Boötes Void is one of the largest known empty regions of the universe: a bubble 330 million light-years across containing only a few dozen galaxies where thousands would be expected.", facts: ["If the Milky Way sat at its centre, we would not have known other galaxies existed until the 1960s"], wiki: "https://en.wikipedia.org/wiki/Bo%C3%B6tes_Void" } },
  { name: "Shapley Supercluster", l: 312.0, b: 30.7, d: 650, size: 190, members: 700, label: 1,
    info: { description: "The Shapley Supercluster is the largest concentration of galaxies in the nearby universe, containing thousands of galaxies in dozens of clusters. Its pull helps set the motion of our whole Local Group.", facts: ["About 650 million light-years away", "Mass of ten quadrillion Suns"], wiki: "https://en.wikipedia.org/wiki/Shapley_Supercluster" } },
  { name: "Horologium-Reticulum Supercluster", l: 265.0, b: -51.0, d: 900, size: 230, members: 520, label: 3 },
  { name: "Corona Borealis Supercluster", l: 42.9, b: 56.6, d: 1000, size: 160, members: 380, label: 3 },
  { name: "Sloan Great Wall", l: 276.0, b: 61.0, d: 1200, size: 500, members: 1100, label: 2, wall: true,
    info: { description: "The Sloan Great Wall is a filament of galaxies 1.4 billion light-years long, one of the largest structures ever mapped.", facts: ["Discovered in 2003 in Sloan Digital Sky Survey data", "About one-sixtieth the diameter of the observable universe"], wiki: "https://en.wikipedia.org/wiki/Sloan_Great_Wall" } },
];

/** Things to fly to that are places rather than objects. `d`: viewing distance in light-years. */
export const PLACES = [
  { id: "place:solar-system", name: "Solar System", anchor: "sun", d: 1.2e-3, blurb: "The Sun and everything bound to it: eight planets, their moons, and belts of leftover rock and ice.",
    info: { description: "The Solar System formed 4.6 billion years ago from a collapsing cloud of gas and dust. The Sun holds 99.86% of its mass; the planets orbit in nearly the same plane, a relic of the disc they formed from.", facts: ["Neptune orbits 30 times farther out than Earth", "The Sun's influence reaches about two light-years", "Voyager 1 is the only craft well past the heliopause"], wiki: "https://en.wikipedia.org/wiki/Solar_System" } },
  { id: "place:heliosphere", name: "Heliosphere", anchor: "sun", d: 9.5e-3, blurb: "The bubble the Sun's wind blows in the gas between the stars.",
    info: { description: "The Sun's wind of charged particles blows outward past all the planets until the thin gas between the stars stops it. At the termination shock, about 90 times the Earth–Sun distance out, the wind abruptly slows; at the heliopause, about 120 times, it ends and interstellar space begins. Both Voyagers have crossed both surfaces, which is how their distances are known. The rest of the shape is a model: nobody knows how long the tail is.", facts: ["Voyager 1 crossed the heliopause in August 2012, Voyager 2 in November 2018", "The nose points into the oncoming interstellar gas, toward the constellation Ophiuchus", "The Sun's gravity reaches thousands of times farther: the Oort cloud lies far outside"], wiki: "https://en.wikipedia.org/wiki/Heliosphere" } },
  { id: "place:oort", name: "Oort Cloud", anchor: "sun", d: 3.2, blurb: "A vast shell of icy bodies, the source of long-period comets.",
    info: { description: "The Oort Cloud is a thinly populated sphere of trillions of icy bodies reaching perhaps 100,000 AU from the Sun, nearly halfway to the next star. It has never been observed directly: its existence is inferred from the orbits of long-period comets.", facts: ["Outer edge is ~1.6 light-years out", "Voyager 1 will need ~300 years to reach its inner edge", "Shown here as a statistical model"], wiki: "https://en.wikipedia.org/wiki/Oort_cloud" } },
  { id: "place:neighbourhood", name: "Stellar Neighbourhood", anchor: "sun", d: 70, blurb: "The nearest stars, at their true positions.",
    info: { description: "Within 20 light-years of the Sun there are about 130 known stars, most of them red dwarfs too faint to see without a telescope. Every star shown is real, placed from measured parallax.", facts: ["Nearest star: Proxima Centauri, 4.24 light-years", "Sirius, the brightest star in our sky, is 8.6 light-years away", "Most of the nearest stars are invisible to the naked eye"], wiki: "https://en.wikipedia.org/wiki/List_of_nearest_stars" } },
  { id: "place:radio-bubble", name: "Radio Bubble", anchor: "sun", d: 430, blurb: "How far our radio signals have travelled since the first were sent.",
    info: { description: "Radio waves have been leaving Earth since the first transmissions of the 1890s, travelling at the speed of light. The sphere they have had time to fill is now about 130 light-years in radius and holds some twenty thousand stars. It marks how far news of us could have gone, not how far we could be heard: after a few light-years ordinary broadcasts would be too faint for our own best receivers to pick out. The shell follows the date on the clock.", facts: ["Grows by one light-year every year", "Early long-wave radio mostly bounced off the upper atmosphere; television and radar from the late 1930s escape freely", "The Milky Way is 100,000 light-years across: the bubble is a speck in it"] } },
  { id: "place:milky-way", name: "Milky Way", anchor: "gc", d: 2.1e5, blurb: "Our galaxy: a barred spiral of several hundred billion stars.",
    info: { description: "The Milky Way is a barred spiral galaxy about 100,000 light-years across containing 100-400 billion stars. The Sun sits in the Orion Spur, 26,700 light-years from the centre, and takes about 230 million years to complete one orbit.", facts: ["A 4-million-solar-mass black hole sits at the centre", "The Sun has orbited it about 20 times", "The face-on view is an artist's reconstruction: we have never seen it from outside"], wiki: "https://en.wikipedia.org/wiki/Milky_Way" } },
  { id: "place:local-group", name: "Local Group", anchor: "lg", d: 9e6, blurb: "The Milky Way, Andromeda and some eighty smaller galaxies, bound by gravity.",
    info: { description: "The Local Group is our galaxy's family: two large spirals, the Milky Way and Andromeda, each with a retinue of dwarf galaxies, plus the smaller spiral Triangulum. It spans about 10 million light-years.", facts: ["More than 80 known members, mostly dwarfs", "The Milky Way and Andromeda will merge in ~4.5 billion years"], wiki: "https://en.wikipedia.org/wiki/Local_Group" } },
  { id: "place:virgo", name: "Virgo Supercluster", anchor: "gc", d: 2.6e8, blurb: "Our local supercluster, centred on the Virgo Cluster.",
    info: { description: "The Virgo Supercluster is a flattened swarm of about 100 galaxy groups and clusters, 110 million light-years across, with the Virgo Cluster at its centre and our Local Group near its edge.", facts: ["Contains at least 100 galaxy groups", "Now understood to be one lobe of Laniakea"], wiki: "https://en.wikipedia.org/wiki/Virgo_Supercluster" } },
  { id: "place:laniakea", name: "Laniakea", anchor: "gc", d: 1.4e9, blurb: "The 500-million-light-year basin of galaxies we belong to.",
    info: { description: "Laniakea, Hawaiian for 'immeasurable heaven', is the supercluster that contains the Milky Way. It was defined in 2014 by mapping how galaxies flow: everything within it is falling toward the Great Attractor.", facts: ["About 100,000 galaxies", "520 million light-years across", "Not gravitationally bound: cosmic expansion will pull it apart"], wiki: "https://en.wikipedia.org/wiki/Laniakea_Supercluster" } },
  { id: "place:universe", name: "Observable Universe", anchor: "sun", d: 1.5e11, blurb: "Everything whose light has had time to reach us.",
    info: { description: "The observable universe is a sphere 93 billion light-years across centred on us, containing perhaps two trillion galaxies. Its edge is not a wall but a horizon: the cosmic microwave background, light released 380,000 years after the Big Bang. The universe goes on beyond it.", facts: ["Age: 13.8 billion years", "Radius: 46.5 billion light-years, thanks to cosmic expansion", "The galaxy distribution shown is a statistical model of the cosmic web"], wiki: "https://en.wikipedia.org/wiki/Observable_universe" } },
];

/** Rungs of the zoom ruler: height above the target's surface (or distance from it), km. */
export const SCALE_LADDER = [
  { km: 1.6, label: "Surface" },
  { km: 2.2e4, label: "Planet" },
  { km: 2e6, label: "Moons" },
  { km: 6e8, label: "Inner planets" },
  { km: 1.2e10, label: "Outer planets" },
  { km: 2.5e13, label: "Oort cloud" },
  { km: 6e14, label: "Nearest stars" },
  { km: 2e18, label: "Milky Way" },
  { km: 8e19, label: "Local Group" },
  { km: 1.2e22, label: "Superclusters" },
  { km: 1.4e24, label: "Observable universe" },
];
