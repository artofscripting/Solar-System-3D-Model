// Interface: object browser, search, info panel, time controls, layer toggles, scale ladder,
// HUD and keyboard shortcuts. Plain DOM, no framework.

import { RATES } from "../core/clock.js";
import { AU, LY, R_SUN, clamp, formatDistance, formatDistanceShort, niceScale } from "../core/units.js";
import { TYPE_LABELS } from "../data/bodies.js";
import { EARTH_PLACES } from "../data/places.js";
import { ODDITY_SECTIONS } from "../data/oddities.js";
import { SYSTEM_CREDIT } from "../data/systems.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const hex = (n) => "#" + n.toString(16).padStart(6, "0");
const NF = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const formatLightTime = (km) => {
  const s = km / 299792.458;
  if (s < 90) return `${NF.format(s)} seconds`;
  if (s < 5400) return `${NF.format(s / 60)} minutes`;
  if (s < 129600) return `${NF.format(s / 3600)} hours`;
  return `${NF.format(s / 86400)} days`;
};

const nebCssOf = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;

const LADDER_MIN = 0; // log10(km above the surface): the ruler starts at 1 km and ends at the camera's limit

const LAYERS = [
  ["showOrbits", "Orbits", "O"], ["showLabels", "Labels", "L"], ["showMarkers", "Position markers"],
  ["showAsteroids", "Asteroids"], ["showComets", "Comets"], ["showKuiper", "Kuiper belt"], ["showOort", "Oort cloud"],
  ["heliosphere", "Heliosphere"], ["radioBubble", "Radio bubble"], ["oddities", "Remnants, streams & strange galaxies"],
  ["milkyWay", "Milky Way"], ["starNames", "Star names"], ["constellations", "Constellations", "K"],
  ["satellites", "Live satellites"], ["spacecraft", "Spacecraft & probes"], ["deepSky", "Nebulae & clusters"], ["pulsars", "Pulsars"], ["blackHoles", "Black holes"],
  ["liveEarth", "Today's Earth (live imagery)"],
  ["atmosphere", "Atmospheres"], ["clouds", "Earth's clouds"], ["glare", "Sun glare"], ["bloom", "Bloom"],
  ["streaming", "Streaming hi-res imagery", null, true],
  ["multiverse", "Beyond the horizon & multiverse (theory)", null, true],
];

const STAR_PICKS = ["Sirius", "Canopus", "Rigil Kentaurus", "Proxima Centauri", "Arcturus", "Vega", "Capella", "Rigel", "Procyon", "Betelgeuse", "Altair", "Aldebaran", "Antares", "Polaris", "Deneb", "Barnard's Star"];

const SPECTRAL = { O: "blue", B: "blue-white", A: "white", F: "yellow-white", G: "yellow", K: "orange", M: "red" };

export class UI {
  constructor(app) {
    this.app = app;
    this.items = new Map(); // target id -> sidebar element
    this.searchIndex = [];
    this._buildSidebar();
    this._bindTopbar();
    this._bindSearch();
    this._bindTime();
    this._buildLayers();
    this._buildLadder();
    this._bindKeys();
    this._bindInfo();
    this.debug = new URLSearchParams(location.search).has("debug");
    this._lastHud = 0;
    // the first textures are on their way: lift the curtain once they land (or after a few seconds regardless)
    const lift = () => $("loading").classList.add("done");
    const wait = setInterval(() => { if (app.assets.pending === 0 && app.frames > 20) { clearInterval(wait); lift(); } }, 150);
    setTimeout(() => { clearInterval(wait); lift(); }, 9000);
  }

  // --------------------------------------------------------------------------- sidebar
  /** A row of the object browser. `label` shows another name for the target; `extra` marks a
   *  second row for a target that already has one (it is not the one highlighted or searched). */
  _item(target, { color, sub, child, shape, label, extra } = {}) {
    const li = el("li", "nav-item" + (child ? " child" : ""));
    li.innerHTML = `<span class="dot ${shape ?? ""}" style="--c:${color ?? "#89a"}"></span><span class="nm">${esc(label ?? target.name)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}`;
    li.addEventListener("click", () => { this.app.focus(target.id); if (matchMedia("(max-width: 760px)").matches) document.body.classList.remove("nav-open"); });
    if (!extra) {
      this.items.set(target.id, li);
      this.searchIndex.push({ target, text: target.name.toLowerCase(), sub: sub ?? "" });
    }
    return li;
  }

  _section(title, cls = "") {
    const sec = el("section", "nav-section " + cls);
    const h = el("h3", "", `<span>${title}</span><i></i>`);
    h.addEventListener("click", () => sec.classList.toggle("collapsed"));
    const ul = el("ul");
    sec.append(h, ul);
    $("nav-list").appendChild(sec);
    return ul;
  }

