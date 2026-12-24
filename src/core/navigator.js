// Multi-scale camera.
//
// One orbit camera that works from a few kilometres above a planet to a hundred billion
// light-years out. The tricks that make that usable:
//   * zoom acts on altitude above the target's surface, exponentially, so each scroll step
//     feels the same at every scale;
//   * drag speed is tied to altitude near a surface, so the ground moves with the cursor;
//   * "up" follows the scale: the planet's pole up close, the ecliptic pole across the solar
//     system (or the pole of another star system's orbits when inside it), the galactic pole
//     beyond, re-levelling smoothly in between;
//   * near a surface the camera co-rotates with the body, so time-lapse doesn't smear the
//     ground past you;
//   * at galactic scales the pivot slides from the Sun to the galactic centre;
//   * flights between targets follow van Wijk & Nuij's optimal zoom-pan path: pull back until
//     both ends are in view, travel, close in.
// All positions are double-precision km in the heliocentric world frame.

import * as THREE from "three";
import { GALACTIC_NORTH } from "./astro.js";
import { LY, clamp, logstep, smoothstep, wrapPi } from "./units.js";

const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
const GAL_N = new THREE.Vector3(GALACTIC_NORTH[0], GALACTIC_NORTH[1], GALACTIC_NORTH[2]);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _p0 = new Float64Array(3), _p1 = new Float64Array(3);

export const MAX_DISTANCE = 2.6e11 * LY;
const POLE_RANGE = [6, 70];
const FRAME_RANGE = [0.05, 2];   // light-years from a star system within which its own plane is level

const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Spherical interpolation between unit vectors. */
function slerpVec(a, b, t, out) {
  const d = clamp(a.dot(b), -1, 1);
  if (d > 0.9995) return out.copy(a).lerp(b, t).normalize();
  const th = Math.acos(d), s = Math.sin(th);
  if (s < 1e-4) return out.copy(t < 0.5 ? a : b);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return out.set(a.x * wa + b.x * wb, a.y * wa + b.y * wb, a.z * wa + b.z * wb).normalize();
}

/** Orientation looking from direction `c` (pivot -> camera) toward the pivot, with `up` up. */
function levelQuat(c, up, out) {
  _a.crossVectors(up, c);
  if (_a.lengthSq() < 1e-8) _a.crossVectors(Math.abs(c.y) < 0.9 ? Y_AXIS : X_AXIS, c);
  _a.normalize();
  _b.crossVectors(c, _a);
  return out.setFromRotationMatrix(_m.makeBasis(_a, _b, c));
}

/**
 * van Wijk & Nuij smooth zoom-pan between view widths w0 and w1 a distance D apart.
 * Returns the path length S and at(s) -> [distance travelled, width], for s in [0, S].
 * Written to stay finite when the scales differ by twenty orders of magnitude.
 */
export function zoomPath(w0, w1, D, rho = 1.42) {
  const rho2 = rho * rho;
  if (D < 1e-9 * Math.min(w0, w1)) {
    const k = Math.log(w1 / w0), S = Math.abs(k) / rho;
    return { S, at: (s) => [0, w0 * Math.exp(Math.sign(k) * rho * s)] };
  }
  const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * D * D) / (2 * w0 * rho2 * D);
  const b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * D * D) / (2 * w1 * rho2 * D);
  const r0 = -Math.asinh(b0), r1 = -Math.asinh(b1);
  const S = (r1 - r0) / rho, ch0 = Math.cosh(r0), e0 = Math.exp(r0);
  return {
    S,
    at(s) {
      const x = rho * s + r0;
      const u = (w0 / rho2) * ((ch0 * 2) / (1 + Math.exp(-2 * x)) - e0);
      return [clamp(u, 0, D), (w0 * ch0) / Math.cosh(x)];
    },
  };
}

