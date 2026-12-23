// Small-body populations: main asteroid belt, Jupiter Trojans, Kuiper belt, Oort cloud.
//
// These are statistical populations (realistic distributions of orbital elements), not
// catalogued objects. Belt members carry their own Keplerian elements and are propagated on
// the GPU, so tens of thousands of bodies orbit at the right speeds for free.

import * as THREE from "three";
import { AU, DEG, J2000, LY, TAU, logstep, smoothstep } from "../core/units.js";
import { BELT_FRAG, BELT_VERT, CLOUD_VERT } from "./shaders.js";

export const K_GAUSS = 0.01720209895; // rad/day for a = 1 AU
const rand = Math.random;
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());
const rayleigh = (sigma) => sigma * Math.sqrt(-2 * Math.log(1 - rand()));

export function beltGeometry(count, sample) {
  const A = new Float32Array(count * 3), B = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = sample();
    A.set([o.a * AU, o.e, o.M], i * 3);
    B.set([o.i, o.node, o.argp], i * 3);
    seed[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("elemA", new THREE.BufferAttribute(A, 3));
  geo.setAttribute("elemB", new THREE.BufferAttribute(B, 3));
  geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  return geo;
}

const KIRKWOOD = [[2.502, 0.03], [2.825, 0.025], [2.958, 0.02], [3.279, 0.04]]; // resonances with Jupiter
function mainBelt() {
  let a;
  do {
    a = 2.08 + 1.22 * (0.5 + 0.5 * Math.sin((rand() - 0.5) * Math.PI) * 0.98);
  } while (KIRKWOOD.some(([g, w]) => Math.abs(a - g) < w));
  return { a, e: Math.min(0.33, rayleigh(0.1)), i: Math.min(30, rayleigh(6.5)) * DEG, node: rand() * TAU, argp: rand() * TAU, M: rand() * TAU };
}

// Trojans share Jupiter's orbit, bunched 60 degrees ahead and behind.
const JUP = { a: 5.2029, L: 34.396 * DEG };
function trojan() {
  const side = rand() < 0.62 ? 1 : -1; // the leading (L4) swarm is the bigger one
  const lon = JUP.L + side * (60 * DEG) + gauss() * 13 * DEG;
  const node = rand() * TAU, argp = rand() * TAU;
  return { a: JUP.a * (1 + gauss() * 0.0025), e: Math.min(0.2, rayleigh(0.055)), i: Math.min(35, rayleigh(9)) * DEG, node, argp, M: lon - node - argp };
}

function kuiper() {
  const r = rand();
  const node = rand() * TAU, argp = rand() * TAU, M = rand() * TAU;
  if (r < 0.14) return { a: 39.4 + gauss() * 0.25, e: Math.min(0.33, 0.1 + rayleigh(0.09)), i: Math.min(35, rayleigh(9)) * DEG, node, argp, M }; // plutinos, 3:2 with Neptune
  if (r < 0.52) return { a: 42.5 + rand() * 5, e: Math.min(0.12, rayleigh(0.035)), i: Math.min(8, rayleigh(1.8)) * DEG, node, argp, M }; // cold classicals
  if (r < 0.86) return { a: 41 + rand() * 7.5, e: Math.min(0.25, rayleigh(0.09)), i: Math.min(40, rayleigh(13)) * DEG, node, argp, M }; // hot classicals
  const q = 33 + rand() * 7, a = 50 + Math.pow(rand(), 1.8) * 110; // scattered disc
  return { a, e: 1 - q / a, i: Math.min(45, rayleigh(15)) * DEG, node, argp, M };
}

export class Belts {
  constructor({ scene, settings, shared, sun }) {
    this.settings = settings;
    this.sun = sun;
    this.group = new THREE.Group();
    scene.add(this.group);
    const q = settings.beltScale;
    const uDays = this.uDays = { value: 0 };
    const mk = (count, sample, color, size) => {
      const uniforms = {
        uDays, uMu: { value: K_GAUSS * Math.pow(AU, 1.5) }, uPixelRatio: shared.uPixelRatio,
        uSize: { value: size }, uOpacity: { value: 0 }, uColor: { value: new THREE.Vector3(...color) },
      };
      const pts = new THREE.Points(beltGeometry(Math.round(count * q), sample), new THREE.ShaderMaterial({
        uniforms, vertexShader: BELT_VERT, fragmentShader: BELT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      pts.frustumCulled = false;
      pts.renderOrder = 1;
      this.group.add(pts);
      return pts;
    };
    this.main = mk(16000, mainBelt, [0.78, 0.7, 0.6], 1.7);
    this.trojans = mk(3200, trojan, [0.66, 0.6, 0.54], 1.7);
    this.kuiper = mk(11000, kuiper, [0.62, 0.74, 0.9], 1.7);

    // Oort cloud: a flattened inner (Hills) cloud grading into a vast sphere, 2,000 to 100,000 AU.
    const n = Math.round(42000 * q);
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = 2000 * Math.pow(50, Math.pow(rand(), 1.35)) * AU;
      const z = rand() * 2 - 1, phi = rand() * TAU, s = Math.sqrt(1 - z * z);
      const flat = 0.3 + 0.7 * smoothstep(3000 * AU, 22000 * AU, r);
      pos.set([r * s * Math.cos(phi), r * z * flat, r * s * Math.sin(phi)], i * 3);
      seed[i] = rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    this.oort = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: shared.uPixelRatio, uSize: { value: 1.6 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Vector3(0.6, 0.76, 1.0) } },
      vertexShader: CLOUD_VERT, fragmentShader: BELT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.oort.frustumCulled = false;
    this.oort.renderOrder = 1;
    this.group.add(this.oort);
  }

  update(view, jd, localFade) {
    this.group.position.copy(this.sun.camRel);
    this.uDays.value = jd - J2000;
    const d = this.sun.dist, px = (au) => ((au * AU) / Math.max(d, 1)) * view.pixelScale;
    const s = this.settings;
    const set = (pts, a) => { pts.material.uniforms.uOpacity.value = a; pts.visible = a > 0.003; };
    const ast = s.showAsteroids ? localFade : 0;
    set(this.main, ast * 0.5 * smoothstep(18, 90, px(2.7)));
    set(this.trojans, ast * 0.45 * smoothstep(18, 90, px(5.2)));
    set(this.kuiper, (s.showKuiper ? localFade : 0) * 0.42 * smoothstep(24, 110, px(44)));
    // only evident from well outside the planets, and gone again by a few light-years
    const oort = (s.showOort ? 1 : 0) * 0.5 * smoothstep(250 * AU, 4000 * AU, d) * smoothstep(30, 160, px(30000)) * (1 - logstep(2.5 * LY, 25 * LY, d));
    set(this.oort, oort);
  }
}
