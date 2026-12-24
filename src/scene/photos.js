// Real photographs of nebulae, set in space on flat panels that turn to face the camera.
//
// Each panel sits at its object's place among the stars, with the size, rotation and handedness
// the image archive measured for the picture (src/data/nebula_images.js). Seen from the Sun,
// every star in the photograph then lies over the real star. From anywhere else it is still the
// view from home, because no other view of these objects has ever been taken: the panel only
// turns to face you.
//
// The sky seen from the Solar System is left as it was, since the all-sky panorama already
// shows these clouds there. A photograph comes in as you travel toward its nebula, taking over
// from the soft glow that marks it at a distance, and fades again if you fly on into it.

import * as THREE from "three";
import { dirFromRaDec, skyBasis } from "../core/astro.js";
import { DEG, smoothstep } from "../core/units.js";
import { PHOTO_VERT, PHOTO_FRAG } from "./shaders.js";

// A photograph is already a finished picture; this sets how its brightest parts sit against the
// scene's own highlights once the frame has been through the tone curve.
const GAIN = 1.0;

export class SkyPhotos {
  constructor({ scene, assets, settings }) {
    this.scene = scene;
    this.assets = assets;
    this.photos = [];
    // how many pictures stay in memory at once (a 2048-pixel one takes about 22 MB on the GPU)
    this.keep = settings.mobile ? 3 : 8;
    this.geometry = new THREE.PlaneGeometry(2, 2);
    this.time = 0;
    this.stage = 0;      // 0..1: a photograph fills a fair part of the view (the sky behind is turned down)
    this.front = null;   // the photograph that most fills the view just now, if any: whose credit to show
  }

  /**
   * Give an object its photograph.
   * @param {object} o   the object; needs `ly` (the picture's centre from the Sun, light-years).
   *                     Gains `photo`, and for the camera: the side to meet it from (the Sun's),
   *                     which way is up there (the picture's own top) and over what range.
   * @param {object} img its entry in NEBULA_IMAGES
   */
  add(o, img) {
    const dist = Math.hypot(o.ly[0], o.ly[1], o.ly[2]);
    const c = dirFromRaDec(img.ra, img.dec);
    const { N, E } = skyBasis(c);
    const pa = img.pa * DEG, cp = Math.cos(pa), sp = Math.sin(pa);
    const uniforms = {
      map: { value: null }, uOpacity: { value: 0 }, uGain: { value: GAIN },
      uEdge: { value: new THREE.Vector2(img.edge[0], img.edge[1]) }, uFlip: { value: img.flip ? 1 : 0 },
      uCover: { value: img.cover ?? 0 }, uLod: { value: Math.max(0, Math.log2(Math.max(img.w, img.h)) - 5) },
    };
    // over the sky, hiding as much of it as the picture says (premultiplied alpha)
    const mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms, vertexShader: PHOTO_VERT, fragmentShader: PHOTO_FRAG,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = -7;        // over the sky panorama, under the catalogue's stars
    mesh.visible = false;
    this.scene.add(mesh);
    const p = {
      o, img, mesh, uniforms, home: dist,
      // the picture's upward edge as a direction in space: its position angle, east of north
      up: new THREE.Vector3(cp * N[0] + sp * E[0], cp * N[1] + sp * E[1], cp * N[2] + sp * E[2]),
      lastUp: new THREE.Vector3(),
      halfW: img.hw * dist, halfH: img.hh * dist,   // light-years
      layer: 1,          // 0..1, set each frame by whoever owns the object (its layer's switch)
      // debris still flying apart is drawn at the size it had on the date shown: [outburst, photograph]
      grow: img.grow ?? null, scale: 1,
      state: "idle", tex: null, wanted: false, retryAt: 0,
      fade: 0,           // eases in once the picture has loaded
      within: 1,         // falls to 0 as the camera flies into the picture (eased)
      cover: 0,          // 0..1: how far it has taken over from the object's distant glow
      alpha: 0, px: 0, seen: 0,
    };
    p.lastUp.copy(p.up);
    p.radius = Math.max(p.halfW, p.halfH);
    o.photo = p;
    o.viewDir = new THREE.Vector3(-c[0], -c[1], -c[2]);
    o.frameUp = p.up;
    o.frameRange = [p.radius * 9, p.radius * 90];
    this.photos.push(p);
    return p;
  }

  /** Start fetching an object's picture now: it has been chosen as a destination. */
  want(o) {
    if (o.photo && !o.photo.tex) { o.photo.wanted = true; this._load(o.photo); }
  }

