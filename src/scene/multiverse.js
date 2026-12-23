// Beyond the horizon: the unseen rest of our universe, our universe as a bubble, and the
// multiverse of eternal inflation.
//
// Everything here is theory. Nothing past the cosmic horizon has been observed or ever can
// be, so this layer is a map of what mainstream but untested physics says is there, built so
// that each choice follows from a published result instead of from taste:
//
//   * Galaxies beyond the horizon. Space is flat to half a percent, so it goes on well past
//     what we can see, with the same statistics (Tegmark's "Level I").
//   * Our bubble. In eternal inflation a universe is a bubble of lower-energy vacuum that
//     formed in inflating space (Coleman & De Luccia 1980). Its proportions are set by one
//     number, the curvature of space; core/cosmology.js has the map and where it comes from.
//   * Other bubbles ("Level II"). Bubbles forming at a steady rate in exponentially expanding
//     space end up with sizes distributed as dN ~ dr / r^4 (Guth & Weinberg 1983): every
//     factor of two in size takes the same share of space, and what is left between them is a
//     fractal (Aryal & Vilenkin 1987). A bubble cannot form inside an older one whose wall has
//     already passed, and walls that meet collide. Each bubble's inside is drawn with the same
//     outside-view geometry as ours: its history in shells, youngest at the wall.
//   * What is in them. The string "landscape" (Bousso & Polchinski 2000; Susskind 2003) gives
//     each bubble its own vacuum. Four fates are drawn, in proportions that are a guess.
//
// What is not physics: how crowded the foam is (the rate is unknown, and may be so low that
// no neighbour would be in view), the colours, and the idea of a view at all, since no light
// passes from one bubble to another. Small bubbles are left off as the view widens, as towns
// are left off a map of a continent.
//
// Units: the foam and our bubble are drawn in billions of light-years ("map units"), which
// keeps the numbers the GPU sees small; like everything else they are camera-relative.

import * as THREE from "three";
import { BUBBLE, CURVATURE_RADIUS_LY, EVENT_HORIZON_LY, PARTICLE_HORIZON_LY, lookbackDistance, mapRadius, mapScaleFactor, starFormationRate, starsFormed } from "../core/cosmology.js";
import { TAU, clamp, logstep, smoothstep } from "../core/units.js";
import { BUBBLE_CREDIT, BUBBLE_KINDS, SPECIMENS } from "../data/multiverse.js";
import { UNIVERSE_RADIUS_LY, mulberry } from "./deepsky.js";
import * as GL from "./shaders.js";

const GLY = 1e9;
const RC = BUBBLE.wall / GLY;   // radius of our bubble's wall, map units
const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };

const FOAM = {
  // Share of the remaining inflating space that new bubbles take with each e-fold of expansion,
  // (4 pi / 3) Gamma / H^4. Inflation is eternal for any value below 3; real rates are
  // probably far smaller than this, which is chosen so that there is something to look at.
  rate: 0.012,
  seed: 19,             // which of the countless arrangements with these statistics is the one shown
  classes: 18,          // size classes, each twice the last
  unit: 0.07 * RC,      // radius of the smallest bubble drawn, map units
  reach: 112,           // radius of the pattern drawn at "high" quality, in units of its smallest bubble
  extent: 126,          // radius it is generated to, so that every quality setting shows the same bubbles
  core: 50,             // named bubbles come from within this radius, which every setting draws in full
  moat: 2.2,            // nothing is drawn nearer the centre of our bubble than this many of its radii
  nested: 0.3,          // chance that a bubble deep inside a runaway one is kept (they do keep inflating)
  lod: [1 / 30, 1 / 20],// smallest radius shown, as a fraction of the camera's distance from its subject
  haze: 0.9,            // how far behind the subject bubbles stay visible, same units
};
const CELL = 4;         // grid cell for neighbour searches: no two bubbles of a class are wider than this together
const TURN = new THREE.Vector3(0.36, 0.48, 0.8).normalize(), GOLDEN = 2.399963;   // each size class is turned by this much from the last
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);

