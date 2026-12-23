// The Grand Tour: a guided flight from Earth's surface out to the edge of the observable
// universe, by way of three black holes, and then (if that layer is on) past the edge into
// what theory says lies beyond. Each stop is a fly-to plus a short caption; it advances on its
// own, and the arrow keys or the card's buttons step through it.

import { LY } from "../core/units.js";

const STOPS = [
  { id: "earth", title: "Earth", text: "Home, as it is at this moment: the day-night line, the city lights and the Moon are where the clock says they are. Zoom in and satellite imagery streams in down to city blocks." },
  { id: "moon", title: "The Moon", text: "384,400 km away, close enough that its pull raises the tides. The same face always looks toward Earth. Imagery here goes down to about 20 metres per pixel." },
  { id: "sun", title: "The Sun", text: "99.86% of the mass of the Solar System. Light leaving this surface takes eight minutes to reach Earth and more than four hours to reach Neptune." },
  { id: "mercury", title: "Mercury", text: "The innermost planet, barely larger than our Moon: an airless world of craters, roasted by day and frozen by night." },
  { id: "venus", title: "Venus", text: "Earth's twin in size, wrapped in sulphuric-acid cloud that hides a surface hot enough to melt lead." },
  { id: "mars", title: "Mars", text: "A cold desert with the tallest volcano and the deepest canyon known. Zoom in: the whole planet is mapped here at 5 metres per pixel." },
  { id: "jupiter", title: "Jupiter", text: "More massive than all the other planets combined. The Great Red Spot is a storm wider than Earth that has raged for centuries." },
  { id: "io", title: "Io", text: "The most volcanic body known. Jupiter's tides flex it so hard that its surface is constantly repaved with sulphur." },
  { id: "saturn", title: "Saturn", text: "Rings of water ice 280,000 km across and only tens of metres thick. Watch for the planet's shadow falling across them." },
  { id: "titan", title: "Titan", text: "The only moon with a thick atmosphere: an orange smog over rivers and seas of liquid methane." },
  { id: "uranus", title: "Uranus", text: "An ice giant knocked on its side, rolling around the Sun with its rings and moons tipped almost vertical." },
  { id: "neptune", title: "Neptune", text: "The outermost planet, found by mathematics before it was seen. Its winds are the fastest in the Solar System." },
  { id: "pluto", title: "Pluto", text: "A dwarf planet with a heart of nitrogen ice, locked in a mutual embrace with its giant moon Charon. Its far side has never been seen clearly." },
  { id: "place:solar-system", title: "The Solar System", text: "Every planet's orbit in one view, drawn to scale. Sunlight takes 4 hours to cross from the Sun to Neptune." },
  { id: "place:oort", title: "The Oort Cloud", text: "A halo of trillions of icy bodies stretching halfway to the next star: the source of long-period comets. From here the planets are lost in the Sun's glare." },
  { id: "place:neighbourhood", title: "The stellar neighbourhood", text: "Every point is a real star at its measured distance. The Sun is now just one of them, and the constellations have come apart." },
  { id: "pulsar:Crab Pulsar", title: "The Crab Pulsar", text: "The crushed core left by a star that exploded in 1054 AD: a city-sized neutron star heavier than the Sun, spinning 30 times a second. Twin beams from its magnetic poles sweep past us like a lighthouse — the flash you time is the star turning. The sweep is drawn schematically; the position, distance and spin are real." },
  { id: "place:milky-way", title: "The Milky Way", text: "Several hundred billion stars in a barred spiral 100,000 light-years across. The Sun sits in a minor arm, two-thirds of the way out, and orbits the centre once every 230 million years." },
  { id: "bh:sgr-a", title: "Sagittarius A*", text: "The black hole at the centre of our galaxy: four million Suns in a space smaller than Mercury's orbit. Nothing here is painted on. Light is traced through its warped space, so stars behind it smear into arcs and the glowing gas circles a perfectly dark shadow." },
  { id: "place:local-group", title: "The Local Group", text: "Our galaxy's family: the Milky Way, Andromeda and some eighty smaller galaxies, bound together by gravity across ten million light-years." },
  { id: "bh:m87", title: "M87*", text: "Fifty-four million light-years away, in the giant galaxy at the heart of the Virgo Cluster: the first black hole ever photographed. Six and a half billion Suns, a shadow wider than our Solar System, and a jet of plasma thousands of light-years long." },
  { id: "place:laniakea", title: "Laniakea", text: "Our supercluster: a hundred thousand galaxies flowing toward the Great Attractor. Each dot is now a whole galaxy." },
  { id: "bh:3c273", title: "A quasar: 3C 273", text: "A black hole feeding hard. Gas spirals in through a disc heated white-hot, bright enough to see from Earth across 2.4 billion light-years. Its far side appears arched over the top: light from behind the hole, bent round it. The left side is brighter because that gas is rushing toward you at nearly half the speed of light." },
  { id: "place:universe", title: "The observable universe", text: "Everything whose light has had time to reach us: a sphere 93 billion light-years across, strung with filaments of galaxies around vast voids. Its edge is the glow of the Big Bang itself." },
  // From here on, theory: these three stops exist only when the multiverse layer is switched on.
  { id: "place:beyond", title: "Beyond the horizon", text: "That sphere was only as far as we can see. Space goes on, with more galaxies whose light will never reach us. From here outward nothing has been observed: this is a map drawn from theory. On it, the farther from us the younger, out to a shell where the Big Bang is still under way." },
  { id: "place:bubble", title: "Our bubble universe", text: "If inflation is eternal, our whole universe is one bubble that formed in a sea of inflating space. Its wall races outward at nearly the speed of light, and from the inside it is infinite. It is drawn about as small as measurements of the curvature of space allow." },
  { id: "place:multiverse", title: "The multiverse", text: "Other bubbles, forming for ever while the space between them swells faster than they can fill it. Each would be a universe with laws of its own, and almost all would be sterile. A hypothesis, not an observation: nothing here has been seen, and perhaps nothing ever can be." },
];