  _buildSidebar() {
    const { system } = this.app, T = (id) => this.app.target(id);
    // a visitor on an unbound path has no orbit size to show: give the year it passed the Sun
    const passed = (b) => `passed ${new Date((b.orbit.def.tp - 2440587.5) * 86400000).getUTCFullYear()}`;
    const bodyItem = (b, child) => {
      const li = this._item(T(b.id), {
        color: hex(b.color), child,
        sub: b.type === "moon" ? "" : b.type === "star" ? "Star" : b.orbit?.open ? passed(b) : b.orbit ? `${NF.format(b.orbit.def.aAU ?? b.orbit.def.a?.[0] ?? 0)} AU` : "",
        shape: b.type === "asteroid" ? "rock" : b.type === "comet" ? "comet" : "",
      });
      for (const alias of b.def.aliases ?? []) this.searchIndex.push({ target: T(b.id), text: alias.toLowerCase(), sub: "" });
      return li;
    };
    const visitors = system.bodies.filter((b) => b.def.group === "interstellar");
    const byType = (t) => system.bodies.filter((b) => b.type === t && !visitors.includes(b));

    let ul = this._section("Planets");
    ul.appendChild(bodyItem(system.sun));
    for (const p of byType("planet")) {
      ul.appendChild(bodyItem(p));
      for (const m of p.children) ul.appendChild(bodyItem(m, true));
    }
    ul = this._section("Dwarf planets");
    for (const p of byType("dwarf")) {
      ul.appendChild(bodyItem(p));
      for (const m of p.children) ul.appendChild(bodyItem(m, true));
    }
    ul = this._section("Places on Earth", "collapsed");
    const note = el("li", "nav-note", "Fly to street-level: imagery streams to ~0.3 m over US cities.");
    ul.appendChild(note);
    for (const p of EARTH_PLACES) ul.appendChild(this._item(T("earth:" + p.name), { color: "#6fd3ff", shape: "ring", sub: p.blurb ?? "" }));

    ul = this._section("Asteroids & small worlds", "collapsed");
    for (const p of byType("asteroid")) {
      ul.appendChild(bodyItem(p));
      for (const m of p.children) ul.appendChild(bodyItem(m, true));
    }
    ul = this._section("Comets", "collapsed");
    for (const p of byType("comet")) ul.appendChild(bodyItem(p));
    ul = this._section("Interstellar visitors", "collapsed");
    ul.appendChild(el("li", "nav-note", "Bodies from other stars, passing through once on paths the Sun cannot close."));
    for (const p of visitors) ul.appendChild(bodyItem(p));

    // Other star systems: one row each, opening to its stars and planets when it is chosen.
    this.systemRows = new Map();
    const systemRows = (list, group) => {
      for (const sys of this.app.starSystems.systems) {
        if ((sys.def.group ?? "") !== group) continue;
        list.appendChild(this._item(T("system:" + sys.id), { color: hex(sys.color), shape: "ring", sub: `${NF.format(sys.distLy)} ly` }));
        const rows = sys.shown.map((b) => {
          const li = this._item(T(b.id), { color: hex(b.color), child: true, sub: b.type === "star" ? b.def.typeLabel.split(" · ")[0] : "" });
          li.hidden = true;
          // other names it goes by are searchable too
          for (const alias of b.def.aliases ?? []) this.searchIndex.push({ target: T(b.id), text: alias.toLowerCase(), sub: "" });
          return list.appendChild(li);
        });
        this.systemRows.set(sys, rows);
      }
    };
    const css3 = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;
    const oddityRows = (list, section) => {
      for (const o of this.app.oddities.objects) if (o.section === section) list.appendChild(this._item(T(o.id), { color: css3(o.color), shape: "ring", sub: formatDistanceShort(o.stats.distance * LY) }));
    };
    ul = this._section("Other star systems");
    ul.appendChild(el("li", "nav-note", "Real stars with their measured companions, planets and orbits. Planet surfaces are artist's impressions."));
    systemRows(ul, "");
    ul = this._section("Planet nurseries", "collapsed");
    ul.appendChild(el("li", "nav-note", "Young stars still wearing the discs their planets are forming from."));
    systemRows(ul, "nurseries");
    for (const [key, title] of ODDITY_SECTIONS) {
      ul = this._section(title, "collapsed");
      if (key === "stars") {
        ul.appendChild(el("li", "nav-note", "Stars near the ends of their lives, and what they leave behind. Around the giants, rings mark the orbits of our own planets for scale."));
        systemRows(ul, "giants");
        const magnetar = this.app.pulsars.objects.find((p) => p.kind === "magnetar");
        if (magnetar) {
          ul.appendChild(this._item(T(magnetar.id), { color: css3(magnetar.color), shape: "pulsar", sub: formatDistanceShort(magnetar.dist * LY), extra: true }));
          this.searchIndex.push({ target: T(magnetar.id), text: "magnetar", sub: "" });
        }
      } else if (key === "galaxy") ul.appendChild(el("li", "nav-note", "Structures on the scale of the galaxy. The streams and bubbles are sketched from maps and models: each one's panel says how."));
      oddityRows(ul, key);
    }

    ul = this._section("Beyond");
    for (const p of this.app.places) {
      if (p.theory && !ul.querySelector(".nav-note")) ul.appendChild(el("li", "nav-note", "Past the horizon nothing can be observed. What follows is drawn from theory."));
      ul.appendChild(this._item(T(p.id), { color: p.theory ? "#c9a8ff" : "#7db7ff", shape: "ring", sub: p.theory ? "theory" : formatDistanceShort(p.d * LY) }));
    }
    for (const o of this.app.multiverse?.objects ?? []) ul.appendChild(this._item(T(o.id), { color: o.color, child: true, shape: "ring" }));

    ul = this._section("Black holes", "collapsed");
    ul.appendChild(el("li", "nav-note", "Real black holes, ray-traced: fly in close and watch them bend the sky."));
    for (const h of this.app.blackholes.holes) {
      ul.appendChild(this._item(T(h.id), { color: h.def.disk ? "#bcd4ff" : h.def.flow ? "#ffb070" : "#8f96a8", shape: "hole", sub: formatDistanceShort(h.distLy * LY) }));
      for (const a of h.attendants) {
        if (a.listed) ul.appendChild(this._item(T(a.id), { color: nebCssOf(a.color), child: true }));
        else this.searchIndex.push({ target: T(a.id), text: a.name.toLowerCase(), sub: "S-star" });
      }
    }

    this.starList = this._section("Stars", "collapsed");
    this.starList.appendChild(el("li", "nav-note", "Loading star catalogue…"));

    ul = this._section("Nebulae & clusters", "collapsed");
    const nebCss = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;
    for (const o of this.app.pois.objects) {
      if (o.tier > 2) { this.searchIndex.push({ target: T(o.id), text: o.name.toLowerCase(), sub: `${NF.format(o.dist)} ly` }); continue; }
      ul.appendChild(this._item(T(o.id), { color: nebCss(o.color), shape: o.kind === "open" || o.kind === "globular" ? "" : "ring", sub: `${NF.format(o.dist)} ly` }));
    }

    ul = this._section("Pulsars", "collapsed");
    ul.appendChild(el("li", "nav-note", "Spinning neutron stars at their real positions. Fly in close to watch the lighthouse beams sweep."));
    for (const o of this.app.pulsars.objects) {
      ul.appendChild(this._item(T(o.id), { color: nebCss(o.color), shape: "pulsar", sub: `${NF.format(o.dist)} ly` }));
    }

    ul = this._section("Galaxies & clusters", "collapsed");
    for (const o of this.app.deepsky.objects) {
      if (o.tier > 1) { this.searchIndex.push({ target: T(o.id), text: o.name.toLowerCase(), sub: formatDistanceShort(o.stats.distance * LY) }); continue; }
      ul.appendChild(this._item(T(o.id), { color: o.type === "galaxy" ? "#cdd9ff" : "#ffd9a8", shape: "ring", sub: formatDistanceShort(o.stats.distance * LY) }));
    }
  }

