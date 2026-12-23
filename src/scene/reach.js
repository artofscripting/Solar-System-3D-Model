// How far the Sun reaches, and how far we do.
//
//   The heliosphere   the bubble the solar wind blows in the thin gas between the stars. Two
//                     surfaces are drawn: the termination shock, where the wind abruptly slows,
//                     and the heliopause, where it stops and interstellar space begins. Both
//                     Voyagers have crossed both: the shock at 94 and 84 AU, the heliopause at
//                     121.6 AU (Voyager 1, 2012) and 119 AU (Voyager 2, 2018). Those four
//                     crossings, 30-odd degrees either side of the bubble's nose, fix the sizes
//                     used here. The nose points into the interstellar wind, toward ecliptic
//                     longitude 255, latitude +5. Everything else about the shape is a model:
//                     nobody knows how long the tail is, or whether there is one.
//   The radio bubble  a sphere whose radius in light-years is the number of years since the
//                     first radio transmissions (1895). It follows the clock. It marks how far
//                     our signals have had time to travel, not how far they could be heard.
//
// Both are drawn as thin shells that glow where the line of sight grazes them, so they read as
// bubbles from outside and vanish from within.

import * as THREE from "three";
import { AU, DEG, LY, TAU, logstep, smoothstep } from "../core/units.js";
import { SHELL_FRAG, SHELL_VERT } from "./shaders.js";

const RADIO_START = 1895;                       // Marconi's first transmissions
const NOSE_LON = 255.4 * DEG, NOSE_LAT = 5.2 * DEG;
// direction the heliosphere's nose points, in the world frame (ecliptic x, z, -y)
const NOSE = new THREE.Vector3(Math.cos(NOSE_LAT) * Math.cos(NOSE_LON), Math.sin(NOSE_LAT), -Math.cos(NOSE_LAT) * Math.sin(NOSE_LON));

export const HELIOPAUSE_NOSE_AU = 117, SHOCK_NOSE_AU = 84;
// Heliopause: blunt at the nose and opening downwind. 117 AU at the nose gives 122 AU where
// the Voyagers crossed, about 30 degrees to either side.
const heliopause = (t) => HELIOPAUSE_NOSE_AU * AU * Math.pow(2 / (1 + Math.cos(t)), 0.6);
// Termination shock: closed, about twice as far downwind as up.
const shock = (t) => SHOCK_NOSE_AU * AU * (1 + 0.9 * (1 - Math.cos(t)) / 2);

