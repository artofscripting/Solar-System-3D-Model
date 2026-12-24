// Application shell: renderer, the two scale layers, post-processing, and the frame loop.
//
// Two scenes are drawn back to front with the same camera orientation:
//   cosmos  light-years, no depth buffer  : sky panorama, stars, galaxies, cosmic web, and
//                                           (as theory, not data) what lies past the horizon
//   local   kilometres, logarithmic depth : the solar system, and any other star system
//                                           the camera has flown to
// Both are camera-relative (camera at the origin), so precision never depends on where you are.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

import { Clock } from "./core/clock.js";
import { Navigator } from "./core/navigator.js";
import { dirFromGalactic } from "./core/astro.js";
import { LY, logstep, smoothstep } from "./core/units.js";
import { PLACES, SCALE_LADDER } from "./data/cosmos.js";
import { MULTIVERSE_MAX_LY, THEORY_LADDER, THEORY_PLACES } from "./data/multiverse.js";
import { EARTH_PLACES } from "./data/places.js";
import { Assets } from "./scene/assets.js";
import { Belts } from "./scene/belts.js";
import { BlackHoles } from "./scene/blackholes.js";
import { Satellites } from "./scene/satellites.js";
import { Spacecraft } from "./scene/spacecraft.js";
import { DeepSky, GC_LY } from "./scene/deepsky.js";
import { Multiverse } from "./scene/multiverse.js";
import { Oddities } from "./scene/oddities.js";
import { SkyPhotos } from "./scene/photos.js";
import { POIObjects } from "./scene/pois.js";
import { Pulsars } from "./scene/pulsars.js";
import { Reach } from "./scene/reach.js";
import { Stars } from "./scene/stars.js";
import { StarSystems } from "./scene/starsystems.js";
import { SolarSystem } from "./scene/system.js";
import { Labels } from "./ui/labels.js";
import { UI } from "./ui/ui.js";
import { Tour } from "./ui/tour.js";

const FOV = 50;

const QUALITY = {
  low: { maxPixelRatio: 1, msaa: 0, atmoSteps: 8, beltScale: 0.4, cosmosScale: 0.4, cometParticles: 500, magLimit: 7.0, tileDetail: 0.7 },
  medium: { maxPixelRatio: 1.25, msaa: 2, atmoSteps: 12, beltScale: 0.7, cosmosScale: 0.7, cometParticles: 900, magLimit: 7.6, tileDetail: 0.85 },
  high: { maxPixelRatio: 1.75, msaa: 4, atmoSteps: 16, beltScale: 1, cosmosScale: 1, cometParticles: 1400, magLimit: 8.0, tileDetail: 1 },
  ultra: { maxPixelRatio: 2.5, msaa: 4, atmoSteps: 24, beltScale: 1.5, cosmosScale: 1.6, cometParticles: 2200, magLimit: 9.0, tileDetail: 1.25 },
};

const TOGGLES = {
  showOrbits: true, showLabels: true, showMarkers: true, showAsteroids: true, showComets: true, showKuiper: true, showOort: true,
  milkyWay: true, constellations: false, starNames: true, atmosphere: true, clouds: true, glare: true, bloom: true, streaming: true,
  satellites: true, spacecraft: true, deepSky: true, pulsars: true, blackHoles: true, liveEarth: false, multiverse: true,
  heliosphere: true, radioBubble: true, oddities: true,
};

const SETTINGS_VERSION = 2;

function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("solar-system-settings") ?? "{}"); } catch { /* private mode etc. */ }
  // Hi-res streaming is the whole point of zooming to a surface; an old saved session that has
  // it switched off leaves planets a blurry mush up close with no obvious cause. On a version
  // bump, drop just that flag so it returns to its default (on) without wiping other choices.
  if (saved.v !== SETTINGS_VERSION) { delete saved.streaming; saved.v = SETTINGS_VERSION; }
  const coarse = matchMedia("(pointer: coarse)").matches;
  // iPadOS 13+ reports itself as a Mac; the touch-points test catches it.
  const appleMobile = /iP(hone|ad|od)/.test(navigator.platform)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
  const mobile = coarse || appleMobile || lowMem;
  const auto = mobile ? "medium" : "high";
  const quality = QUALITY[saved.quality] ? saved.quality : auto;
  const s = { ...TOGGLES, ...saved, quality, ...QUALITY[quality], mobile };
  if (mobile) {
    // Phones and tablets (iPad Safari above all) kill the tab when the WebGL memory ceiling is
    // hit — the "a problem repeatedly occurred" crash loop. Trim the heaviest allocations:
    //  - render at CSS pixels (render-target memory grows with the pixel count),
    //  - skip the fragile half-float + MSAA render targets (see forceLDR, read in the ctor),
    //  - a quarter-size black-hole environment cube (1024³ half-float ≈ 67 MB → 512³ byte ≈ 8 MB).
    s.maxPixelRatio = Math.min(s.maxPixelRatio, 1);
    s.forceLDR = true;
    s.envSize = 512;
  }
  return s;
}