  onSatellitesReady(satellites) {
    if (!satellites.count) return;
    const ul = this._section("Satellites", "collapsed");
    ul.appendChild(el("li", "nav-note", `Live positions of ${satellites.count.toLocaleString()} satellites (SGP4 from current TLEs). Fly to one to ride along.`));
    const css = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;
    for (const rec of satellites.notable) {
      const t = this.app.target(rec.targetId);
      if (t) ul.appendChild(this._item(t, { color: css(rec.color), sub: "live" }));
    }
    ul.appendChild(el("li", "nav-note", "Tip: click any dot near Earth to follow it."));
  }

  onSpacecraftReady(spacecraft) {
    if (!spacecraft.craft.length) return;
    const ul = this._section("Spacecraft", "collapsed");
    ul.appendChild(el("li", "nav-note", "Humanity's probes at their true positions (JPL Horizons). Their flown paths are traced."));
    const css = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;
    for (const rec of spacecraft.craft) {
      const t = this.app.target(rec.id);
      if (t) ul.appendChild(this._item(t, { color: css(rec.color), shape: "comet" }));
    }
  }

  onCatalogReady() {
    const { stars } = this.app;
    this.starList.innerHTML = "";
    const css = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",")})`;
    for (const name of STAR_PICKS) {
      const s = stars.byName.get(name.toLowerCase());
      // a star that is shown in full as a system keeps its row here, leading to the star itself
      if (s) this.starList.appendChild(this._item(this.app.target(s.id), { color: css(s.color), sub: s.distanceLy ? `${NF.format(s.distanceLy)} ly` : "", label: s.name, extra: !!s.claimedBy }));
    }
    for (const s of stars.named) {
      if (this.items.has(s.id)) continue;
      this.searchIndex.push({ target: this.app.target(s.id), text: s.name.toLowerCase(), sub: s.distanceLy ? `${NF.format(s.distanceLy)} ly` : "star" });
    }
    this.starList.appendChild(el("li", "nav-note", `${stars.count.toLocaleString()} stars in view · ${stars.named.length} searchable by name`));
  }

  // --------------------------------------------------------------------------- top bar
  _bindTopbar() {
    const app = this.app;
    $("menu-btn").addEventListener("click", () => document.body.classList.toggle("nav-open"));
    $("tour-btn").addEventListener("click", () => (app.tour.active ? app.tour.stop() : app.tour.start()));
    $("random-btn").addEventListener("click", () => {
      const pool = [...app.system.bodies, ...app.starSystems.bodies].filter((b) => b !== app.selected?.ref);
      app.focus(pool[Math.floor(Math.random() * pool.length)].id);
    });
    $("home-btn").addEventListener("click", () => this.resetView());
    $("layers-btn").addEventListener("click", (e) => { e.stopPropagation(); $("layers").classList.toggle("open"); $("help").classList.remove("open"); });
    $("help-btn").addEventListener("click", (e) => { e.stopPropagation(); $("help").classList.toggle("open"); $("layers").classList.remove("open"); });
    $("fullscreen-btn").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
    document.addEventListener("click", (e) => {
      for (const id of ["layers", "help"]) if (!$(id).contains(e.target)) $(id).classList.remove("open");
      if (!$("search-box").contains(e.target)) $("search-results").classList.remove("open");
    });
    for (const b of document.querySelectorAll("[data-close]")) b.addEventListener("click", () => $(b.dataset.close).classList.remove("open"));
  }

  resetView() {
    this.app.focus("place:solar-system", { dir: undefined });
  }

  // --------------------------------------------------------------------------- search
  _bindSearch() {
    const input = $("search"), list = $("search-results");
    let results = [], cursor = 0;
    const render = () => {
      list.innerHTML = "";
      results.forEach((r, i) => {
        const li = el("li", i === cursor ? "active" : "", `<span>${esc(r.target.name)}</span><em>${esc(r.kind)}</em>`);
        li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(r); });
        list.appendChild(li);
      });
      list.classList.toggle("open", results.length > 0);
    };
    const pick = (r) => { this.app.focus(r.target.id); input.value = ""; results = []; render(); input.blur(); };
    const kindOf = (t) => (t.kind === "body" ? (t.ref.def.typeLabel?.split(" · ")[0] ?? TYPE_LABELS[t.ref.type]) : t.kind === "system" ? "Star system" : t.kind === "star" || t.kind === "bhstar" ? "Star" : t.kind === "blackhole" ? "Black hole" : t.kind === "satellite" ? "Satellite" : t.kind === "craft" ? "Spacecraft" : t.kind === "earthplace" ? "On Earth" : t.kind === "place" ? (t.ref.theory ? "Theory" : "Region") : t.ref.type === "bubble" ? "Theory" : t.ref.type === "poi" || t.ref.type === "oddity" ? t.ref.stats.kind : t.ref.type === "pulsar" ? t.ref.stats.kind : t.ref.type === "galaxy" ? "Galaxy" : "Cluster");
    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      cursor = 0;
      if (!q) { results = []; return render(); }
      const hits = new Map();   // one result per destination, however many of its names match
      for (const e of this.searchIndex) {
        const i = e.text.indexOf(q);
        if (i < 0) continue;
        // prefix matches first, then bodies before stars before the rest
        const rank = (i === 0 ? 0 : 10) + (e.target.kind === "body" ? 0 : e.target.kind === "place" || e.target.kind === "system" ? 1 : e.target.kind === "cosmic" ? 2 : 3) + e.text.length * 0.01;
        if (!(hits.get(e.target)?.rank <= rank)) hits.set(e.target, { target: e.target, kind: kindOf(e.target), rank });
      }
      results = [...hits.values()].sort((a, b) => a.rank - b.rank).slice(0, 10);
      render();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { cursor = Math.min(results.length - 1, cursor + 1); render(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { cursor = Math.max(0, cursor - 1); render(); e.preventDefault(); }
      else if (e.key === "Enter" && results[cursor]) pick(results[cursor]);
      else if (e.key === "Escape") { input.value = ""; results = []; render(); input.blur(); }
      e.stopPropagation();
    });
  }

  // --------------------------------------------------------------------------- info panel
  _bindInfo() {
    $("info-close").addEventListener("click", () => $("info").classList.remove("open"));
    $("info-go").addEventListener("click", () => this.app.selected && this.app.focus(this.app.selected.id));
  }

  showInfo(t) {
    for (const li of this.items.values()) li.classList.remove("active");
    for (const [sys, rows] of this.systemRows) for (const row of rows) row.hidden = t.system !== sys;
    const li = this.items.get(t.id);
    if (li) {
      li.classList.add("active");
      li.closest(".nav-section")?.classList.remove("collapsed");
      li.scrollIntoView({ block: "nearest" });
    }
    const info = t.ref.info ?? {};
    let type = "", stats = [], desc = info.description ?? "", facts = info.facts ?? [], wiki = info.wiki, credit = "", source = "";
    const stat = (label, value, wide) => value !== undefined && value !== null && value !== "" && stats.push({ label, value, wide });

    if (t.kind === "body") {
      const b = t.ref;
      type = b.def.typeLabel ?? TYPE_LABELS[b.type] + (b.parent && b.type === "moon" ? ` of ${b.parent.name}` : "");
      // bodies of other systems list their own figures; `note` says what is measured and what is drawn
      for (const [label, value, wide] of info.rows ?? []) stat(label, value, wide);
      if (info.note) credit = info.note;
      stat("Mass", info.mass); stat("Diameter", info.diameter);
      stat("Day length", info.dayLength); stat("Year length", info.yearLength);
      stat("Surface temp", info.surfaceTemp); stat("Known moons", info.numMoons);
      stat("Orbital period", info.orbitalPeriod); stat("Nucleus size", info.nucleus);
      stat("Last perihelion", info.lastPerihelion); stat("Next perihelion", info.nextPerihelion);
      stat("Age", info.age);
      stat("Composition", info.composition, true); stat("Discovered by", info.discoveredBy, true);
      if (b.def.tiles && this.app.settings.streaming) credit = `Streaming imagery: ${b.def.tiles.credit}. Zoom in for more detail.`;
      else if (!credit && b.def.surface?.procedural && !b.def.tex) credit = "Surface: generated to match its measured size, shape and colour. No map of it is included here.";
    } else if (t.kind === "system") {
      type = `Star system · ${NF.format(t.ref.distLy)} light-years away`;
      for (const [label, value, wide] of info.rows ?? []) stat(label, value, wide);
      credit = SYSTEM_CREDIT;
    } else if (t.kind === "craft") {
      const rec = t.ref;
      type = "Spacecraft · live position";
      desc = rec.info?.description ?? "";
      facts = rec.info?.facts ?? [];
      wiki = rec.info?.wiki;
      credit = "Trajectory from JPL Horizons.";
    } else if (t.kind === "blackhole" || t.kind === "bhstar") {
      const o = t.ref;
      type = o.typeLabel;
      for (const [label, value, wide] of o.statRows) stat(label, value, wide);
      credit = o.credit ?? "";
    } else if (t.kind === "satellite") {
      const rec = t.ref;
      type = "Satellite · live position";
      desc = (rec.info?.description) ?? `${rec.display} is one of the catalogued objects orbiting Earth, shown at its live position computed from current orbital elements (SGP4).`;
      facts = rec.info?.facts ?? [];
      wiki = rec.info?.wiki;
      stat("NORAD ID", rec.satnum);
      stat("Orbital period", `${rec.periodMin.toFixed(1)} min`);
      credit = "Orbital elements: CelesTrak (updated every few hours). Positions are accurate for a few days around now.";
    } else if (t.kind === "earthplace") {
      const p = t.ref;
      type = "Place on Earth";
      desc = p.blurb ? `${p.blurb}. ${this.app.settings.streaming ? "Scroll in — satellite imagery streams to street level." : "Turn on streaming imagery (Layers) to see it up close."}` : "Fly in and scroll to drop to street level.";
      const dm = (v, pos, neg) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`;
      stat("Latitude", dm(p.lat, "N", "S")); stat("Longitude", dm(p.lon, "E", "W"));
      credit = this.app.settings.streaming ? `Imagery: ${this.app.system.byId.earth.def.tiles.credit}` : "";
      wiki = `https://www.google.com/maps/@${p.lat},${p.lon},${Math.max(12, Math.round(16 - Math.log2(Math.max(p.alt, 1))))}z`;
    } else if (t.kind === "place") {
      type = t.ref.theory ? "Theory · never observed" : "Region of space";
      desc = info.description ?? t.ref.blurb;
      if (t.ref.theory) credit = "Beyond the horizon this is a map of what theory predicts. Nothing shown has been observed.";
    } else if (t.ref.type === "bubble") {
      const o = t.ref;
      type = o.typeLabel;
      for (const [label, value, wide] of o.statRows) stat(label, value, wide);
      credit = o.credit;
    } else if (t.kind === "star") {
      const s = t.ref;
      const cls = (s.spectral ?? "").trim()[0];
      type = `Star${s.constellation ? " in " + s.constellation : ""}`;
      desc = `${s.name} is a ${SPECTRAL[cls] ?? ""} ${/I{2,3}|Ia|Ib/.test(s.spectral ?? "") ? "giant" : ""} star${s.distanceLy ? ` ${NF.format(s.distanceLy)} light-years from the Sun` : ""}${s.designation ? ` (${s.designation.replace(/\s+/g, " ")})` : ""}. Its position, brightness and colour here come from measured parallax and photometry.`.replace(/\s+/g, " ");
      stat("Distance", s.distanceLy ? `${NF.format(s.distanceLy)} ly` : "unknown");
      stat("Spectral type", s.spectral);
      stat("Apparent magnitude", NF.format(s.appMag)); stat("Absolute magnitude", NF.format(s.absMag));
      stat("Luminosity", `${s.lum >= 100 ? Math.round(s.lum).toLocaleString() : NF.format(s.lum)} × Sun`);
      stat("Temperature", `~${Math.round(s.kelvin / 100) * 100} K`);
      stat("Radius (est.)", `${NF.format(s.radius / R_SUN)} × Sun`, true);
      wiki = `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(s.name + " star")}`;
    } else if (t.ref.type === "pulsar") {
      const o = t.ref, p = o.period;
      type = o.stats.kind;
      const periodStr = p < 0.1 ? `${NF.format(p * 1000)} ms` : `${NF.format(p)} s`;
      stat("Designation", o.psr);
      stat("Distance", `${NF.format(o.dist)} ly`);
      stat("Rotation period", periodStr);
      stat("Spins per second", NF.format(1 / p));
    } else {
      const o = t.ref;
      type = o.stats.kind.replace(/^./, (c) => c.toUpperCase());
      stat("Distance", formatDistance(o.stats.distance * LY)); stat(o.type === "oddity" ? "Size" : "Diameter", formatDistance(o.stats.diameter * LY));
      for (const [label, value, wide] of o.rows ?? []) stat(label, value, wide);
      if (o.note) credit = o.note;
      if (o.photo) {
        // a real photograph: say how much of the object it takes in, whose it is, and what it is not
        const p = o.photo;
        const k = p.grow ? Math.max(p.scale, 0) : 1;
        if (k > 0) stat("Photograph spans", `${formatDistance(2 * p.halfW * k * LY)} × ${formatDistance(2 * p.halfH * k * LY)}`, true);
        credit = [
          `Photograph: ${p.img.credit.replace(/\.$/, "")} (${p.img.license})${p.grow ? `, taken about ${Math.round(p.grow[1])}` : ""}.`,
          "It is the view from Earth, set at the object's true place, size and angle on the sky. No other view exists, so from any other side the same picture turns to face you.",
          p.grow ? `It is drawn at the size it had on the date shown, as debris flying freely since ${p.grow[0]} would have grown.` : "",
          o.note ?? "",
        ].filter(Boolean).join(" ");
        source = p.img.source;
      }
    }

    $("info-name").textContent = t.name;
    $("info-type").textContent = type;
    $("info-desc").textContent = desc;
    $("info-stats").innerHTML = stats.map((s) => `<div class="stat${s.wide ? " wide" : ""}"><label>${esc(s.label)}</label><b>${esc(s.value)}</b></div>`).join("");
    $("info-live").innerHTML = "";
    $("info-facts").innerHTML = facts.length ? `<h4>Quick facts</h4><ul>${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "";
    const w = $("info-wiki");
    w.style.display = wiki ? "" : "none";
    if (wiki) { w.href = wiki; w.textContent = t.kind === "earthplace" ? "Google Maps ↗" : "Wikipedia ↗"; }
    $("info-go").textContent = t.kind === "earthplace" ? "Fly here" : "Go there";
    const cr = $("info-credit");
    cr.textContent = credit;
    if (source) {
      const a = el("a", "", "Image source ↗");
      a.href = source; a.target = "_blank"; a.rel = "noopener";
      cr.append(" ", a);
    }
    $("info").classList.add("open");
    this.infoTarget = t;
  }

  onArrive() { /* reserved for arrival effects */ }

  _updateLive() {
    const t = this.infoTarget;
    if (!t || !$("info").classList.contains("open")) return;
    if (t.kind === "satellite") {
      const rec = t.ref, rows = [];
      // orbital speed from the vis-viva-ish circular estimate at this altitude
      const r = (rec.alt ?? 0) + this.app.system.byId.earth.radius;
      const v = r > 0 ? Math.sqrt(398600.44 / r) : 0;
      rows.push(["Altitude", `${NF.format(rec.alt ?? 0)} km`]);
      rows.push(["Speed", `${NF.format(v)} km/s (${NF.format(v * 3600)} km/h)`]);
      rows.push(["Orbits/day", NF.format(1440 / rec.periodMin)]);
      if (this.app.satellites.outOfDate) rows.push(["Note", "Clock is far from now — position is extrapolated"]);
      $("info-live").innerHTML = rows.map(([k, val]) => `<div><label>${k}</label><b>${esc(val)}</b></div>`).join("");
      return;
    }
    if (t.kind === "craft") {
      const rec = t.ref, rows = [];
      if (!rec.active) { $("info-live").innerHTML = `<div><label>Status</label><b>Outside the ephemeris date range</b></div>`; return; }
      const earth = this.app.system.byId.earth;
      const dEarth = Math.hypot(rec.world.x - earth.pos[0], rec.world.y - earth.pos[1], rec.world.z - earth.pos[2]);
      rows.push(["Distance from Sun", formatDistance(rec.sunDist)]);
      rows.push(["Distance from Earth", formatDistance(dEarth)]);
      rows.push(["Light travel time", formatLightTime(dEarth)]);
      $("info-live").innerHTML = rows.map(([k, v]) => `<div><label>${k}</label><b>${esc(v)}</b></div>`).join("");
      return;
    }
    if (t.kind === "blackhole" || t.kind === "bhstar") {
      const rows = this.app.blackholes.liveRows(t, this.app.nav);
      $("info-live").innerHTML = rows.map(([k, v]) => `<div><label>${esc(k)}</label><b>${esc(v)}</b></div>`).join("");
      return;
    }
    if (t.kind !== "body") { $("info-live").innerHTML = ""; return; }
    if (!t.ref.sys.home) {
      // in another system: how far it is right now from each of its suns (or, for a star, its companions)
      const b = t.ref, far = b.sys, rows = [];
      const others = b.type === "star" || far.stars.length <= 2 ? far.stars.filter((o) => o !== b) : [b.lightStar];
      for (const o of others) rows.push([`Distance from ${o.name}`, formatDistance(Math.hypot(o.pos[0] - b.pos[0], o.pos[1] - b.pos[1], o.pos[2] - b.pos[2]))]);
      $("info-live").innerHTML = rows.map(([k, v]) => `<div><label>${esc(k)}</label><b>${esc(v)}</b></div>`).join("");
      return;
    }
    const b = t.ref, sys = this.app.system, rows = [];
    if (b.type !== "star") rows.push(["Distance from Sun", formatDistance(b.sunDist)]);
    const earth = sys.byId.earth;
    if (b !== earth) rows.push(["Distance from Earth", formatDistance(Math.hypot(b.pos[0] - earth.pos[0], b.pos[1] - earth.pos[1], b.pos[2] - earth.pos[2]))]);
    if (b.parent && b.type === "moon") rows.push([`Distance from ${b.parent.name}`, formatDistance(Math.hypot(b.rel[0], b.rel[1], b.rel[2]))]);
    if (b.def.comet) rows.push(["Activity", b.activity > 0.5 ? "Active: tail fully developed" : b.activity > 0.02 ? "Waking up" : "Dormant (far from the Sun)"]);
    $("info-live").innerHTML = rows.map(([k, v]) => `<div><label>${k}</label><b>${v}</b></div>`).join("");
  }

  // --------------------------------------------------------------------------- time
  _bindTime() {
    const c = this.app.clock;
    $("t-pause").addEventListener("click", () => { c.paused = !c.paused; });
    $("t-slower").addEventListener("click", () => c.slower());
    $("t-faster").addEventListener("click", () => c.faster());
    $("t-reverse").addEventListener("click", () => c.reverse());
    $("t-now").addEventListener("click", () => c.now());
    const input = $("t-input");
    $("t-date").addEventListener("click", () => {
      const d = c.date, pad = (n) => String(n).padStart(2, "0");
      input.value = `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      $("timebar").classList.add("editing");
      input.focus();
      input.showPicker?.();
    });
    const commit = () => { if (input.value) c.setDate(new Date(input.value)); $("timebar").classList.remove("editing"); };
    input.addEventListener("change", commit);
    input.addEventListener("blur", () => $("timebar").classList.remove("editing"));
    input.addEventListener("keydown", (e) => e.stopPropagation());
    const ev = $("t-events");
    ev.addEventListener("change", () => {
      const o = ev.selectedOptions[0];
      if (!o?.value) return;
      c.setDate(new Date(o.value));
      c.paused = false;
      c.direction = 1;
      c.setRateIndex(+o.dataset.rate);
      if (o.dataset.focus) this.app.focus(o.dataset.focus, o.dataset.dist ? { dist: +o.dataset.dist } : {});
      ev.selectedIndex = 0;
    });
  }

  // --------------------------------------------------------------------------- layers
  _buildLayers() {
    const s = this.app.settings, box = $("layer-list");
    this.layerInputs = {};
    for (const [key, label, hotkey, reload] of LAYERS) {
      const row = el("label", "toggle", `<input type="checkbox" ${s[key] ? "checked" : ""}><span class="sw"></span><span>${label}</span>${hotkey ? `<kbd>${hotkey}</kbd>` : ""}`);
      const input = row.querySelector("input");
      input.addEventListener("change", () => {
        s[key] = input.checked;
        this.app.saveSettings();
        if (reload) location.reload();
        else if (key === "liveEarth") this.app.system.byId.earth.rebuildGlobe();
      });
      this.layerInputs[key] = input;
      box.appendChild(row);
    }
    const q = $("quality");
    q.value = s.quality;
    q.addEventListener("change", () => { s.quality = q.value; this.app.saveSettings(); location.reload(); });
  }

  toggleLayer(key) {
    const s = this.app.settings;
    s[key] = !s[key];
    if (this.layerInputs[key]) this.layerInputs[key].checked = s[key];
    this.app.saveSettings();
  }

  // --------------------------------------------------------------------------- scale ladder
  _buildLadder() {
    const track = $("ladder-track");
    const LADDER_MAX = Math.log10(this.app.nav.maxDistance);
    $("ladder").title = `Drag to zoom across ${Math.floor(LADDER_MAX) - 1} orders of magnitude`;
    const pos = (km) => (Math.log10(km) - LADDER_MIN) / (LADDER_MAX - LADDER_MIN); // 0 = left (near), 1 = right (far)
    for (const [i, r] of this.app.ladder.entries()) {
      // alternate labels above and below the ruler so neighbours never collide
      const rung = el("button", "rung" + (i % 2 ? " up" : ""), `<span>${r.label}</span>`);
      rung.style.left = `${pos(r.km) * 100}%`;
      rung.title = `View from ${formatDistance(r.km)} away`;
      rung.addEventListener("pointerdown", (e) => e.stopPropagation());
      rung.addEventListener("click", (e) => { e.stopPropagation(); this.app.tour.stop(); this.app.nav.setAltitude(r.km); });
      track.appendChild(rung);
    }
    this.ladderPos = pos;
    const thumb = $("ladder-thumb");
    let dragging = false;
    const set = (e) => {
      const r = track.getBoundingClientRect();
      const f = clamp((e.clientX - r.left) / r.width, 0, 1);
      this.app.tour.stop();
      this.app.nav.setAltitude(Math.pow(10, LADDER_MIN + f * (LADDER_MAX - LADDER_MIN)));
    };
    track.addEventListener("pointerdown", (e) => { dragging = true; track.setPointerCapture(e.pointerId); set(e); });
    track.addEventListener("pointermove", (e) => dragging && set(e));
    track.addEventListener("pointerup", () => (dragging = false));
    track.addEventListener("pointercancel", () => (dragging = false));
    this.thumb = thumb;
  }

  // --------------------------------------------------------------------------- keyboard
  _bindKeys() {
    const app = this.app, c = app.clock;
    const planets = ["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
    addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === " ") { c.paused = !c.paused; e.preventDefault(); }
      else if (k === "r" || k === "R") this.resetView();
      else if (k === "," || k === "<") c.slower();
      else if (k === "." || k === ">") c.faster();
      else if (k === "n" || k === "N") c.now();
      else if (k === "b" || k === "B") c.reverse();
      else if (k === "+" || k === "=") app.nav.zoomBy(0.7);
      else if (k === "-" || k === "_") app.nav.zoomBy(1.43);
      else if (k === "o" || k === "O") this.toggleLayer("showOrbits");
      else if (k === "l" || k === "L") this.toggleLayer("showLabels");
      else if (k === "k" || k === "K") this.toggleLayer("constellations");
      else if (k === "c" || k === "C") app.nav.recenter();
      else if (k === "t" || k === "T") (app.tour.active ? app.tour.stop() : app.tour.start());
      else if (k === "h" || k === "H") document.body.classList.toggle("cinema");
      else if (k === "f" || k === "F") $("fullscreen-btn").click();
      else if (k === "/") { $("search").focus(); e.preventDefault(); }
      else if (k === "?") $("help-btn").click();
      else if (k === "Escape") { for (const id of ["layers", "help"]) $(id).classList.remove("open"); app.tour.stop(); document.body.classList.remove("cinema"); }
      else if (k === "ArrowRight" && app.tour.active) app.tour.next();
      else if (k === "ArrowLeft" && app.tour.active) app.tour.prev();
      else if (/^[0-9]$/.test(k)) app.focus(planets[+k]);
    });
  }

  // --------------------------------------------------------------------------- per frame
  update() {
    const app = this.app, now = performance.now();
    // the ladder thumb tracks zoom every frame; text can update less often
    const dist = app.nav.dist;
    // the ruler reads height above the surface, so "Surface" really is the bottom of the range
    const height = app.nav.flight ? dist : app.nav.alt;
    this.thumb.style.left = `${clamp(this.ladderPos(Math.max(height, 1)), 0, 1) * 100}%`;
    if (now - this._lastHud < 100) return;
    this._lastHud = now;

    const c = app.clock, d = c.date;
    $("t-date").textContent = d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    $("t-clock").textContent = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    $("t-rate").textContent = c.paused ? "Paused" : c.rateLabel;
    $("t-pause").classList.toggle("on", c.paused);
    $("t-reverse").classList.toggle("on", c.direction < 0);
    $("timebar").classList.toggle("warn", c.outOfRange);

    const t = app.nav.flight ? app.nav.flight.to : app.nav.target;
    let line;
    if (app.nav.flight) line = `Travelling to ${t.name}…`;
    else if (t.kind === "body" || t.kind === "bhstar") {
      const alt = app.nav.alt;
      line = alt < t.navRadius * 30 ? `${formatDistance(alt)} above ${t.name}` : `${formatDistance(dist)} from ${t.name}`;
    } else if (t.kind === "blackhole") {
      const alt = app.nav.alt;
      line = alt < t.navRadius * 60 ? `${formatDistance(alt)} above the event horizon of ${t.name}` : `${formatDistance(dist)} from ${t.name}`;
    } else line = `${formatDistance(dist)} from ${t.kind === "place" ? "the " + (t.ref.anchor === "gc" ? "galactic centre" : t.ref.anchor === "lg" ? "Local Group's centre" : "Sun") : t.name}`;
    $("hud-where").textContent = line;

    // how far from home: by the view's width, or by where the camera actually is if that is farther
    const ly = Math.max(dist, app.system.dSun ?? 0) / LY;
    const crumbs = ["Solar System", "Stellar neighbourhood", "Milky Way", "Local Group", "Virgo Supercluster", "Laniakea", "Observable Universe", "Beyond the horizon · theory", "Our bubble universe · theory", "Multiverse · theory"];
    // the last three only with the multiverse layer on: without it the camera stops short of them
    const level = ly < 2 ? 0 : ly < 3000 ? 1 : ly < 6e5 ? 2 : ly < 2e7 ? 3 : ly < 4e8 ? 4 : ly < 4e9 ? 5 : ly < 1.8e11 || !app.multiverse ? 6 : ly < 6.5e11 ? 7 : ly < 3e12 && t.ref?.type !== "bubble" ? 8 : 9;
    // inside another star's system, say whose
    const around = app.starSystems.around;
    $("hud-context").textContent = around ? `${around.name} system` : crumbs[level];

    // scale bar: a round length that is about 110 px wide at the distance of what you're looking at
    // (the ground along the line of sight when over a surface, the pivot otherwise)
    const reach = app.nav.flight || !(t.navRadius > 0) ? dist : app.nav.alt / Math.max(Math.cos(app.nav.viewPitch ?? 0), 0.3);
    const kmPerPx = reach / app.view.pixelScale;
    const nice = niceScale(kmPerPx * 110);
    $("scale-bar").style.width = `${nice.km / kmPerPx}px`;
    $("scale-label").textContent = nice.label;

    this._updateLive();
    const b = t.kind === "body" ? t.ref : null;
    const liveImg = b?.id === "earth" && app.settings.liveEarth && b.globeActive && b.globe?.hasTime;
    const photo = app.photos.front;
    $("credits-imagery").textContent = photo ? `Photograph: ${photo.img.by} (${photo.img.license})`
      : liveImg
      ? `Imagery: NASA GIBS, VIIRS/NOAA-20${b.liveDate ? " · " + b.liveDate : ""}`
      : b?.globeActive ? `Imagery: ${b.def.tiles.credit}`
        : b && !b.sys.home ? (b.type === "star" ? "Star: measured size and colour" : "Surface: artist's impression")
          : b?.def.surface?.procedural && !b.def.tex ? (b.info.note?.includes("impression") ? "Surface: artist's impression" : "Surface: generated from measured size and colour")
            : "Textures: Solar System Scope, NASA";
    if (this.debug) {
      const g = b?.globe?.stats;
      $("debug").textContent = `${app.fps.toFixed(0)} fps · ${app.renderer.info.render.calls} calls · ${(app.renderer.info.render.points / 1e3).toFixed(0)}k pts` + (g ? ` · tiles ${g.drawn}/${g.tiles} L${g.level} (${g.loading} loading)` : "") + ` · dist ${dist.toExponential(2)} km`;
    }
  }
}

export { AU };
