// Orbit lines.
//
// Each line is rebuilt every frame *relative to its body's current position*, with vertices
// packed densely near the body. A fixed polyline around the Sun can't do this: at Neptune's
// distance float32 only resolves ~500 km, and a 256-segment ellipse cuts corners by hundreds
// of thousands of km, so the line would visibly miss the planet when you fly up to it. Built
// this way it passes exactly through the body at any zoom, and doubles as a motion trail.

import * as THREE from "three";
import { TAU, smoothstep } from "../core/units.js";
import { ORBIT_FRAG, ORBIT_VERT } from "./shaders.js";

const N = 420;
// Offsets in eccentric anomaly going back one full revolution, dense at both ends (which both
// sit at the body).
const OFF_COS1 = new Float64Array(N); // cos(offset) - 1, computed stably
const OFF_SIN = new Float64Array(N);
const T_ATTR = new Float32Array(N);
for (let k = 0; k < N; k++) {
  const s = k / (N - 1);
  const g = s - (0.97 * Math.sin(TAU * s)) / TAU;
  const off = -TAU * g;
  OFF_COS1[k] = -2 * Math.sin(off / 2) ** 2;
  OFF_SIN[k] = Math.sin(off);
  T_ATTR[k] = g;
}
const T_BUFFER = new THREE.BufferAttribute(T_ATTR, 1);

const BASE_ALPHA = { planet: 0.6, dwarf: 0.42, moon: 0.45, asteroid: 0.26, comet: 0.34 };

export class OrbitLine {
  constructor(body, sys) {
    this.body = body;
    this.sys = sys;
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(N * 3);
    this.attr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.attr);
    geo.setAttribute("t", T_BUFFER);
    const c = new THREE.Color(body.color);
    // keep hue, normalise brightness so dark bodies still get a readable line
    const m = Math.max(c.r, c.g, c.b, 1e-3);
    this.uniforms = { uColor: { value: new THREE.Vector3(c.r / m, c.g / m, c.b / m) }, uOpacity: { value: 0 } };
    this.line = new THREE.Line(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: ORBIT_VERT, fragmentShader: ORBIT_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.line.frustumCulled = false;
    this.line.renderOrder = 1;
    this.line.visible = false;
    sys.scene.add(this.line);
  }

  update(view) {
    const b = this.body, s = this.sys.settings, o = b.orbit;
    let a = BASE_ALPHA[b.type] ?? 0.4;
    if (!s.showOrbits || (b.type === "asteroid" && !s.showAsteroids) || (b.type === "comet" && !s.showComets)) a = 0;
    // fade in once the orbit is big enough on screen to read, out when you are right at the body
    const orbitPx = (o.a / Math.max(b.parent.dist, 1e-9)) * view.pixelScale;
    a *= smoothstep(b.type === "moon" ? 14 : 8, b.type === "moon" ? 50 : 36, orbitPx);
    a *= 1 - smoothstep(140, 420, b.pxR);
    a *= this.sys.localFade;
    // Up close to a world, other bodies' orbits are just lines slicing across the view: keep
    // its own, its moons' and its parent's, and let the rest recede.
    // Up close to one body, the other planets' giant orbit arcs just slice across the view;
    // fade them right down so they don't clutter a planet or Earth close-up.
    const f = this.sys.highlight;
    if (f && b !== f && b.parent !== f && f.parent !== b) a *= 1 - 0.97 * smoothstep(8, 55, f.pxR);
    if (b === f) a = Math.min(1, a * 1.8 + 0.15 * this.sys.localFade * (1 - smoothstep(140, 420, b.pxR)));
    this.uniforms.uOpacity.value = a;
    this.line.visible = a > 0.004;
    if (!this.line.visible) return;

    // position(E) - position(E_now), expanded so nearby points don't cancel catastrophically
    const cE = Math.cos(o.E), sE = Math.sin(o.E), A = o.a, B = o.b, P = o.P, Q = o.Q, pos = this.positions;
    for (let k = 0; k < N; k++) {
      const dc = cE * OFF_COS1[k] - sE * OFF_SIN[k]; // cos(E + off) - cos(E)
      const ds = sE * OFF_COS1[k] + cE * OFF_SIN[k]; // sin(E + off) - sin(E)
      const x = A * dc, y = B * ds;
      pos[k * 3] = P[0] * x + Q[0] * y;
      pos[k * 3 + 1] = P[1] * x + Q[1] * y;
      pos[k * 3 + 2] = P[2] * x + Q[2] * y;
    }
    this.attr.needsUpdate = true;
    this.line.position.copy(b.camRel);
  }
}
