// The stellar neighbourhood: ~110,000 real stars (HYG catalogue) at their true 3-D positions,
// the Milky Way's glow as a sky panorama, and constellation figures.
//
// Positions are in light-years relative to the Sun. Because brightness is recomputed from the
// camera's actual location, this one point cloud is both the night sky seen from Earth and
// the local star field you fly through on the way out of the galaxy.

import * as THREE from "three";
import { EQ_TO_THREE, GALAXY_LOCAL_TO_THREE, dirFromRaDec, mat3, quatFromMat3 } from "../core/astro.js";
import { LY, LY_PER_PC, R_SUN, logstep } from "../core/units.js";
import { SKY_FRAG, SKY_VERT, STAR_FRAG, STAR_VERT } from "./shaders.js";

/** B-V colour index -> linear RGB (piecewise fit to blackbody colours, lightly saturated). */
export function bvToRgb(bv) {
  bv = Math.max(-0.4, Math.min(2.0, bv));
  let r, g, b, t;
  if (bv < 0) { t = (bv + 0.4) / 0.4; r = 0.61 + 0.11 * t + 0.1 * t * t; }
  else if (bv < 0.4) { t = bv / 0.4; r = 0.83 + 0.17 * t; }
  else r = 1;
  if (bv < 0) { t = (bv + 0.4) / 0.4; g = 0.7 + 0.07 * t + 0.1 * t * t; }
  else if (bv < 0.4) { t = bv / 0.4; g = 0.87 + 0.11 * t; }
  else if (bv < 1.6) { t = (bv - 0.4) / 1.2; g = 0.98 - 0.16 * t; }
  else { t = (bv - 1.6) / 0.4; g = 0.82 - 0.5 * t * t; }
  if (bv < 0.4) b = 1;
  else if (bv < 1.5) { t = (bv - 0.4) / 1.1; b = 1 - 0.47 * t + 0.1 * t * t; }
  else if (bv < 1.94) { t = (bv - 1.5) / 0.44; b = 0.63 - 0.6 * t * t; }
  else b = 0;
  // push away from white a little: star colours are subtle and wash out under bloom
  const m = (r + g + b) / 3, k = 1.45;
  return [Math.max(0, m + (r - m) * k), Math.max(0, m + (g - m) * k), Math.max(0, m + (b - m) * k)];
}

/** Effective temperature from B-V (Ballesteros 2012), kelvin. */
export const bvToKelvin = (bv) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));

export class Stars {
  constructor({ scene, shared, settings }) {
    this.scene = scene;
    this.settings = settings;
    this.shared = shared;
    this.named = [];
    this.byName = new Map();
    this.constellationNames = {};
    this.uniforms = {
      uCamOffset: { value: new THREE.Vector3() }, uPixelRatio: shared.uPixelRatio,
      uMagLimit: { value: settings.magLimit }, uBrightness: { value: 1 }, uOpacity: { value: 1 }, uSizeScale: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });

