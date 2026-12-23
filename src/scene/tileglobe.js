// Streaming level-of-detail globe.
//
// A quadtree of map tiles draped over a sphere, refined wherever the camera is close enough
// to need more detail: the same idea as any web map, wrapped around a planet. It works with
// any tile pyramid that uses the geographic "2 x 1 tiles at level 0" layout (NASA Solar
// System Treks, EOX Sentinel-2 WGS84), which covers Earth, the Moon, Mars, Mercury and most
// of the mapped moons.
//
// Precision: each tile's vertices are stored relative to the tile's own centre, and three.js
// composes model-view matrices in double precision on the CPU, so the GPU only sees small
// offsets. That is what lets you go from a full-disc view to a few kilometres' altitude
// without the surface jittering.

import * as THREE from "three";

const DEG = Math.PI / 180;
const NEW = 0, LOADING = 1, READY = 2, MISSING = 3, FAILED = 4;

const _v = new THREE.Vector3();
const _sphere = new THREE.Sphere();
const _m = new THREE.Matrix4();
const _ll = [0, 0];
const MERC_LAT = (Math.atan(Math.sinh(Math.PI)) * 180) / Math.PI; // 85.051129deg, the Mercator limit

class Tile {
  constructor(globe, z, x, y, parent) {
    this.globe = globe;
    this.z = z; this.x = x; this.y = y;
    this.parent = parent;
    this.children = null;
    this.state = NEW;
    this.texture = null;       // texture this tile draws with (its own, or borrowed from an ancestor)
    this.ownsTexture = false;
    this.uvXform = new THREE.Vector4(1, 1, 0, 0);
    this.tint = globe.tintFor(z);
    this.terminal = false;     // no imagery below this tile: stop refining
    this.mesh = null;
    this.lastUsed = 0;
    this.retryAt = 0;
    this.fails = 0;
    this.loadedTime = null;    // the date string this tile's texture was fetched for (time layers)
    this.needsRefresh = false; // date moved on: refetch in the background, keep drawing the old one
    this.refreshing = false;

    // Geographic bounds come from the globe's projection (geographic or Mercator), so the rest
    // of the quadtree is projection-agnostic.
    globe.lonLatOf(z, x, y, 0, 0, _ll); this.lonW = _ll[0]; this.latN = _ll[1];
    globe.lonLatOf(z, x, y, 1, 1, _ll); this.lonE = _ll[0]; this.latS = _ll[1];
    this.lonMid = (this.lonW + this.lonE) / 2;
    this.latMid = (this.latN + this.latS) / 2;
    this.lonSpan = Math.abs(this.lonE - this.lonW);

    const R = globe.radius;
    globe.lonLatOf(z, x, y, 0.5, 0.5, _ll);
    this.center = globe.pointAt(_ll[0], _ll[1], new THREE.Vector3());
    this.dir = this.center.clone().normalize();
    let r2 = 0;
    for (let i = 0; i <= 2; i++)
      for (let j = 0; j <= 2; j++) {
        globe.lonLatOf(z, x, y, i / 2, j / 2, _ll);
        globe.pointAt(_ll[0], _ll[1], _v);
        r2 = Math.max(r2, _v.distanceToSquared(this.center));
      }
    this.boundR = Math.sqrt(r2) * 1.02;
    // angular radius of the patch as seen from the globe's centre
    this.angR = 2 * Math.asin(Math.min(1, this.boundR / (2 * R)));
    this.texelKm = globe.texelKm(z, this.latMid);
  }
}

