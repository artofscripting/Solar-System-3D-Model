// Humanity's deep-space probes at their true positions.
//
// Trajectories are baked from JPL Horizons at build time (tools/build_assets.py -> data/
// spacecraft.json) as heliocentric ecliptic samples in the app's world frame. At runtime each
// craft's position is interpolated from those samples for the current date, shown as a labelled
// marker with its flown (and planned) path traced behind it.

import * as THREE from "three";
import { AU, LY, logstep, smoothstep } from "../core/units.js";
import { MARKER_VERT, MARKER_FRAG } from "./shaders.js";

const _v = new THREE.Vector3();

export class Spacecraft {
  constructor({ scene, shared, settings, sun }) {
    this.scene = scene;
    this.settings = settings;
    this.sun = sun;
    this.craft = [];
    this.ready = false;
    this.group = new THREE.Group(); // trajectory lines live here, offset to the Sun each frame
    scene.add(this.group);

    this.markerUniforms = { uPixelRatio: shared.uPixelRatio };
    this.markers = null;
  }

  async load(dataBase = "data/") {
    let data;
    try {
      data = await fetch(dataBase + "spacecraft.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("spacecraft.json"))));
    } catch (e) {
      console.warn("[spacecraft] data unavailable", e);
      return this;
    }
    for (const sc of data) {
      const n = sc.samples.length;
      const jd = new Float64Array(n), pos = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) {
        const s = sc.samples[i];
        jd[i] = s[0]; pos[i * 3] = s[1]; pos[i * 3 + 1] = s[2]; pos[i * 3 + 2] = s[3];
      }
      const col = new THREE.Color(sc.color);
      const rec = {
        id: "craft:" + sc.id, name: sc.name, info: sc.info, color: [col.r, col.g, col.b],
        jd, pos, t0: sc.t0, t1: sc.t1, n,
        world: new THREE.Vector3(), camRel: new THREE.Vector3(), onScreen: { x: 0, y: 0, inFront: false },
        active: false, sunDist: 0,
      };
      // trajectory line (heliocentric world km; the group is offset to the Sun each frame)
      const geo = new THREE.BufferGeometry();
      const lp = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) lp[i] = pos[i];
      geo.setAttribute("position", new THREE.BufferAttribute(lp, 3));
      rec.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      rec.line.frustumCulled = false;
      rec.line.renderOrder = 1;
      this.group.add(rec.line);
      this.craft.push(rec);
    }
    this._buildMarkers();
    this.ready = this.craft.length > 0;
    return this;
  }

  _buildMarkers() {
    const n = this.craft.length;
    const geo = new THREE.BufferGeometry();
    const color = new Float32Array(n * 3), size = new Float32Array(n);
    this.craft.forEach((c, i) => {
      const m = Math.max(...c.color, 1e-3), k = Math.max(1, 0.9 / m);
      color.set(c.color.map((v) => v * k), i * 3);
      size[i] = 5;
    });
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    this.markers = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.markerUniforms, vertexShader: MARKER_VERT, fragmentShader: MARKER_FRAG,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.markers.frustumCulled = false;
    this.markers.renderOrder = 7;
    this.scene.add(this.markers);
  }

  /** Interpolated world position (km) of a craft at Julian date `jd`. Returns false if out of range. */
  _sample(rec, jd, out) {
    if (jd < rec.t0 || jd > rec.t1) return false;
    const t = rec.jd;
    let lo = 0, hi = rec.n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= jd) lo = mid; else hi = mid; }
    const f = (jd - t[lo]) / (t[hi] - t[lo] || 1), p = rec.pos;
    out.set(
      p[lo * 3] + (p[hi * 3] - p[lo * 3]) * f,
      p[lo * 3 + 1] + (p[hi * 3 + 1] - p[lo * 3 + 1]) * f,
      p[lo * 3 + 2] + (p[hi * 3 + 2] - p[lo * 3 + 2]) * f,
    );
    return true;
  }

  worldPosition(rec, jd, out = new THREE.Vector3()) {
    if (!this._sample(rec, jd, out)) out.copy(rec.world);
    return out;
  }

  update(view, jd, localFade, declutter = 0) {
    const on = this.ready && this.settings.spacecraft && localFade > 0.02;
    this.group.visible = on;
    if (this.markers) this.markers.visible = on;
    this.visible = on;
    if (!on) return;

    const cp = view.camPos, dSun = Math.hypot(cp[0], cp[1], cp[2]);
    this.group.position.set(this.sun.camRel.x, this.sun.camRel.y, this.sun.camRel.z);
    // trajectory lines read from ~0.3 AU out to interstellar distances; fade with scale, and fade
    // right down when a planet fills the view so they don't streak across a close-up
    const lineBase = smoothstep(0.02 * AU, 0.6 * AU, dSun) * (1 - logstep(0.5 * LY, 4 * LY, dSun)) * (1 - 0.92 * declutter);
    const pos = this.markers.geometry.attributes.position, alpha = this.markers.geometry.attributes.alpha;
    const pa = pos.array, aa = alpha.array;

    for (let i = 0; i < this.craft.length; i++) {
      const c = this.craft[i];
      c.active = this._sample(c, jd, c.world);
      if (!c.active) { aa[i] = 0; c.line.material.opacity = 0; c.line.visible = false; continue; }
      const rx = c.world.x - cp[0], ry = c.world.y - cp[1], rz = c.world.z - cp[2];
      c.camRel.set(rx, ry, rz);
      c.dist = Math.hypot(rx, ry, rz);
      c.sunDist = c.world.length();
      pa[i * 3] = rx; pa[i * 3 + 1] = ry; pa[i * 3 + 2] = rz;
      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      c.onScreen.inFront = _v.z < 0;
      if (c.onScreen.inFront) {
        c.onScreen.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
        c.onScreen.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
      }
      // fade the marker out when you are right on top of the craft (it has no model)
      const near = smoothstep(c.dist, c.dist * 2, 2000);
      aa[i] = c.onScreen.inFront ? localFade * (1 - near) : 0;
      c.line.visible = lineBase > 0.004;
      c.line.material.opacity = lineBase * 0.5;
      // only draw the path up to the craft's current point (not its unflown future)
      const drawn = this._indexFor(c, jd);
      c.line.geometry.setDrawRange(0, Math.max(2, drawn));
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
  }

  _indexFor(rec, jd) {
    const t = rec.jd;
    if (jd >= rec.t1) return rec.n;
    let lo = 0, hi = rec.n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= jd) lo = mid; else hi = mid; }
    return hi + 1;
  }

  pick(x, y, maxPx = 12) {
    if (!this.visible) return null;
    let best = null, bestD = maxPx;
    for (const c of this.craft) {
      if (!c.active || !c.onScreen.inFront) continue;
      const d = Math.hypot(c.onScreen.x - x, c.onScreen.y - y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }
}