export class Navigator {
  /**
   * @param {HTMLElement} dom element that receives pointer and wheel input
   * @param {object} hooks { galacticCenterKm: Float64Array, onClick(x, y), onUserInput() }
   */
  constructor(dom, hooks) {
    this.dom = dom;
    this.hooks = hooks;
    this.target = null;
    this.alt = 1;
    this.altGoal = 1;
    this.q = new THREE.Quaternion();
    // Free-look offsets from "straight at the target". Out in space, dragging pans (yaw);
    // low over a surface it turns you on the spot (heading, about the vertical) instead.
    this.look = { yaw: 0, pitch: 0, heading: 0, yawGoal: 0, pitchGoal: 0, headingGoal: 0 };
    // Looking at a target means looking straight at it — straight down when you are above a
    // surface. Tilt toward the horizon is available by right-dragging (free look), not automatic.
    this.tilt = 0;
    this.autoTilt = false;
    this.maxTilt = 1.12;    // radians from straight down, for optional free-look clamping
    this.surfaceMode = false;
    this.spin = { yaw: 0, pitch: 0 }; // rotation inertia, radians per second
    this.flight = null;
    this.camPos = new Float64Array(3);
    this.pivot = new Float64Array(3);
    this.camQuat = new THREE.Quaternion();
    this.dir = new THREE.Vector3(0, 0, 1); // pivot -> camera, unit
    this.up = new THREE.Vector3(0, 1, 0);
    this.dist = 1; // camera to pivot, km
    this.pixelScale = 800;
    this.autoRotate = 0; // radians per second, for tours and idle drift
    this.maxDistance = MAX_DISTANCE; // how far the camera may pull back, km
    this.enabled = true;
    this._bind();
  }

  // --------------------------------------------------------------------------- targets
  /** Jump straight to a target. `dist` is from its centre. */
  setTarget(target, dist, dir = null) {
    this.flight = null;
    this.target = target;
    if (dir) this.dir.copy(dir).normalize(); // first: a non-spherical body's radius depends on it
    this.alt = this.altGoal = Math.max(target.minAlt, (dist ?? target.defaultDist) - target.navRadius);
    this._desiredUp(_u, this.alt + target.navRadius);
    levelQuat(this.dir, _u, this.q);
    const lk = this.look;
    lk.yaw = lk.pitch = lk.heading = lk.yawGoal = lk.pitchGoal = lk.headingGoal = 0;
    this.tilt = this._tiltGoal();
    this.spin.yaw = this.spin.pitch = 0;
  }

  /**
   * How far to tip the view up from straight down, given the altitude. Looking down from a
   * few kilometres shows a patch of ground; tipped toward the horizon the same spot becomes
   * a landscape under a sky, so the view leans over smoothly on the way down.
   */
  _tiltGoal() {
    const t = this.target, R = t?.navRadius ?? 0;
    if (!this.autoTilt || R <= 0) return 0;
    const hi = R * 0.0125, lo = Math.max(t.minAlt * 2.2, R * 0.0011);
    if (lo > hi * 0.6) return 0; // imagery doesn't let us get low enough for it to matter
    return this.maxTilt * (1 - smoothstep(Math.log(lo), Math.log(hi), Math.log(this.alt)));
  }

  /**
   * Fly to a target.
   * @param {object} [opts] { dist (from centre), dir (pivot -> camera), duration, litSide }
   */
  flyTo(target, opts = {}) {
    if (!this.target) return this.setTarget(target, opts.dist);
    const fromPivot = Float64Array.from(this.pivot);
    const from = { posKm: (out) => (out.set(fromPivot), out) };
    // A body we were following keeps moving while we leave it; a pivot that isn't on a body
    // (mid-flight, or shifted toward the galactic centre) stays where it is.
    this.target.posKm(_p0);
    const onTarget = Math.hypot(_p0[0] - fromPivot[0], _p0[1] - fromPivot[1], _p0[2] - fromPivot[2]) < 1e-6 * this.dist;
    const moving = !this.flight && onTarget ? this.target : null;
    const w0 = this.dist;
    const w1 = Math.max(target.minAlt + target.navRadius, opts.dist ?? target.defaultDist);
    target.posKm(_p1);
    const D = Math.hypot(_p1[0] - fromPivot[0], _p1[1] - fromPivot[1], _p1[2] - fromPivot[2]);
    const path = zoomPath(w0, w1, D);
    const qStart = this.q.clone();
    // Arrive on the daylight side if we would otherwise show up to a black disc.
    const endDir = new THREE.Vector3().copy(opts.dir ?? this.dir).normalize();
    const lit = target.sunDir?.(_a);
    if (!opts.dir && lit && opts.litSide !== false && endDir.dot(lit) < 0.35) {
      const upGuess = this._upFor(target, w1, _b);
      _c.copy(lit).addScaledVector(upGuess, -lit.dot(upGuess));
      if (_c.lengthSq() < 1e-6) _c.copy(lit);
      _c.normalize().applyAxisAngle(upGuess, 0.62).addScaledVector(upGuess, 0.24).normalize();
      endDir.copy(_c);
    }
    this.flight = {
      from: moving ?? from, to: target, w0, w1, t: 0,
      duration: opts.duration ?? clamp(1.1 + 0.36 * path.S, 1.8, 7.5),
      qStart, endDir, qEnd: new THREE.Quaternion(), lookStart: { ...this.look, heading: wrapPi(this.look.heading) }, tiltStart: this.tilt,
    };
    this.spin.yaw = this.spin.pitch = 0;
  }