export class TileGlobe {
  /**
   * @param {object} o
   * @param {number} o.radius        sphere radius in km
   * @param {object} o.provider      { layers: [{url, min?, max, size?, tint?}], lonWest? }
   * @param {(tile) => THREE.Material} o.makeMaterial   builds the material for one tile
   * @param {number} [o.anisotropy]
   */
  constructor({ radius, provider, makeMaterial, anisotropy = 4, maxTiles = 320 }) {
    this.radius = radius;
    this.provider = provider;
    this.layers = provider.layers.map((l) => ({ min: 0, size: 256, tint: null, ...l }));
    this.maxLevel = Math.max(...this.layers.map((l) => l.max));
    // Time-varying layers (NASA GIBS daily imagery): their URLs carry a {t} date token, filled
    // from setTime(). They always sit at the coarse end of the stack (a dated global mosaic),
    // below any date-independent high-res layer, so "is this a dated tile?" is just z <= maxTimeLevel.
    this.hasTime = this.layers.some((l) => l.time);
    this.maxTimeLevel = this.hasTime ? Math.max(...this.layers.filter((l) => l.time).map((l) => l.max)) : -1;
    this.timeStr = null;       // current date, "YYYY-MM-DD", or null (no dated imagery → base shows)
    this.timeEpoch = 0;        // bumped on every date change, to discard in-flight loads for the old date
    this.lonWest = provider.lonWest ?? -180;
    // "geographic" = equirectangular WGS84, 2x1 tiles at level 0 (NASA Trek, EOX). "mercator" =
    // Web Mercator / EPSG:3857, 1x1 at level 0, north-up (Esri, most high-res aerial basemaps).
    this.scheme = provider.scheme ?? "geographic";
    // Mercator stops at +-85deg, but the outermost tile row is stretched to the poles in the mesh
    // (see _buildMesh), so the globe fully covers the sphere and the base texture can be hidden
    // like a geographic globe. Keeping the base coplanar underneath instead z-fights into bands.
    this.keepBase = false;
    this.makeMaterial = makeMaterial;
    this.anisotropy = anisotropy;
    this.maxTiles = maxTiles;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.frame = 0;
    this.tau = 1.3;              // refine when a texel would cover more than this many pixels
    this.loading = 0;
    this.maxConcurrent = 10;
    this.tileCount = 0;
    this.visible = new Set();
    this.wanted = [];
    this.frustum = new THREE.Frustum();
    this.cam = new THREE.Vector3();
    this.camDir = new THREE.Vector3();
    this.indexCache = new Map();
    this.enabled = true;
    this.failedHard = false;     // imagery host unreachable: stop trying, the base texture stays
    this.roots = this.scheme === "mercator"
      ? [new Tile(this, 0, 0, 0, null)]
      : [new Tile(this, 0, 0, 0, null), new Tile(this, 0, 1, 0, null)];
    this.tileCount = this.roots.length;
  }

