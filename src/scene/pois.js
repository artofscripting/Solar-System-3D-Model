// Deep-sky points of interest inside the Milky Way: nebulae and star clusters, placed at their
// real 3-D positions. From afar each is a soft glowing sprite sized by its physical extent; on
// the way to a nebula its photograph takes over (see photos.js). They are flyable and labelled,
// visible from the stellar neighbourhood out to the galaxy scale.

import * as THREE from "three";
import { dirFromRaDec } from "../core/astro.js";
import { LY, logstep, smoothstep } from "../core/units.js";
import { POIS } from "../data/pois.js";
import { NEBULA_IMAGES } from "../data/nebula_images.js";
import { POI_VERT, POI_FRAG } from "./shaders.js";

const KIND_LABEL = {
  emission: "Emission nebula", planetary: "Planetary nebula", supernova: "Supernova remnant",
  reflection: "Reflection nebula", darkneb: "Dark nebula", open: "Open star cluster", globular: "Globular cluster",
};
const CONCENTRATED = new Set(["open", "globular", "planetary"]);

export class POIObjects {
  constructor({ scene, shared, settings, photos }) {
    this.scene = scene;
    this.settings = settings;
    this.objects = [];
    this.hold = 0;       // 0..1: the camera is close in on one of these, deep in the galaxy (see main.js)
    const n = POIS.length;
    const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), size = new Float32Array(n), shape = new Float32Array(n);
    const d = new Float64Array(3);
    POIS.forEach((o, i) => {
      // a photographed nebula is centred where its photograph is
      const img = photos && NEBULA_IMAGES["poi:" + o.name];
      dirFromRaDec(img ? img.ra : o.ra, img ? img.dec : o.dec, d);
      const ly = [d[0] * o.dist, d[1] * o.dist, d[2] * o.dist];
      pos.set(ly, i * 3);
      color.set(o.color, i * 3);
      size[i] = o.size / 2; // radius
      shape[i] = CONCENTRATED.has(o.kind) ? 1 : 0;
      const obj = {
        id: "poi:" + o.name, name: o.name, type: "poi", isCosmic: true, kind: o.kind, color: o.color,
        ly: Float64Array.from(ly), radiusLy: o.size / 2, dist: o.dist, tier: o.tier,
        info: o.info ?? { description: `${o.name} is ${/^[aeiou]/i.test(KIND_LABEL[o.kind] ?? "d") ? "an" : "a"} ${(KIND_LABEL[o.kind] || "deep-sky object").toLowerCase()} about ${o.dist.toLocaleString()} light-years away in the Milky Way.`, facts: [] },
        stats: { distance: o.dist, diameter: o.size, kind: KIND_LABEL[o.kind] || "deep-sky object" },
      };
      if (img) {
        // navigate by the picture: arrive with the whole of it in view
        const p = photos.add(obj, img);
        obj.radiusLy = p.radius;
      }
      this.objects.push(obj);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("shape", new THREE.BufferAttribute(shape, 1));
    this.glow = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("glow", this.glow);
    this.uniforms = {
      uPixelRatio: shared.uPixelRatio, uPointScale: shared.uPointScale, uOpacity: { value: 0 }, uMinPx: { value: 7 },
    };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: POI_VERT, fragmentShader: POI_FRAG,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = -3;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** @param {Float64Array} camLy camera position relative to the Sun, light-years */
  update(view, camLy) {
    const dSun = Math.hypot(camLy[0], camLy[1], camLy[2]);
    // part of the night-sky backdrop from Earth outward (like the stars), gone once the whole
    // galaxy is a smudge far below
    const a = (this.settings.deepSky ? 1 : 0) * (1 - logstep(1.5e5, 1.2e6, dSun));
    this.uniforms.uOpacity.value = a * 0.6;
    this.points.visible = a > 0.003;
    this.points.position.set(-camLy[0], -camLy[1], -camLy[2]);
    this.visible = this.points.visible;
    this.layerAlpha = a;
    let hold = 0, changed = false;
    this.objects.forEach((o, i) => {
      // its photograph follows the layer's switch, and takes the glow's place as it comes in
      const p = o.photo;
      if (p) {
        p.layer = a;
        const g = p.scale > 0 ? 1 - p.cover : 0;     // (the wreck of an explosion: nothing before it)
        if (g !== this.glow.array[i]) { this.glow.array[i] = g; changed = true; }
      }
      if (!this.visible) return;
      const rx = o.ly[0] - camLy[0], ry = o.ly[1] - camLy[1], rz = o.ly[2] - camLy[2];
      const s = o.onScreen ?? (o.onScreen = { x: 0, y: 0, inFront: false, px: 0 });
      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      s.inFront = _v.z < 0;
      o.distLy = Math.hypot(rx, ry, rz);
      s.px = (o.radiusLy / Math.max(o.distLy, 1e-6)) * view.pixelScale;
      if (s.inFront) {
        s.x = view.width / 2 + (_v.x / -_v.z) * view.pixelScale;
        s.y = view.height / 2 - (_v.y / -_v.z) * view.pixelScale;
      }
      // close in on one, far from home: keep the sky clear of the galaxy's fog (as for the
      // star systems and remnants). Not from home, where some of these are already large.
      hold = Math.max(hold, a * smoothstep(1.25, 2.2, o.dist / Math.max(o.distLy, 1e-6)) * smoothstep(4, 16, s.px));
    });
    if (changed) this.glow.needsUpdate = true;
    this.hold = hold;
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