/** A surface of revolution about +x, its radius a function of the angle from +x. */
function shellGeometry(radiusAt, thetaMax, rings = 96, spokes = 128) {
  const pos = new Float32Array((rings + 1) * (spokes + 1) * 3), theta = new Float32Array((rings + 1) * (spokes + 1)), index = [];
  let k = 0;
  for (let i = 0; i <= rings; i++) {
    const t = (i / rings) * thetaMax, r = radiusAt(t);
    for (let j = 0; j <= spokes; j++, k++) {
      const p = (j / spokes) * TAU;
      pos.set([r * Math.cos(t), r * Math.sin(t) * Math.cos(p), r * Math.sin(t) * Math.sin(p)], k * 3);
      theta[k] = t / Math.PI;
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < spokes; j++) {
    const a = i * (spokes + 1) + j, b = a + spokes + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("theta", new THREE.BufferAttribute(theta, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const _v = new THREE.Vector3(), _up = new THREE.Vector3();

export class Reach {
  /** @param {object} o { local: the km scene, cosmos: the light-year scene, settings } */
  constructor({ local, cosmos, settings }) {
    this.settings = settings;
    const shell = (geo, color, tail, bands, defines = {}) => {
      const uniforms = { uColor: { value: new THREE.Vector3(...color) }, uOpacity: { value: 0 }, uTail: { value: new THREE.Vector2(...tail) }, uBands: { value: bands }, uFill: { value: 0.012 } };
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms, defines, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }));
      mesh.frustumCulled = false;
      mesh.visible = false;
      return mesh;
    };
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), NOSE);
    // the heliopause runs open down the tail, fading out: its far end is not known
    this.pause = shell(shellGeometry(heliopause, 150 * DEG), [0.42, 0.62, 1.0], [0.52, 0.83], 12, { HAS_THETA: true });
    this.shock = shell(shellGeometry(shock, Math.PI), [1.0, 0.74, 0.46], [2, 3], 12, { HAS_THETA: true });
    for (const m of [this.pause, this.shock]) { m.quaternion.copy(turn); m.renderOrder = 0; local.add(m); }
    this.radio = shell(new THREE.SphereGeometry(1, 128, 64), [0.45, 0.95, 0.85], [2, 3], 0);
    this.radio.material.depthTest = false;
    this.radio.renderOrder = -1;
    cosmos.add(this.radio);
    this.radioLy = 0;
    // names, set on screen by main.js
    this.captions = [
      { text: "Heliopause · where the Sun's wind ends", x: 0, y: 0, alpha: 0 },
      { text: "Termination shock", x: 0, y: 0, alpha: 0 },
      { text: "Radio bubble", x: 0, y: 0, alpha: 0 },
    ];
  }

  _place(c, x, y, z, view, alpha) {
    _v.set(x, y, z).applyQuaternion(view.camQuatInv);
    if (_v.z >= 0 || alpha < 0.02) { c.alpha = 0; return; }
    c.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
    c.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
    c.alpha = alpha;
  }

  /**
   * @param {object} view the shared view state
   * @param {THREE.Vector3} sunRel the Sun, camera-relative, km
   * @param {Float64Array} camLy the camera from the Sun, light-years
   * @param {number} jd Julian date on the clock
   * @param {number} viewLy how wide a view is being taken: the camera's distance from what it is looking at, light-years
   */
  update(view, sunRel, camLy, jd, viewLy) {
    const s = this.settings;
    const dKm = sunRel.length(), dAU = dKm / AU, dLy = Math.hypot(camLy[0], camLy[1], camLy[2]);

    // ---- heliosphere: appears once you are far enough out to see it whole, and is lost among
    // the stars long before the next one
    const helio = (s.heliosphere ? 1 : 0) * smoothstep(60, 220, dAU) * (1 - logstep(4000, 40000, dAU));
    for (const m of [this.pause, this.shock]) {
      m.visible = helio > 0.003;
      m.position.copy(sunRel);
    }
    this.pause.material.uniforms.uOpacity.value = helio * 0.95;
    this.shock.material.uniforms.uOpacity.value = helio * 0.55;
    const named = helio * (1 - logstep(1500, 6000, dAU));
    this._place(this.captions[0], sunRel.x + NOSE.x * HELIOPAUSE_NOSE_AU * AU, sunRel.y + NOSE.y * HELIOPAUSE_NOSE_AU * AU, sunRel.z + NOSE.z * HELIOPAUSE_NOSE_AU * AU, view, named);
    this._place(this.captions[1], sunRel.x + NOSE.x * SHOCK_NOSE_AU * AU, sunRel.y + NOSE.y * SHOCK_NOSE_AU * AU, sunRel.z + NOSE.z * SHOCK_NOSE_AU * AU, view, named * 0.85);

    // ---- radio bubble: one light-year wider every year since the first transmissions
    const year = 2000 + (jd - 2451545.0) / 365.25;
    const R = Math.max(0, year - RADIO_START);
    this.radioLy = R;
    // It belongs to the wide view of the Sun's neighbourhood. Close in on something else out
    // there (a planet of another star) and it would only be a strange globe in the sky.
    const radio = (s.radioBubble ? 1 : 0) * (R > 0.5 ? 1 : 0) * logstep(0.25 * R + 1e-6, 1.1 * R + 1e-6, dLy) * (1 - logstep(3000, 30000, dLy)) * logstep(8, 60, viewLy);
    this.radio.visible = radio > 0.003;
    this.radio.position.set(-camLy[0], -camLy[1], -camLy[2]);
    this.radio.scale.setScalar(Math.max(R, 1e-6));
    this.radio.material.uniforms.uOpacity.value = radio * 0.8;
    const c = this.captions[2];
    c.text = `Radio bubble · ${Math.round(R)} light-years`;
    // its name sits at the top of the bubble as seen from the camera
    _up.set(0, 1, 0).applyQuaternion(view.camQuat);
    this._place(c, -camLy[0] + _up.x * R, -camLy[1] + _up.y * R, -camLy[2] + _up.z * R, view, radio * (1 - logstep(1500, 6000, dLy)));
  }
}

export { RADIO_START, LY };
