// Everything beyond the stars you can name: the Milky Way as a galaxy, the Local Group, the
// nearby superclusters, the cosmic web and the cosmic microwave background.
//
// Units are light-years relative to the Sun, in the same world frame as the solar system.
// What is real and what is modelled:
//   * Milky Way        face-on structure from R. Hurt's NASA/JPL-Caltech reconstruction, given
//                      depth with particles sampled from that image; Sun placed at 26,660 ly.
//   * Local Group and  real galaxies at catalogued positions and distances; their internal
//     nearby clusters  structure is generated (spiral arms, bulges), not imaged.
//   * cosmic web       a statistical model (Voronoi foam): right texture and scale, but the
//                      individual filaments beyond a few hundred Mly are not the real ones.

import * as THREE from "three";
import { GALACTIC_CENTER_DIR, GALAXY_LOCAL_TO_THREE, dirFromGalactic, quatFromMat3, v3 } from "../core/astro.js";
import { TAU, logstep } from "../core/units.js";
import { GALAXY_IMAGE_SPAN_KLY, LARGE_SCALE, LOCAL_GROUP, NEARBY_GALAXIES, R0_KLY } from "../data/cosmos.js";
import * as GL from "./shaders.js";

const rand = Math.random;
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());
const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };

export const GC_LY = Float64Array.from(GALACTIC_CENTER_DIR, (c) => c * R0_KLY * 1000);
export const UNIVERSE_RADIUS_LY = 46.5e9;

/** Deterministic PRNG so generated galaxies look the same on every visit. */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashString = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Orthonormal basis with `n` as its y axis. */
function basisFromNormal(n) {
  const y = v3.normalize(Float64Array.from(n));
  const ref = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = v3.normalize(v3.cross(ref, y));
  const z = v3.cross(x, y);
  return [x, y, z];
}

/**
 * Particles for one external galaxy, appended to the shared arrays. `g.size` is the diameter
 * in light-years; structure is generated from the galaxy's type.
 */
function generateGalaxy(g, center, out) {
  const rnd = mulberry(hashString(g.name));
  const gs = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
  const R = g.size / 2;
  // orientation: inclination to our line of sight if known, otherwise arbitrary but fixed
  const los = v3.normalize(Float64Array.from(center));
  const [e1, , e2] = basisFromNormal(los);
  const incl = ((g.tilt?.[0] ?? rnd() * 80) * Math.PI) / 180, pa = ((g.tilt?.[1] ?? rnd() * 360) * Math.PI) / 180;
  const normal = [0, 1, 2].map((k) => Math.cos(incl) * los[k] + Math.sin(incl) * (Math.cos(pa) * e1[k] + Math.sin(pa) * e2[k]));
  const [bx, by, bz] = basisFromNormal(normal);
  const put = (x, y, z, col, size) => {
    out.pos.push(center[0] + bx[0] * x + by[0] * y + bz[0] * z, center[1] + bx[1] * x + by[1] * y + bz[1] * z, center[2] + bx[2] * x + by[2] * y + bz[2] * z);
    out.col.push(col[0], col[1], col[2]);
    out.size.push(size);
  };
  const base = g.color ?? [0.9, 0.92, 1.0];
  const n = Math.round(g.stars * out.scale);
  const k = 0.5; // per-particle brightness
  if (g.type === "spiral") {
    const arms = g.arms ?? 2, bulge = g.bulge ?? 0.15, pitch = 0.36;
    for (let i = 0; i < n; i++) {
      if (rnd() < bulge) {
        const s = R * 0.085;
        put(gs() * s, gs() * s * 0.65, gs() * s, [1.0 * k, 0.86 * k, 0.62 * k], R * 0.012);
        continue;
      }
      const r = R * Math.min(1, -0.3 * Math.log(1 - rnd() * 0.965)); // exponential disc
      const inArm = rnd() < 0.78;
      let th = rnd() * TAU;
      if (inArm) th = (Math.floor(rnd() * arms) / arms) * TAU + Math.log(Math.max(r / (R * 0.06), 1)) / pitch + gs() * 0.2;
      const young = inArm && rnd() < 0.5;
      const pink = inArm && rnd() < 0.035;
      const c = pink ? [1.0, 0.42, 0.55] : young ? [0.72, 0.84, 1.0] : [base[0], base[1] * 0.96, base[2] * 0.86];
      const f = k * (0.45 + 0.55 * rnd()) * (pink ? 1.5 : 1);
      put(Math.cos(th) * r, gs() * R * 0.011, Math.sin(th) * r, [c[0] * f, c[1] * f, c[2] * f], R * (0.006 + 0.008 * rnd()));
    }
  } else if (g.type === "irregular") {
    // a bar plus a handful of star-forming clumps
    const clumps = Array.from({ length: 6 }, () => [gs() * R * 0.4, gs() * R * 0.08, gs() * R * 0.3, R * (0.05 + 0.1 * rnd())]);
    for (let i = 0; i < n; i++) {
      const u = rnd();
      const f = k * (0.5 + 0.5 * rnd());
      if (u < 0.35) put(gs() * R * 0.42, gs() * R * 0.05, gs() * R * 0.1, [0.95 * f, 0.9 * f, 0.8 * f], R * 0.014);
      else if (u < 0.6) {
        const c = clumps[Math.floor(rnd() * clumps.length)];
        const pink = rnd() < 0.12;
        put(c[0] + gs() * c[3], c[1] + gs() * c[3] * 0.5, c[2] + gs() * c[3], pink ? [1.0 * f, 0.45 * f, 0.6 * f] : [0.7 * f, 0.84 * f, 1.0 * f], R * 0.012);
      } else put(gs() * R * 0.38, gs() * R * 0.1, gs() * R * 0.3, [base[0] * f, base[1] * f, base[2] * f], R * 0.014);
    }
  } else {
    const flat = g.type === "elliptical" ? 0.7 : 0.8;
    for (let i = 0; i < n; i++) {
      const s = R * 0.3 * Math.pow(rnd(), 0.6), f = k * (0.5 + 0.5 * rnd());
      put(gs() * s, gs() * s * flat, gs() * s, [base[0] * f, base[1] * f, base[2] * f], R * 0.02);
    }
  }
}