const hash01 = (i, j) => { let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(j + 7, 0x85ebca6b); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };

/**
 * Light of a region's galaxies when the universe had scale factor `a`: warm from the stars
 * already made, blue from those being born (Madau & Dickinson's star-formation history; the
 * blue is compressed, or the era of peak star formation would drown the rest).
 */
function starlight(a) {
  if (!(a > 0)) return [0, 0, 0];
  const z = 1 / a - 1;
  const old = starsFormed(a), young = Math.sqrt(starFormationRate(z) / starFormationRate(0));
  const dawn = 1 - smoothstep(Math.log(8), Math.log(30), Math.log(1 + z));   // the first galaxies switching on
  return [(0.85 * old + 0.15 * young) * dawn, (0.61 * old + 0.24 * young) * dawn, (0.36 * old + 0.38 * young) * dawn];
}
/** The map squeezes distant space (r = Rc tanh chi): this many times more of it per unit of map volume. */
const squeeze = (r) => 1 / (1 - (r / CURVATURE_RADIUS_LY) ** 2) ** 2;

/**
 * One size class of the foam: bubbles with radii from 1 to 2 scattered through a ball, oldest
 * (largest) first. The whole foam is this one pattern drawn again and again, twice the size
 * and turned each time, which is what "the same at every scale" means, and is why a few
 * thousand bubbles are enough for all of them.
 */
function buildPattern(count, reach, rnd) {
  // dN ~ dr / r^4 between 1 and 2
  const radius = Float32Array.from({ length: count }, () => Math.cbrt(1 / (1 - 0.875 * rnd()))).sort().reverse();
  const pos = new Float32Array(count * 3), kind = new Float32Array(count * 4), plane = new Float32Array(count * 4), partner = new Int32Array(count);
  const G = Math.ceil((2 * reach) / CELL) + 2, head = new Int32Array(G * G * G).fill(-1), next = new Int32Array(count).fill(-1);
  const cell = (v) => Math.min(G - 1, Math.max(0, Math.floor((v + reach) / CELL) + 1));
  /** Calls fn(j) for every stored bubble that could be within reach of the point. */
  const near = (x, y, z, fn) => {
    const cx = cell(x), cy = cell(y), cz = cell(z);
    for (let iz = Math.max(cz - 1, 0); iz <= Math.min(cz + 1, G - 1); iz++)
      for (let iy = Math.max(cy - 1, 0); iy <= Math.min(cy + 1, G - 1); iy++)
        for (let ix = Math.max(cx - 1, 0); ix <= Math.min(cx + 1, G - 1); ix++)
          for (let j = head[(iz * G + iy) * G + ix]; j >= 0; j = next[j]) if (fn(j)) return true;
    return false;
  };
  const shares = BUBBLE_KINDS.map((k) => k.share), total = shares.reduce((a, b) => a + b, 0);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const r = radius[i];
    for (let tries = 0; tries < 24; tries++) {
      const u = rnd() * 2 - 1, az = rnd() * TAU, s = Math.sqrt(1 - u * u), rr = reach * Math.cbrt(rnd());
      const x = rr * s * Math.cos(az), y = rr * u, z = rr * s * Math.sin(az);
      // A bubble cannot form where an older one's wall has already passed. Walls move at the
      // speed of light on this map, so when this bubble formed the older one was smaller than
      // it is now by this bubble's radius: the test is whether one sphere lies wholly in the other.
      if (near(x, y, z, (j) => Math.hypot(x - pos[j * 3], y - pos[j * 3 + 1], z - pos[j * 3 + 2]) < radius[j] - r)) continue;
      radius[n] = r;
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
      const c = (cell(z) * G + cell(y)) * G + cell(x);
      next[n] = head[c]; head[c] = n;
      let t = rnd() * total, type = 0;
      while (type < shares.length - 1 && t > shares[type]) t -= shares[type++];
      // collapsed bubbles: radius at which the middle crunched, as a fraction of the radius now
      kind.set([BUBBLE_KINDS[type].id, rnd(), 2, type === 1 ? 0.3 + 0.85 * rnd() : 2], n * 4);
      n++;
      break;
    }
  }
  // Collisions: where two walls have met, each bubble keeps its own side of the plane through
  // the circle in which they cross. One partner each, the one it overlaps most.
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], r = radius[i];
    let best = 0.04, p = -1;
    near(x, y, z, (j) => {
      if (j === i) return false;
      const dist = Math.hypot(x - pos[j * 3], y - pos[j * 3 + 1], z - pos[j * 3 + 2]);
      const depth = (r + radius[j] - dist) / Math.min(r, radius[j]);
      if (depth > best) { best = depth; p = j; }
      return false;
    });
    partner[i] = p;
    plane.set([0, 0, 0, 2], i * 4);   // a distance beyond the wall: no plane
    if (p >= 0) {
      const dx = pos[p * 3] - x, dy = pos[p * 3 + 1] - y, dz = pos[p * 3 + 2] - z, dist = Math.hypot(dx, dy, dz);
      plane.set([dx / dist, dy / dist, dz / dist, (dist * dist + r * r - radius[p] ** 2) / (2 * dist * r)], i * 4);
    }
  }
  return { n, radius: radius.subarray(0, n), pos: pos.subarray(0, n * 3), kind: kind.subarray(0, n * 4), plane: plane.subarray(0, n * 4), partner, near };
}

