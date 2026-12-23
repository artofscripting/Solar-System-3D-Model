// Pulsars inside the Milky Way: spinning neutron stars at their real 3-D positions, drawn as a
// hot flashing point of light with twin searchlight beams and co-rotating magnetic field lines.
//
// From afar each is a single blue-white spark that pulses as a beam sweeps past our line of
// sight; fly in close and the volumetric beams and the dipole field appear, turning at a rate
// set by the star's real rotation period (slowed to something the eye can follow). The spin and
// beam orientations are not measured for most pulsars, so they are drawn schematically — but the
// geometry is arranged so the beam really does cross our sight line, the way an observed pulsar's
// must. The positions, distances and timing are real.
//
// `kind`:  young (fresh from a supernova) | normal | millisecond (ancient, spun back up).
// `period`: rotation period in seconds. `color`: approximate blue-white hue.

import * as THREE from "three";
import { dirFromRaDec } from "../core/astro.js";
import { TAU, logstep, smoothstep } from "../core/units.js";
import { PULSARS, PULSAR_KIND_LABEL } from "../data/pulsars.js";
import { PULSAR_STAR_VERT, PULSAR_STAR_FRAG, PULSAR_BEAM_VERT, PULSAR_BEAM_FRAG } from "./shaders.js";

const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };
const BEAM_LEN = 1.6;          // beam length, light-years (a schematic shaft, like the black-hole jets)
const BEAM_CORE_R = 0.04;      // beam half-width at the star
const BEAM_TIP_R = 0.3;        // beam half-width at the tip (the flare)
const FIELD_L = [0.42, 0.72];  // magnetic-field-line shell radii, light-years
const hashString = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** A rotation period (seconds) mapped to a visible spin rate (rad/s): fast pulsars spin fastest,
 *  but all are kept within a range the eye can follow. */
function vizRate(period) {
  const vizPeriod = Math.min(4.5, Math.max(0.8, 0.8 + period * 3.5));
  return TAU / vizPeriod;
}

/** A camera-facing beam as a quad strip: `along` runs 0→1 star→tip, `side` -1→1 across. The
 *  billboarding and flare happen in the vertex shader; these positions are only for bounds. */
function beamGeometry(segments = 14) {
  const pos = [], along = [], side = [];
  for (let i = 0; i <= segments; i++) {
    const a = i / segments;
    pos.push(-0.1, -a * BEAM_LEN, 0, 0.1, -a * BEAM_LEN, 0);
    along.push(a, a); side.push(-1, 1);
  }
  const idx = [];
  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("along", new THREE.BufferAttribute(new Float32Array(along), 1));
  geo.setAttribute("side", new THREE.BufferAttribute(new Float32Array(side), 1));
  geo.setIndex(idx);
  return geo;
}