export class DeepSky {
  constructor({ scene, shared, settings, assets }) {
    this.scene = scene;
    this.shared = shared;
    this.settings = settings;
    this.assets = assets;
    this.objects = []; // focusable things, with label metadata
    this.q = settings.cosmosScale;
    this._buildMilkyWay();
    this._buildLocalGroup();
    this._buildDots();
    this._buildWeb();
    this._buildCMB();
  }

  _points(geo, vert, uniforms, order) {
    const p = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: GL.GALAXY_POINTS_FRAG, ...ADD }));
    p.frustumCulled = false;
    p.renderOrder = order;
    p.visible = false;
    this.scene.add(p);
    return p;
  }

  // --------------------------------------------------------------------------- Milky Way
  _buildMilkyWay() {
    const S = GALAXY_IMAGE_SPAN_KLY * 1000;
    this.mwSpan = S;
    this.mw = new THREE.Group();
    const q = quatFromMat3(GALAXY_LOCAL_TO_THREE);
    this.mw.quaternion.set(q[0], q[1], q[2], q[3]);
    this.mw.visible = false;
    this.scene.add(this.mw);

    // Face-on image on a disc. Galaxy-local frame: +x from the centre away from the Sun... i.e.
    // the Sun sits at local (-R0, 0, 0); the image's "up" is +x and its "right" is +z.
    this.discUniforms = { uMap: { value: this.assets.solid(0, 0, 0) }, uOpacity: { value: 0 }, uGain: { value: 1.25 }, uNearFade: { value: 9000 } };
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.ShaderMaterial({
      uniforms: this.discUniforms, vertexShader: GL.GALAXY_DISC_VERT, fragmentShader: GL.GALAXY_DISC_FRAG, side: THREE.DoubleSide, ...ADD,
    }));
    this.disc.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
    this.disc.frustumCulled = false;
    this.disc.renderOrder = -3;
    this.mw.add(this.disc);
    this.assets.load("galaxy.jpg", { repeatX: false }).then((t) => t && (this.discUniforms.uMap.value = t));

    this.mwUniforms = {
      uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale,
      uOpacity: { value: 0 }, uNearFade: { value: 2600 }, uSizeScale: { value: 1 },
    };
    // sample the same image for the particle cloud that gives the disc its thickness
    const img = new Image();
    img.onload = () => this._sampleMilkyWay(img);
    img.onerror = () => console.warn("[deepsky] galaxy.jpg missing: the Milky Way will have no particle volume");
    img.src = this.assets.base + "galaxy.jpg";
  }

  _sampleMilkyWay(img) {
    const W = 512, c = document.createElement("canvas");
    c.width = c.height = W;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, W);
    const px = g.getImageData(0, 0, W, W).data;
    const lin = (v) => Math.pow(v / 255, 2.2);
    const cdf = new Float32Array(W * W);
    let sum = 0;
    for (let i = 0; i < W * W; i++) {
      const L = 0.2126 * lin(px[i * 4]) + 0.7152 * lin(px[i * 4 + 1]) + 0.0722 * lin(px[i * 4 + 2]);
      sum += Math.pow(L, 1.1);
      cdf[i] = sum;
    }
    const n = Math.round(230000 * this.q);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    const S = this.mwSpan, k = 0.42;
    for (let i = 0; i < n; i++) {
      const t = rand() * sum;
      let lo = 0, hi = W * W - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < t) lo = m + 1; else hi = m; }
      const ix = lo % W, iy = (lo / W) | 0;
      const u = (ix + rand()) / W - 0.5, v = 0.5 - (iy + rand()) / W;
      const x = v * S, z = u * S, r = Math.hypot(x, z);
      // thin disc, puffing up into the bulge
      const y = gauss() * (330 + 2700 * Math.exp(-((r / 6800) ** 2)));
      pos.set([x, y, z], i * 3);
      const cr = lin(px[lo * 4]), cg = lin(px[lo * 4 + 1]), cb = lin(px[lo * 4 + 2]);
      const m = Math.max(cr, cg, cb, 1e-4), f = k * (0.55 + 0.45 * rand());
      col.set([(cr / m) * f, (cg / m) * f, (cb / m) * f], i * 3);
      size[i] = 260 + 520 * rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    this.mwPoints = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: this.mwUniforms, vertexShader: GL.GALAXY_POINTS_VERT, fragmentShader: GL.GALAXY_POINTS_FRAG, ...ADD }));
    this.mwPoints.frustumCulled = false;
    this.mwPoints.renderOrder = -2;
    this.mw.add(this.mwPoints);
  }

  // --------------------------------------------------------------------------- Local Group
  _buildLocalGroup() {
    const out = { pos: [], col: [], size: [], scale: this.q };
    this.dotLists = { local: [], nearby: [], large: [] };
    const addDot = (list, ly, color, sizeLy, detail) => list.push({ ly, color, sizeLy, detail });

    // our own galaxy, as others see it
    addDot(this.dotLists.local, GC_LY, [1.0, 0.95, 0.85], 105000, 1);

    for (const g of LOCAL_GROUP) {
      const ly = Float64Array.from(dirFromGalactic(g.l, g.b), (c) => c * g.d * 1000);
      const sizeLy = g.size * 1000;
      generateGalaxy({ ...g, size: sizeLy }, ly, out);
      addDot(this.dotLists.local, ly, (g.color ?? [1, 1, 1]).map((c) => c * (g.label <= 1 ? 1 : 0.6)), sizeLy, 1);
      this.objects.push({
        id: "galaxy:" + g.name, name: g.name, type: "galaxy", isCosmic: true, ly, radiusLy: sizeLy / 2,
        tier: g.label, range: g.label <= 1 ? [2.5e4, 6e7] : g.label === 2 ? [8e4, 1.2e7] : [4e5, 7e6],
        info: g.info ?? { description: `${g.name} is a ${g.type === "dwarf" ? "dwarf spheroidal" : g.type} galaxy in the Local Group, about ${Math.round(g.d).toLocaleString()} thousand light-years from the Sun.`, facts: [] },
        stats: { distance: g.d * 1000, diameter: sizeLy, kind: g.type },
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(out.pos), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(out.col), 3));
    geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(out.size), 1));
    this.lgUniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uNearFade: { value: 4000 }, uSizeScale: { value: 1 } };
    this.lgPoints = this._points(geo, GL.GALAXY_POINTS_VERT, this.lgUniforms, -2);

    this.objects.push({
      id: "galaxy:Milky Way", name: "Milky Way", type: "galaxy", isCosmic: true, ly: GC_LY, radiusLy: 52000, tier: 0, range: [6e4, 4e9],
      info: { description: "The Milky Way is a barred spiral galaxy about 100,000 light-years across containing 100-400 billion stars. The Sun sits in the Orion Spur, 26,700 light-years from the centre, and takes about 230 million years to complete one orbit.", facts: ["A 4-million-solar-mass black hole sits at the centre", "The Sun has orbited it about 20 times", "The face-on view is a reconstruction: we have never seen it from outside"], wiki: "https://en.wikipedia.org/wiki/Milky_Way" },
      stats: { distance: R0_KLY * 1000, diameter: 105000, kind: "barred spiral" },
    });
  }

  // --------------------------------------------------------------------------- galaxies as dots
  _buildDots() {
    const { local, nearby, large } = this.dotLists;
    const add = (list, ly, color, sizeLy, detail = 0) => list.push({ ly, color, sizeLy, detail });
    const cloud = (list, center, n, sigma, flatAxis, flat, rnd) => {
      const gs = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
      const [bx, by, bz] = flatAxis ? basisFromNormal(flatAxis) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      for (let i = 0; i < n; i++) {
        const x = gs() * sigma, y = gs() * sigma * flat, z = gs() * sigma;
        const warm = rnd() < 0.45, b = 0.35 + 0.65 * rnd();
        add(list, [center[0] + bx[0] * x + by[0] * y + bz[0] * z, center[1] + bx[1] * x + by[1] * y + bz[1] * z, center[2] + bx[2] * x + by[2] * y + bz[2] * z],
          warm ? [1.0 * b, 0.86 * b, 0.66 * b] : [0.78 * b, 0.87 * b, 1.0 * b], 4e4 + 9e4 * rnd());
      }
    };

    for (const g of NEARBY_GALAXIES) {
      const ly = Float64Array.from(dirFromGalactic(g.l, g.b), (c) => c * g.d * 1e6);
      const rnd = mulberry(hashString(g.name));
      const isCluster = g.type === "cluster";
      if (isCluster) cloud(nearby, ly, Math.round(g.members * this.q), g.size * 1000 * 0.22, null, 1, rnd);
      else add(nearby, ly, g.type === "elliptical" ? [1.0, 0.88, 0.7] : [0.85, 0.9, 1.0], g.size * 1000);
      this.objects.push({
        id: "galaxy:" + g.name, name: g.name, type: isCluster ? "cluster" : "galaxy", isCosmic: true, ly, radiusLy: (g.size * 1000) / 2,
        tier: g.label, range: g.label === 0 ? [1.5e6, 2.5e9] : g.label === 1 ? [3e6, 7e8] : [6e6, 2.5e8],
        info: g.info ?? { description: `${g.name}: ${isCluster ? "a cluster of galaxies" : "a galaxy"} about ${g.d} million light-years away.`, facts: [] },
        stats: { distance: g.d * 1e6, diameter: g.size * 1000, kind: isCluster ? "galaxy cluster" : g.type },
      });
    }

    // The Local (Virgo) Supercluster: a flattened cloud of groups between us and Virgo. The
    // pole of that plane is at galactic l = 47.37, b = +6.32.
    const sgPole = dirFromGalactic(47.37, 6.32);
    const virgo = Float64Array.from(dirFromGalactic(283.8, 74.5), (c) => c * 53.8e6);
    cloud(nearby, virgo.map((c) => c * 0.55), Math.round(1500 * this.q), 2.2e7, sgPole, 0.28, mulberry(11));

    for (const g of LARGE_SCALE) {
      const ly = Float64Array.from(dirFromGalactic(g.l, g.b), (c) => c * g.d * 1e6);
      const rnd = mulberry(hashString(g.name));
      if (g.members) {
        if (g.wall) {
          // a long, thin filament across the sky
          const [bx] = basisFromNormal(v3.normalize(Float64Array.from(ly)));
          for (let s = 0; s < 14; s++) cloud(large, ly.map((c, k) => c + bx[k] * (s - 6.5) * g.size * 1e6 * 0.1), Math.round((g.members / 14) * this.q), g.size * 1e6 * 0.035, null, 1, rnd);
        } else cloud(large, ly, Math.round(g.members * this.q), g.size * 1e6 * 0.24, null, 1, rnd);
      }
      this.objects.push({
        id: "structure:" + g.name, name: g.name, type: g.void ? "void" : "cluster", isCosmic: true, ly, radiusLy: (g.size * 1e6) / 2,
        tier: g.label, range: g.label <= 1 ? [3e7, 2.2e10] : [8e7, 6e9],
        info: g.info ?? { description: `${g.name}: one of the great concentrations of galaxies in the nearby universe, about ${g.d} million light-years away.`, facts: [] },
        stats: { distance: g.d * 1e6, diameter: g.size * 1e6, kind: g.void ? "void" : "galaxy supercluster" },
      });
    }
    // Laniakea: the basin of galaxies draining toward the Great Attractor
    const ga = Float64Array.from(dirFromGalactic(325.3, -7.2), (c) => c * 220e6);
    cloud(large, ga.map((c) => c * 0.62), Math.round(5200 * this.q), 9.5e7, null, 1, mulberry(23));

    const mk = (list, minPx, order) => {
      const n = list.length;
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), detail = new Float32Array(n);
      list.forEach((d, i) => { pos.set(d.ly, i * 3); col.set(d.color, i * 3); size[i] = d.sizeLy; detail[i] = d.detail; });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
      geo.setAttribute("detail", new THREE.BufferAttribute(detail, 1));
      const uniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uMinPx: { value: minPx } };
      return this._points(geo, GL.GALAXY_DOT_VERT, uniforms, order);
    };
    this.dotsLocal = mk(local, 2.6, -1);
    this.dotsNearby = mk(nearby, 2.2, -1);
    this.dotsLarge = mk(large, 1.8, -1);
  }

  // --------------------------------------------------------------------------- cosmic web
  _buildWeb() {
    const mk = (radius, cell, count, sizeLy, inner, nearFade) => {
      const n = Math.round(count * this.q);
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3), seed = new Float32Array(n);
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      const uniforms = {
        uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 },
        uSize: { value: sizeLy }, uNearFade: { value: nearFade }, uRadius: { value: radius }, uInner: { value: inner },
      };
      const points = this._points(geo, GL.WEB_VERT, uniforms, -1);
      // Voronoi sites on a grid of cells: one jittered site per cell
      const G = Math.ceil((2 * radius) / cell) + 4, sites = new Float32Array(G * G * G * 3), rnd = mulberry(radius % 9973);
      for (let i = 0; i < sites.length; i++) sites[i] = rnd();
      return { points, geo, pos, seed, n, filled: 0, radius, cell, G, sites, rnd };
    };
    this.webNear = mk(4.2e9, 2.9e8, 230000, 5.5e6, 3.8e8, 6e7);
    this.webFar = mk(UNIVERSE_RADIUS_LY, 2.7e9, 380000, 6.5e7, 3.4e9, 7e8);
  }

  /** Rejection-sample galaxies from the foam for up to `budgetMs`; returns true when finished. */
  _growWeb(w, budgetMs) {
    if (w.filled >= w.n) return true;
    const t0 = performance.now();
    const { G, sites, cell, radius, rnd, pos, seed } = w;
    const half = G / 2, R2 = radius * radius;
    let filled = w.filled;
    while (filled < w.n) {
      for (let tries = 0; tries < 400 && filled < w.n; tries++) {
        const x = (rnd() * 2 - 1) * radius, y = (rnd() * 2 - 1) * radius, z = (rnd() * 2 - 1) * radius;
        if (x * x + y * y + z * z > R2) continue;
        const qx = x / cell + half, qy = y / cell + half, qz = z / cell + half;
        const cx = Math.floor(qx), cy = Math.floor(qy), cz = Math.floor(qz);
        let f1 = 9, f2 = 9, f3 = 9;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const ix = cx + dx, iy = cy + dy, iz = cz + dz;
          if (ix < 0 || iy < 0 || iz < 0 || ix >= G || iy >= G || iz >= G) continue;
          const s = ((iz * G + iy) * G + ix) * 3;
          const ex = qx - (ix + sites[s]), ey = qy - (iy + sites[s + 1]), ez = qz - (iz + sites[s + 2]);
          const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (d < f1) { f3 = f2; f2 = f1; f1 = d; } else if (d < f2) { f3 = f2; f2 = d; } else if (d < f3) f3 = d;
        }
        // walls where two cells meet, filaments where three do, knots where four do
        const wall = Math.exp(-(((f2 - f1) / 0.085) ** 2));
        const fil = Math.exp(-(((f3 - f1) / 0.12) ** 2));
        const density = 0.012 + 0.3 * wall + 1.5 * fil * wall;
        if (rnd() * 1.82 > density) continue;
        pos[filled * 3] = x; pos[filled * 3 + 1] = y; pos[filled * 3 + 2] = z;
        seed[filled] = Math.min(1, 0.25 + 0.75 * rnd() * (0.4 + fil));
        filled++;
      }
      if (performance.now() - t0 > budgetMs) break;
    }
    w.geo.attributes.position.addUpdateRange?.(w.filled * 3, (filled - w.filled) * 3);
    w.geo.attributes.seed.addUpdateRange?.(w.filled, filled - w.filled);
    w.geo.attributes.position.needsUpdate = true;
    w.geo.attributes.seed.needsUpdate = true;
    w.filled = filled;
    w.geo.setDrawRange(0, filled);
    return filled >= w.n;
  }

  // --------------------------------------------------------------------------- CMB
  _buildCMB() {
    this.cmbUniforms = { uOpacity: { value: 0 }, uOrigin: { value: new THREE.Vector3() } };
    this.cmb = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({
      uniforms: this.cmbUniforms, vertexShader: GL.CMB_VERT, fragmentShader: GL.CMB_FRAG, side: THREE.DoubleSide, ...ADD,
    }));
    this.cmb.scale.setScalar(UNIVERSE_RADIUS_LY);
    this.cmb.frustumCulled = false;
    this.cmb.renderOrder = -8;
    this.cmb.visible = false;
    this.scene.add(this.cmb);
  }

  /**
   * @param {Float64Array} camLy camera position relative to the Sun, light-years
   * @param {boolean} idle
   * @param {number} coreDim 0..1: how deep the camera is inside a galactic nucleus, where the
   *   galaxy particles (made to be seen from outside) would otherwise be a fog on every side
   */
  update(camLy, idle, coreDim = 0) {
    const d = Math.hypot(camLy[0], camLy[1], camLy[2]);
    const rel = (o) => o.position.set(-camLy[0], -camLy[1], -camLy[2]);
    const on = (o, a) => { o.visible = a > 0.002; return a; };
    const s = this.settings;
    const core = 1 - coreDim;

    // Milky Way: fades in as the sky panorama fades out (stars.js), over the same range, so the
    // two never add up to more than one galaxy's worth of light
    const mwA = (s.milkyWay ? 1 : 0) * logstep(700, 6000, d) * core;
    this.mw.position.set(GC_LY[0] - camLy[0], GC_LY[1] - camLy[1], GC_LY[2] - camLy[2]);
    this.mw.visible = mwA > 0.002;
    this.mwUniforms.uOpacity.value = mwA;
    this.discUniforms.uOpacity.value = mwA * 0.95;

    // Each layer fades in when its galaxies are a sensible size and fades out again before they
    // shrink past a pixel: otherwise, seen from far enough away, a whole layer collapses onto the
    // origin and sums into one false bright point at the centre of the sky.
    const band = (lo, hi, outLo, outHi) => logstep(lo, hi, d) * (1 - logstep(outLo, outHi, d));
    rel(this.lgPoints);
    this.lgUniforms.uOpacity.value = on(this.lgPoints, band(2500, 2.5e4, 6e6, 4e7) * core);
    for (const [pts, a] of [
      [this.dotsLocal, band(2500, 2.5e4, 8e6, 6e7)],
      [this.dotsNearby, band(1.2e5, 2e6, 4e8, 3e9)],
      [this.dotsLarge, band(3e6, 5e7, 3e9, 1.2e10)],
    ]) {
      rel(pts);
      pts.material.uniforms.uOpacity.value = on(pts, a) * 0.9;
    }

    // Past the horizon (only reachable with the multiverse layer on) the whole observable
    // universe shrinks to a dot inside our bubble, and that layer draws it from then on.
    const speck = 1 - logstep(2.5e12, 7e12, d);
    const nearA = logstep(2.5e7, 4e8, d) * (1 - 0.6 * logstep(8e9, 6e10, d)) * speck, farA = logstep(8e8, 9e9, d) * speck;
    for (const [w, a] of [[this.webNear, nearA], [this.webFar, farA]]) {
      rel(w.points);
      w.points.material.uniforms.uOpacity.value = a * 0.8 * core;
      w.points.visible = a > 0.002 && w.filled > 0;
    }
    // build the web a little each frame: urgently once you are heading out, lazily otherwise
    const budget = d > 2e4 ? 7 : idle ? 2.5 : 0;
    if (budget) this._growWeb(this.webNear, budget) && this._growWeb(this.webFar, budget);

    rel(this.cmb);
    this.cmbUniforms.uOrigin.value.copy(this.cmb.position);
    this.cmbUniforms.uOpacity.value = on(this.cmb, logstep(5e9, 4e10, d) * core * speck) * 0.55;
  }
}