  _load(p) {
    if (p.state === "loading" || p.state === "ready" || this.time < p.retryAt) return;
    p.state = "loading";
    this.assets.fetch(p.img.file, { repeatX: false }).then((tex) => {
      p.wanted = false;
      if (!tex) { p.state = "idle"; p.retryAt = this.time + 20; return; }   // offline: the glow stays
      p.tex = p.uniforms.map.value = tex;
      p.state = "ready";
      p.fade = 0;
      p.seen = this.time;
      this._evict();
    });
  }

  /** Let go of the pictures looked at longest ago, beyond the few that are kept. */
  _evict() {
    const held = this.photos.filter((p) => p.tex).sort((a, b) => a.seen - b.seen);
    let extra = held.length - this.keep;
    for (const p of held) {
      if (extra <= 0) break;
      if (p.mesh.visible || p.cover > 0 || p.wanted) continue;
      p.tex.image?.close?.();
      p.tex.dispose();
      p.tex = p.uniforms.map.value = null;
      p.state = "idle";
      p.fade = 0;
      extra--;
    }
  }

  /**
   * @param {object} view shared view state
   * @param {Float64Array} camLy the camera from the Sun, light-years
   * @param {number} dt seconds since the last frame
   * @param {number} year the date on the clock, as a decimal year
   * @param {object} [subject] what the camera is centred on (or flying to)
   */
  update(view, camLy, dt, year, subject) {
    this.time += dt;
    let stage = 0, front = null;
    for (const p of this.photos) {
      const o = p.o, mesh = p.mesh;
      const rx = o.ly[0] - camLy[0], ry = o.ly[1] - camLy[1], rz = o.ly[2] - camLy[2];
      const d = Math.max(Math.hypot(rx, ry, rz), 1e-9);
      // The wreck of an explosion grows: scaled from the photograph's date as if every part had
      // flown at a steady speed since the outburst. Before that, there is nothing to show.
      const k = p.scale = p.grow ? Math.max(0, (year - p.grow[0]) / (p.grow[1] - p.grow[0])) : 1;
      const px = p.px = (p.radius * k / d) * view.pixelScale;
      // Not from home, where the sky panorama already holds it: only once well on the way there.
      const near = smoothstep(1.25, 2.2, p.home / d);
      const want = p.layer * near * smoothstep(8, 20, px);

      _v.set(rx, ry, rz).applyQuaternion(view.camQuatInv);
      const reach = px * 1.5;
      const inView = _v.z < 0
        ? Math.abs(_v.x / -_v.z) * view.pixelScale < view.width / 2 + reach && Math.abs(_v.y / -_v.z) * view.pixelScale < view.height / 2 + reach
        : d < p.radius * 2;
      // Flying on into it, past a couple of screens across, there is no more detail to show.
      // And when the camera is close in on something else that lies inside it (the pulsar in
      // the Crab Nebula, the star in the Homunculus) the picture steps aside sooner: from
      // within the cloud, a flat view of it from outside is no backdrop at all.
      const own = !subject || subject === o;
      const goal = 1 - smoothstep(view.height * (own ? 1.4 : 0.5), view.height * (own ? 2.6 : 1.1), px);
      const within = p.within += (goal - p.within) * (1 - Math.exp(-dt * 5));
      if (want > 0 && goal > 0 && inView) this._load(p);

      p.fade = p.state === "ready" ? Math.min(1, p.fade + dt / 0.7) : 0;
      p.cover = want * p.fade;
      const a = p.alpha = p.cover * (within < 0.004 ? 0 : within);
      mesh.visible = a > 0.003 && inView;
      if (!mesh.visible) continue;
      p.seen = this.time;
      stage = Math.max(stage, a * smoothstep(30, 140, px));
      if (a > 0.3 && px > 40 && px > (front?.px ?? 0)) front = p;

      // Facing the camera, and upright about its own upward edge. From the Sun that is exactly
      // how it lies on the sky; circling it, the picture stays level instead of spinning.
      _f.set(rx, ry, rz).divideScalar(d);
      _u.copy(p.up).addScaledVector(_f, -p.up.dot(_f));
      if (_u.lengthSq() > 1e-6) p.lastUp.copy(_u.normalize()); else _u.copy(p.lastUp);
      _r.crossVectors(_f, _u).normalize();
      _u.crossVectors(_r, _f);
      mesh.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _u, _n.copy(_f).negate()));
      mesh.position.set(rx, ry, rz);
      mesh.scale.set(p.halfW * k, p.halfH * k, 1);
      p.uniforms.uOpacity.value = a;
    }
    // eased, so the sky does not jump as a picture swings out of view
    this.stage += (stage - this.stage) * (1 - Math.exp(-dt * 3));
    this.front = front;
  }
}

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