/** Dipole field lines around +y: a set of shells × azimuths, each line r = L·sin²θ. */
function fieldLineGeometry() {
  const pts = [], M = 30, thetaMin = 0.28, az = 6;
  for (const L of FIELD_L) {
    for (let a = 0; a < az; a++) {
      const phi = (a / az) * TAU;
      let px = 0, py = 0, pz = 0, have = false;
      for (let t = 0; t <= M; t++) {
        const theta = thetaMin + (Math.PI - 2 * thetaMin) * (t / M);
        const r = L * Math.sin(theta) ** 2, perp = r * Math.sin(theta);
        const x = perp * Math.cos(phi), y = r * Math.cos(theta), z = perp * Math.sin(phi);
        if (have) pts.push(px, py, pz, x, y, z);
        px = x; py = y; pz = z; have = true;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
  return geo;
}

export class Pulsars {
  constructor({ scene, shared, settings }) {
    this.scene = scene;
    this.settings = settings;
    this.objects = [];
    this.time = 0;

    const n = PULSARS.length;
    const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), size = new Float32Array(n);
    this.flashArr = new Float32Array(n);
    const d = new Float64Array(3);

    this.beamGroup = new THREE.Group();
    this.beamGroup.visible = false;
    scene.add(this.beamGroup);
    this.beams = [];
    this._beamGeo = beamGeometry();
    this._fieldGeo = fieldLineGeometry();

    PULSARS.forEach((o, i) => {
      dirFromRaDec(o.ra, o.dec, d);
      const ly = [d[0] * o.dist, d[1] * o.dist, d[2] * o.dist];
      pos.set(ly, i * 3);
      color.set(o.color, i * 3);
      size[i] = BEAM_LEN * 0.018; // the star is a point; a floor in the shader keeps it visible

      const obj = {
        id: "pulsar:" + o.name, name: o.name, type: "pulsar", isCosmic: true, kind: o.kind, color: o.color,
        ly: Float64Array.from(ly), radiusLy: BEAM_LEN, dist: o.dist, tier: o.tier, period: o.period, psr: o.psr,
        info: o.info ?? { description: `${o.name} is a ${(PULSAR_KIND_LABEL[o.kind] || "pulsar").toLowerCase()} about ${o.dist.toLocaleString()} light-years away.`, facts: [] },
        stats: { distance: o.dist, kind: PULSAR_KIND_LABEL[o.kind] || "pulsar" },
      };
      this.objects.push(obj);
      // (a magnetar turns slowly enough to be shown at its true rate)
      this._buildBeams(obj, ly, o.kind === "magnetar" ? TAU / o.period : vizRate(o.period));
    });

    const geo = new THREE.BufferGeometry();
    // positions are rewritten every frame relative to the camera (see update): thousands of
    // light-years out, a single-precision position from the Sun is good only to a few AU
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("flash", new THREE.BufferAttribute(this.flashArr, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = {
      uPixelRatio: shared.uPixelRatio, uPointScale: shared.uPointScale,
      uOpacity: { value: 0 }, uMinPx: { value: 2.8 },
    };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: PULSAR_STAR_VERT, fragmentShader: PULSAR_STAR_FRAG, ...ADD,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = -2;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** The co-rotating magnetosphere for one pulsar: spin axis, twin beams and dipole field lines.
   *  The spin axis is tilted so the magnetic axis sweeps through our line of sight, as a pulsar
   *  we can see must. */
  _buildBeams(obj, ly, rate) {
    const h = hashString(obj.name);
    const rnd = (seed) => { let a = (h + seed * 0x9e3779b9) >>> 0; a = Math.imul(a ^ (a >>> 15), 1 | a); return ((a ^ (a >>> 13)) >>> 0) / 4294967296; };
    const los = new THREE.Vector3(ly[0], ly[1], ly[2]).normalize();
    const ref = Math.abs(los.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const e1 = new THREE.Vector3().crossVectors(ref, los).normalize();
    const e2 = new THREE.Vector3().crossVectors(los, e1);
    const misalign = 0.5 + rnd(1) * 0.45;      // magnetic axis offset from the spin axis (~29-54°)
    const tilt = misalign * (0.55 + rnd(2) * 0.35); // spin-axis angle from the line of sight (< misalign)
    const az = rnd(3) * TAU;
    const spinAxis = los.clone().multiplyScalar(Math.cos(tilt))
      .addScaledVector(e1, Math.sin(tilt) * Math.cos(az))
      .addScaledVector(e2, Math.sin(tilt) * Math.sin(az)).normalize();

    const axisFrame = new THREE.Object3D();
    axisFrame.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spinAxis);
    const spinner = new THREE.Object3D();
    axisFrame.add(spinner);
    this.beamGroup.add(axisFrame);

    // magnetic axis in the spinner frame, tilted from the spin axis (+y) by `misalign`
    const magDir = new THREE.Vector3(Math.sin(misalign), Math.cos(misalign), 0);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(obj.color[0], obj.color[1], obj.color[2]) },
        uOpacity: { value: 0 }, uLength: { value: BEAM_LEN }, uCoreR: { value: BEAM_CORE_R },
        uTipR: { value: BEAM_TIP_R }, uTime: { value: 0 }, uSeed: { value: rnd(4) * 50 },
      },
      vertexShader: PULSAR_BEAM_VERT, fragmentShader: PULSAR_BEAM_FRAG, side: THREE.DoubleSide, ...ADD,
    });
    for (const s of [1, -1]) {
      const mesh = new THREE.Mesh(this._beamGeo, beamMat);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), magDir.clone().multiplyScalar(s));
      mesh.frustumCulled = false;
      mesh.renderOrder = -3;
      spinner.add(mesh);
    }

    // dipole field lines, symmetric about the magnetic axis, co-rotating with the spinner
    const magFrame = new THREE.Object3D();
    magFrame.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), magDir);
    const fieldMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(obj.color[0] * 0.6, obj.color[1] * 0.7, 1.0),
      transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const field = new THREE.LineSegments(this._fieldGeo, fieldMat);
    field.frustumCulled = false;
    field.renderOrder = -3;
    magFrame.add(field);
    spinner.add(magFrame);

    this.beams.push({ obj, axisFrame, spinner, magDir, beamMat, fieldMat, rate });
  }

  /** @param {Float64Array} camLy camera position relative to the Sun, light-years */
  update(view, camLy, dt) {
    this.time += dt;
    const dSun = Math.hypot(camLy[0], camLy[1], camLy[2]);
    // part of the galaxy's deep-sky layer: present from the stellar neighbourhood out to where
    // the whole galaxy becomes a smudge far below
    const on = this.settings.pulsars ? 1 : 0;
    const a = on * (1 - logstep(1.5e5, 1.2e6, dSun));
    this.uniforms.uOpacity.value = a * 0.85;
    this.points.visible = a > 0.003;
    this.visible = this.points.visible;
    const posAttr = this.points.geometry.attributes.position;
    this.layerAlpha = a;
    this.beamGroup.visible = on > 0 && this.visible;

    this.beams.forEach((b, i) => {
      const o = b.obj;
      const rx = o.ly[0] - camLy[0], ry = o.ly[1] - camLy[1], rz = o.ly[2] - camLy[2];
      const s = o.onScreen ?? (o.onScreen = { x: 0, y: 0, inFront: false, px: 0 });
      posAttr.setXYZ(i, rx, ry, rz);
      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      s.inFront = _v.z < 0;
      o.distLy = Math.hypot(rx, ry, rz);
      s.px = (o.radiusLy / Math.max(o.distLy, 1e-6)) * view.pixelScale;
      if (s.inFront) {
        s.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
        s.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
      }

      // spin continuously (so the flash timing never jumps), then read the beam direction and
      // flare the star as it points toward the camera
      b.spinner.rotation.y = this.time * b.rate;
      _v2.copy(b.magDir).applyQuaternion(b.spinner.quaternion).applyQuaternion(b.axisFrame.quaternion);
      const inv = 1 / Math.max(o.distLy, 1e-9);
      const cosA = Math.abs(_v2.x * -rx * inv + _v2.y * -ry * inv + _v2.z * -rz * inv);
      this.flashArr[i] = Math.pow(smoothstep(0.82, 1.0, cosA), 1.4) * 1.6;
      // a magnetar now and then lets go a giant flare: a blinding spike, then a tail that throbs with its spin
      const magnetar = o.kind === "magnetar", since = magnetar ? this.time % 48 : 99;
      if (since < 9) this.flashArr[i] += (since < 0.25 ? 6 : 2.2 * Math.exp(-since * 0.5) * (0.55 + 0.45 * cosA));

      // beams and field lines resolve only when you are near enough. They are drawn light-years
      // long so they can be seen at all; around a pulsar whose planets are shown (they orbit
      // within an AU of it) that schematic steps aside as you close in.
      const beamA = on * (1 - smoothstep(90, 650, o.distLy)) * (o.system ? logstep(0.004, 0.05, o.distLy) : 1);
      b.axisFrame.visible = beamA > 0.004;
      if (b.axisFrame.visible) {
        b.axisFrame.position.set(rx, ry, rz);
        b.beamMat.uniforms.uOpacity.value = beamA * 0.6;
        b.beamMat.uniforms.uTime.value = this.time;
        b.fieldMat.opacity = on * (1 - smoothstep(55, 340, o.distLy)) * (magnetar ? 0.75 : 0.3) * (o.system ? logstep(0.004, 0.05, o.distLy) : 1);
      }
    });
    if (this.visible) { this.points.geometry.attributes.flash.needsUpdate = true; posAttr.needsUpdate = true; }
  }

  pick(x, y, maxPx = 14) {
    if (!this.visible) return null;
    let best = null, bestD = maxPx;
    for (const o of this.objects) {
      const s = o.onScreen;
      if (!s?.inFront) continue;
      const r = Math.max(s.px, maxPx);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < r && d < bestD + r) { bestD = d; best = o; }
    }
    return best;
  }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