export class App {
  constructor(canvas, labelRoot) {
    this.canvas = canvas;
    this.settings = loadSettings();
    const s = this.settings;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, powerPreference: "high-performance", alpha: false });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.info.autoReset = false;

    // On memory pressure a mobile browser may discard the WebGL context instead of killing the
    // tab. Without preventDefault the context can never come back; with it, the browser restores
    // one and the cleanest recovery is a fresh load. Harmless on desktop (never fires there).
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this._contextLost = true;
      const box = document.querySelector("#notice .box");
      if (box) {
        box.innerHTML = "<h1>The 3D view ran low on memory</h1><p>This can happen on phones and tablets. Reload to continue, or open <b>Layers</b> and set quality to <b>Low</b>.</p><p><button class='pill-btn primary' onclick='location.reload()'>Reload</button></p>";
        document.getElementById("notice").classList.add("show");
      }
    }, false);
    canvas.addEventListener("webglcontextrestored", () => location.reload(), false);

    this.cosmos = new THREE.Scene();
    this.overlay = new THREE.Scene();   // annotations in the cosmos frame, drawn after gravitational lensing
    this.local = new THREE.Scene();
    this.camLocal = new THREE.PerspectiveCamera(FOV, 1, 1e-3, 1e16);
    // nothing in the cosmos scene uses depth, so its near plane only decides what gets clipped:
    // keep it close enough for a star seen from a few radii away (1e-10 ly is about 950 km)
    this.camCosmos = new THREE.PerspectiveCamera(FOV, 1, 1e-10, 1e13);
    this.camLocal.matrixAutoUpdate = this.camCosmos.matrixAutoUpdate = false;

    // uniforms every point-sprite material shares
    this.shared = { uPixelRatio: { value: 1 }, uPointScale: { value: 800 } };

    this.assets = new Assets(this.renderer, "textures/", s.mobile ? 2048 : Infinity);
    this.clock = new Clock();
    this.system = new SolarSystem({ scene: this.local, assets: this.assets, settings: s, shared: this.shared });
    this.belts = new Belts({ scene: this.local, settings: s, shared: this.shared, sun: this.system.sun });
    this.satellites = new Satellites({ scene: this.local, earth: this.system.byId.earth, shared: this.shared, settings: s });
    this.spacecraft = new Spacecraft({ scene: this.local, shared: this.shared, settings: s, sun: this.system.sun });
    // the edge of the Sun's wind, and the front of our radio signals
    this.reach = new Reach({ local: this.local, cosmos: this.cosmos, settings: s });
    this.stars = new Stars({ scene: this.cosmos, shared: this.shared, settings: s });
    this.stars._buildSky(this.assets);
    // other stars with their companions and planets, each a system like ours at its own place
    this.starSystems = new StarSystems({ scene: this.local, cosmos: this.cosmos, assets: this.assets, settings: s, shared: this.shared, stars: this.stars });
    this.deepsky = new DeepSky({ scene: this.cosmos, shared: this.shared, settings: s, assets: this.assets });
    // photographs of the nebulae, which take over from their distant glows on the way there
    this.photos = new SkyPhotos({ scene: this.cosmos, assets: this.assets, settings: s });
    this.pois = new POIObjects({ scene: this.cosmos, shared: this.shared, settings: s, photos: this.photos });
    this.pulsars = new Pulsars({ scene: this.cosmos, shared: this.shared, settings: s });
    // remnants, jets, streams, bubbles and strange galaxies
    this.oddities = new Oddities({ scene: this.cosmos, shared: this.shared, settings: s, photos: this.photos });
    // a pulsar whose planets are shown: its schematic beams make way for them up close
    for (const sys of this.starSystems.systems) {
      const pulsar = sys.def.pulsar && this.pulsars.objects.find((o) => o.id === sys.def.pulsar);
      if (pulsar) pulsar.system = sys;
    }
    const gl = this.renderer;
    this.hdr = !s.forceLDR && gl.capabilities.isWebGL2 && (gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float"));
    this.blackholes = new BlackHoles({ scene: this.cosmos, overlay: this.overlay, shared: this.shared, settings: s, clock: this.clock, hdr: this.hdr });
    // Past the observable universe there is only theory. With that layer off the app ends at
    // the horizon, as the data do: no places, tour stops or zoom range beyond it.
    this.multiverse = s.multiverse ? new Multiverse({ scene: this.cosmos, shared: this.shared, settings: s }) : null;
    this.places = this.multiverse ? [...PLACES, ...THEORY_PLACES] : PLACES;
    this.ladder = this.multiverse ? [...SCALE_LADDER, ...THEORY_LADDER] : SCALE_LADDER;

    this.view ={ camPos: null, camQuat: null, camQuatInv: new THREE.Quaternion(), camera: this.camLocal, width: 1, height: 1, pixelRatio: 1, pixelScale: 800 };
    this.camLy = new Float64Array(3);
    this.gcKm = Float64Array.from(GC_LY, (c) => c * LY);

    this.nav = new Navigator(canvas, {
      galacticCenterKm: this.gcKm,
      onClick: (x, y) => this._click(x, y),
      onUserInput: (kind) => { this.lastInput = performance.now(); this.tour?.userInput(kind); },
      onArrive: (t) => this.ui?.onArrive(t),
    });
    if (this.multiverse) this.nav.maxDistance = MULTIVERSE_MAX_LY * LY;
    this.view.camPos = this.nav.camPos;
    this.view.camQuat = this.nav.camQuat;
    this.view.nav = this.nav;
    this.lastInput = 0;

    this.labels = new Labels(labelRoot);
    this._buildTargets();
    this._buildBodyLabels();
    this._buildComposer();

    this.ui = new UI(this);
    this.tour = new Tour(this);
    this._resize();
    addEventListener("resize", () => this._resize());
    this.frames = 0;
    this.fps = 60;
  }

  // --------------------------------------------------------------------------- targets
  /** Everything you can fly to gets a uniform interface for the navigator. */
  _buildTargets() {
    this.targets = new Map();
    const nav = this.nav;
    const addBody = (b, sys) => {
      const o = sys.origin;
      this.targets.set(b.id, {
        id: b.id, name: b.name, kind: "body", ref: b,
        // radius of the surface under the camera, so altitude is true height above the ground
        get navRadius() { return b.surfaceRadius(nav.dir); },
        get minAlt() { return b.minAltitude; },
        defaultDist: b.radius * (b.def.viewRadii ?? (b.type === "star" ? 4.6 : 3.3)),
        posKm: sys.home ? (out) => (out.set(b.pos), out) : (out) => { out[0] = o[0] + b.pos[0]; out[1] = o[1] + b.pos[1]; out[2] = o[2] + b.pos[2]; return out; },
        getPole: (out) => b.getPole(out),
        get spinRate() { return b.spinRate; },
        sunDir: (out) => (b.type === "star" ? null : out.copy(b.sunDir)),
        // in another star system: which one, where the body is within it (exact, unlike its
        // world position light-years from here), and which way is up there
        ...(sys.home ? {} : { system: sys, local: (out) => (out.set(b.pos), out), frameUp: sys.frameUp }),
      });
    };
    for (const b of this.system.bodies) addBody(b, this.system);
    for (const sys of this.starSystems.systems) {
      for (const b of sys.shown) addBody(b, sys);
      // the system as a whole: its centre of mass, from far enough to take in every orbit
      this.targets.set("system:" + sys.id, {
        id: "system:" + sys.id, name: sys.name, kind: "system", ref: sys, system: sys, navRadius: 0,
        minAlt: sys.viewDist * 0.02, defaultDist: sys.viewDist,
        posKm: (out) => (out.set(sys.origin), out), local: (out) => out.fill(0), frameUp: sys.frameUp,
      });
    }
    const sun = this.system.sun;
    const lg = Float64Array.from(dirFromGalactic(121.17, -21.57), (c) => c * 1.45e6 * LY);
    const anchors = { sun: (out) => (out.set(sun.pos), out), gc: (out) => (out.set(this.gcKm), out), lg: (out) => (out.set(lg), out) };
    for (const p of this.places) {
      this.targets.set(p.id, { id: p.id, name: p.name, kind: "place", ref: p, navRadius: 0, minAlt: p.d * LY * 1e-4, defaultDist: p.d * LY, posKm: anchors[p.anchor] });
    }
    // Spots on Earth: focusing one flies to its latitude/longitude (handled in focus()).
    for (const p of EARTH_PLACES) {
      this.targets.set("earth:" + p.name, { id: "earth:" + p.name, name: p.name, kind: "earthplace", ref: p });
    }
    for (const o of this.deepsky.objects) this._addCosmicTarget(o);
    for (const o of this.pois.objects) this._addCosmicTarget(o);
    for (const o of this.pulsars.objects) this._addCosmicTarget(o);
    for (const o of this.oddities.objects) this._addCosmicTarget(o);
    for (const o of this.multiverse?.objects ?? []) this._addCosmicTarget(o);
    for (const t of this.blackholes.targets) this.targets.set(t.id, t);
  }

  _addCosmicTarget(o) {
    const km = Float64Array.from(o.ly, (c) => c * LY);
    const isStar = o.type === "starobj";
    const view = this.view, photo = o.photo;
    this.targets.set(o.id, {
      id: o.id, name: o.name, kind: isStar ? "star" : "cosmic", ref: o, navRadius: 0,
      minAlt: isStar ? 2e-4 * LY : (o.minLy ?? o.radiusLy * 0.03) * LY,
      get defaultDist() {
        if (isStar) return 0.03 * LY;
        if (!photo) return (o.viewLy ?? o.radiusLy * 3.0) * LY;
        // a photograph is met from where the whole of it fits in the part of the view that
        // the side panels and the bars along the top and bottom leave free
        const freeW = view.width < 900 ? view.width * 0.45 : Math.max(view.width * 0.25, view.width / 2 - 340);
        const freeH = Math.max(view.height * 0.28, view.height / 2 - 130);
        // (closer than a tight fit by as much of the picture's border as is faded away; and at
        // the size it has on the date shown, if it is one that grows)
        const shown = Math.min(1, 0.62 + 0.46 * photo.img.edge[1]) * Math.max(photo.scale, 0.2);
        return shown * Math.max(photo.halfW / freeW, photo.halfH / freeH) * view.pixelScale * LY;
      },
      posKm: (out) => (out.set(km), out),
      // the picture's own top is "up" while the camera is near it
      ...(o.frameUp ? { frameUp: o.frameUp, frameRange: o.frameRange } : {}),
    });
  }

  target(id) { return this.targets.get(id); }

  /** Fly to something and make it the selection. */
  focus(idOrTarget, opts = {}) {
    const t = typeof idOrTarget === "string" ? this.targets.get(idOrTarget) : idOrTarget;
    if (!t) return;
    if (!opts.fromTour) this.tour?.stop();
    this.selected = t;
    // A place on Earth: aim the camera at that latitude/longitude and descend to it.
    if (t.kind === "earthplace") {
      const p = t.ref;
      this.flyToPlace("earth", p.lat, p.lon, p.alt, { fromTour: opts.fromTour, instant: opts.instant, silent: true });
      this.system.highlight = this.system.byId.earth;
      this.selected = t; // flyToPlace selected Earth; the place is what the user picked
      this.ui?.showInfo(t);
      if (!opts.silent) try { history.replaceState(null, "", "#" + encodeURIComponent(t.id)); } catch { /* file:// */ }
      return;
    }
    this.system.highlight = t.kind === "body" && t.ref.sys === this.system ? t.ref : null;
    for (const sys of this.starSystems.systems) sys.highlight = t.kind === "body" && t.ref.sys === sys ? t.ref : null;
    // A black hole is best met from just above its disc. Arriving from elsewhere, come in on
    // that view; once you are there, "go there" keeps the angle you chose.
    if (t.kind === "blackhole" && !opts.dir && !(t.ref.dRs < 400)) opts = { ...opts, dir: t.ref.viewDir };
    // Likewise a pair of colliding bubbles is best met side-on.
    else if (t.kind === "cosmic" && t.ref.viewDir && !opts.dir && this.nav.target !== t) opts = { ...opts, dir: t.ref.viewDir };
    // And a star system from above its orbits, at a slant.
    else if (t.kind === "system" && !opts.dir && this.nav.target !== t) opts = { ...opts, dir: t.ref.viewDir };
    // A body is only built when it first comes into view, and until then it reports a cautious
    // minimum altitude (hundreds of km for Earth). When a specific distance is asked for, such
    // as a place on its surface, build it now so the camera is held to the real limit instead.
    if (t.kind === "body" && opts.dist !== undefined && !t.ref.built) t.ref.build();
    // a nebula's photograph: fetch it now, so it is there on arrival
    if (t.ref.photo) this.photos.want(t.ref);
    if (opts.instant) this.nav.setTarget(t, opts.dist, opts.dir);
    else this.nav.flyTo(t, opts);
    this.ui?.showInfo(t);
    if (!opts.silent) try { history.replaceState(null, "", "#" + encodeURIComponent(t.id)); } catch { /* file:// */ }
  }

  /**
   * Fly to a place on a body's surface: latitude/longitude in degrees, altitude in km above it.
   * The viewing direction is that spot's outward normal at the current instant (so you arrive
   * looking straight down, and the camera's auto-tilt leans toward the horizon as you descend).
   */
  flyToPlace(bodyId, latDeg, lonDeg, altKm, opts = {}) {
    const b = this.system.byId[bodyId];
    if (!b) return;
    const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180, cl = Math.cos(la);
    // body-frame surface normal, matching tileglobe.pointAt(lon, lat)
    const dir = new THREE.Vector3(cl * Math.cos(lo), Math.sin(la), -cl * Math.sin(lo)).applyQuaternion(b.quat).normalize();
    this.focus(this.target(bodyId), { dist: b.radius + altKm, dir, ...opts });
  }

  /** Register the notable satellites as flyable, followable targets once TLEs are in. */
  _onSatellitesLoaded() {
    const _p = new THREE.Vector3();
    for (const rec of this.satellites.notable) {
      const id = "sat:" + rec.satnum;
      rec.targetId = id;
      this.targets.set(id, {
        id, name: rec.display, kind: "satellite", ref: rec, navRadius: 0, minAlt: 0.02, defaultDist: 0.7,
        posKm: (out) => { const p = this.satellites.worldPosition(rec, this.clock.jd, _p); out[0] = p.x; out[1] = p.y; out[2] = p.z; return out; },
      });
      rec.label = this.labels.add({ text: rec.display, kind: "satellite", priority: 3.5, onClick: () => this.focus(id) });
    }
    this.ui?.onSatellitesReady(this.satellites);
  }

  /** Register deep-space probes as flyable targets once their ephemeris is in. */
  _onSpacecraftLoaded() {
    const _p = new THREE.Vector3();
    for (const rec of this.spacecraft.craft) {
      this.targets.set(rec.id, {
        id: rec.id, name: rec.name, kind: "craft", ref: rec, navRadius: 0, minAlt: 0.5, defaultDist: 40,
        posKm: (out) => { const p = this.spacecraft.worldPosition(rec, this.clock.jd, _p); out[0] = p.x; out[1] = p.y; out[2] = p.z; return out; },
      });
      rec.label = this.labels.add({ text: rec.name, kind: "craft", priority: 4.5, onClick: () => this.focus(rec.id) });
    }
    this.ui?.onSpacecraftReady(this.spacecraft);
  }

  _click(x, y) {
    if (this.system.localFade >= 0.05) {
      // satellites sit on top of the planet, so test them first when they're visible
      const sat = this.satellites.visible ? this.satellites.pick(x, y) : null;
      if (sat && sat.targetId) return this.focus(sat.targetId);
      if (sat && !sat.targetId) { this._registerSatTarget(sat); return this.focus(sat.targetId); }
      const craft = this.spacecraft.visible ? this.spacecraft.pick(x, y) : null;
      if (craft) return this.focus(craft.id);
      const b = this.system.pick(x, y);
      if (b) return this.focus(b.id);
    }
    for (const sys of this.starSystems.active) {
      const b = sys.localFade >= 0.05 ? sys.pick(x, y) : null;
      if (b) return this.focus(b.id);
    }
    // things in the sky, pickable from anywhere
    const hole = this.blackholes.pick(x, y);
    if (hole) return this.focus(hole);
    const pulsar = this.pulsars.visible ? this.pulsars.pick(x, y) : null;
    if (pulsar) return this.focus(pulsar.id);
    const poi = this.pois.visible ? this.pois.pick(x, y) : null;
    if (poi) return this.focus(poi.id);
    const odd = this.oddities.pick(x, y);
    if (odd) return this.focus(odd.id);
    const bubble = this.multiverse?.pick(x, y);
    if (bubble) this.focus(bubble);
  }

  /** Make an arbitrary (non-notable) satellite flyable the first time it's clicked. */
  _registerSatTarget(rec) {
    const id = "sat:" + rec.satnum;
    rec.targetId = id;
    if (this.targets.has(id)) return;
    const _p = new THREE.Vector3();
    this.targets.set(id, {
      id, name: rec.display, kind: "satellite", ref: rec, navRadius: 0, minAlt: 0.02, defaultDist: 0.7,
      posKm: (out) => { const p = this.satellites.worldPosition(rec, this.clock.jd, _p); out[0] = p.x; out[1] = p.y; out[2] = p.z; return out; },
    });
  }

  // --------------------------------------------------------------------------- labels
  _buildBodyLabels() {
    const prio = { star: 0, planet: 1, dwarf: 2, moon: 3, comet: 4, asteroid: 5 };
    for (const b of this.system.bodies) {
      b.label = this.labels.add({ text: b.name, kind: b.type === "star" ? "sun" : b.type, priority: prio[b.type] ?? 5, onClick: () => this.focus(b.id) });
    }
    for (const sys of this.starSystems.systems) {
      for (const b of sys.shown) b.label = this.labels.add({ text: b.name, kind: b.type === "star" ? "sun" : b.type, priority: (prio[b.type] ?? 5) + 0.5, onClick: () => this.focus(b.id) });
      for (const b of sys.rulers) b.label = this.labels.add({ text: b.name, kind: "caption", priority: 4.8 });
      // one name for the whole system, for when it is a point among the stars
      sys.label = this.labels.add({ text: sys.name, kind: "system", priority: 8, onClick: () => this.focus("system:" + sys.id) });
    }
    this.cosmicLabels = this.deepsky.objects.map((o) => ({
      o, item: this.labels.add({ text: o.name, kind: o.type === "galaxy" ? "galaxy" : "cluster", priority: 6 + o.tier, onClick: () => this.focus(o.id) }),
    }));
    this.poiLabels = this.pois.objects.map((o) => ({
      o, item: this.labels.add({ text: o.name, kind: o.kind === "open" || o.kind === "globular" ? "cluster" : "nebula", priority: 7 + o.tier, onClick: () => this.focus(o.id) }),
    }));
    this.oddityLabels = this.oddities.objects.map((o) => ({
      o, item: this.labels.add({ text: o.name, kind: o.section === "far" ? "galaxy" : "nebula", priority: 6.2, onClick: () => this.focus(o.id) }),
    }));
    this.pulsarLabels = this.pulsars.objects.map((o) => ({
      o, item: this.labels.add({ text: o.name, kind: "pulsar", priority: 6.5 + o.tier, onClick: () => this.focus(o.id) }),
    }));
    for (const h of this.blackholes.holes) {
      h.label = this.labels.add({ text: h.name, kind: "blackhole", priority: 5.5, onClick: () => this.focus(h.id) });
      for (const a of h.attendants) if (a.labelled) a.label = this.labels.add({ text: a.name, kind: "star", priority: a.listed ? 6 : 7.5, onClick: () => this.focus(a.id) });
    }
    for (const o of this.multiverse?.objects ?? []) o.item = this.labels.add({ text: o.label, kind: "bubble", priority: 5.5, onClick: () => this.focus(o.id) });
    for (const c of this.multiverse?.captions ?? []) c.item = this.labels.add({ text: c.text, kind: "caption", priority: c.radius ? 5 : 4.5 });
    for (const c of this.reach.captions) c.item = this.labels.add({ text: c.text, kind: "caption", priority: 4.6 });
    this.starLabels = [];
    this.conLabels = [];
  }

  _onStarsLoaded() {
    // Stars that are shown in full as systems replace their catalogue entries. Their catalogue
    // names (and old links to them) now lead to the star itself.
    const taken = this.starSystems.claim(this.stars);
    for (const s of this.stars.named) {
      const body = taken.get(s);
      if (body) { this.targets.set(s.id, this.targets.get(body.id)); continue; }
      this._addCosmicTarget({ ...s, radiusLy: 0 });
      this.starLabels.push({ s, item: this.labels.add({ text: s.name, kind: "star", priority: 9, onClick: () => this.focus(s.id) }), mag: 99 });
    }
    for (const c of this.stars.constellations ?? []) {
      this.conLabels.push({ c, item: this.labels.add({ text: c.name, kind: "constellation", priority: 12, centered: true }) });
    }
    this.activeStars = [];
    this.ui.onCatalogReady();
  }

  /** Is a point on screen covered by the disc of a body? (For names of things in the sky behind it.) */
  _behindBody(x, y) {
    for (const sys of this._allSystems ??= [this.system, ...this.starSystems.systems]) {
      if (!sys.active) continue;
      for (const b of sys.bodies) {
        if (b.pxR < 6 || !b.screen.inFront) continue;
        const dx = x - b.screen.x, dy = y - b.screen.y;
        if (dx * dx + dy * dy < b.pxR * b.pxR) return true;
      }
    }
    return false;
  }

  _project(x, y, z, out) {
    _v.set(x, y, z).applyQuaternion(this.view.camQuatInv);
    out.inFront = _v.z < 0;
    if (out.inFront) {
      out.x = this.view.width / 2 + (_v.x / -_v.z) * this.view.pixelScale;
      out.y = this.view.height / 2 - (_v.y / -_v.z) * this.view.pixelScale;
    }
    return out;
  }

  _updateLabels() {
    const s = this.settings, v = this.view, sys = this.system, cam = this.camLy;
    const dSun = Math.hypot(cam[0], cam[1], cam[2]);
    this.labels.enabled = s.showLabels;
    const sel = this.selected?.ref;

    for (const b of sys.bodies) {
      const it = b.label;
      it.x = b.screen.x; it.y = b.screen.y; it.offset = b.pxR;
      it.alpha = b.screen.inFront ? b.labelAlpha : 0;
      if (b === sel) it.alpha = b.screen.inFront && b.pxR < 260 ? Math.max(it.alpha, sys.localFade) : it.alpha;
    }
    // other star systems: their own stars and planets while you are there, one name from afar
    const starFade = (s.starNames ? 1 : 0) * logstep(0.08, 1.2, dSun) * (1 - logstep(400, 4000, this.nav.dist / LY));
    for (const far of this.starSystems.systems) {
      for (const b of far.shown) {
        const it = b.label;
        it.x = b.screen.x; it.y = b.screen.y; it.offset = b.pxR;
        it.alpha = b.screen.inFront ? b.labelAlpha : 0;
        if (b === sel && b.screen.inFront && b.pxR < 260) it.alpha = Math.max(it.alpha, far.localFade);
      }
      for (const b of far.rulers) {
        const it = b.label;
        it.x = b.screen.x; it.y = b.screen.y; it.offset = 2;
        it.alpha = b.screen.inFront ? b.labelAlpha * 0.9 : 0;
      }
      const it = far.label;
      let a = far.appMag < 4.2 ? starFade * (1 - smoothstep(2.6, 4.2, far.appMag) * 0.6) : 0;
      if (this.selected?.system === far) a = Math.max(a, 0.9);
      a *= 1 - far.near;
      if (a < 0.02) { it.alpha = 0; continue; }
      const p = this._project(far.ly[0] - cam[0], far.ly[1] - cam[1], far.ly[2] - cam[2], _p);
      it.x = p.x; it.y = p.y; it.offset = 4;
      it.priority = 8 + Math.max(0, far.appMag) * 0.2;
      it.alpha = p.inFront && !this._behindBody(p.x, p.y) ? a : 0;
    }
    // far from home the Sun's label is where "we" are
    const sun = sys.sun;
    this.labels.setText(sun.label, dSun > 200 ? "Sun · you are here" : "Sun");
    sun.label.alpha = sun.screen.inFront ? (1 - smoothstep(110, 260, sun.pxR)) * (1 - logstep(2e5, 2e6, dSun)) : 0;

    // named stars: the brightest as seen from wherever the camera is
    if (this.starLabels.length) {
      const fade = starFade;
      if (this.frames % 20 === 0 || !this.activeStars.length) {
        for (const e of this.starLabels) e.mag = this.stars.apparentMag(e.s, cam);
        const sorted = [...this.starLabels].sort((a, b) => a.mag - b.mag);
        const keep = new Set(sorted.slice(0, 34).filter((e) => e.mag < 4.2));
        for (const e of this.starLabels) if (e.s === sel) keep.add(e);
        for (const e of this.activeStars) if (!keep.has(e)) e.item.alpha = 0;
        this.activeStars = [...keep];
      }
      for (const e of this.activeStars) {
        const p = this._project(e.s.ly[0] - cam[0], e.s.ly[1] - cam[1], e.s.ly[2] - cam[2], _p);
        e.item.x = p.x; e.item.y = p.y; e.item.offset = 4;
        e.item.priority = 8 + Math.max(0, e.mag) * 0.2;
        e.item.alpha = p.inFront && !this._behindBody(p.x, p.y) ? (e.s === sel ? Math.max(fade, 0.9) : fade * (1 - smoothstep(2.6, 4.2, e.mag) * 0.6)) : 0;
      }
    }
    // notable satellites (labels follow their live positions)
    if (this.satellites.visible && s.showLabels) {
      for (const rec of this.satellites.notable) {
        const it = rec.label;
        if (!it) continue;
        const sc = rec.onScreen;
        it.x = sc.x; it.y = sc.y; it.offset = 4;
        it.alpha = sc.inFront ? (rec === sel ? 1 : 0.9) * this.system.localFade : 0;
      }
    } else if (this.satellites.notable) {
      for (const rec of this.satellites.notable) if (rec.label) rec.label.alpha = 0;
    }

    // deep-space probes
    if (this.spacecraft.visible && s.showLabels) {
      for (const rec of this.spacecraft.craft) {
        if (!rec.label) continue;
        const sc = rec.onScreen;
        rec.label.x = sc.x; rec.label.y = sc.y; rec.label.offset = 5;
        rec.label.alpha = rec.active && sc.inFront ? (rec === sel ? 1 : 0.85) * this.system.localFade : 0;
      }
    } else if (this.spacecraft.craft) {
      for (const rec of this.spacecraft.craft) if (rec.label) rec.label.alpha = 0;
    }

    for (const e of this.conLabels) {
      const a = (this.stars.constellationAlpha ?? 0) * 0.8;
      if (a < 0.02) { e.item.alpha = 0; continue; }
      const p = this._project(e.c.dir[0], e.c.dir[1], e.c.dir[2], _p);
      e.item.x = p.x; e.item.y = p.y; e.item.alpha = p.inFront ? a : 0;
    }

    // galaxies and clusters: shown while they are a sensible size on screen
    const layerAlpha = { local: logstep(2500, 2.5e4, dSun), nearby: logstep(1.2e5, 2e6, dSun), large: logstep(3e6, 5e7, dSun) };
    const minPx = [0.5, 1.4, 3.2, 6];
    for (const { o, item } of this.cosmicLabels) {
      const rx = o.ly[0] - cam[0], ry = o.ly[1] - cam[1], rz = o.ly[2] - cam[2];
      const d = Math.hypot(rx, ry, rz);
      const px = (o.radiusLy / Math.max(d, 1e-9)) * v.pixelScale;
      const layer = o.id === "galaxy:Milky Way" ? logstep(4e4, 1.6e5, dSun) : o.id.startsWith("structure:") ? layerAlpha.large : o.stats.distance > 5e6 ? layerAlpha.nearby : layerAlpha.local;
      let a = layer * smoothstep(minPx[o.tier], minPx[o.tier] * 2, px) * (1 - smoothstep(v.height * 0.35, v.height * 0.7, px));
      if (o === sel) a = Math.max(a, layer);
      if (a < 0.02) { item.alpha = 0; continue; }
      const p = this._project(rx, ry, rz, _p);
      item.x = p.x; item.y = p.y; item.offset = Math.min(px, 40); item.alpha = p.inFront ? a : 0;
    }

    // nebulae and clusters (shown at stellar-neighbourhood to galaxy scale)
    const poiLayer = this.pois.layerAlpha ?? 0;
    for (const { o, item } of this.poiLabels) {
      const s2 = o.onScreen;
      let a = poiLayer * (s2 ? smoothstep(2, 6, s2.px) * (1 - smoothstep(v.height * 0.4, v.height * 0.9, s2.px)) : 0);
      if (o === sel) a = Math.max(a, poiLayer);
      else if (o.photo?.scale <= 0) a = 0;       // the wreck of an explosion that has not happened yet
      item.alpha = s2?.inFront && !(s2.px < 60 && this._behindBody(s2.x, s2.y)) ? a : 0;
      if (item.alpha > 0.02) { item.x = s2.x; item.y = s2.y; item.offset = Math.min(s2.px, 36); }
    }

    // pulsars (shown over the same stellar-neighbourhood-to-galaxy range as the nebulae)
    const pulsarLayer = this.pulsars.layerAlpha ?? 0;
    for (const { o, item } of this.pulsarLabels) {
      const s2 = o.onScreen;
      let a = pulsarLayer * (s2?.inFront ? 1 : 0);
      if (o === sel) a = Math.max(a, pulsarLayer);
      else a *= o.tier === 0 ? 0.95 : 0.7;
      if (o.system) a *= 1 - o.system.near;      // its planets' system is on screen under its own names
      item.alpha = s2?.inFront && !this._behindBody(s2.x, s2.y) ? a : 0;
      if (item.alpha > 0.02) { item.x = s2.x; item.y = s2.y; item.offset = Math.min(s2.px, 24); }
    }

    // remnants, streams and strange galaxies: named while they are a sensible size on screen,
    // or marked by a small dot when they are too far to show at all
    for (const { o, item } of this.oddityLabels) {
      const s2 = o.onScreen;
      let a = o.labelAlpha;
      if (o === sel && s2.inFront && s2.px < v.height) a = Math.max(a, 0.9);
      item.alpha = a > 0.02 && !(s2.px < 60 && this._behindBody(s2.x, s2.y)) ? a : 0;
      if (item.alpha > 0.02) { item.x = s2.x; item.y = s2.y; item.offset = Math.min(s2.px, 40); }
    }

    // black holes and the stars that orbit them (out of the way when a planet fills the view:
    // nothing says whether a point in the sky is behind it)
    const clear = 1 - smoothstep(50, 160, this.maxBodyPx ?? 0);
    for (const h of this.blackholes.holes) {
      const it = h.label;
      it.alpha = h === sel && h.onScreen.inFront && h.shadowPx < 14 ? Math.max(h.labelAlpha, 0.9) : h.labelAlpha * clear;
      if (it.alpha > 0.02) { it.x = h.onScreen.x; it.y = h.onScreen.y; it.offset = Math.min(h.shadowPx * 1.2, 60); }
      for (const a of h.attendants) {
        if (!a.label) continue;
        a.label.alpha = a === sel && a.onScreen.inFront && a.px < 140 ? Math.max(a.labelAlpha, 0.9) : a.labelAlpha;
        if (a.label.alpha > 0.02) { a.label.x = a.onScreen.x; a.label.y = a.onScreen.y; a.label.offset = Math.min(a.px, 60) + 3; }
      }
    }

    // the heliosphere's two surfaces and the radio bubble
    for (const c of this.reach.captions) {
      this.labels.setText(c.item, c.text);
      c.item.x = c.x; c.item.y = c.y; c.item.offset = 2; c.item.alpha = c.alpha;
    }

    // past the horizon: captions on the shells of our bubble, and the named bubbles
    if (this.multiverse) {
      for (const c of this.multiverse.captions) { c.item.x = c.x; c.item.y = c.y; c.item.offset = c.offset ?? 0; c.item.alpha = c.alpha; }
      for (const o of this.multiverse.objects) {
        const it = o.item, sc = o.onScreen;
        it.alpha = o === sel && sc.inFront ? Math.max(o.labelAlpha, 0.9 * this.multiverse.alpha) : o.labelAlpha;
        if (it.alpha > 0.02) { it.x = sc.x; it.y = sc.y; it.offset = Math.min(sc.px, 70); }
      }
    }
    this.labels.flush(v.width, v.height);
  }

  // --------------------------------------------------------------------------- rendering
  _buildComposer() {
    const r = this.renderer, s = this.settings;
    const float = this.hdr;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: float ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: float ? s.msaa : 0 });
    this.composer = new EffectComposer(r, rt);
    this.passCosmos = new RenderPass(this.cosmos, this.camCosmos);
    this.passLocal = new RenderPass(this.local, this.camLocal);
    this.passLocal.clear = false;
    this.passLocal.clearDepth = true;
    // only light well above "paper white" blooms: the Sun, glints on water, the brightest stars
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.72, 1.0);
    // Safety net: the blur spreads whatever it is given across hundreds of pixels, so a single
    // NaN or runaway value in the frame would black out a screen-sized box. Drop invalid
    // pixels and cap the rest before they reach it.
    const hp = this.bloom.materialHighPassFilter;
    const guarded = hp.fragmentShader.replace(
      /vec4\s+texel\s*=\s*texture2D\(\s*tDiffuse\s*,\s*vUv\s*\)\s*;/,
      "vec4 texel = texture2D( tDiffuse, vUv );\n\tif ( any( isnan( texel.rgb ) ) || any( isinf( texel.rgb ) ) ) texel = vec4( 0.0 );\n\ttexel.rgb = clamp( texel.rgb, vec3( 0.0 ), vec3( 48.0 ) );",
    );
    if (guarded !== hp.fragmentShader) { hp.fragmentShader = guarded; hp.needsUpdate = true; }
    else console.warn("[bloom] could not install the NaN guard (three.js shader changed)");
    this.composer.addPass(this.passCosmos);
    // gravitational lensing: bends the sky just drawn, before the solar system goes on top
    this.composer.addPass(this.blackholes.pass);
    this.passOverlay = new RenderPass(this.overlay, this.camCosmos);
    this.passOverlay.clear = false;
    this.passOverlay.enabled = false;
    this.composer.addPass(this.passOverlay);
    this.composer.addPass(this.passLocal);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  _resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    const pr = Math.min(devicePixelRatio || 1, this.settings.maxPixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    for (const c of [this.camLocal, this.camCosmos]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    const v = this.view;
    v.width = w; v.height = h; v.pixelRatio = pr;
    v.pixelScale = h / 2 / Math.tan((FOV * Math.PI) / 360);
    this.shared.uPixelRatio.value = pr;
    this.shared.uPointScale.value = v.pixelScale;
    this.nav.pixelScale = v.pixelScale;
  }

  async start() {
    // Where to begin: a shared link, else Earth, seen from the daylight side.
    this.system.update(this.clock.jd);
    this.starSystems.update(this.clock.jd);
    let id = "earth";
    try { const h = decodeURIComponent(location.hash.slice(1)); if (this.targets.has(h)) id = h; } catch { /* malformed hash */ }
    const t = this.targets.get(id);
    let dir = new THREE.Vector3(0.6, 0.35, 0.7);
    if (t.kind === "body" && t.ref.type !== "star") {
      dir = t.ref.sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6).add(new THREE.Vector3(0, 0.22, 0));
    } else if (t.ref.viewDir) dir = t.ref.viewDir;   // black holes, and bubbles caught colliding
    this.focus(t, { instant: true, dir, silent: true });

    this.stars.load().then(() => this._onStarsLoaded()).catch((e) => console.warn("[stars] catalogue unavailable", e));
    this.satellites.load().then(() => this._onSatellitesLoaded()).catch((e) => console.warn("[satellites] unavailable", e));
    this.spacecraft.load().then(() => this._onSpacecraftLoaded()).catch((e) => console.warn("[spacecraft] unavailable", e));
    this._last = performance.now();
    requestAnimationFrame((now) => this._frame(now));
    // once the first frames are out, get the black-hole ray tracer compiled in the background.
    // Skipped on mobile: it is a long program that adds memory pressure for a far-off destination;
    // there it compiles on demand (a brief hitch) if the viewer ever flies to a black hole.
    if (!this.settings.mobile)
      setTimeout(() => this.blackholes.precompile(this.renderer, this.composer.renderTarget1).catch(() => {}), 1500);
  }

  _frame(now) {
    if (this._contextLost) return; // stop drawing into a dead context; a reload restarts the loop
    requestAnimationFrame((n) => this._frame(n));
    const dt = Math.min((now - this._last) / 1000, 0.25);
    this._last = now;
    this.frames++;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;

    const simDays = this.clock.advance(dt);
    const jd = this.clock.jd;
    this.system.update(jd);
    this.starSystems.update(jd);
    this.tour.update(dt);
    this.nav.update(dt, simDays);

    // cameras: same orientation, each at the origin of its own scene
    const v = this.view;
    v.camQuatInv.copy(this.nav.camQuat).invert();
    this.starSystems.locate(v);
    let nearest = Infinity;
    const cp = this.nav.camPos;
    for (const b of this.system.bodies) {
      const d = Math.hypot(b.pos[0] - cp[0], b.pos[1] - cp[1], b.pos[2] - cp[2]) - b.radius;
      if (d < nearest) nearest = d;
    }
    for (const sys of this.starSystems.active) {
      const c = sys.cam;
      for (const b of sys.shown) {
        const d = Math.hypot(b.pos[0] - c[0], b.pos[1] - c[1], b.pos[2] - c[2]) - b.radius;
        if (d < nearest) nearest = d;
      }
    }
    this.camLocal.near = Math.min(1e5, Math.max(1e-4, nearest * 0.3));
    this.camLocal.updateProjectionMatrix();
    for (const c of [this.camLocal, this.camCosmos]) {
      c.quaternion.copy(this.nav.camQuat);
      c.updateMatrix();
      c.updateMatrixWorld(true);
    }

    this.system.place(v, now / 1000);
    this.belts.update(v, jd, this.system.localFade);
    this.satellites.update(v, jd, this.system.localFade);
    // declutter far-field lines when a body dominates the view
    let maxPx = 0;
    for (const b of this.system.bodies) if (b.pxR > maxPx) maxPx = b.pxR;
    this.spacecraft.update(v, jd, this.system.localFade, smoothstep(45, 130, maxPx));
    const cam = this.camLy;
    cam[0] = cp[0] / LY; cam[1] = cp[1] / LY; cam[2] = cp[2] / LY;
    // Deep in the galaxy the sky from home gives way to a model of the Milky Way seen from
    // outside, which up close is a fog of giant blobs. Around anything you can visit there (a
    // black hole, another star's system) the fog is held back and the familiar sky kept instead.
    let held = Math.max(this.blackholes.skyHold ?? 0, this.starSystems.hold, this.oddities.hold, this.pois.hold);
    for (const o of this.pulsars.objects) if (o.onScreen?.px > 12) held = Math.max(held, smoothstep(12, 60, o.onScreen.px) * (this.pulsars.layerAlpha ?? 0));
    this.skyHeld = held;
    this.stars.update(cam, held, this.photos.stage);
    this.reach.update(v, this.system.sun.camRel, cam, jd, this.nav.dist / LY);
    this.starSystems.place(v, now / 1000);
    let shown = this.system.localFade;
    for (const sys of this.starSystems.active) {
      for (const b of sys.shown) if (b.pxR > maxPx) maxPx = b.pxR;
      shown = Math.max(shown, sys.localFade);
    }
    this.maxBodyPx = shown > 0.02 ? maxPx : 0;
    const idle = !this.nav.inFlight && now - this.lastInput > 1500 && this.frames > 120;
    this.deepsky.update(cam, idle, Math.max(this.blackholes.fogDim ?? 0, this.skyHeld));
    if (this.multiverse) {
      const piv = this.nav.pivot;
      _pivotLy[0] = piv[0] / LY; _pivotLy[1] = piv[1] / LY; _pivotLy[2] = piv[2] / LY;
      this.multiverse.update(v, cam, _pivotLy);
    }
    this.pois.update(v, cam);
    this.pulsars.update(v, cam, dt);
    this.oddities.update(v, cam, jd, this.nav.dist / LY);
    this.photos.update(v, cam, dt, 2000 + (jd - 2451545.0) / 365.25, (this.nav.flight?.to ?? this.nav.target)?.ref);
    this.blackholes.update(v, this.nav, jd, dt, simDays);
    this._updateLabels();
    this.ui.update(dt);

    // nothing of ours in the local scene survives past a few tens of light-years; another
    // star system puts it back to work
    this.passLocal.enabled = this.system.dSun < 60 * LY || this.starSystems.active.length > 0;
    this.passOverlay.enabled = this.blackholes.overlayOn;
    this.bloom.enabled = this.settings.bloom;
    this.renderer.info.reset();
    this.blackholes.captureEnv(this.renderer, this.cosmos, v);
    this.composer.render(dt);
  }

  saveSettings() {
    const s = this.settings, out = { quality: s.quality, v: SETTINGS_VERSION };
    for (const k of Object.keys(TOGGLES)) out[k] = s[k];
    try { localStorage.setItem("solar-system-settings", JSON.stringify(out)); } catch { /* ignore */ }
  }
}

const _v = new THREE.Vector3();
const _p = { x: 0, y: 0, inFront: false };
const _pivotLy = new Float64Array(3);

export { QUALITY };
