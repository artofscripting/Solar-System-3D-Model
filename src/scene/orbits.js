// Orbit lines.
//
// Each line is rebuilt every frame *relative to its body's current position*, with vertices
// packed densely near the body. A fixed polyline around the Sun can't do this: at Neptune's
// distance float32 only resolves ~500 km, and a 256-segment ellipse cuts corners by hundreds
// of thousands of km, so the line would visibly miss the planet when you fly up to it. Built
// this way it passes exactly through the body at any zoom, and doubles as a motion trail.

import * as THREE from "three";
import { AU, TAU, smoothstep } from "../core/units.js";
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

// An unbound path (a visitor from another star) has no revolution to draw: instead the line
// runs from far up the way it came, through the body, to far along the way it is going. Points
// are again packed toward the body; the way ahead is drawn fainter than the trail behind.
const OPEN_U = new Float64Array(N);   // -1 (long ago) .. 0 (the body) .. +1 (far ahead), cubed
const OPEN_T = new Float32Array(N);
for (let k = 0; k < N; k++) {
  const u = (k / (N - 1)) * 2 - 1;
  OPEN_U[k] = u * u * u;
  OPEN_T[k] = u <= 0 ? -u * 0.92 : 0.62 + 0.3 * u;
}
const OPEN_T_BUFFER = new THREE.BufferAttribute(OPEN_T, 1);

const BASE_ALPHA = { star: 0.5, planet: 0.6, dwarf: 0.42, moon: 0.45, asteroid: 0.26, comet: 0.34, scale: 0.5 };

export class OrbitLine {
  constructor(body, sys) {
    this.body = body;
    this.sys = sys;
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(N * 3);
    this.attr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.attr);
    geo.setAttribute("t", body.orbit.open ? OPEN_T_BUFFER : T_BUFFER);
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
    // (a body with no parent circles its system's centre of mass: one of a pair of stars)
    const size = o.open ? Math.max(o.a, b.sunDist) : o.a;
    const orbitPx = (size / Math.max(b.parent ? b.parent.dist : this.sys.dSun, 1e-9)) * view.pixelScale;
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

    const A = o.a, B = o.b, P = o.P, Q = o.Q, pos = this.positions;
    if (o.open) {
      // the hyperbola out to a few times the body's present distance (at least past the planets),
      // each way. position(H) - position(H_now), again in a form that stays exact close to the body.
      const H0 = o.E, far = Math.max(90 * AU, 3 * b.sunDist);
      const Hmax = Math.max(Math.acosh((far / A + 1) / o.e), Math.abs(H0) * 1.05);
      for (let k = 0; k < N; k++) {
        const u = OPEN_U[k], H = H0 + u * (u < 0 ? H0 + Hmax : Hmax - H0);
        const half = Math.sinh((H - H0) / 2), mid = (H + H0) / 2;
        const x = -2 * A * Math.sinh(mid) * half, y = 2 * B * Math.cosh(mid) * half;
        pos[k * 3] = P[0] * x + Q[0] * y;
        pos[k * 3 + 1] = P[1] * x + Q[1] * y;
        pos[k * 3 + 2] = P[2] * x + Q[2] * y;
      }
      this.attr.needsUpdate = true;
      this.line.position.copy(b.camRel);
      return;
    }
    // position(E) - position(E_now), expanded so nearby points don't cancel catastrophically
    const cE = Math.cos(o.E), sE = Math.sin(o.E);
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