export class Multiverse {
  constructor({ scene, shared, settings }) {
    this.scene = scene;
    this.shared = shared;
    this.settings = settings;
    this.q = settings.cosmosScale;
    this.objects = [];      // bubbles that can be flown to
    this.cam = new THREE.Vector3();
    this.subject = new THREE.Vector3();
    this.common = {
      uCam: { value: this.cam }, uSubject: { value: this.subject }, uScale: { value: 1 }, uOurs: { value: new THREE.Vector2() },
      uPointScale: shared.uPointScale, uPixelRatio: shared.uPixelRatio,
    };
    // How big a bubble with our physics is on the map when the Big Bang reaches its middle, and
    // when the middle runs out of time. Ours has radius Rc at a moment when light has crossed
    // one particle horizon since the first and has one event horizon to go before the second,
    // and a bubble's radius grows as the exponential of that (conformal) time.
    this.common.uOurs.value.set(RC * Math.exp(-PARTICLE_HORIZON_LY / CURVATURE_RADIUS_LY), RC * Math.exp(EVENT_HORIZON_LY / CURVATURE_RADIUS_LY));
    this._buildFoam();
    this._buildOurs();
    this._buildMarker();
    this._buildCaptions();
  }

  // --------------------------------------------------------------------------- the foam
  _buildFoam() {
    // number of bubbles with radii between r and 2r in a ball of radius L: (rate / 3) (7 / 8) (L / r)^3
    const K = FOAM.classes, count = Math.round((FOAM.rate / 3) * 0.875 * FOAM.extent ** 3);
    const P = this.pattern = buildPattern(count, FOAM.extent, mulberry(FOAM.seed));
    const n = P.n, pos = P.pos, radius = P.radius;
    const reach = this.reach = Math.min(FOAM.extent, Math.round(FOAM.reach * Math.cbrt(this.q)));
    this.rot = Array.from({ length: K }, (_, k) => new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationAxis(TURN, GOLDEN * k)));
    this.unit = Array.from({ length: K }, (_, k) => FOAM.unit * 2 ** k);