  get inFlight() { return !!this.flight; }

  /** Set the height above the target's surface (or the distance, for targets without one). */
  setAltitude(km) {
    if (this.flight) return;
    this.altGoal = clamp(km, this.target.minAlt, this.maxDistance);
  }

  zoomBy(factor) {
    const t = this.flight ? this.flight.to : this.target;
    if (this.flight) {
      this.flight.w1 = clamp(this.flight.w1 * factor, t.minAlt + t.navRadius, this.maxDistance);
      return;
    }
    this.altGoal = clamp(this.altGoal * factor, t.minAlt, this.maxDistance);
  }

  // --------------------------------------------------------------------------- up vector
  _upFor(target, dist, out) {
    out.copy(Y_AXIS);
    const dLy = dist / LY;
    // inside another star system, level with its own orbits and not with our ecliptic
    if (target.frameUp) {
      // (a nebula's photograph sets its own, much wider, range: it is light-years across)
      const [near, far] = target.frameRange ?? FRAME_RANGE;
      const ws = 1 - logstep(near, far, dLy);
      if (ws > 0) slerpVec(out, target.frameUp, ws, out);
    }
    const wg = logstep(1500, 40000, dLy);
    if (wg > 0) slerpVec(out, GAL_N, wg, out);
    const pole = target.getPole?.(_c);
    if (pole && target.navRadius > 0) {
      // how far out (in radii) the body's own axis sets "up"; a black hole's disc is worth
      // keeping level from much farther away than a planet's equator
      const [lo, hi] = target.poleRange ?? POLE_RANGE;
      const wb = 1 - smoothstep(Math.log(lo), Math.log(hi), Math.log(Math.max(dist / target.navRadius, 1)));
      if (wb > 0) slerpVec(out, pole, wb, out);
    }
    return out;
  }
  _desiredUp(out, dist) {
    return this._upFor(this.flight ? this.flight.to : this.target, dist, out);
  }

