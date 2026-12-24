// Texture loading with caching, off-thread decoding and solid-colour placeholders.

import * as THREE from "three";

export class Assets {
  constructor(renderer, base = "textures/", cap = Infinity) {
    this.base = base;
    this.cache = new Map();
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.maxSize = renderer.capabilities.maxTextureSize;
    // Largest texture edge we keep. On phones/tablets a 4096² map decodes to ~45 MB and an 8192²
    // to ~179 MB in GPU memory; a few of those exhaust the WebGL budget and the tab is killed.
    // Capped here, every map is shrunk once at decode time, whatever its source resolution.
    this.cap = cap;
    this.pending = 0;
    this.onProgress = null;
    this.bitmapLoader = typeof createImageBitmap === "function"
      ? new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" })
      : null;
    this.imageLoader = new THREE.TextureLoader();
  }

  /** Downscale a decoded bitmap to the size cap (keeping aspect), else return it unchanged. */
  _fit(bmp) {
    const big = Math.max(bmp.width, bmp.height);
    if (big <= this.cap) return bmp;
    const scale = this.cap / big;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas"); // widest Safari support (OffscreenCanvas is newer)
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    return canvas;
  }

  /** 1x1 texture of a constant colour, shown until the real one arrives. */
  solid(r, g, b, a = 255, srgb = true) {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  }
  solidHex(hex) {
    return this.solid((hex >> 16) & 255, (hex >> 8) & 255, hex & 255);
  }

  /**
   * Load a texture (cached by file name). Resolves to null if it can't be fetched, so callers
   * simply keep their placeholder.
   */
  load(file, opts = {}) {
    const key = `${file}|${opts.srgb ?? true}|${opts.repeatX ?? true}`;
    let p = this.cache.get(key);
    if (!p) this.cache.set(key, p = this.fetch(file, opts));
    return p;
  }

  /**
   * Load a texture without keeping it: for maps that come and go (a nebula's photograph while
   * the camera is near it), which the caller disposes of when done. Resolves to null on failure.
   */
  fetch(file, { srgb = true, repeatX = true, mipmaps = true } = {}) {
    let p;
    this.pending++;
    this.onProgress?.(this.pending);
    const url = /^(https?:)?\/\//.test(file) ? file : this.base + file;
    const finish = (tex) => {
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = mipmaps;
      tex.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = this.anisotropy;
      tex.needsUpdate = true;
      return tex;
    };
    p = new Promise((resolve) => {
      const done = (tex) => {
        this.pending--;
        this.onProgress?.(this.pending);
        resolve(tex);
      };
      const viaImage = () => this.imageLoader.load(url, (tex) => done(finish(tex)), undefined, () => {
        console.warn(`[assets] could not load ${url}`);
        done(null);
      });
      if (this.bitmapLoader) {
        this.bitmapLoader.load(url, (bmp) => {
          const tex = new THREE.Texture(this._fit(bmp));
          tex.flipY = false; // already flipped at decode time (canvas copy keeps that flip)
          done(finish(tex));
        }, undefined, viaImage);
      } else viaImage();
    });
    return p;
  }
}