    // Which bubbles of the class j steps up would wholly contain bubble i? Since every class is
    // the same pattern, the answer depends on j alone: bring the point into that class's frame.
    const holder = Array.from({ length: K }, () => new Int32Array(n).fill(-1));
    const v = new THREE.Vector3();
    for (let j = 1; j < K; j++) {
      const back = this.rot[j].clone().transpose(), f = 1 / 2 ** j;
      for (let i = 0; i < n; i++) {
        v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix3(back).multiplyScalar(f);
        const r = radius[i] * f;
        P.near(v.x, v.y, v.z, (o) => {
          const dist = Math.hypot(v.x - pos[o * 3], v.y - pos[o * 3 + 1], v.z - pos[o * 3 + 2]);
          if (dist >= radius[o] - r) return false;
          // a runaway bubble goes on inflating, so now and then one forms deep inside it
          if (P.kind[o * 4] === 0 && dist + r < 0.8 * radius[o] && hash01(i, j) < FOAM.nested) return false;
          holder[j][i] = o;
          return true;
        });
      }
    }
    // A bubble is there only if nothing that is itself there contains it, which has to be
    // settled from the largest class down. Bit m of the mask: present when m classes lie above.
    const here = Array.from({ length: K }, () => new Uint8Array(n)), mask = new Float32Array(n);
    for (let m = 0; m < K; m++) {
      const clear = (FOAM.moat * RC) / this.unit[K - 1 - m];   // keep off our own bubble
      for (let i = 0; i < n; i++) {
        let ok = Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) - radius[i] >= clear;
        for (let j = 1; ok && j <= m; j++) if (holder[j][i] >= 0 && here[m - j][holder[j][i]]) ok = false;
        if (ok) { here[m][i] = 1; mask[i] += 2 ** m; }
      }
    }

    const quad = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    // only the bubbles within this quality setting's reach go to the GPU
    const keep = [];
    for (let i = 0; i < n; i++) if (Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) < reach) keep.push(i);
    const pack = (src, size) => { const out = new Float32Array(keep.length * size); keep.forEach((i, o) => { for (let c = 0; c < size; c++) out[o * size + c] = src[i * size + c]; }); return new THREE.InstancedBufferAttribute(out, size); };
    geo.setAttribute("aCenter", pack(pos, 3));
    geo.setAttribute("aRadius", pack(radius, 1));
    geo.setAttribute("aKind", pack(P.kind, 4));
    geo.setAttribute("aPlane", pack(P.plane, 4));
    geo.setAttribute("aMask", pack(mask, 1));
    geo.instanceCount = keep.length;
    this.foamOpacity = { value: 0 };
    const lod = { value: new THREE.Vector4(FOAM.lod[0], FOAM.lod[1], FOAM.haze, 1) }, ball = { value: reach };
    this.foam = this.unit.map((unit, k) => {
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...this.common, uRot: { value: this.rot[k] }, uUnit: { value: unit }, uAbove: { value: K - 1 - k }, uBall: ball, uLod: lod, uOpacity: this.foamOpacity },
        vertexShader: GL.BUBBLE_VERT, fragmentShader: GL.BUBBLE_FRAG, ...ADD,
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = -7;
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    });
    this._pickSpecimens(here);
  }

  /** Position (map units) of bubble i of size class k. */
  _where(k, i, out) {
    const p = this.pattern.pos;
    return out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix3(this.rot[k]).multiplyScalar(this.unit[k]);
  }

  /**
   * Name a few bubbles near ours, one of each kind, so there is something to fly to and read about.
   * @param {Uint8Array[]} present present[m][i]: is bubble i there in the class with m classes above it
   */
  _pickSpecimens(present) {
    const K = FOAM.classes, P = this.pattern, v = new THREE.Vector3(), taken = new Set();
    for (const spec of SPECIMENS) {
      let best = null;
      for (let k = 0; k < K; k++) {
        if (this.unit[k] * 2 < spec.size[0] * RC || this.unit[k] > spec.size[1] * RC) continue;
        const here = present[K - 1 - k];
        for (let i = 0; i < P.n; i++) {
          if (!here[i] || taken.has(k * 1e6 + i) || Math.hypot(P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]) > FOAM.core) continue;
          const R = P.radius[i] * this.unit[k], type = P.kind[i * 4], j = P.partner[i];
          if (R < spec.size[0] * RC || R > spec.size[1] * RC) continue;
          if (spec.kind >= 0 && type !== spec.kind) continue;
          if (spec.clean && j >= 0) continue;
          if (spec.crunched && !(P.kind[i * 4 + 3] < 0.85 && P.kind[i * 4 + 3] > 0.45)) continue;
          if (spec.collided) {
            // a clear pair: each the other's partner (so one plane cuts both), about the same
            // size, overlapping only a little, in two different vacua neither of which is ours
            if (!(j >= 0 && here[j] && P.partner[j] === i) || type === 3 || P.kind[j * 4] === 3 || P.kind[j * 4] === type) continue;
            if (Math.max(P.radius[j] / P.radius[i], P.radius[i] / P.radius[j]) > 1.45) continue;
            if (![i, j].every((b) => P.plane[b * 4 + 3] > 0.45 && P.plane[b * 4 + 3] < 0.9)) continue;
          }
          const dist = this._where(k, i, v).length();
          // the nearest that qualifies, and not on top of one already named
          if (this.objects.some((o) => o.map.distanceTo(v) < 1.6 * (o.radius + R))) continue;
          if (!best || dist < best.dist) best = { k, i, dist, R, type, map: v.clone() };
        }
      }
      if (!best) continue;
      taken.add(best.k * 1e6 + best.i);
      const kindDef = BUBBLE_KINDS[Math.max(best.type, 0)], def = { ...kindDef, ...spec };
      const width = best.R / RC, stats = [...def.stats];
      let viewDir;
      if (spec.collided) {
        // the pair as one thing to look at: centred between them, and met from the side
        const j = P.partner[best.i], axis = this._where(best.k, j, new THREE.Vector3()).sub(best.map);
        const gap = axis.length(), Rj = P.radius[j] * this.unit[best.k];
        axis.divideScalar(gap);
        best.map.addScaledVector(axis, (gap + Rj - best.R) / 2);
        best.R = 0.9 * (gap + Rj + best.R) / 2;
        viewDir = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? UP : RIGHT).normalize().addScaledVector(axis, 0.18).normalize();
        taken.add(best.k * 1e6 + j);
      } else stats.push(["Width on this map", `${width >= 10 ? Math.round(width) : width.toFixed(1)} × our bubble`], ["Formed", width > 1 ? "before our bubble" : "after our bubble"]);
      this.objects.push({
        id: "bubble:" + spec.key, name: def.name, label: def.label, type: "bubble", isCosmic: true, tier: 0, color: kindDef.color,
        ly: Float64Array.from([best.map.x * GLY, best.map.y * GLY, best.map.z * GLY]), radiusLy: best.R * GLY,
        map: best.map, radius: best.R, viewDir,
        typeLabel: "Hypothetical bubble universe", info: def.info, credit: BUBBLE_CREDIT, statRows: stats,
        onScreen: { x: 0, y: 0, inFront: false, px: 0 }, labelAlpha: 0,
      });
    }
  }

  // --------------------------------------------------------------------------- our bubble
  _buildOurs() {
    // light of the galaxies against map radius, out to the shell where the plasma begins
    const N = 128, lut = new Uint16Array(N * 4), edge = BUBBLE.recombination;
    for (let i = 0; i < N; i++) {
      const r = ((i + 0.5) / N) * edge, c = starlight(mapScaleFactor(r)), k = 0.2 * squeeze(r);
      for (let ch = 0; ch < 3; ch++) lut[i * 4 + ch] = THREE.DataUtils.toHalfFloat(c[ch] * k);
      lut[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    const tex = new THREE.DataTexture(lut, N, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const quad = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.setAttribute("aCenter", new THREE.InstancedBufferAttribute(new Float32Array(3), 3));
    geo.setAttribute("aRadius", new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
    geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array([9, 0, 2, 2]), 4));
    geo.setAttribute("aPlane", new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 2]), 4));
    geo.setAttribute("aMask", new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
    geo.instanceCount = 1;
    this.oursUniforms = {
      ...this.common, uRot: { value: new THREE.Matrix3() }, uUnit: { value: RC }, uAbove: { value: 0 }, uBall: { value: 1 },
      uLod: { value: new THREE.Vector4(0, 0, 1, 0) }, uOpacity: { value: 0 },
      tStarlight: { value: tex }, uShell: { value: new THREE.Vector2(BUBBLE.recombination / BUBBLE.wall, BUBBLE.bigBang / BUBBLE.wall) }, uCore: { value: 0 },
    };
    this.ours = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.oursUniforms, vertexShader: GL.BUBBLE_VERT, fragmentShader: GL.OUR_BUBBLE_FRAG, ...ADD }));
    this.ours.frustumCulled = false;
    this.ours.renderOrder = -7;
    this.ours.visible = false;
    this.scene.add(this.ours);
  }

  /** Our bubble as a dot, for when the view is so wide that it is smaller than a pixel. */
  _buildMarker() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array([1.0, 0.82, 0.5]), 3));
    geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array([RC]), 1));
    geo.setAttribute("detail", new THREE.BufferAttribute(new Float32Array([1]), 1));
    this.markerUniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uMinPx: { value: 3.4 } };
    this.marker = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: this.markerUniforms, vertexShader: GL.GALAXY_DOT_VERT, fragmentShader: GL.GALAXY_POINTS_FRAG, ...ADD }));
    this.marker.frustumCulled = false;
    this.marker.renderOrder = -6;
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  /**
   * Galaxies past our horizon, out to the shell where the first ones are only just forming.
   * A statistical stand-in: on these scales the universe is smooth, so they are scattered
   * evenly, in small clumps, and coloured by the age the map shows at each radius.
   */
  _buildGalaxies() {
    const rnd = mulberry(4649), n = Math.round(230000 * this.q);
    const inner = 0.86 * UNIVERSE_RADIUS_LY, outer = mapRadius(lookbackDistance(1 / 30));
    // more points where there is more light, each of them brighter by the same factor again
    const weigh = (r) => {
      const light = starlight(mapScaleFactor(r)), lum = Math.max(light[0], light[1], light[2], 1e-6);
      return { light, lum, w: smoothstep(inner, UNIVERSE_RADIUS_LY, r) * squeeze(r) * Math.sqrt(lum) };
    };
    let top = 0;
    for (let i = 0; i <= 200; i++) top = Math.max(top, weigh(inner + ((outer - inner) * i) / 200).w);
    const geo = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["color", 3], ["size", 1]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.galaxyFill = { n, filled: 0, rnd, weigh, top, inner, outer };
    this.galaxyUniforms = { uPixelRatio: this.shared.uPixelRatio, uPointScale: this.shared.uPointScale, uOpacity: { value: 0 }, uNearFade: { value: 8e9 }, uSizeScale: { value: 1 } };
    this.galaxies = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: this.galaxyUniforms, vertexShader: GL.GALAXY_POINTS_VERT, fragmentShader: GL.GALAXY_POINTS_FRAG, ...ADD }));
    this.galaxies.frustumCulled = false;
    this.galaxies.renderOrder = -1;
    this.galaxies.visible = false;
    this.scene.add(this.galaxies);
  }

  /** Scatter more of those galaxies, for up to `budgetMs`: a little each frame, so nothing stutters. */
  _growGalaxies(budgetMs) {
    const g = this.galaxyFill, { rnd, n } = g, a = this.galaxies.geometry.attributes;
    const pos = a.position.array, col = a.color.array, size = a.size.array;
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
    const t0 = performance.now(), from = g.filled;
    let filled = from;
    while (filled < n) {
      for (let tries = 0; tries < 300 && filled < n; tries++) {
        const r = g.outer * Math.cbrt(rnd());
        if (r < g.inner) continue;
        const w = g.weigh(r);
        if (rnd() * g.top > w.w) continue;
        const u = rnd() * 2 - 1, az = rnd() * TAU, s = Math.sqrt(1 - u * u);
        const x = r * s * Math.cos(az), y = r * u, z = r * s * Math.sin(az), k = 0.05 / Math.sqrt(w.lum);
        for (let m = 1 + Math.floor(rnd() * 4); m > 0 && filled < n; m--, filled++) {
          pos[filled * 3] = x + gauss() * 1.3e9; pos[filled * 3 + 1] = y + gauss() * 1.3e9; pos[filled * 3 + 2] = z + gauss() * 1.3e9;
          // mostly broad, faint puffs (the smooth glow of countless galaxies), a few small bright ones (its grain)
          const wide = 1.5e9 + 5e9 * rnd() ** 2, f = k * (0.45 + 0.55 * rnd()) * (1.6e9 / wide) ** 2;
          col[filled * 3] = w.light[0] * f; col[filled * 3 + 1] = w.light[1] * f; col[filled * 3 + 2] = w.light[2] * f;
          size[filled] = wide;
        }
      }
      if (performance.now() - t0 > budgetMs) break;
    }
    for (const attr of [a.position, a.color, a.size]) {
      attr.addUpdateRange?.(from * attr.itemSize, (filled - from) * attr.itemSize);
      attr.needsUpdate = true;
    }
    this.galaxies.geometry.setDrawRange(0, filled);
    g.filled = filled;
    if (filled >= n) this.galaxyFill = null;
  }

  // --------------------------------------------------------------------------- captions
  _buildCaptions() {
    // text set against the rim of a shell of our bubble, at `angle` degrees round from the right
    this.captions = [
      { text: "Observable universe", radius: UNIVERSE_RADIUS_LY / GLY, angle: 34 },
      { text: "Big Bang, still under way", radius: BUBBLE.bigBang / GLY, angle: 50 },
      { text: "Still inflating", radius: 0.75 * RC, angle: 63, zone: true },
      { text: "Wall of our bubble", radius: RC, angle: 76 },
      { text: "Our universe · you are here", radius: 0 },
    ].map((c) => ({ ...c, x: 0, y: 0, alpha: 0 }));
  }

  // --------------------------------------------------------------------------- per frame
  /** How much of a bubble (centre relative to the camera, radius) the foam shows: the shader's rules. */
  _shown(rel, R) {
    const scale = this.common.uScale.value, D = rel.length();
    const back = Math.max((D > R ? D : R - D) - scale, 0) / (FOAM.haze * scale);
    const close = smoothstep(0.12, 0.4, Math.abs(D - R) / scale);
    return smoothstep(FOAM.lod[0], FOAM.lod[1], R / scale) * Math.exp(-back * back) * (1 + (close - 1) * smoothstep(1, 2, rel.distanceTo(this.subject) / R));
  }

  /**
   * @param {object} view     shared view state (camera orientation, viewport)
   * @param {Float64Array} camLy camera position relative to the Sun, light-years
   * @param {Float64Array} pivotLy what the camera is looking at, same frame and units
   */
  update(view, camLy, pivotLy) {
    const d = Math.hypot(camLy[0], camLy[1], camLy[2]);
    const cam = this.cam.set(camLy[0] / GLY, camLy[1] / GLY, camLy[2] / GLY);
    const scale = Math.max(this.subject.set((pivotLy[0] - camLy[0]) / GLY, (pivotLy[1] - camLy[1]) / GLY, (pivotLy[2] - camLy[2]) / GLY).length(), 1e-9);
    this.common.uScale.value = scale;

    // The view from 150 billion light-years, the observable universe alone in the dark, is left
    // as it was: what surrounds it comes up only as you pull back farther.
    const wide = logstep(2.5e12, 7e12, d);     // our bubble itself is getting small
    const galA = logstep(1.7e11, 2.9e11, d) * (1 - wide);
    // scattered a little each frame, starting well before they are needed
    if (!this.galaxies && d > 6e10) this._buildGalaxies();
    if (this.galaxyFill) this._growGalaxies(galA > 0.002 ? 8 : 3);
    if (this.galaxies) {
      // from close by each puff is drawn smaller (and a little brighter), or the nearest
      // would swell into a fog over everything
      const fine = clamp(d / 4.6e11, 0.3, 1);
      this.galaxies.visible = galA > 0.002;
      this.galaxyUniforms.uSizeScale.value = fine;
      this.galaxyUniforms.uOpacity.value = galA / fine;
      this.galaxies.position.set(-camLy[0], -camLy[1], -camLy[2]);
    }
    const oursA = logstep(1.9e11, 3.4e11, d);
    this.ours.visible = oursA > 0.002;
    this.oursUniforms.uOpacity.value = oursA;
    this.oursUniforms.uCore.value = wide;

    const foamA = logstep(2.4e11, 6e11, d);
    this.foamOpacity.value = foamA;
    this.alpha = foamA;
    for (let k = 0; k < this.foam.length; k++) this.foam[k].visible = foamA > 0.002 && 2 * this.unit[k] > FOAM.lod[0] * scale;
    this.marker.visible = foamA > 0.002;
    this.markerUniforms.uOpacity.value = foamA;
    this.marker.position.set(-cam.x, -cam.y, -cam.z);
    this.visible = oursA > 0.002;
    if (!this.visible) { for (const c of this.captions) c.alpha = 0; for (const o of this.objects) o.labelAlpha = 0; return; }

    // captions round our bubble
    const ps = view.pixelScale, D = Math.max(cam.length(), 1e-9);
    _v.copy(cam).negate().applyQuaternion(view.camQuatInv);
    const front = _v.z < 0, cx = view.width / 2 + (_v.x / -_v.z) * ps, cy = view.height / 2 - (_v.y / -_v.z) * ps;
    const wallPx = D > RC * 1.02 ? (RC / Math.sqrt(D * D - RC * RC)) * ps : 1e5;
    this.oursScreen = { x: cx, y: cy, px: wallPx, inFront: front };
    for (const c of this.captions) {
      c.alpha = 0;
      if (!front) continue;
      if (c.radius === 0) {
        c.x = cx; c.y = cy; c.offset = Math.min(wallPx, 30);
        c.alpha = foamA * (1 - smoothstep(26, 50, wallPx));
        continue;
      }
      if (D < c.radius * 1.04) continue;
      const px = (c.radius / Math.sqrt(D * D - c.radius * c.radius)) * ps, a = (c.angle * Math.PI) / 180;
      c.x = cx + px * Math.cos(a); c.y = cy - px * Math.sin(a); c.offset = 0;
      c.alpha = (c.zone ? Math.min(oursA, foamA) : oursA) * smoothstep(c.zone ? 90 : 30, c.zone ? 150 : 54, px) * (1 - smoothstep(0.55, 0.8, px / Math.hypot(view.width, view.height)));
    }

    // named bubbles: where they are on screen, and whether the foam is showing them at all
    for (const o of this.objects) {
      const rel = _w.copy(o.map).sub(cam), s = o.onScreen;
      _v.copy(rel).applyQuaternion(view.camQuatInv);
      s.inFront = _v.z < 0;
      s.px = (o.radius / Math.max(rel.length(), 1e-9)) * ps;
      if (s.inFront) { s.x = view.width / 2 + (_v.x / -_v.z) * ps; s.y = view.height / 2 - (_v.y / -_v.z) * ps; }
      o.shown = foamA * this._shown(rel, o.radius);
      o.labelAlpha = s.inFront ? o.shown * smoothstep(9, 16, s.px) * (1 - smoothstep(view.height * 0.5, view.height * 0.9, s.px)) : 0;
    }
  }

  /** The named bubble under the cursor, or our own bubble (as the place to view it from). */
  pick(x, y) {
    if (!this.visible) return null;
    let best = null, bestD = Infinity;
    for (const o of this.objects) {
      const s = o.onScreen;
      if (!s.inFront || o.shown < 0.3 || s.px < 6) continue;
      const dist = Math.hypot(s.x - x, s.y - y);
      if (dist < clamp(s.px, 12, 260) && dist < bestD) { bestD = dist; best = o.id; }
    }
    if (best) return best;
    const s = this.oursScreen;
    return s?.inFront && this.alpha > 0.5 && s.px < 220 && Math.hypot(s.x - x, s.y - y) < Math.max(s.px, 12) ? "place:bubble" : null;
  }
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