  // --------------------------------------------------------------------------- frame update
  /**
   * @param {number} dt wall-clock seconds since last frame
   * @param {number} simDays simulated days elapsed this frame (signed)
   */
  update(dt, simDays) {
    if (!this.target) return;
    dt = Math.min(dt, 0.1);
    const f = this.flight;

    if (f) {
      f.t += dt / f.duration;
      const e = smoother(clamp(f.t, 0, 1));
      // re-solve against where both ends are *now*: they are moving bodies
      const A = f.from.posKm(_p0);
      const B = f.to.posKm(_p1);
      const D = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      const path = zoomPath(f.w0, f.w1, D);
      const [u, w] = path.at(path.S * e);
      // Measure from whichever end is nearer, so the pivot leaves the origin and lands on the
      // destination exactly: thousands of light-years out a double only resolves kilometres,
      // and a stellar black hole is not much bigger than that.
      const k = D > 0 ? u / D : 1, rem = D > 0 ? (D - u) / D : 0;
      if (k < 0.5) for (let i = 0; i < 3; i++) this.pivot[i] = A[i] + (B[i] - A[i]) * k;
      else for (let i = 0; i < 3; i++) this.pivot[i] = B[i] - (B[i] - A[i]) * rem;
      this.dist = w;
      this._upFor(f.to, f.w1, _u);
      levelQuat(f.endDir, _u, f.qEnd);
      this.q.copy(f.qStart).slerp(f.qEnd, e);
      const lk = this.look;
      lk.yawGoal = lk.yaw = f.lookStart.yaw * (1 - e);
      lk.pitchGoal = lk.pitch = f.lookStart.pitch * (1 - e);
      lk.headingGoal = lk.heading = f.lookStart.heading * (1 - e);
      this.tilt = f.tiltStart * (1 - e);
      if (f.t >= 1) {
        this.target = f.to;
        this.alt = this.altGoal = Math.max(f.to.minAlt, f.w1 - f.to.navRadius);
        this.flight = null;
        this.hooks.onArrive?.(this.target);
      }
    } else {
      const t = this.target;
      // zoom, smoothed in log space
      const la = Math.log(this.alt), lg = Math.log(this.altGoal);
      this.alt = Math.exp(la + (lg - la) * (1 - Math.exp(-dt * 9)));
      if (Math.abs(lg - la) < 1e-5) this.alt = this.altGoal;
      this.dist = this.alt + t.navRadius;

      // ride along with the surface when close to it
      const rate = t.spinRate ?? 0;
      if (rate && t.navRadius > 0 && simDays) {
        const s = 1 - smoothstep(0.12, 0.8, this.alt / t.navRadius);
        if (s > 0) {
          const ang = wrapPi(rate * simDays) * s;
          this.q.premultiply(_q.setFromAxisAngle(t.getPole(_c), ang));
        }
      }

      // inertia and idle drift
      const yaw = (this.spin.yaw + this.autoRotate) * dt, pitch = this.spin.pitch * dt;
      if (yaw || pitch) this._rotate(yaw, pitch);
      const damp = Math.exp(-dt * 5.5);
      this.spin.yaw *= damp; this.spin.pitch *= damp;
      if (Math.abs(this.spin.yaw) < 1e-4) this.spin.yaw = 0;
      if (Math.abs(this.spin.pitch) < 1e-4) this.spin.pitch = 0;

      // keep the horizon level against the scale-appropriate "up"
      this._desiredUp(_u, this.dist);
      this.dir.copy(Z_AXIS).applyQuaternion(this.q);
      if (Math.abs(this.dir.dot(_u)) < 0.9995) {
        levelQuat(this.dir, _u, _q2);
        this.q.slerp(_q2, 1 - Math.exp(-dt * 4));
      }

      // pivot: the target, sliding to the galactic centre at galactic scales
      t.posKm(_p0);
      const gc = this.hooks.galacticCenterKm;
      const dGC = Math.hypot(_p0[0] - gc[0], _p0[1] - gc[1], _p0[2] - gc[2]);
      const shift = dGC < 7e4 * LY && dGC > 1 ? logstep(6e3 * LY, 1.1e5 * LY, this.dist) : 0;
      for (let k = 0; k < 3; k++) this.pivot[k] = _p0[k] + (gc[k] - _p0[k]) * shift;

      // which kind of looking-around applies here (with hysteresis so it doesn't chatter)
      const R = t.navRadius, lk = this.look;
      if (R > 0 && this.alt < 0.3 * R) this.surfaceMode = true;
      else if (R <= 0 || this.alt > 0.45 * R) this.surfaceMode = false;
      if (this.surfaceMode) lk.yawGoal = 0;
      else { lk.heading = wrapPi(lk.heading); lk.headingGoal = 0; }
      const ease = 1 - Math.exp(-dt * 12);
      lk.yaw += (lk.yawGoal - lk.yaw) * ease;
      lk.pitch += (lk.pitchGoal - lk.pitch) * ease;
      lk.heading += (lk.headingGoal - lk.heading) * ease;
      this.tilt += (this._tiltGoal() - this.tilt) * (1 - Math.exp(-dt * 6));
    }

    this.up.copy(_u);
    this.dir.copy(Z_AXIS).applyQuaternion(this.q);
    this.camPos[0] = this.pivot[0] + this.dir.x * this.dist;
    this.camPos[1] = this.pivot[1] + this.dir.y * this.dist;
    this.camPos[2] = this.pivot[2] + this.dir.z * this.dist;
    this.camQuat.copy(this.q);
    // how far the view may be tipped away from the target: to the horizon over a planet, right
    // round to the sky behind you when the target is a black hole filling the view
    const lk = this.look, pitch = clamp(lk.pitch + this.tilt, -1.5, this.target.lookMax ?? 1.52);
    if (lk.heading) this.camQuat.multiply(_q.setFromAxisAngle(Z_AXIS, lk.heading));
    if (lk.yaw) this.camQuat.multiply(_q.setFromAxisAngle(Y_AXIS, lk.yaw));
    if (pitch) this.camQuat.multiply(_q.setFromAxisAngle(X_AXIS, pitch));
    this.viewPitch = pitch;
  }