export class Tour {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.index = 0;
    this.timer = 0;
    this.dwell = 11;
    this.hold = 0;
    this.stops = STOPS.filter((s) => app.target(s.id));
    this.card = document.getElementById("tour-card");
    document.getElementById("tour-prev").addEventListener("click", () => this.prev());
    document.getElementById("tour-next").addEventListener("click", () => this.next());
    document.getElementById("tour-stop").addEventListener("click", () => this.stop());
  }

  start() {
    this.active = true;
    this.index = -1;
    document.body.classList.add("touring");
    document.getElementById("tour-btn").classList.add("on");
    this.next();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.app.nav.autoRotate = 0;
    document.body.classList.remove("touring");
    document.getElementById("tour-btn").classList.remove("on");
  }

  next() { this.go((this.index + 1) % this.stops.length); }
  prev() { this.go((this.index - 1 + this.stops.length) % this.stops.length); }

  go(i) {
    this.index = i;
    this.timer = 0;
    const s = this.stops[i], app = this.app;
    const t = app.target(s.id);
    if (!t) return this.next();
    app.focus(t, { fromTour: true, dist: s.dist ? s.dist * LY : undefined });
    document.getElementById("tour-title").textContent = s.title;
    document.getElementById("tour-text").textContent = s.text;
    document.getElementById("tour-count").textContent = `${i + 1} / ${this.stops.length}`;
    this.card.classList.remove("flash");
    void this.card.offsetWidth; // restart the fade-in
    this.card.classList.add("flash");
  }

  /** Dragging or zooming pauses the auto-advance for a moment so you can look around. */
  userInput(kind) {
    if (this.active && kind !== "down") this.hold = 6;
  }

  update(dt) {
    if (!this.active) return;
    const nav = this.app.nav;
    this.hold = Math.max(0, this.hold - dt);
    nav.autoRotate = nav.inFlight || this.hold > 0 ? 0 : 0.035;
    if (!nav.inFlight && this.hold === 0) this.timer += dt;
    document.getElementById("tour-bar").style.width = `${Math.min(100, (this.timer / this.dwell) * 100)}%`;
    if (this.timer >= this.dwell) this.next();
  }
}