  /** Fractional position (px, py in 0..1) inside tile z/x/y -> [lonDeg, latDeg]. */
  lonLatOf(z, x, y, px, py, out = [0, 0]) {
    if (this.scheme === "mercator") {
      const n = 1 << z;
      out[0] = ((x + px) / n) * 360 - 180;
      out[1] = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py)) / n))) * 180) / Math.PI;
    } else {
      const span = 180 / (1 << z);
      out[0] = this.lonWest + (x + px) * span;
      out[1] = 90 - (y + py) * span;
    }
    return out;
  }

  /** Ground size of one source texel at level z and the given latitude, km. */
  texelKm(z, latDeg) {
    const size = this.tileSizeFor(z);
    if (this.scheme === "mercator") {
      // Mercator tiles are square in projection; ground resolution shrinks with cos(latitude).
      return (((2 * Math.PI * this.radius) / (size * (1 << z))) * Math.cos(latDeg * DEG));
    }
    return ((180 / (1 << z)) * DEG * this.radius) / size;
  }

  get ready() {
    return this.roots.every((r) => r.state === READY);
  }

  /** Smallest texel the imagery offers (at the equator), km. */
  get finestTexelKm() {
    const l = this.layers.reduce((a, b) => (b.max > a.max ? b : a));
    const size = l.size ?? 256;
    return this.scheme === "mercator"
      ? (2 * Math.PI * this.radius) / (size * (1 << l.max))
      : ((180 / (1 << l.max)) * DEG * this.radius) / size;
  }

  layerFor(z) {
    for (const l of this.layers) if (z >= l.min && z <= l.max) return l;
    return this.layers[this.layers.length - 1];
  }
  tileSizeFor(z) { return this.layerFor(z).size; }
  tintFor(z) {
    const t = this.layerFor(z).tint;
    return t ? new THREE.Vector3(t[0], t[1], t[2]) : new THREE.Vector3(1, 1, 1);
  }
  urlFor(t) {
    const l = this.layerFor(t.z);
    if (l.time && !this.timeStr) return null; // dated layer with no date set: treat the tile as missing
    let url = l.url.replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y);
    if (l.time) url = url.replace("{t}", this.timeStr);
    return url;
  }

  _isTimeLevel(z) { return z <= this.maxTimeLevel; }

  /**
   * Set the date for time-varying layers. Already-loaded dated tiles keep drawing until their
   * replacement for the new date arrives (see _refreshTime), so scrubbing the clock never flashes
   * the base map. An epoch guards against a fast scrub landing a tile from a date already left behind.
   */
  setTime(str) {
    if (str === this.timeStr) return;
    const toNone = str === null;   // no imagery for this date (before the archive): fall back to the base
    this.timeStr = str;
    this.timeEpoch++;
    if (!this.hasTime) return;
    const mark = (t) => {
      if (t.z <= this.maxTimeLevel) {
        if (toNone) {                                                         // drop dated tiles → base map shows
          if (t.ownsTexture && t.texture) { t.texture.dispose(); t.texture.image?.close?.(); }
          t.texture = null; t.ownsTexture = false; t.terminal = false; t.needsRefresh = false; t.fails = 0; t.state = NEW;
        } else if (t.state === READY && t.ownsTexture) t.needsRefresh = true; // keep it; refetch in the background
        else if (t.terminal || t.state === MISSING) {                         // borrowed/absent: redo from scratch
          t.terminal = false; t.texture = null; t.ownsTexture = false; t.fails = 0; t.state = NEW;
        }
        // NEW / LOADING / FAILED tiles will pick up the new date on their next load
      }
      if (t.z < this.maxTimeLevel && t.children) for (const c of t.children) mark(c);
    };
    for (const r of this.roots) mark(r);
  }

  /** Point on the sphere for a longitude/latitude in degrees (east-positive), body frame. */
  pointAt(lonDeg, latDeg, out) {
    const lon = lonDeg * DEG, lat = latDeg * DEG, cl = Math.cos(lat), R = this.radius;
    return out.set(R * cl * Math.cos(lon), R * Math.sin(lat), -R * cl * Math.sin(lon));
  }

  // --------------------------------------------------------------------------- selection
  /**
   * Choose the tiles to draw this frame.
   * @param {THREE.Vector3} camLocal  camera position in the globe's frame, km
   * @param {THREE.Matrix4} viewProjLocal  projection * view * globeWorld
   * @param {number} pixelScale  viewport height in device px / (2 tan(fov / 2))
   */
  update(camLocal, viewProjLocal, pixelScale) {
    this.frame++;
    if (!this.enabled) return;
    this.cam.copy(camLocal);
    this.camR = camLocal.length();
    this.camDir.copy(camLocal).divideScalar(this.camR);
    this.camLat = Math.asin(THREE.MathUtils.clamp(this.camDir.y, -1, 1)) / DEG;
    this.camLon = Math.atan2(-this.camDir.z, this.camDir.x) / DEG;
    this.horizon = this.camR > this.radius * 1.00001 ? Math.acos(this.radius / this.camR) : 0.02;
    this.pixelScale = pixelScale;
    this.frustum.setFromProjectionMatrix(viewProjLocal);

    this.wanted.length = 0;
    const draw = [];
    for (const r of this.roots) {
      r.lastUsed = this.frame;
      if (r.state === NEW) this.wanted.push(r);
      this._visit(r, draw);
    }

    // show exactly the chosen set
    const next = new Set(draw);
    for (const t of this.visible) if (!next.has(t) && t.mesh) t.mesh.visible = false;
    for (const t of next) {
      if (!t.mesh) this._buildMesh(t);
      t.mesh.visible = true;
    }
    this.visible = next;

    this._pump();
    if (this.hasTime && this.timeStr) this._refreshTime();
    if (this.frame % 90 === 0) this._prune();
  }

  _distanceTo(t) {
    let dl = this.camLon - t.lonMid;
    dl -= 360 * Math.round(dl / 360);
    const half = t.lonSpan / 2;
    const lon = t.lonMid + THREE.MathUtils.clamp(dl, -half, half);
    const lat = THREE.MathUtils.clamp(this.camLat, Math.min(t.latN, t.latS), Math.max(t.latN, t.latS));
    return this.pointAt(lon, lat, _v).distanceTo(this.cam);
  }

  _isVisible(t) {
    // beyond the horizon?
    const ang = Math.acos(THREE.MathUtils.clamp(t.dir.dot(this.camDir), -1, 1));
    if (ang - t.angR > this.horizon * 1.03 + 0.002) return false;
    _sphere.center.copy(t.center);
    _sphere.radius = t.boundR;
    return this.frustum.intersectsSphere(_sphere);
  }

  _visit(t, draw) {
    t.lastUsed = this.frame;
    if (!this._isVisible(t)) return;
    const dist = Math.max(this._distanceTo(t), 1e-3);
    const sse = (t.texelKm / dist) * this.pixelScale;
    if (sse > this.tau && t.z < this.maxLevel && !t.terminal && t.state === READY) {
      if (!t.children) this._split(t);
      let ready = true;
      for (const c of t.children) {
        c.lastUsed = this.frame;
        if (c.state === NEW || (c.state === FAILED && performance.now() > c.retryAt)) {
          c.priority = sse;
          this.wanted.push(c);
        }
        if (c.state !== READY) ready = false;
      }
      if (ready) {
        for (const c of t.children) this._visit(c, draw);
        return;
      }
    }
    if (t.state === READY) draw.push(t);
  }

  _split(t) {
    const z = t.z + 1, x = t.x * 2, y = t.y * 2;
    t.children = [new Tile(this, z, x, y, t), new Tile(this, z, x + 1, y, t), new Tile(this, z, x, y + 1, t), new Tile(this, z, x + 1, y + 1, t)];
    this.tileCount += 4;
  }

  // --------------------------------------------------------------------------- loading
  _pump() {
    if (this.failedHard || !this.wanted.length) return;
    // coarse levels first so there is always something to show, then by on-screen size
    this.wanted.sort((a, b) => a.z - b.z || (b.priority ?? 0) - (a.priority ?? 0));
    for (const t of this.wanted) {
      if (this.loading >= this.maxConcurrent) break;
      if (t.state === NEW || t.state === FAILED) this._load(t);
    }
  }

  _texFromBitmap(bmp) {
    const tex = new THREE.Texture(bmp);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;                 // ImageBitmaps upload top row first; tile v = 0 is north
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.anisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  /** Point an already-built mesh at this tile's current texture/tint/uv (after a swap). */
  _syncMesh(t) {
    if (!t.mesh) return;
    const u = t.mesh.material.uniforms;
    u.uTileMap.value = t.texture;
    u.uTileTint.value = t.tint;
    u.uTileUv.value = t.uvXform;
  }

  async _load(t) {
    const url = this.urlFor(t);
    if (url === null) { this._markMissing(t); return; }   // dated layer, no date → base shows through
    t.state = LOADING;
    this.loading++;
    const epoch = this.timeEpoch, dated = this._isTimeLevel(t.z);
    try {
      const res = await fetch(url, { mode: "cors" });
      if (res.status === 404 || res.status === 400 || res.status === 204) {
        this._markMissing(t);
      } else if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      } else {
        const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
        if (dated && epoch !== this.timeEpoch) {
          bmp.close?.();          // the date changed while this was in flight: drop it and reload
          t.state = NEW;
        } else {
          t.texture = this._texFromBitmap(bmp);
          t.ownsTexture = true;
          t.loadedTime = dated ? this.timeStr : null;
          t.state = READY;
          this._syncMesh(t);
        }
      }
    } catch (err) {
      t.fails++;
      if (t.z === 0 && t.fails >= 2) {
        // can't even get the root: the host is down or blocked. Fall back to the local texture.
        this.failedHard = true;
        console.warn(`[tiles] ${url} unreachable; using the built-in texture instead.`, err);
      }
      if (t.fails >= 3) this._markMissing(t);
      else { t.state = FAILED; t.retryAt = performance.now() + 4000 * t.fails; }
    } finally {
      this.loading--;
    }
  }

  /** Background re-fetch of visible dated tiles after the date changed; the old texture keeps
   *  drawing until the new one is ready, so there is no flash. */
  _refreshTime() {
    for (const t of this.visible) {
      if (this.loading >= this.maxConcurrent) break;
      if (t.needsRefresh && !t.refreshing && t.z <= this.maxTimeLevel) this._refresh(t);
    }
  }

  async _refresh(t) {
    t.refreshing = true;
    this.loading++;
    const epoch = this.timeEpoch, time = this.timeStr, url = this.urlFor(t);
    try {
      const res = url && await fetch(url, { mode: "cors" });
      if (res && res.ok) {
        const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
        if (epoch === this.timeEpoch && t.ownsTexture) {
          t.texture?.dispose(); t.texture?.image?.close?.();
          t.texture = this._texFromBitmap(bmp);
          t.loadedTime = time;
          this._syncMesh(t);
        } else {
          bmp.close?.();          // superseded, or the tile stopped owning its texture; keep what's drawn
        }
      }
      // a 404/400/204 or a network error leaves the old imagery in place (better than a hole)
    } catch { /* keep the old texture */ }
    finally {
      t.refreshing = false;
      t.needsRefresh = t.loadedTime !== this.timeStr;   // the date may have moved on again meanwhile
      this.loading--;
    }
  }

  /** No image for this tile: draw the matching quarter of its parent's instead, and stop there. */
  _markMissing(t) {
    const p = t.parent;
    if (!p || !p.texture) { t.state = MISSING; return; }
    t.texture = p.texture;
    t.ownsTexture = false;
    t.tint = p.tint;
    const s = p.uvXform;
    t.uvXform.set(s.x * 0.5, s.y * 0.5, s.z + (t.x & 1) * 0.5 * s.x, s.w + (t.y & 1) * 0.5 * s.y);
    t.terminal = true;
    t.state = READY;
    this._syncMesh(t);   // in case this tile already had a mesh (e.g. re-evaluated after a date change)
  }

  // --------------------------------------------------------------------------- geometry
  _segments(z) { return z <= 1 ? 48 : z <= 3 ? 24 : z <= 6 ? 16 : 10; }

  _index(n) {
    let idx = this.indexCache.get(n);
    if (idx) return idx;
    const row = n + 1, grid = row * row;
    const a = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const p = j * row + i;
        a.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
      }
    // skirt strips along the four edges hide the hairline cracks between neighbouring levels
    const edge = (k, e) => (e === 0 ? k : e === 1 ? n * row + k : e === 2 ? k * row : k * row + n);
    for (let e = 0; e < 4; e++)
      for (let k = 0; k < n; k++) {
        const p0 = edge(k, e), p1 = edge(k + 1, e), s0 = grid + e * row + k, s1 = s0 + 1;
        a.push(p0, s0, p1, p1, s0, s1);
      }
    idx = new THREE.BufferAttribute(new Uint16Array(a), 1);
    this.indexCache.set(n, idx);
    return idx;
  }

  _buildMesh(t) {
    const n = this._segments(t.z), row = n + 1, grid = row * row, count = grid + 4 * row;
    const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), guv = new Float32Array(count * 2);
    const c = t.center;
    // Web Mercator stops at +-85.05deg; stretch the outermost tile row to the pole so the caps
    // are covered by the edge imagery instead of leaving a hole (the base sphere also shows there).
    const topCap = this.scheme === "mercator" && t.y === 0;
    const botCap = this.scheme === "mercator" && t.y === (1 << t.z) - 1;
    const put = (k, i, j, shrink) => {
      this.lonLatOf(t.z, t.x, t.y, i / n, j / n, _ll);
      const lon = _ll[0];
      let lat = _ll[1];
      if (topCap && j === 0) lat = 90;
      else if (botCap && j === n) lat = -90;
      this.pointAt(lon, lat, _v);
      if (shrink) _v.multiplyScalar(shrink);
      pos[k * 3] = _v.x - c.x; pos[k * 3 + 1] = _v.y - c.y; pos[k * 3 + 2] = _v.z - c.z;
      uv[k * 2] = i / n; uv[k * 2 + 1] = j / n;
      guv[k * 2] = lon / 360 + 0.5; guv[k * 2 + 1] = lat / 180 + 0.5;
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(j * row + i, i, j, 0);
    // Skirts only need to hide the sub-pixel hairline crack between tiles of adjacent levels, so
    // the drop is a tiny fraction of the tile's angular size. Too deep and the inward-facing wall
    // reads as a dark band across the globe.
    const shrink = 1 - Math.min(0.004, (t.angR / n) * 0.6);
    for (let k = 0; k <= n; k++) {
      put(grid + k, k, 0, shrink);            // north edge
      put(grid + row + k, k, n, shrink);      // south edge
      put(grid + 2 * row + k, 0, k, shrink);  // west edge
      put(grid + 3 * row + k, n, k, shrink);  // east edge
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("guv", new THREE.BufferAttribute(guv, 2));
    geo.setIndex(this._index(n));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), t.boundR);
    const mesh = new THREE.Mesh(geo, this.makeMaterial(t));
    mesh.position.copy(c);
    mesh.visible = false;
    mesh.frustumCulled = false; // already culled in _isVisible
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    t.mesh = mesh;
  }

  // --------------------------------------------------------------------------- memory
  _dispose(t) {
    if (t.children) {
      for (const c of t.children) this._dispose(c);
      this.tileCount -= 4;
      t.children = null;
    }
    if (t.mesh) {
      this.group.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.mesh.material.dispose();
      t.mesh = null;
    }
    if (t.ownsTexture && t.texture) {
      t.texture.dispose();
      t.texture.image?.close?.();
    }
    t.texture = null;
    this.visible.delete(t);
  }

  _newestUse(t) {
    let u = t.lastUsed;
    if (t.children) for (const c of t.children) u = Math.max(u, this._newestUse(c));
    return u;
  }

  /** Drop subtrees nobody has looked at recently. More aggressive when over budget. */
  _prune() {
    const keepFrames = this.tileCount > this.maxTiles ? 30 : 600;
    const walk = (t) => {
      if (!t.children) return;
      let newest = 0, busy = false;
      for (const c of t.children) {
        newest = Math.max(newest, this._newestUse(c));
        if (c.state === LOADING) busy = true;
      }
      if (!busy && newest < this.frame - keepFrames) {
        for (const c of t.children) this._dispose(c);
        this.tileCount -= 4;
        t.children = null;
      } else {
        for (const c of t.children) walk(c);
      }
    };
    for (const r of this.roots) walk(r);
  }

  /** Stats for the HUD. */
  get stats() {
    let maxZ = 0;
    for (const t of this.visible) maxZ = Math.max(maxZ, t.z);
    return { drawn: this.visible.size, tiles: this.tileCount, loading: this.loading, level: maxZ };
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    for (const r of this.roots) this._dispose(r);
  }
}

export { _m as _scratchMatrix };
