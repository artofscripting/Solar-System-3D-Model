// Convert an OpenEXR panorama (NASA SVS "Deep Star Maps 2020") to tone-mapped 8-bit RGB.
//
// Used by build_assets.py for textures/milkyway_pano.jpg. Needs three.js for its EXR decoder:
//     cd tools && npm install three@0.170.0
//     node exr_to_raw.mjs <input.exr> <output.raw>
// Writes <output.raw> (RGB, top row first) and <output.raw>.json ({w, h}).
import fs from "node:fs";
import * as THREE from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";

const [src, dst] = process.argv.slice(2);
if (!src || !dst) {
  console.error("usage: node exr_to_raw.mjs <input.exr> <output.raw>");
  process.exit(2);
}
const buf = fs.readFileSync(src);
const loader = new EXRLoader();
loader.setDataType(THREE.FloatType);
const tex = loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const { width: w, height: h, data } = tex;
const ch = data.length / (w * h);

// The map is linear radiance with a faint, noisy floor of unresolved starlight far from the
// galactic plane. Subtract that floor (keeping hue) so the sky away from the Milky Way is black,
// then compress highlights and gamma-encode.
const lum = new Float32Array(w * h);
for (let i = 0; i < w * h; i++) lum[i] = 0.2126 * data[i * ch] + 0.7152 * data[i * ch + 1] + 0.0722 * data[i * ch + 2];
const sorted = Float32Array.from(lum).sort();
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const floor = pct(0.42);
const white = pct(0.9993) - floor;
console.log(`exr ${w}x${h} channels=${ch} floor=${floor.toFixed(5)} white=${white.toFixed(4)}`);

const out = Buffer.alloc(w * h * 3);
const enc = (v) => {
  v = Math.max(0, v) / white;
  v = (v / (1 + 0.6 * v)) * 1.6; // soft shoulder
  return Math.round(255 * Math.pow(Math.min(1, v), 1 / 2.2));
};
for (let y = 0; y < h; y++) {
  const sy = h - 1 - y; // EXRLoader returns rows bottom-up (GL convention)
  for (let x = 0; x < w; x++) {
    const p = sy * w + x;
    const l = lum[p];
    const k = l > 1e-9 ? Math.max(0, l - floor) / l : 0;
    const i = p * ch;
    const o = (y * w + x) * 3;
    out[o] = enc(data[i] * k);
    out[o + 1] = enc(data[i + 1] * k);
    out[o + 2] = enc(data[i + 2] * k);
  }
}
fs.writeFileSync(dst, out);
fs.writeFileSync(dst + ".json", JSON.stringify({ w, h }));
console.log("wrote", dst);