    // The Sun as a star, for when you are far enough away that it is just another point of light.
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(bvToRgb(0.656)), 3));
    g.setAttribute("absMag", new THREE.BufferAttribute(new Float32Array([4.83]), 1));
    this.sunUniforms = { ...this.uniforms, uOpacity: { value: 0 } };
    this.sunPoint = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.sunUniforms, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.sunPoint.frustumCulled = false;
    this.sunPoint.renderOrder = -5;
    scene.add(this.sunPoint);
  }

  async load(dataBase = "data/") {
    const [bin, names, cons] = await Promise.all([
      fetch(dataBase + "stars.bin").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("stars.bin")))),
      fetch(dataBase + "starnames.json").then((r) => r.json()).catch(() => []),
      fetch(dataBase + "constellations.json").then((r) => r.json()).catch(() => []),
    ]);
    const n = Math.floor(bin.byteLength / 16);
    const dv = new DataView(bin);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n), bvs = new Float32Array(n);
    const v = new Float64Array(3);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      mat3.apply(EQ_TO_THREE, [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)], v);
      pos[i * 3] = v[0] * LY_PER_PC; pos[i * 3 + 1] = v[1] * LY_PER_PC; pos[i * 3 + 2] = v[2] * LY_PER_PC;
      mag[i] = dv.getInt16(o + 12, true) / 100;
      const bv = dv.getInt16(o + 14, true) / 1000;
      bvs[i] = bv;
      col.set(bvToRgb(bv), i * 3);
    }
    this.count = n;
    this.positions = pos;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("absMag", new THREE.BufferAttribute(mag, 1));
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -6;
    this.scene.add(this.points);

    for (const c of cons) this.constellationNames[c.id] = c.name;
    this.named = names.filter((s) => s.i < n).map((s) => {
      const i = s.i, bv = bvs[i];
      const lum = s.lum ?? Math.pow(10, (4.83 - mag[i]) / 2.5);
      const kelvin = bvToKelvin(bv);
      const star = {
        id: "star:" + s.n, name: s.n, type: "starobj", isCosmic: true, index: i,
        ly: new Float64Array([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]),
        absMag: mag[i], appMag: s.mag, bv, kelvin, lum,
        // Stefan-Boltzmann: R/Rsun = sqrt(L) * (Tsun/T)^2
        radius: R_SUN * Math.sqrt(Math.max(lum, 1e-6)) * Math.pow(5772 / kelvin, 2),
        distanceLy: s.d, spectral: s.sp, constellation: this.constellationNames[s.con] ?? s.con, designation: s.bf,
        color: bvToRgb(bv),
      };
      this.byName.set(s.n.toLowerCase(), star);
      return star;
    });
    this._buildConstellations(cons);
    return this;
  }

  _buildSky(assets) {
    this.skyUniforms = { uMap: { value: assets.solid(0, 0, 0) }, uOpacity: { value: 1 }, uGain: { value: 0.9 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const q = quatFromMat3(GALAXY_LOCAL_TO_THREE);
    this.sky.quaternion.set(q[0], q[1], q[2], q[3]);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    assets.load("milkyway_pano.jpg").then((t) => t && (this.skyUniforms.uMap.value = t));
  }

  _buildConstellations(cons) {
    const verts = [];
    const d = new Float64Array(3);
    this.constellations = [];
    for (const c of cons) {
      for (const line of c.lines) {
        for (let k = 0; k + 3 < line.length; k += 2) {
          dirFromRaDec(line[k], line[k + 1], d); verts.push(d[0], d[1], d[2]);
          dirFromRaDec(line[k + 2], line[k + 3], d); verts.push(d[0], d[1], d[2]);
        }
      }
      if (c.pos) this.constellations.push({ name: c.name, dir: Float64Array.from(dirFromRaDec(c.pos[0], c.pos[1])) });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
    this.conUniforms = { uOpacity: { value: 0 } };
    this.conLines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
      uniforms: this.conUniforms,
      vertexShader: /* glsl */ `void main() { vec4 p = projectionMatrix * viewMatrix * vec4(position, 0.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `precision highp float; uniform float uOpacity; void main() { gl_FragColor = vec4(vec3(0.32, 0.5, 0.85) * uOpacity, 1.0); }`,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.conLines.frustumCulled = false;
    this.conLines.renderOrder = -4;
    this.conLines.visible = false;
    this.scene.add(this.conLines);
  }

  /**
   * @param {Float64Array} camLy camera position relative to the Sun, light-years
   * @param {number} skyHold 0..1: keep the Milky Way panorama even far from the Sun (see blackholes.js)
   * @param {number} stage 0..1: a nebula's photograph holds the view; the panorama, which is the
   *   sky of home standing in for the sky of wherever this is, is turned down behind it
   */
  update(camLy, skyHold = 0, stage = 0) {
    const d = Math.hypot(camLy[0], camLy[1], camLy[2]);
    this.uniforms.uCamOffset.value.set(camLy[0], camLy[1], camLy[2]);
    this.uniforms.uMagLimit.value = this.settings.magLimit;
    // the catalogue only reaches a few thousand light-years: let it go as the galaxy takes over
    const op = 1 - logstep(9e3, 7e4, d);
    this.uniforms.uOpacity.value = op;
    if (this.points) this.points.visible = op > 0.002;
    const sunOp = logstep(0.03, 0.8, d) * op;
    this.sunUniforms.uOpacity.value = sunOp;
    this.sunPoint.visible = sunOp > 0.002;
    if (this.sky) {
      const s = (this.settings.milkyWay ? 1 : 0) * Math.max(1 - logstep(700, 6000, d), skyHold * 0.8) * (1 - 0.6 * stage);
      this.skyUniforms.uOpacity.value = s;
      this.sky.visible = s > 0.002;
    }
    if (this.conLines) {
      // constellations are a view from home: they come apart within a few light-years
      const c = (this.settings.constellations ? 0.55 : 0) * (1 - logstep(0.6, 6, d));
      this.conUniforms.uOpacity.value = c;
      this.conLines.visible = c > 0.002;
      this.constellationAlpha = c / 0.55;
    }
    this.dSunLy = d;
  }

  /** Apparent magnitude of a named star from the camera. */
  apparentMag(star, camLy) {
    const dx = star.ly[0] - camLy[0], dy = star.ly[1] - camLy[1], dz = star.ly[2] - camLy[2];
    const d = Math.max(Math.hypot(dx, dy, dz), 1e-9);
    return star.absMag + 5 * Math.log10(d / 32.6156);
  }
}

export { LY };