  /** Orbit: yaw about the up vector, pitch about the camera's right axis, never over the pole. */
  _rotate(yaw, pitch) {
    this._desiredUp(_u, this.dist);
    this.dir.copy(Z_AXIS).applyQuaternion(this.q);
    const el = Math.asin(clamp(this.dir.dot(_u), -1, 1));
    const lim = 1.535;
    pitch = clamp(el - pitch, -lim, lim) - el;
    pitch = -pitch;
    if (yaw) this.q.premultiply(_q.setFromAxisAngle(_u, yaw));
    if (pitch) this.q.multiply(_q.setFromAxisAngle(X_AXIS, pitch));
    this.q.normalize();
  }

  /** Radians of orbit per pixel of drag: capped so the surface tracks the cursor when close. */
  _dragSpeed() {
    const t = this.target;
    const base = 0.0052;
    const R = t?.navRadius ?? 0;
    if (R <= 0) return base;
    // tipped toward the horizon, the ground at mid-screen is farther away than straight down
    const reach = this.alt / Math.max(Math.cos(this.viewPitch ?? 0), 0.3);
    return Math.min(base, (reach / (R * this.pixelScale)) * 1.05);
  }

  // --------------------------------------------------------------------------- input
  _bind() {
    const el = this.dom;
    const pointers = new Map();
    let mode = null, moved = 0, lastT = 0, pinch = 0;
    el.style.touchAction = "none";

    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("pointerdown", (e) => {
      if (!this.enabled) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      lastT = performance.now();
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        mode = "pinch";
      } else mode = e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey ? "look" : "orbit";
      this.spin.yaw = this.spin.pitch = 0;
      this.hooks.onUserInput?.("down");
    });
    el.addEventListener("pointermove", (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const now = performance.now(), dt = Math.max((now - lastT) / 1000, 1 / 240);
      lastT = now;
      if (mode === "pinch" && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) this.zoomBy(pinch / d);
        pinch = d;
      } else if (mode === "orbit" && !this.flight) {
        const s = this._dragSpeed();
        // if the view has been turned on the spot, turn the drag with it so the ground still
        // follows the cursor
        const h = this.look.heading, ch = Math.cos(h), sh = Math.sin(h);
        const vx = dx * ch + dy * sh, vy = dx * sh - dy * ch;
        this._rotate(-vx * s, vy * s);
        // remember the motion so a flick keeps going
        this.spin.yaw = (-vx * s) / dt * 0.6;
        this.spin.pitch = (vy * s) / dt * 0.6;
      } else if (mode === "look") {
        const k = 0.0035;
        if (this.surfaceMode) this.look.headingGoal += dx * k;
        else this.look.yawGoal = clamp(this.look.yawGoal + dx * k, -2.6, 2.6);
        this.look.pitchGoal = clamp(this.look.pitchGoal + dy * k, -1.5 - this.tilt, (this.target?.lookMax ?? 1.52) - this.tilt);
      }
      if (moved > 4) this.hooks.onUserInput?.("drag");
    });
    const end = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (performance.now() - lastT > 90) this.spin.yaw = this.spin.pitch = 0; // held still before release
      if (mode !== "pinch" && moved < 5 && e.type === "pointerup" && e.button === 0) {
        const r = el.getBoundingClientRect();
        this.hooks.onClick?.(e.clientX - r.left, e.clientY - r.top, e);
      }
      if (pointers.size === 0) mode = null;
      else if (pointers.size === 1) { mode = "orbit"; moved = 99; }
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("dblclick", () => this.recenter());
    el.addEventListener("wheel", (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 600 : 1;
      // trackpad pinch arrives as ctrl+wheel with small deltas
      const k = e.ctrlKey ? 0.012 : 0.0016;
      this.zoomBy(Math.exp(clamp(e.deltaY * unit, -400, 400) * k));
      this.hooks.onUserInput?.("wheel");
    }, { passive: false });
  }

  /** Look straight at the target again (the automatic low-altitude tilt stays). */
  recenter() {
    const lk = this.look;
    lk.heading = wrapPi(lk.heading);
    lk.yawGoal = lk.pitchGoal = lk.headingGoal = 0;
  }
}
