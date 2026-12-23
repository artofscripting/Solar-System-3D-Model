# Solar System Explorer

A real-scale, real-time 3D browser of the Solar System and everything beyond it. Start 60 metres above a city street, scroll out past the Moon, the planets, 110,000 real stars and the Milky Way, and stop at the edge of the observable universe. Or keep scrolling: past the edge the map continues into theory, through the unseen rest of our universe and out into the multiverse. It runs in a browser tab: nothing to install, no build step.

**[Open the live demo →](https://artofscripting.github.io/Solar-System-3D-Model/solar_system.html)**

[![The explorer showing Earth, with the object browser, info panel, scale ruler and time controls](Screenshot.png)](https://artofscripting.github.io/Solar-System-3D-Model/solar_system.html)

| Lower Manhattan from 6 km up | Saturn in 2017, rings wide open | Mars |
|:---:|:---:|:---:|
| [![Aerial imagery of lower Manhattan](screenshots/manhattan.jpg)](screenshots/manhattan.jpg) | [![Saturn with its shadow falling across the rings](screenshots/saturn.jpg)](screenshots/saturn.jpg) | [![Mars from orbit](screenshots/mars.jpg)](screenshots/mars.jpg) |
| **A quasar's disc, bent by its black hole** | **The Milky Way from outside** | **The observable universe** |
| [![Ray-traced accretion disc of the quasar 3C 273](screenshots/quasar.jpg)](screenshots/quasar.jpg) | [![The Milky Way seen from above its disc](screenshots/milky-way.jpg)](screenshots/milky-way.jpg) | [![The cosmic web inside the sphere of the microwave background](screenshots/universe.jpg)](screenshots/universe.jpg) |
| **Beyond the horizon (theory)** | **Our universe as a bubble (theory)** | **The multiverse (theory)** |
| [![The observable universe inside a haze of unseen galaxies and a shell of glowing plasma](screenshots/beyond-horizon.jpg)](screenshots/beyond-horizon.jpg) | [![Our bubble universe: its wall, the Big Bang shell and the observable universe at the centre, among other bubbles](screenshots/bubble-universe.jpg)](screenshots/bubble-universe.jpg) | [![A foam of bubble universes of many sizes and colours](screenshots/multiverse.jpg)](screenshots/multiverse.jpg) |

<sub>All screenshots come straight from the app. Manhattan imagery: Esri World Imagery (Esri, Maxar, Earthstar Geographics, USDA FSA, USGS, NAIP).</sub>

## What you can explore

**The Solar System, to scale and on time**

- The Sun, 8 planets, 6 dwarf planets, 22 moons, 10 asteroids and 7 comets, each where it actually is for the date on the clock.
- Any date from the year 1000 to 3000, at ten speeds from real time to ten years per second, forwards or backwards. An Events menu jumps to eclipses, comet passes and a planetary conjunction.
- Lighting follows the geometry: atmospheres that scatter sunlight, city lights on Earth's night side, drifting clouds and their shadows, sun glint on the oceans, Saturn's shadow on its rings and the rings' shadow on Saturn, comet tails that grow near the Sun, and the Moon's shadow crossing Earth during a solar eclipse.

**Surfaces you can zoom into**

- 18 worlds stream sharper imagery as you approach, the way a web map does. Earth goes down to about 0.3 m per pixel over many cities, Mars to about 5 m, the Moon to about 20 m. Mercury, Phobos, the four Galilean moons, seven moons of Saturn, Ceres and Vesta use NASA's global mission mosaics.
- 34 preset places on Earth to fly straight to, from downtown Houston to Mount Everest.

**Earth orbit and deep space**

- **Today's Earth** (a layer you switch on): the globe streams NASA's real daily satellite mosaic (GIBS, VIIRS/NOAA-20) for the date on the clock — the actual clouds, weather and sea ice as seen from space — then fades to the cloudless high-resolution base as you zoom to street level. Scrub the date back to watch a storm from last week; the archive runs from 2018 to a day or two ago.
- Up to 3,000 satellites at their live positions: the ISS, Hubble, Tiangong, the brightest objects in the sky, and the Starlink and OneWeb shells. Click one to ride along.
- Eight spacecraft on their real trajectories: Voyager 1 and 2, Pioneer 10 and 11, New Horizons, the James Webb Space Telescope, Parker Solar Probe and Juno.

**Beyond the Solar System**

- 109,606 catalogued stars at their measured distances, so the constellations look right from Earth and come apart as you leave. 461 are searchable by name.
- 23 nebulae and star clusters, 31 other galaxies of the Local Group, 26 nearby galaxies and clusters, and 13 larger structures from the Coma Cluster to the Sloan Great Wall. Beyond them, the cosmic web and the microwave background at the edge.
- 9 pulsars — spinning neutron stars — at their real positions, from the Crab Pulsar and the first one ever found to the double pulsar and the heaviest known. Each ticks at its true rotation period; fly in close and twin lighthouse beams sweep from the magnetic poles.

**Black holes**

- Eight real ones: Sagittarius A*, Cygnus X-1, Gaia BH1, Andromeda's M31*, Centaurus A, M87*, the quasar 3C 273 and TON 618. They are ray-traced in real time. Every pixel's light path is followed through the curved space around the hole, so the warped sky, the shadow, the photon ring and the brighter approaching side of the disc are computed, not painted.
- 22 stars orbit Sagittarius A* on their measured orbits. The close pass of the star S2 in 2018 is in the Events menu.

**Past the horizon (theory, not data)**

- Nothing beyond the observable universe has been seen, or can be. This layer is a map of what mainstream but untested physics says is there, and it says so on screen. Switch it off under Layers and the explorer ends at the horizon.
- **Beyond the horizon:** the galaxies whose light has not reached us and never will, laid out as an expanding bubble universe would look from outside: younger the farther out, ending in a shell of plasma where the Big Bang is still under way.
- **Our bubble universe:** in eternal inflation our whole universe is one bubble in inflating space. Its wall is drawn about as near as the measured flatness of space allows, 323 billion light-years away.
- **The multiverse:** other bubbles, with sizes following the law the theory predicts, some colliding, some nested inside others. Six are named and can be flown to, among them a universe that collapsed, one whose hidden dimensions unrolled, and a sibling with our laws of physics.

**Finding your way**

- Search, a collapsible object browser, a scale ruler that runs from "Surface" to "Multiverse", a 27-stop Grand Tour, and an info panel with live distances for whatever you are looking at.

## What is real and what is not

| | |
|---|---|
| **Measured** | Sizes, distances, orbits and rotation of Solar System bodies. Positions, brightness and colour of stars. Positions of satellites and spacecraft. Positions, distances and sizes of nebulae, galaxies and clusters. Positions, distances and rotation periods of pulsars. Black-hole masses and the orbits of the stars around Sagittarius A*. |
| **Computed from physics** | Day and night, eclipses, ring shadows, atmospheric scattering. Light bending, Doppler and gravitational shifts around black holes. |
| **Statistical models** | The asteroid belt, Trojans, Kuiper belt and Oort cloud. The 3D structure of the Milky Way (built from R. Hurt's NASA/JPL-Caltech map). The internal shapes of other galaxies. The cosmic web. Star fields and host galaxies around distant black holes. |
| **Artist's impression** | The surfaces of Eris, Haumea and Makemake, which nobody has seen. Generated surfaces for small moons, asteroids and comet nuclei that have no global map. Accretion-disc colours: thermal, but shifted into the visible range (real discs peak in ultraviolet or X-rays). The orientation and sweep of pulsar beams, which are unmeasured for most pulsars and drawn illustratively (the position, distance and spin rate are real). |
| **Theory, never observed** | Everything past the observable universe: the galaxies beyond our horizon, our universe as a bubble, the other bubbles. Drawn by the theory's own rules where it has them: an open Friedmann universe inside each bubble (Coleman & De Luccia), which fixes the order and proportions of the shells; bubble sizes falling as the fourth power of the radius (Guth & Weinberg); galaxy colours from the measured history of star formation. Guesses where it has none: how crowded the bubbles are, what share meet each fate, and every colour. |
| **Not modelled** | Black-hole spin. Gravitational pulls between planets (orbits are Keplerian ellipses with slow drifts). Terrain height and buildings (surfaces are smooth). Light-travel time. |

How accurate is "where it actually is"? Planets use JPL's approximate elements, which are best between 1800 and 2050; outside that range the date is marked "approx." The Moon is good to a couple of arcminutes: at the peak of the total solar eclipses of August 2026 and April 2024, the centre of its shadow lands roughly 100 to 250 km from where it really was. Satellite positions are only meaningful within a few days of the present, so that layer hides itself when the clock is elsewhere.

## Controls

| Input | Action |
|---|---|
| Drag | Orbit around the target |
| Scroll, pinch, `+` `-` | Zoom |
| Right-drag or `Shift`+drag | Look around: tilt toward the horizon, or away from a black hole |
| Click | Fly to a body, a label or a satellite |
| Double-click or `C` | Re-centre the view |
| `/` | Search |
| `0`–`9` | Sun, Mercury … Neptune, Pluto |
| `R` | Solar System overview |
| `Space` | Pause or resume time |
| `,` `.` | Slower, faster |
| `B` | Run time backwards |
| `N` | Back to now, in real time |
| `T`, then `←` `→` | Grand Tour, previous and next stop |
| `O` `L` `K` | Toggle orbits, labels, constellations |
| `H` | Hide the interface |
| `F` | Full screen |
| `?` | Controls and credits |
| `Esc` | Close panels, end the tour |

The layers button switches 21 layers on and off and offers four quality presets, from Low for older laptops and phones to Ultra for a fast desktop GPU. Your choices are remembered in the browser.

## Run it locally

```bash
git clone https://github.com/artofscripting/Solar-System-3D-Model.git
cd Solar-System-3D-Model
python -m http.server 8000
```

Then open <http://localhost:8000/solar_system.html>. Any static file server works. Opening the HTML file straight from disk does not, because browsers block module scripts on `file://` pages; the page says so if you try.

It needs:

- **A browser with WebGL 2:** any current Chrome, Edge, Firefox or Safari. It is developed and tested in desktop Chrome on Windows; other browsers and touch devices have had less testing.
- **An internet connection:** three.js r170 loads from the jsDelivr CDN, surface imagery streams from NASA (Solar System Treks and, for "Today's Earth," GIBS) and Esri, and satellite orbits come from CelesTrak. Everything else (textures, star catalogue, spacecraft trajectories) is in this repository.

## Links and scripting

The address updates as you fly, so a view can be shared by copying the URL:

```
solar_system.html#mars
solar_system.html#place:milky-way
solar_system.html#bh:m87
solar_system.html#poi:Orion%20Nebula%20(M42)
solar_system.html#earth:Houston%2C%20Texas
solar_system.html#place:multiverse
```

A link carries the target only, not the date or the camera angle. Individual stars, satellites and spacecraft load a moment after startup, so links to those open on Earth instead.

Add `?debug` for a frame-rate, draw-call and tile readout. The running app is also available in the browser console as `app`:

```js
app.focus("titan");                                 // fly to anything by id
app.flyToPlace("earth", 29.7589, -95.3677, 9);      // latitude, longitude, altitude in km
app.clock.setDate(new Date("2061-07-28"));          // any date from 1000 to 3000
```

## Rebuilding the bundled data

Everything in `textures/` and `data/` is generated by one script and committed, so you only need this to refresh or upgrade assets.

```bash
pip install pillow
python tools/build_assets.py                        # build whatever is missing
python tools/build_assets.py --force                # rebuild everything
python tools/build_assets.py --only moon mars stars # just these
```

It downloads the source maps and catalogues into `tools/.cache/` (git-ignored, about 200 MB), queries JPL Horizons for the spacecraft trajectories, and writes the finished files. The Milky Way panorama needs Node.js for one step (`cd tools && npm install three@0.170.0`) and is skipped with a message if that is missing.

## How it is built

Plain ES modules and [three.js](https://threejs.org/). No framework, no bundler.

```
solar_system.html       page shell, help text, credits
index.html              redirect to solar_system.html
css/app.css             interface styles
src/main.js             renderer, scenes, post-processing, frame loop
src/core/               astronomy maths, clock, camera, units, blackbody colour, cosmology
src/data/               catalogues: bodies, places on Earth, deep sky, pulsars, black holes,
                        and the places and bubble kinds past the horizon
src/scene/              everything drawn: planets, tile globes, belts, stars, deep sky,
                        pulsars, satellites, spacecraft, black holes, bubble universes,
                        and all the shaders
src/ui/                 object browser, search, info panel, labels, tour
data/                   star catalogue, constellations, spacecraft trajectories (generated)
textures/               planet maps and sky panoramas (generated)
tools/build_assets.py   regenerates data/ and textures/ from their sources
```

A few of the ideas that make one continuous zoom possible:

- **One world, double precision.** The simulation runs in kilometres in a single Sun-centred frame, in 64-bit floats. Each frame is drawn relative to the camera, so the GPU only ever sees small numbers near the viewer. Two scenes share the camera's orientation: the Solar System in kilometres with a logarithmic depth buffer, and the cosmos in light-years with no depth at all.
- **Streaming globes.** A quadtree of map tiles draped over a sphere and refined where the camera is close, for both geographic and Web Mercator tile pyramids.
- **Orbits on the GPU.** Tens of thousands of belt objects each carry their own orbital elements and are moved along their orbits in the vertex shader.
- **A camera for every scale.** Zoom is exponential in altitude. "Up" shifts from the planet's pole to the ecliptic pole to the galactic pole as you leave. Flights between targets follow van Wijk and Nuij's smooth zoom-and-pan path.
- **Black holes.** A full-screen pass integrates light paths through the Schwarzschild metric for every pixel. The integrator matches the exact shadow size to 0.03° and exact deflection angles to 0.6 milliradians.
- **Satellites.** A self-contained SGP4 propagator runs in the browser on current two-line elements.
- **Bubble universes.** Each bubble is one quad; the shader intersects the view ray with the bubble's nested shells analytically, so it works from outside, from inside and at any size. The foam is the same at every scale, so one stored pattern of a few thousand bubbles is drawn eighteen times, doubled in size and turned each time, and covers four orders of magnitude of zoom. Where our own bubble's shells fall is worked out from the Friedmann equations in `src/core/cosmology.js`.

## Known limits

- Orbits are analytic, not numerically integrated. They are good for seeing where things are and when, not for mission planning.
- If CelesTrak is unreachable or rate-limits the request, the satellite layer is simply absent. Elements are cached in the browser for six hours.
- Each spacecraft appears only within the span of its published trajectory. Juno's ends in August 2025.
- Surfaces have no terrain height and no 3D buildings.
- Black holes are non-rotating.
- Past the observable universe the map is theory, and distances on it are coordinates of that map, not measurements. It is drawn for one assumed value of the curvature of space (0.002); if space is flatter, everything out there is farther away, possibly by many orders of magnitude. No light passes between bubbles, so nobody could have this view.

## Credits

- **Planet textures:** [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0)
- **Global mosaics and streaming tiles:** [NASA Solar System Treks](https://trek.nasa.gov/), USGS Astrogeology, NASA/JHUAPL/SwRI, NASA/JPL-Caltech/LPI
- **Earth base map:** Sentinel-2 cloudless by [EOX](https://s2maps.eu) (CC BY 4.0, modified Copernicus Sentinel data 2016)
- **Earth high-resolution streaming:** Esri World Imagery (Esri, Maxar, Earthstar Geographics, USDA FSA, USGS, NAIP). Streamed under Esri's terms of use, not redistributed here.
- **"Today's Earth" daily imagery:** [NASA GIBS / Worldview](https://worldview.earthdata.nasa.gov/) — VIIRS (NOAA-20) Corrected Reflectance (True Color). Streamed live, not redistributed here.
- **Sky panorama:** NASA Scientific Visualization Studio, Deep Star Maps 2020
- **Milky Way map:** NASA/JPL-Caltech/ESO/R. Hurt
- **Stars:** [HYG database](https://github.com/astronexus/HYG-Database) v4.1 (CC BY-SA 4.0)
- **Constellation figures:** [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3-Clause)
- **Orbits and spacecraft trajectories:** NASA/JPL Solar System Dynamics and Horizons
- **Live satellite elements:** [CelesTrak](https://celestrak.org/) (Dr. T.S. Kelso)
- **Pulsars:** positions, distances and periods from the [ATNF Pulsar Catalogue](https://www.atnf.csiro.au/research/pulsar/psrcat/) (Manchester et al. 2005) and published measurements
- **Black holes:** stellar orbits from Gillessen et al. 2017 and the GRAVITY Collaboration; masses and orientations from the Event Horizon Telescope, GRAVITY and Gaia (El-Badry et al. 2023)
- **Beyond the horizon:** cosmological parameters from Planck 2018 (results VI and X), with the curvature also measured by DESI (2025); star-formation history from Madau & Dickinson 2014. Bubble universes after Coleman & De Luccia 1980, Guth & Weinberg 1983 and Aryal & Vilenkin 1987; the landscape after Bousso & Polchinski 2000 and Susskind 2003; tests of the idea from Feeney et al. 2011 and Kleban & Schillo 2012; the levels of multiverse from Tegmark 2003
- **3D engine:** [three.js](https://threejs.org/) (MIT)

## License

The code is licensed under the [Apache License 2.0](LICENSE). The bundled textures and data keep the licences of their sources listed above; in particular, the star catalogue files in `data/` derive from HYG and remain under CC BY-SA 4.0.
