// GLSL for everything in the scene.
//
// Conventions shared by all shaders:
//   * World space is camera-relative: the camera is at the origin, units are km in the local
//     scene and light-years in the cosmos scene. That keeps float32 precise near the viewer.
//   * Output is linear, scene-referred HDR. Tone mapping and sRGB encoding happen once, in the
//     post-processing output pass.
//   * The local scene uses a logarithmic depth buffer (three.js chunks) so a 10 km altitude
//     and a 10-billion-km horizon can share one frustum.

const LOGDEPTH_VERT_PARS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
`;
const LOGDEPTH_VERT = /* glsl */ `
#include <logdepthbuf_vertex>
`;
const LOGDEPTH_FRAG_PARS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
`;
const LOGDEPTH_FRAG = /* glsl */ `
#include <logdepthbuf_fragment>
`;

const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;

// Optical depth through an exponential atmosphere, using Schueler's closed-form approximation
// of the Chapman function. Lets the scattering integral use one loop instead of two.
const ATMOSPHERE_COMMON = /* glsl */ `
const float PI_ = 3.14159265359;
float chapman(float x, float cosChi) {
  float c = sqrt(1.5707963 * x);
  return c / ((c - 1.0) * cosChi + 1.0);
}
// Optical depth (per unit extinction coefficient at the surface) from radius r along a ray
// whose zenith cosine is mu, out to space. H = scale height, R = surface radius, all in km.
float opticalDepth(float r, float mu, float H, float R) {
  float dens = exp(-min((r - R) / H, 60.0));
  if (mu >= 0.0) return H * dens * chapman(r / H, mu);
  float r0 = r * sqrt(max(1.0 - mu * mu, 0.0));
  float dens0 = exp(clamp((R - r0) / H, -60.0, 60.0));
  return 2.0 * H * dens0 * chapman(r0 / H, 0.0) - H * dens * chapman(r / H, -mu);
}
`;

// ============================================================================= planet surface
export const PLANET_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#ifdef USE_TILE
  attribute vec2 guv;
  uniform vec3 uTileCenter;
#endif
uniform float uRadius;
varying vec3 vUnit;      // position on the unit sphere, body frame
varying vec3 vWorldPos;  // camera-relative world position, km
varying vec2 vUv;        // texture coordinate of the albedo source (tile or global map)
varying vec2 vGuv;       // global equirectangular coordinate
#ifdef USE_MESH_NORMAL
  varying vec3 vNormalLocal;
#endif
void main() {
  #ifdef USE_TILE
    vUnit = (position + uTileCenter) / uRadius;
    vGuv = guv;
  #else
    vUnit = position;
    vGuv = uv;
  #endif
  vUv = uv;
  #ifdef USE_MESH_NORMAL
    vNormalLocal = normal;
  #endif
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${LOGDEPTH_VERT}
}
`;

export const PLANET_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
${NOISE}
${ATMOSPHERE_COMMON}

varying vec3 vUnit;
varying vec3 vWorldPos;
varying vec2 vUv;
varying vec2 vGuv;
#ifdef USE_MESH_NORMAL
  varying vec3 vNormalLocal;
#endif

uniform sampler2D uMap;
uniform float uUvOffset;
#ifdef USE_TILE
  uniform sampler2D uTileMap;
  uniform vec4 uTileUv;     // scale.xy, offset.xy into the tile texture (a child can borrow its parent's)
  uniform vec3 uTileTint;
#endif
uniform vec3 uProcBase;
uniform float uSeed;
uniform vec3 uProcAlt;      // second colour of a generated surface
uniform vec4 uProc;         // per-style numbers (see the styles below)
uniform vec3 uEmit;         // light the surface gives off itself

uniform mat3 uBodyRot;      // body frame -> world
uniform vec3 uOblate;       // (1, polar/equatorial, 1)
uniform vec3 uSunDir;       // world, unit, body -> Sun
uniform float uSunDist;     // km
uniform float uSunRadius;   // km
uniform float uSunGain;
uniform vec3 uSunColor;     // white for the Sun; the star's own colour elsewhere
#ifdef USE_SUN2
  uniform vec3 uSun2Dir;    // a second star in the sky: direction, distance, size, and its light
  uniform float uSun2Dist;
  uniform float uSun2Radius;
  uniform vec3 uSun2Color;
#endif
uniform vec3 uCenter;       // body centre, camera-relative, km
uniform float uRadius;
uniform float uLS;          // 0 = Lambert, 1 = Lommel-Seeliger (airless, dusty surfaces)
uniform float uLimb;        // extra limb darkening for cloud decks
uniform float uGain;
uniform vec3 uTint;
uniform float uTime;        // days

#ifdef USE_VEIL
  uniform vec3 uVeilColor;
  uniform float uVeil;
#endif
#ifdef USE_ATMOSPHERE
  uniform vec3 uBetaR;
  uniform vec3 uBetaMExt;
  uniform float uHR;
  uniform float uHM;
  uniform float uTopR;
  uniform vec3 uSkyColor;
#endif
#ifdef USE_EARTH
  uniform sampler2D uNightMap;
  uniform sampler2D uCloudMap;
  uniform sampler2D uSpecMap;
  uniform sampler2D uNormalMap;
  uniform float uCloudShift;
  uniform float uCloudAmount;
  uniform float uNightGain;
#endif
#ifdef USE_RINGSHADOW
  uniform sampler2D uRingMap;
  uniform float uRingInner;
  uniform float uRingOuter;
  uniform float uRingOpacity;
#endif
#if NUM_OCCLUDERS > 0
  uniform vec4 uOcc[NUM_OCCLUDERS];   // xyz centre (camera-relative), w radius
  uniform vec3 uUmbraTint;
#endif

// Fraction of a star's disc (angular radius aS) hidden by a sphere, seen from P: gives umbra
// and penumbra.
float sunCoverage(vec3 P, vec3 L, vec4 occ, float aS) {
  vec3 oc = occ.xyz - P;
  float t = dot(oc, L);
  if (t <= 0.0) return 0.0;
  float d = length(oc - L * t);
  float aO = occ.w / t;
  float sep = d / t;
  float f = 1.0 - smoothstep(abs(aO - aS), aO + aS, sep);
  return f * min(1.0, (aO * aO) / (aS * aS));
}

#if defined(USE_PROCEDURAL) && PROC_STYLE == 4
// Soft-edged craters at one size: 1 on level ground, darker in the bowls, brighter on the rims.
float craterField(vec3 unit, float scale, float seed) {
  vec3 cp = unit * scale + seed * 3.1;
  vec3 ci = floor(cp - 0.5);            // the 8 cells whose feature points can reach this sample
  float c = 1.0;
  for (int k = 0; k < 8; k++) {
    vec3 cell = ci + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 h = hash33(cell);
    float rad = 0.1 + 0.32 * h.z * h.z;
    float dd = length(cp - (cell + 0.25 + 0.5 * h)) / rad;
    c *= 1.0 - 0.3 * (1.0 - smoothstep(0.5, 1.0, dd)) + 0.22 * (1.0 - smoothstep(0.0, 0.25, abs(dd - 1.0)));
  }
  return c;
}
#endif

void main() {
  ${LOGDEPTH_FRAG}
  vec3 unit = normalize(vUnit);
  vec3 nLocal = normalize(unit / uOblate);
  #ifdef USE_MESH_NORMAL
    nLocal = normalize(vNormalLocal / uOblate);
  #endif
  vec3 V = normalize(-vWorldPos);
  vec3 L = uSunDir;
  vec3 Ll = L * uBodyRot;                       // Sun direction in the body frame (R^T * L)

  // ---- albedo
  vec2 guv = vGuv;
  vec3 emit = vec3(0.0);
  #if defined(USE_TILE)
    vec3 albedo = texture2D(uTileMap, vUv * uTileUv.xy + uTileUv.zw).rgb * uTileTint;
  #elif defined(USE_PROCEDURAL) && PROC_STYLE == 1
    // Gas giant: cloud bands that follow latitude, sheared and stirred. uProc = bands from pole
    // to pole, how much the turbulence breaks them up.
    float warp = fbm(unit * vec3(2.2, 5.0, 2.2) + uSeed) - 0.47;
    float lat = unit.y + 0.05 * warp;
    float band = sin(lat * uProc.x * 3.14159 + 1.1 * warp + uSeed) + 0.35 * sin(lat * uProc.x * 7.3 + uSeed * 2.0);
    float fine = fbm(vec3(unit.x * 3.0, lat * 34.0, unit.z * 3.0) + uSeed * 1.9);
    // storms and festoons, stretched along the bands
    float swirl = fbm(vec3(unit.x * 5.0, lat * 14.0, unit.z * 5.0) + vec3(warp * 2.0) + uSeed * 0.7) - 0.5;
    vec3 albedo = mix(uProcBase, uProcAlt, smoothstep(-0.6, 0.6, band + swirl * uProc.y));
    albedo *= (0.8 + 0.3 * fine) * (1.0 - 0.3 * smoothstep(0.6, 1.0, abs(unit.y)));
    // its own heat, showing most where the cloud is thin
    emit = uEmit * (0.5 + 0.7 * fine) * (0.55 + 0.45 * smoothstep(-0.3, 0.7, -band - swirl * uProc.y));
  #elif defined(USE_PROCEDURAL) && PROC_STYLE == 2
    // A world of ice: bright plains crossed by long darker fractures, as on Europa. Each
    // fracture follows one of a dozen circles drawn at random round the globe.
    float n1 = fbm(unit * 3.1 + uSeed), n2 = fbm(unit * 11.0 + uSeed * 2.3);
    vec3 albedo = mix(uProcBase, uProcAlt, smoothstep(0.38, 0.7, n1) * 0.7) * (0.9 + 0.2 * n2);
    float crack = 0.0;
    for (int k = 0; k < 12; k++) {
      vec3 h = hash33(vec3(float(k) * 7.31 + uSeed, uSeed * 3.7 + 1.0, float(k) * 1.93 + 2.0));
      vec3 pole = normalize(h - 0.5 + 1e-3);
      float d = abs(dot(unit, pole) - (h.x - 0.5) * 0.9 + 0.04 * (fbm(unit * 3.0 + float(k)) - 0.5));
      crack = max(crack, (1.0 - smoothstep(0.0, 0.004 + 0.012 * h.y, d)) * (0.45 + 0.55 * h.z));
    }
    albedo = mix(albedo, uProcAlt * 0.5, crack * 0.75);
  #elif defined(USE_PROCEDURAL) && PROC_STYLE == 3
    // Locked to its star, which is always overhead at local +x: open water there, ice everywhere
    // else (an "eyeball" world). uProc.x = how far round the thaw reaches, as a cosine.
    float n = fbm(unit * 3.4 + uSeed) - 0.5, n2 = fbm(unit * 13.0 + uSeed * 1.7);
    float thaw = smoothstep(uProc.x - 0.12, uProc.x + 0.12, unit.x + 0.35 * n);
    vec3 albedo = mix(uProcAlt * (0.85 + 0.3 * n2), uProcBase * (0.8 + 0.4 * n2), thaw);
    float cloud = smoothstep(0.45, 0.8, fbm(unit * 6.0 + uSeed * 3.3) + 0.35 * (unit.x - 0.6)) * thaw;
    albedo = mix(albedo, vec3(0.92), cloud * 0.7);
  #elif defined(USE_PROCEDURAL) && PROC_STYLE == 4
    // Bare rock and dust in two tones, cratered at two sizes, with (if uEmit is set) molten rock
    // glowing in the cracks. uProc.x = how far dust or weather has smoothed the craters away.
    float n1 = fbm(unit * 2.3 + uSeed), n2 = fbm(unit * 8.0 + uSeed * 1.7), n3 = fbm(unit * 24.0 + uSeed * 3.0);
    float pits = craterField(unit, 4.0, uSeed) * mix(1.0, craterField(unit, 11.0, uSeed + 7.0), 0.8);
    vec3 albedo = mix(uProcBase, uProcAlt, smoothstep(0.3, 0.72, n1)) * (0.72 + 0.4 * n2) * (0.9 + 0.2 * n3) * mix(pits, 1.0, uProc.x);
    emit = uEmit * pow(1.0 - abs(fbm(unit * 4.0 + uSeed * 5.0) - 0.5) * 2.0, 10.0);
  #elif defined(USE_PROCEDURAL)
    vec3 pp = unit * 2.6 + uSeed;
    float n1 = fbm(pp);
    float n2 = fbm(unit * 9.0 + uSeed * 1.7);
    // a scattering of soft-edged craters
    vec3 cp = unit * 5.0 + uSeed * 3.1;
    vec3 ci = floor(cp - 0.5);          // the 8 cells whose feature points can reach this sample
    float crater = 1.0;
    for (int k = 0; k < 8; k++) {
      vec3 cell = ci + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
      vec3 h = hash33(cell);
      float rad = 0.12 + 0.3 * h.z * h.z;
      float dd = length(cp - (cell + 0.25 + 0.5 * h)) / rad;
      crater *= 1.0 - 0.28 * (1.0 - smoothstep(0.55, 1.0, dd)) + 0.2 * (1.0 - smoothstep(0.0, 0.25, abs(dd - 1.0)));
    }
    vec3 albedo = uProcBase * (0.62 + 0.75 * n1) * (0.86 + 0.28 * n2) * crater;
  #else
    vec3 albedo = texture2D(uMap, vec2(vUv.x + uUvOffset, vUv.y)).rgb;
  #endif
  albedo *= uTint * uGain;
  #ifdef USE_VEIL
    albedo = mix(albedo, uVeilColor, uVeil);
  #endif

  // ---- surface normal (Earth: relief from the normal map)
  #ifdef USE_EARTH
    vec3 eastRaw = cross(vec3(0.0, 1.0, 0.0), nLocal);
    float eastLen = length(eastRaw);
    vec3 east = eastLen > 1e-6 ? eastRaw / eastLen : vec3(1.0, 0.0, 0.0);   // undefined exactly at the poles
    vec3 north = cross(nLocal, east);
    vec3 nt = texture2D(uNormalMap, guv).xyz * 2.0 - 1.0;
    float water = texture2D(uSpecMap, guv).r;
    vec3 nRelief = normalize(nLocal + (east * nt.x + north * nt.y) * 1.6 * (1.0 - water));
    vec3 Ng = normalize(uBodyRot * nLocal);     // geometric normal
    vec3 N = normalize(uBodyRot * nRelief);
  #else
    vec3 N = normalize(uBodyRot * nLocal);
    vec3 Ng = N;
  #endif

  float mu0g = dot(Ng, L);
  float mu0 = dot(N, L);
  float mu = max(dot(Ng, V), 0.0);

  // ---- shadows: eclipses by other bodies, and Saturn's rings
  float shadow = 1.0;
  vec3 umbra = vec3(0.0);
  #if NUM_OCCLUDERS > 0
    for (int i = 0; i < NUM_OCCLUDERS; i++) {
      float c = sunCoverage(vWorldPos, L, uOcc[i], uSunRadius / uSunDist);
      shadow *= 1.0 - c;
      umbra += uUmbraTint * c;
    }
  #endif
  #ifdef USE_RINGSHADOW
    {
      vec3 P = unit * uRadius * uOblate;
      float t = abs(Ll.y) > 1e-6 ? -P.y / Ll.y : -1.0;   // Sun in the ring plane: rings cast no shadow
      if (t > 0.0) {
        float r = length(P.xz + Ll.xz * t);
        float rr = (r - uRingInner) / (uRingOuter - uRingInner);
        if (rr > 0.0 && rr < 1.0) shadow *= 1.0 - texture2D(uRingMap, vec2(rr, 0.5)).a * uRingOpacity * 0.9;
      }
    }
  #endif

  // ---- sunlight reaching the surface
  vec3 sunColor = uSunColor * uSunGain;
  vec3 sky = vec3(0.0);
  #ifdef USE_ATMOSPHERE
    // Direct light reddens toward the terminator; the sky fills in a soft twilight.
    float odR = opticalDepth(uRadius, mu0g, uHR, uRadius);
    float odM = opticalDepth(uRadius, mu0g, uHM, uRadius);
    sunColor *= exp(-(uBetaR * odR + uBetaMExt * odM)) * smoothstep(-0.02, 0.02, mu0g);
    sky = uSkyColor * uSunGain * smoothstep(-0.28, 0.35, mu0g);
  #endif

  // Lunar-Lambert: Lambert for bright/cloudy bodies, Lommel-Seeliger for dark dusty ones, which
  // is what makes a full Moon look flat rather than like a shaded ball.
  float lambert = max(mu0, 0.0);
  float seeliger = mu0 > 0.0 ? 2.0 * mu0 / (max(mu0, 0.0) + mu + 1e-4) : 0.0;
  float diff = mix(lambert, min(seeliger, 1.6) * 0.72, uLS);
  diff *= pow(max(mu, 1e-3), uLimb);

  vec3 light = sunColor * diff * shadow + sky + umbra * max(mu0g, 0.0) * uSunGain;
  #ifdef USE_SUN2
  {
    // a second sun: the same reflectance and its own eclipses, added to the first
    float m2 = dot(N, uSun2Dir);
    float seeliger2 = m2 > 0.0 ? 2.0 * m2 / (m2 + mu + 1e-4) : 0.0;
    float diff2 = mix(max(m2, 0.0), min(seeliger2, 1.6) * 0.72, uLS) * pow(max(mu, 1e-3), uLimb);
    #if NUM_OCCLUDERS > 0
      for (int i = 0; i < NUM_OCCLUDERS; i++) diff2 *= 1.0 - sunCoverage(vWorldPos, uSun2Dir, uOcc[i], uSun2Radius / uSun2Dist);
    #endif
    light += uSun2Color * diff2;
  }
  #endif
  // a glowing ball is dimmer toward its edge, where the line of sight meets cooler, higher layers
  vec3 color = albedo * light + emit * (0.35 + 0.65 * pow(max(mu, 0.0), 0.7));

  #ifdef USE_EARTH
    float lat = (guv.y - 0.5) * PI_;
    // Sentinel-2 mosaics have no sea ice: add the Arctic pack.
    float ice = water * smoothstep(1.27, 1.40, lat + 0.07 * (vnoise(unit * 30.0) - 0.5));
    color = mix(color, vec3(0.80, 0.86, 0.92) * light, ice);

    // sun glint on open water
    vec3 Hsum = L + V;
    vec3 Hh = Hsum / max(length(Hsum), 1e-5);
    float nh = clamp(dot(Ng, Hh), 0.0, 1.0);
    float fres = 0.02 + 0.98 * pow(clamp(1.0 - dot(V, Hh), 0.0, 1.0), 5.0);
    // a tight core where the sea is calm, inside a broad sheen from wind-roughened water
    float glint = (pow(nh, 520.0) * 3.2 + pow(nh, 70.0) * 0.32 + pow(nh, 14.0) * 0.045) * (0.4 + 5.0 * fres);
    // The water mask has 10 km texels. Zoomed far past that it cannot tell a harbour from its
    // piers, and the streamed imagery already shows the water as it really looked, so the
    // synthetic glint fades out on the way down (gone below a few tens of km).
    float maskPx = max(fwidth(guv.x) * 4096.0, fwidth(guv.y) * 2048.0);   // mask texels per pixel
    glint *= smoothstep(0.004, 0.028, maskPx);
    color += sunColor * shadow * glint * water * (1.0 - ice) * step(0.0, mu0g);

    // clouds, with a touch of parallax shadow on the ground
    vec2 cuv = vec2(guv.x + uCloudShift, guv.y);
    // The cloud map runs out of detail (~10 km per texel) long before the ground does. Once
    // it is being magnified, break its soft gradients up with finer structure so banks of
    // cloud keep crisp, puffy edges instead of turning to fog.
    float texelsPerPx = max(fwidth(cuv.x) * 4096.0, fwidth(cuv.y) * 2048.0);
    float mag = clamp(1.0 - texelsPerPx * 1.6, 0.0, 1.0);
    float puff = mag > 0.0 ? (fbm(unit * 620.0 + vec3(uCloudShift * 40.0)) - 0.5) * 0.9 * mag : 0.0;
    float cLo = 0.08 + 0.2 * mag, cHi = 0.95 - 0.25 * mag;
    float cloud = smoothstep(cLo, cHi, texture2D(uCloudMap, cuv).r + puff) * uCloudAmount;
    vec2 shOff = vec2(dot(Ll, east) / max(cos(lat), 0.2), dot(Ll, north) * 2.0) * 0.0009;
    float cshadow = smoothstep(cLo, cHi, texture2D(uCloudMap, cuv - shOff).r + puff) * uCloudAmount;
    color *= 1.0 - 0.45 * cshadow * (1.0 - cloud);
    vec3 cloudLit = vec3(0.96) * (sunColor * max(mu0g, 0.0) * shadow * (0.75 + 0.25 * mu) + sky * 1.4);
    color = mix(color, cloudLit, cloud);

    // city lights
    float night = 1.0 - smoothstep(-0.12, 0.06, mu0g);
    vec3 lights = texture2D(uNightMap, guv).rgb;
    lights = max(lights - 0.035, 0.0);
    color += lights * lights * uNightGain * night * (1.0 - 0.85 * cloud);
  #endif

  // ---- aerial perspective: extinction along the view ray (in-scatter is added by the shell)
  #ifdef USE_ATMOSPHERE
    vec3 camRel = -uCenter;                       // camera relative to the body centre
    float rc = length(camRel);
    float vR = opticalDepth(uRadius, mu, uHR, uRadius);
    float vM = opticalDepth(uRadius, mu, uHM, uRadius);
    if (rc < uTopR) {
      float muC = dot(camRel / rc, V);
      vR -= opticalDepth(rc, muC, uHR, uRadius);
      vM -= opticalDepth(rc, muC, uHM, uRadius);
    }
    color *= exp(-(uBetaR * max(vR, 0.0) + uBetaMExt * max(vM, 0.0)));
  #endif

  gl_FragColor = vec4(color, 1.0);
}
`;

// ============================================================================= atmosphere shell
// Single scattering (Rayleigh + Mie), integrated along the view ray on a shell mesh. The light
// path's optical depth is analytic (Chapman), so this is one loop. Blended additively over the
// surface, which applies its own view-ray extinction.
export const ATMOSPHERE_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${LOGDEPTH_VERT}
}
`;

export const ATMOSPHERE_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
${ATMOSPHERE_COMMON}
varying vec3 vWorldPos;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uTopR;
uniform vec3 uSunDir;
uniform float uSunGain;
uniform vec3 uSunColor;    // the colour of the star's light (white for the Sun)
uniform vec3 uBetaR;
uniform vec3 uBetaM;
uniform vec3 uBetaMExt;
uniform float uHR;
uniform float uHM;
uniform float uG;
uniform mat3 uToLocal;     // world -> body frame
uniform float uFlatten;    // equatorial / polar radius (1 for a sphere)
uniform float uMultiScatter;
uniform float uDither;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  ${LOGDEPTH_FRAG}
  // Work in a frame where an oblate planet is a sphere.
  vec3 d = uToLocal * normalize(vWorldPos);
  vec3 c = uToLocal * uCenter;
  vec3 Ls = uToLocal * uSunDir;
  d.y *= uFlatten; c.y *= uFlatten; Ls.y *= uFlatten;
  float stretch = length(d);
  d /= stretch;
  Ls = normalize(Ls);

  // Ray parameter s is measured from the point of closest approach to the centre, which keeps
  // the maths well-conditioned however far away the camera is.
  float b = dot(d, c);
  vec3 perp = c - d * b;
  float p2 = dot(perp, perp);
  float discT = uTopR * uTopR - p2;
  if (discT <= 0.0) discard;
  float hT = sqrt(discT);
  float sCam = -b;
  float s0 = max(-hT, sCam);
  float s1 = hT;
  float discG = uRadius * uRadius - p2;
  if (discG > 0.0) {
    float hG = sqrt(discG);
    if (-hG > sCam) s1 = -hG;           // the ray ends on the ground
    else if (hG > sCam) discard;        // camera below the surface
  }
  if (s1 <= s0) discard;

  const int STEPS = ATMO_STEPS;
  float ds = (s1 - s0) / float(STEPS);
  float jitter = hash12(gl_FragCoord.xy + uDither) - 0.5;
  float tvR = 0.0, tvM = 0.0;
  vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float s = s0 + (float(i) + 0.5 + 0.35 * jitter) * ds;
    vec3 q = d * s - perp;                 // sample position relative to the centre
    float r = length(q);
    float h = max(r - uRadius, 0.0);
    float dR = exp(-h / uHR) * ds;
    float dM = exp(-h / uHM) * ds;
    tvR += 0.5 * dR; tvM += 0.5 * dM;
    float mu = dot(q, Ls) / r;
    // In the planet's shadow? (soft edge stands in for refraction and the Sun's width)
    float r0 = r * sqrt(max(1.0 - mu * mu, 0.0));
    float lit = mu > 0.0 ? 1.0 : smoothstep(uRadius - 6.0 * uHR * 0.05, uRadius + uHR * 0.6, r0);
    if (lit > 0.0) {
      float tsR = opticalDepth(r, mu, uHR, uRadius);
      float tsM = opticalDepth(r, mu, uHM, uRadius);
      vec3 T = exp(-(uBetaR * (tvR + tsR) + uBetaMExt * (tvM + tsM))) * lit;
      sumR += T * dR;
      sumM += T * dM;
    }
    tvR += 0.5 * dR; tvM += 0.5 * dM;
  }
  float cosT = dot(d, Ls);
  float phaseR = 3.0 / (16.0 * PI_) * (1.0 + cosT * cosT);
  float g = uG, g2 = g * g;
  float phaseM = 3.0 / (8.0 * PI_) * ((1.0 - g2) * (1.0 + cosT * cosT)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * cosT, 1.5));
  // distances were measured in the stretched frame
  vec3 Lin = (uBetaR * phaseR * sumR + uBetaM * phaseM * sumM) / stretch;
  gl_FragColor = vec4(Lin * uSunColor * uSunGain * PI_ * uMultiScatter, 1.0);
}
`;

// ============================================================================= Sun
export const SUN_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vUnit;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vUnit = position;
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${LOGDEPTH_VERT}
}
`;

export const SUN_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
${NOISE}
varying vec3 vUnit;
varying vec3 vWorldPos;
varying vec2 vUv;
uniform sampler2D uMap;
uniform mat3 uBodyRot;
uniform float uTime;       // seconds, wall clock: the surface always simmers
uniform float uIntensity;
uniform vec3 uTint;        // colour relative to the Sun's (white for the Sun itself)
uniform vec4 uGran;        // convection cells: large and small scale, contrast; and how much of the Sun's map of spots to keep
uniform float uSpots;      // dark starspots, as cool active stars have: 0 none (the Sun's are in its map), 1 heavily spotted
void main() {
  ${LOGDEPTH_FRAG}
  vec3 unit = normalize(vUnit);
  vec3 N = normalize(uBodyRot * unit);
  vec3 V = normalize(-vWorldPos);
  float mu = max(dot(N, V), 0.0);
  vec3 tex = texture2D(uMap, vUv).rgb;
  // boiling granulation at two scales, drifting slowly (the Sun: 14, 55, contrast 1)
  float t = uTime * 0.03;
  float g1 = fbm(unit * uGran.x + vec3(t, -t * 0.7, t * 0.4));
  float g2 = fbm(unit * uGran.y + vec3(-t * 2.0, t * 1.6, t));
  float gran = 1.0 + uGran.z * (0.42 * g1 + 0.22 * g2 - 0.28);
  // photosphere: mostly white-gold, keeping the texture's spots and faculae
  float lum = dot(tex, vec3(0.3, 0.55, 0.15));
  vec3 base = mix(vec3(1.0, 0.86, 0.62), tex * 1.5, uGran.w) * mix(1.0, 0.55 + 0.85 * lum, uGran.w / 0.45) * gran;
  if (uSpots > 0.0) {
    // spot groups with dark cores, turning with the star
    float s = fbm(unit * 3.4 + vec3(5.7, 1.3, 9.1)) + 0.25 * fbm(unit * 11.0 + vec3(2.2, t * 0.3, 4.4));
    float edge = 0.92 - 0.2 * uSpots;
    base *= 1.0 - 0.45 * smoothstep(edge - 0.07, edge, s) - 0.3 * smoothstep(edge, edge + 0.05, s);
  }
  // limb darkening, stronger in blue, so the edge reddens
  vec3 u = vec3(0.50, 0.66, 0.84);
  vec3 limb = 1.0 - u * (1.0 - pow(mu, 0.55));
  gl_FragColor = vec4(base * uTint * limb * uIntensity, 1.0);
}
`;

// Billboard quad facing the camera. uSize is the half-width in km.
export const BILLBOARD_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform vec3 uCenter;
uniform float uSize;
varying vec2 vP;
void main() {
  vP = position.xy;
  vec3 fwd = normalize(uCenter);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0) + fwd.yzx * 1e-3));
  vec3 up = cross(right, fwd);
  vec3 wp = uCenter + (right * position.x + up * position.y) * uSize;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  ${LOGDEPTH_VERT}
}
`;

export const CORONA_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
${NOISE}
varying vec2 vP;
uniform float uTime;
uniform float uSizeRadii;   // quad half-width in solar radii
uniform float uIntensity;
uniform vec3 uTint;         // the star's colour relative to the Sun's
void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = vP * uSizeRadii;
  float r = length(p);
  if (r < 0.9) discard;
  float ang = atan(p.y, p.x);
  vec3 q = vec3(cos(ang), sin(ang), 0.0);
  float streamers = fbm(q * 3.0 + vec3(0.0, 0.0, uTime * 0.01)) * 0.9 + fbm(q * 11.0 + vec3(uTime * 0.02)) * 0.45;
  float fall = pow(1.0 / max(r, 1.0), 2.4 + 1.6 * streamers);
  float inner = smoothstep(0.9, 1.02, r);
  float edge = 1.0 - smoothstep(uSizeRadii * 0.6, uSizeRadii, r);
  vec3 col = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.93, 0.82), smoothstep(1.0, 2.5, r)) * uTint;
  gl_FragColor = vec4(col * fall * inner * edge * uIntensity * (0.55 + 0.9 * streamers), 1.0);
}
`;

// The star-like glare a camera or an eye sees around a point too bright to resolve.
export const GLARE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uIntensity;
uniform vec3 uColor;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float core = exp(-r * r * 900.0) * 6.0;
  float halo = pow(max(1.0 - r, 0.0), 5.0) * 0.55 / (0.02 + r * 6.0);
  // faint diffraction spikes
  vec2 a = abs(vP);
  float spikes = (exp(-a.y * 220.0) + exp(-a.x * 220.0)) * pow(max(1.0 - r, 0.0), 3.0) * 0.16;
  float fade = 1.0 - smoothstep(0.75, 1.0, r);
  gl_FragColor = vec4(uColor * (core + halo + spikes) * fade * uIntensity, 1.0);
}
`;

// ============================================================================= rings
export const RING_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vLocal;
varying vec3 vWorldPos;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${LOGDEPTH_VERT}
}
`;

export const RING_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying vec3 vLocal;
varying vec3 vWorldPos;
uniform sampler2D uRingMap;
uniform float uInner;
uniform float uOuter;
uniform float uOpacity;
uniform float uPlanetRadius;
uniform float uFlatten;      // equatorial / polar
uniform vec3 uSunLocal;      // unit, body frame
uniform vec3 uCamLocal;      // camera position, body frame, km
uniform float uSunGain;
uniform vec3 uColor;
void main() {
  ${LOGDEPTH_FRAG}
  float r = length(vLocal.xz);
  float rr = (r - uInner) / (uOuter - uInner);
  if (rr <= 0.0 || rr >= 1.0) discard;
  vec4 tex = texture2D(uRingMap, vec2(rr, 0.5));
  float a = tex.a * uOpacity;
  if (a < 0.003) discard;

  // the planet's shadow across the rings (ellipsoid, in a frame where it is a sphere)
  vec3 P = vec3(vLocal.x, 0.0, vLocal.z);
  vec3 Ld = normalize(vec3(uSunLocal.x, uSunLocal.y * uFlatten, uSunLocal.z));
  float bb = dot(P, Ld);
  float miss = sqrt(max(dot(P, P) - bb * bb, 0.0));
  float shadow = bb < 0.0 ? smoothstep(uPlanetRadius * 0.992, uPlanetRadius * 1.006, miss) : 1.0;

  vec3 V = normalize(uCamLocal - vLocal);
  bool litSide = uSunLocal.y * uCamLocal.y > 0.0;
  float sunElev = abs(uSunLocal.y);
  float density = tex.a;
  float shade;
  if (litSide) {
    // reflected: dense rings are bright
    shade = 0.5 + 0.5 * smoothstep(0.0, 0.5, sunElev);
  } else {
    // seen from the unlit side only light filtering through shows: thin rings glow, the dense B ring goes dark
    shade = 2.4 * density * (1.0 - density) * (1.0 - density);
    a = max(a, density * 0.85);
  }
  float forward = pow(max(dot(V, -uSunLocal), 0.0), 6.0) * (1.0 - density) * 1.5;
  vec3 col = tex.rgb * uColor * (shade + forward) * shadow * uSunGain + tex.rgb * 0.012;
  gl_FragColor = vec4(col, a);
}
`;

// ============================================================================= markers & orbits
// Fixed-size dots that keep every body findable when its true disc is smaller than a pixel.
export const MARKER_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 color;
attribute float size;
attribute float alpha;
varying vec3 vColor;
varying float vAlpha;
uniform float uPixelRatio;
void main() {
  vColor = color;
  vAlpha = alpha;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uPixelRatio;
  ${LOGDEPTH_VERT}
}
`;
export const MARKER_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float core = 1.0 - smoothstep(0.38, 0.62, r);
  float glow = pow(clamp(1.0 - r, 0.0, 1.0), 2.2) * 0.55;
  gl_FragColor = vec4(vColor * (core + glow) * vAlpha, 1.0);
}
`;

// Satellite markers: a solid dot with a dark contrast ring so it reads over the bright daylit
// Earth as well as against space, and depth-tested so satellites behind the globe are hidden.
export const SAT_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float core = 1.0 - smoothstep(0.42, 0.62, r);
  float ring = (1.0 - smoothstep(0.78, 1.0, r)) * (1.0 - core);
  // bright core over an opaque dark halo = visible on any background
  vec3 col = vColor * core + vec3(0.0, 0.03, 0.08) * ring;
  float a = (core + 0.85 * ring) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}
`;

export const ORBIT_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute float t;     // 0 at the body, increasing back along the orbit to 1 (a full revolution ago)
varying float vT;
void main() {
  vT = t;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;
export const ORBIT_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying float vT;
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  ${LOGDEPTH_FRAG}
  // brightest just behind the body, fading around the orbit: shows direction of travel.
  // Clamp first: with MSAA an attribute can be extrapolated just past the line's end, and
  // pow() of a negative base is NaN, which the bloom blur would smear across the whole screen.
  float trail = 0.22 + 0.78 * pow(clamp(1.0 - vT, 0.0, 1.0), 2.2);
  gl_FragColor = vec4(uColor * trail * uOpacity, 1.0);
}
`;

// ============================================================================= small-body belts
// Each point carries its own Keplerian elements and is propagated on the GPU.
export const BELT_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 elemA;   // a (km), e, mean anomaly at epoch (rad)
attribute vec3 elemB;   // inclination, ascending node, argument of perihelion (rad)
attribute float seed;
uniform float uDays;        // days since epoch
uniform float uMu;          // sqrt(GM) such that n = uMu * a^-1.5 (rad/day, a in km)
uniform float uPixelRatio;
uniform float uSize;
uniform float uOpacity;
varying float vAlpha;
varying float vSeed;
void main() {
  float a = elemA.x, e = elemA.y;
  float M = elemA.z + uMu * pow(a, -1.5) * uDays;
  float E = M + e * sin(M);
  for (int k = 0; k < 4; k++) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
  float x = a * (cos(E) - e), y = a * sqrt(max(1.0 - e * e, 0.0)) * sin(E);
  float ci = cos(elemB.x), si = sin(elemB.x), cO = cos(elemB.y), sO = sin(elemB.y), cw = cos(elemB.z), sw = sin(elemB.z);
  vec3 P = vec3(cO * cw - sO * sw * ci, sw * si, -(sO * cw + cO * sw * ci));
  vec3 Q = vec3(-cO * sw - sO * cw * ci, cw * si, -(-sO * sw + cO * cw * ci));
  vec4 wp = modelMatrix * vec4(P * x + Q * y, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  float dist = length(wp.xyz);
  gl_PointSize = uSize * uPixelRatio * (0.6 + 0.9 * seed);
  vAlpha = uOpacity * (0.35 + 0.65 * seed);
  vSeed = seed;
  ${LOGDEPTH_VERT}
}
`;
export const BELT_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying float vAlpha;
varying float vSeed;
uniform vec3 uColor;
void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(uColor * (0.8 + 0.4 * vSeed) * vAlpha * (1.0 - r2), 1.0);
}
`;

// Static point cloud in world units (Oort cloud).
export const CLOUD_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute float seed;
uniform float uPixelRatio;
uniform float uSize;
uniform float uOpacity;
varying float vAlpha;
varying float vSeed;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_PointSize = uSize * uPixelRatio * (0.6 + 0.9 * seed);
  vAlpha = uOpacity * (0.3 + 0.7 * seed);
  vSeed = seed;
  ${LOGDEPTH_VERT}
}
`;

// ============================================================================= comet
export const COMET_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec4 param;   // x: distance along the tail 0..1, y/z: lateral offsets -1..1, w: random
uniform vec3 uTailDir;      // world unit vector, anti-sunward
uniform vec3 uLagDir;       // world unit vector, opposite the direction of travel
uniform float uLength;      // km
uniform float uWidth;       // km at the tail's end
uniform float uCurve;       // how far the tail lags behind, as a fraction of its length
uniform float uPixelRatio;
uniform float uPointScale;  // viewport height / (2 tan(fov/2)), px
uniform float uSpriteKm;
uniform float uOpacity;
varying float vAlpha;
void main() {
  float s = param.x;
  vec3 side = normalize(cross(uTailDir, uLagDir + vec3(1e-4, 2e-4, 3e-4)));
  vec3 up = cross(uTailDir, side);
  float spread = uWidth * (0.04 + s);
  vec3 local = uTailDir * (s * uLength)
             + uLagDir * (s * s * uLength * uCurve)
             + (side * param.y + up * param.z) * spread * (0.5 + 0.5 * param.w);
  vec4 wp = modelMatrix * vec4(local, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  float dist = max(length(wp.xyz), 1e-3);
  float px = uSpriteKm * (0.5 + 1.5 * s) * (0.5 + param.w) / dist * uPointScale;
  gl_PointSize = clamp(px * uPixelRatio, 1.0, 96.0);
  // keep total brightness roughly constant as sprites clamp
  vAlpha = uOpacity * pow(1.0 - s, 1.6) * (0.4 + 0.6 * param.w) * min(1.0, px);
  ${LOGDEPTH_VERT}
}
`;
export const COMET_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying float vAlpha;
uniform vec3 uColor;
void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float f = (1.0 - r2);
  gl_FragColor = vec4(uColor * f * f * vAlpha, 1.0);
}
`;

// ============================================================================= boundaries
// A thin, see-through surface that marks a boundary in space (the edge of the Sun's wind, the
// front of our radio signals): bright where the line of sight grazes it, nearly invisible face
// on, so from inside it leaves the sky alone and from outside it reads as a bubble.
export const SHELL_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#ifdef HAS_THETA
  attribute float theta;      // angle from the shell's nose, as a fraction of a half turn
#endif
varying vec3 vN;
varying vec3 vW;
varying float vTheta;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = mat3(modelMatrix) * normal;
  #ifdef HAS_THETA
    vTheta = theta;
  #else
    vTheta = 0.0;
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${LOGDEPTH_VERT}
}
`;
export const SHELL_FRAG = /* glsl */ `
precision highp float;
${LOGDEPTH_FRAG_PARS}
varying vec3 vN;
varying vec3 vW;
varying float vTheta;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uTail;           // where along the shell (theta) it fades out: an open tail of unknown length
uniform float uBands;         // faint hoops round the axis, to show the shape
uniform float uFill;          // glow seen face-on: next to nothing for a clean bubble, more for a lobe filled with hot gas
void main() {
  ${LOGDEPTH_FRAG}
  float facing = abs(dot(normalize(vN), normalize(-vW)));
  float rim = pow(1.0 - facing, 5.0);
  float hoop = uBands > 0.0 ? 0.035 * smoothstep(0.985, 1.0, abs(sin(vTheta * 3.14159265 * uBands))) : 0.0;
  float fade = 1.0 - smoothstep(uTail.x, uTail.y, vTheta);
  gl_FragColor = vec4(uColor * (uFill + rim + hoop) * fade * uOpacity, 1.0);
}
`;

// ============================================================================= stars
// Real stars at their real 3-D positions (light-years). Apparent brightness is recomputed from
// the camera's position, so the sky is right from anywhere: fly to Sirius and the Sun becomes
// one more faint star behind you.
export const STAR_VERT = /* glsl */ `
attribute vec3 color;
attribute float absMag;
uniform vec3 uCamOffset;     // camera position relative to the Sun, ly (precise when small)
uniform float uPixelRatio;
uniform float uMagLimit;     // faintest magnitude drawn
uniform float uBrightness;
uniform float uOpacity;
uniform float uSizeScale;
varying vec3 vColor;
varying float vGlow;
void main() {
  vec3 rel = position - uCamOffset;
  float dLy = max(length(rel), 1e-7);
  float m = absMag + 5.0 * log(dLy / 32.6156) / 2.302585;   // distance modulus
  float vis = uMagLimit - m;                                 // magnitudes above the limit
  // faint stars are single dim pixels; bright ones grow slowly and bloom
  float size = 1.15 + max(vis, 0.0) * 0.52 + pow(max(vis - 6.0, 0.0), 1.6) * 0.5;
  size = min(size, 46.0) * uSizeScale;
  float inten = smoothstep(-0.6, 1.4, vis) * (0.30 + 0.16 * max(vis, 0.0));
  inten *= uBrightness * uOpacity;
  vColor = color * inten;
  vGlow = clamp((vis - 5.0) * 0.25, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
  gl_PointSize = inten > 0.002 ? size * uPixelRatio : 0.0;
}
`;
export const STAR_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vGlow;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * mix(3.2, 9.0, vGlow));
  float halo = vGlow * 0.22 * pow(clamp(1.0 - sqrt(r2), 0.0, 1.0), 2.0);
  gl_FragColor = vec4(vColor * (core * (1.0 + 2.5 * vGlow) + halo), 1.0);
}
`;

// Sky panorama on a sphere at infinity (direction only).
export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 0.0);
  gl_Position = p.xyww;
}
`;
export const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uGain;
void main() {
  vec3 d = normalize(vDir);
  // local frame: +y north galactic pole, +x toward the galactic centre, -z toward l = 90
  float l = atan(-d.z, d.x);
  float b = asin(clamp(d.y, -1.0, 1.0));
  vec2 uv = vec2(0.5 - l / 6.2831853, 0.5 + b / 3.14159265);
  // u jumps from 1 to 0 at the wrap, which would pick the smallest mip along that meridian.
  // Take derivatives of u shifted by half a turn as well and keep whichever is continuous here.
  vec2 uvs = vec2(fract(uv.x + 0.5), uv.y);
  vec2 dx = abs(dFdx(uv.x)) < abs(dFdx(uvs.x)) ? dFdx(uv) : dFdx(uvs);
  vec2 dy = abs(dFdy(uv.x)) < abs(dFdy(uvs.x)) ? dFdy(uv) : dFdy(uvs);
  vec3 c = textureGrad(uMap, uv, dx, dy).rgb;
  c = c * c * (0.6 + 0.9 * c);     // deepen blacks, lift the bright star clouds
  gl_FragColor = vec4(c * uGain * uOpacity, 1.0);
}
`;

// ============================================================================= galaxies
// Volumetric-looking galaxy from additive particles. Sizes are in world units and attenuate
// with distance; particles close to the camera fade so you can fly through the disc.
export const GALAXY_POINTS_VERT = /* glsl */ `
attribute vec3 color;
attribute float size;
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uOpacity;
uniform float uNearFade;    // world units
uniform float uSizeScale;
varying vec3 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = max(length(wp.xyz), 1e-9);
  float px = size * uSizeScale / dist * uPointScale;
  float fade = smoothstep(uNearFade * 0.25, uNearFade, dist);
  // below one pixel, dim instead of shrinking so distant galaxies keep their total light
  vColor = color * uOpacity * fade * min(1.0, px * px);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_PointSize = clamp(px, 1.0, 72.0) * uPixelRatio;
}
`;
export const GALAXY_POINTS_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float f = 1.0 - r2;
  gl_FragColor = vec4(vColor * f * f, 1.0);
}
`;

// Face-on image of a galaxy on a disc. Fades as it turns edge-on (the particles take over).
export const GALAXY_DISC_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const GALAXY_DISC_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uGain;
uniform float uNearFade;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb;
  float edge = 1.0 - smoothstep(0.36, 0.5, length(vUv - 0.5));
  float facing = abs(dot(normalize(vWorldPos), vNormalW));
  float tilt = smoothstep(0.03, 0.45, facing);
  float near = smoothstep(uNearFade * 0.3, uNearFade, length(vWorldPos));
  c = c * c * 1.25;
  gl_FragColor = vec4(c * uGain * uOpacity * edge * tilt * near, 1.0);
}
`;

// ============================================================================= cosmic web
// Galaxies as points. Their positions are sampled on the CPU from a Voronoi foam (see
// deepsky.js), so they gather into walls, filaments and knots around empty voids, as real
// large-scale structure does.
export const WEB_VERT = /* glsl */ `
attribute float seed;
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uOpacity;
uniform float uSize;        // sprite size, world units
uniform float uNearFade;
uniform float uRadius;      // outer edge of this population, world units
uniform float uInner;       // inside this radius the hand-placed real structures take over
varying vec3 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = max(length(wp.xyz), 1e-9);
  float px = uSize * (0.6 + 0.8 * seed) / dist * uPointScale;
  float r = length(position);
  float rr = r / uRadius;
  float horizon = 1.0 - smoothstep(0.9, 1.0, rr);
  float inner = smoothstep(uInner * 0.45, uInner, r);
  float fade = smoothstep(uNearFade * 0.3, uNearFade, dist);
  // older, redder light from farther away
  vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.74, 0.55), smoothstep(0.15, 1.0, rr) * 0.7 + 0.3 * seed * seed);
  // from inside the web a neighbouring galaxy is a faint smudge, not a bright ball: let it grow
  // only a little and spread its light as it does
  float spread = min(1.0, 30.0 / max(px * px, 1e-6));
  vColor = tint * uOpacity * horizon * inner * fade * min(1.0, px * px) * spread * (0.45 + seed);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_PointSize = clamp(px, 1.0, 16.0) * uPixelRatio;
}
`;

// Deep-sky points of interest (nebulae, star clusters): a soft colored glow sized by the
// object's real physical extent, with a pixel floor so it stays findable from far away.
export const POI_VERT = /* glsl */ `
attribute vec3 color;
attribute float size;    // physical radius, world units (ly)
attribute float shape;   // 0 = diffuse cloud, 1 = concentrated (cluster / planetary)
attribute float glow;    // 1 = drawn; falls to 0 as the object's photograph takes over
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uOpacity;
uniform float uMinPx;
varying vec3 vColor;
varying float vShape;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = max(length(wp.xyz), 1e-9);
  float px = size / dist * uPointScale;
  float soft = min(1.0, (px * px) / (uMinPx * uMinPx)); // conserve light below the floor size
  // fade a nebula out as you pass through it, rather than smearing a giant blob over the screen
  float huge = 1.0 - smoothstep(70.0, 150.0, px);
  vColor = color * uOpacity * soft * huge * glow;
  vShape = shape;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_PointSize = clamp(max(px, uMinPx), 1.0, 150.0) * uPixelRatio;
}
`;
export const POI_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vShape;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  // bounded glow (fades to nothing at the sprite edge) so objects stay distinct, not milky
  float edge = 1.0 - smoothstep(0.55, 1.0, sqrt(r2));
  float cloud = exp(-r2 * 4.5);
  float core = exp(-r2 * 16.0);
  float g = mix(cloud, 0.3 * cloud + core * 1.6, vShape) * edge;
  gl_FragColor = vec4(vColor * g, 1.0);
}
`;

// A photograph of a nebula, on a flat panel that turns to face the camera. Where the picture
// is bright it stands in front of the sky glow behind it; where it is black sky it adds nothing
// and hides nothing. "Bright" is judged from a blurred copy of the picture (a coarse mip level),
// so a thin dark dust lane inside a glowing cloud still blocks the glow behind it; a picture
// that is cloud from edge to edge (uCover = 1) blocks it everywhere. Toward its border the
// picture fades out along a superellipse, so a frame that cuts a cloud leaves no straight edge.
export const PHOTO_VERT = /* glsl */ `
uniform float uFlip;     // 1 = the picture is mirrored against the sky
varying vec2 vUv;
void main() {
  vUv = vec2(mix(uv.x, 1.0 - uv.x, uFlip), uv.y);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;
export const PHOTO_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D map;
uniform float uOpacity;
uniform float uGain;
uniform vec2 uEdge;      // the superellipse's power, and how far out (0..1) the fade begins
uniform float uCover;    // least share of the sky behind that the picture hides (1 = all of it)
uniform float uLod;      // the mip level that blurs the picture to about a thirtieth of its width
varying vec2 vUv;
void main() {
  vec2 p = abs(vUv * 2.0 - 1.0);
  float r = pow(pow(p.x, uEdge.x) + pow(p.y, uEdge.x), 1.0 / uEdge.x);
  float edge = 1.0 - smoothstep(uEdge.y, 1.0, r);
  float m = edge * uOpacity;
  float around = dot(textureLod(map, vUv, uLod).rgb, vec3(0.3, 0.55, 0.15));
  // (a picture that hides everything lets go of the sky sooner than it fades itself, so its
  // dim outskirts leave no dark rim against a bright background)
  float cover = max(uCover * edge, smoothstep(0.012, 0.10, around));
  // premultiplied: the picture's light, and how much of what lies behind it is let through
  gl_FragColor = vec4(texture2D(map, vUv).rgb * (uGain * m), cover * m);
}
`;

// Whole galaxies as dots: a floor on screen size keeps them visible from any distance, and
// those with a full particle model hand over to it once they are resolved.
export const GALAXY_DOT_VERT = /* glsl */ `
attribute vec3 color;
attribute float size;
attribute float detail;
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uOpacity;
uniform float uMinPx;
varying vec3 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = max(length(wp.xyz), 1e-9);
  float px = size / dist * uPointScale;
  float show = mix(1.0, 1.0 - smoothstep(5.0, 16.0, px), detail);
  float soft = min(1.0, 9.0 / max(px * px, 9.0));   // conserve light as a dot grows into a blob
  vColor = color * uOpacity * show * soft;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_PointSize = clamp(max(px, uMinPx), 1.0, 90.0) * uPixelRatio;
}
`;

// The cosmic microwave background: the wall of first light at the edge of what we can see.
export const CMB_VERT = /* glsl */ `
varying vec3 vDir;
varying vec3 vWorldPos;
void main() {
  vDir = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const CMB_FRAG = /* glsl */ `
precision highp float;
${NOISE}
varying vec3 vDir;
varying vec3 vWorldPos;
uniform float uOpacity;
uniform vec3 uOrigin;     // sphere centre, camera-relative
void main() {
  vec3 d = normalize(vDir);
  // temperature fluctuations peaking near one degree
  float t = 0.0, a = 0.5;
  vec3 p = d * 9.0;
  for (int i = 0; i < 5; i++) { t += a * (vnoise(p) - 0.5); p = p * 2.07 + 11.3; a *= 0.62; }
  t = clamp(0.5 + t * 2.4, 0.0, 1.0);
  vec3 cold = vec3(0.05, 0.22, 0.85), mid = vec3(0.9, 0.82, 0.55), hot = vec3(0.95, 0.25, 0.08);
  vec3 c = t < 0.5 ? mix(cold, mid, t * 2.0) : mix(mid, hot, (t - 0.5) * 2.0);
  vec3 n = normalize(vWorldPos - uOrigin);
  float rim = clamp(1.0 - abs(dot(normalize(vWorldPos), n)), 0.0, 1.0);
  gl_FragColor = vec4(c * uOpacity * (0.10 + 0.9 * pow(rim, 2.5)), 1.0);
}
`;

// ============================================================================= bubble universes
// Beyond the horizon (see multiverse.js): universes as bubbles in inflating space. A bubble is
// one quad, turned to face the camera and just big enough to cover the bubble's outline. The
// fragment shader then intersects the view ray with the bubble's nested shells analytically,
// so a bubble costs two triangles however large it looks, and thousands are cheap. No quad
// about a bubble's centre can cover it once the camera is close to the wall or inside it, so
// there the instance becomes a full-screen quad instead.
export const BUBBLE_VERT = /* glsl */ `
attribute vec3 aCenter;     // in units of the smallest bubble of its size class
attribute float aRadius;    // 1 to 2, same units
attribute vec4 aKind;       // kind of vacuum, a random number, and two radii that date its history
attribute vec4 aPlane;      // the plane it shares with a bubble it has run into: normal, distance in radii
attribute float aMask;      // bit m set: present when m larger size classes are drawn above this one
uniform mat3 uRot;          // orientation of this size class
uniform float uUnit;        // its unit of length, map units
uniform float uAbove;       // how many larger size classes there are
uniform vec3 uCam;          // camera, map units
uniform vec3 uSubject;      // what the camera is looking at, relative to it, map units
uniform float uScale;       // and how far away that is
uniform float uBall;        // radius of the stored pattern, in its own units
uniform vec4 uLod;          // smallest radius shown as a fraction of uScale (from, to), depth of the haze, on / off
uniform vec2 uOurs;         // radius a bubble with our physics had at its centre's Big Bang, and at the end of its time
uniform float uPointScale;
uniform float uPixelRatio;
uniform float uOpacity;
flat varying vec3 vC;       // centre, relative to the camera
flat varying float vR;
flat varying vec4 vKind;
flat varying vec4 vPlane;
flat varying float vAlpha;
flat varying float vPx;     // radius in device pixels
varying vec3 vRay;
void main() {
  float R = aRadius * uUnit;
  vec3 C = uRot * aCenter * uUnit - uCam;
  float D = max(length(C), 1e-9);
  float px = R / D * uPointScale;
  float alpha = uOpacity;
  if (uLod.w > 0.5) {
    alpha *= mod(floor(aMask / exp2(uAbove)), 2.0);
    // a map shows what suits its scale: bubbles much smaller than the view are left off it
    alpha *= smoothstep(uLod.x, uLod.y, R / uScale) * smoothstep(1.5, 4.0, px);
    // those far behind the subject fade out, standing in for depth (a bubble the camera is
    // inside is as far away as its wall)
    float back = max((D > R ? D : R - D) - uScale, 0.0) / (uLod.z * uScale);
    alpha *= exp(-back * back);
    // and a wall right in front of the lens is left out, unless it is the subject's own
    float close = smoothstep(0.12, 0.4, abs(D - R) / uScale);
    alpha *= mix(1.0, close, smoothstep(1.0, 2.0, length(C - uSubject) / R));
    // the stored pattern ends softly
    alpha *= 1.0 - smoothstep(0.72 * uBall, uBall, length(aCenter));
  }
  vC = C;
  vR = R;
  vAlpha = alpha;
  vPx = px * uPixelRatio;
  vKind = aKind;
  if (aKind.x > 2.5 && aKind.x < 3.5) vKind.zw = uOurs / R;
  vPlane = vec4(uRot * aPlane.xyz, aPlane.w);
  vRay = vec3(0.0, 0.0, -1.0);
  if (alpha < 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (D < R * 1.25) {
    gl_Position = vec4(position.xy, 0.0, 1.0);
    vRay = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0) * mat3(viewMatrix);
  } else {
    vec3 f = C / D;
    vec3 e1 = normalize(cross(f, abs(f.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 e2 = cross(e1, f);   // this way round the quad faces the camera
    // the cone that just touches the sphere cuts the plane through its centre in this radius
    vRay = C + (e1 * position.x + e2 * position.y) * (R * D / sqrt(D * D - R * R) * 1.03);
    gl_Position = projectionMatrix * viewMatrix * vec4(vRay, 1.0);
  }
}
`;

// Shared by the two fragment shaders below. Lengths are in units of the bubble's radius.
const BUBBLE_COMMON = /* glsl */ `
flat varying vec3 vC;
flat varying float vR;
flat varying vec4 vKind;
flat varying vec4 vPlane;
flat varying float vAlpha;
flat varying float vPx;
varying vec3 vRay;
// Length of the view ray inside the sphere of squared radius r2 about the bubble's centre,
// between ray parameters t0 and t1. p2 is the squared distance at which the ray passes the
// centre and tc the parameter where it does. Shells are differences of these.
float span(float r2, float p2, float tc, float t0, float t1) {
  float s = sqrt(max(r2 - p2, 0.0));
  return max(min(tc + s, t1) - max(tc - s, t0), 0.0);
}
// Light of the shell between radii ri and ro. A glowing film is as bright as the path through
// it is long, so it shows most where it is seen edge-on; that is exaggerated a little here, to
// keep the face of a bubble clear and the ring distinct.
float film(float ri, float ro, float p2, float tc, float t0, float t1) {
  float path = max(span(ro * ro, p2, tc, t0, t1) - span(ri * ri, p2, tc, t0, t1), 0.0);
  float e = min(path / (2.0 * sqrt(max(ro * ro - ri * ri, 1e-6))), 1.0);
  return path * mix(0.4, 1.7, e * e);
}
`;

// Any bubble but our own. Seen in a single moment of the outside's time a bubble's history
// lies in shells, youngest at the wall: an event that happened at the centre when the bubble's
// radius was a fraction `a` of what it is now is under way at radius sqrt(1 - a^2), close
// inside the wall of an old bubble and nowhere yet in a young one (a > 1). What the shells
// hold depends on the vacuum the bubble settled into (vKind.x; the kinds are in
// data/multiverse.js). Everything is a thin glowing film or a faint haze, summed along the
// view ray, so a bubble is brightest round its edge and can be seen through.
export const BUBBLE_FRAG = /* glsl */ `
precision highp float;
${BUBBLE_COMMON}
void main() {
  vec3 d = normalize(vRay);
  vec3 c = vC / vR;
  float tc = dot(c, d);
  vec3 off = c - tc * d;
  float p2 = dot(off, off);
  if (p2 >= 1.0) discard;
  float t0 = 0.0, t1 = 1e6, scar = 0.0;
  // A collision. Each bubble keeps its side of the plane through the circle where the two
  // walls crossed; a new wall forms on that plane, brightest round its edge.
  if (vPlane.w < 1.0) {
    float dn = dot(d, vPlane.xyz), k = vPlane.w + dot(c, vPlane.xyz);
    if (abs(dn) < 1e-5) { if (k <= 0.0) discard; }
    else {
      float tp = k / dn;
      if (dn > 0.0) t1 = tp; else t0 = max(tp, 0.0);
      vec3 x = tp * d - c;
      float x2 = dot(x, x);
      if (tp > 0.0 && x2 < 1.0) scar = (0.006 + 0.07 * pow(x2, 12.0)) / max(abs(dn), 0.45);
    }
    if (t1 <= t0) discard;
  }
  // thin shells are kept at least a pixel or so thick, and dimmed to conserve their light
  float thin = 1.4 / max(vPx, 1.0);
  float w = max(0.005, thin);
  float all = span(1.0, p2, tc, t0, t1);
  float inside = span((1.0 - w) * (1.0 - w), p2, tc, t0, t1);
  float wall = (all - inside) * (0.005 / w);
  // just inside the wall, the youngest part of any bubble: a soft glow that gives it its roundness
  float young = inside - span(0.74, p2, tc, t0, t1);
  float seed = vKind.y, a = vKind.z, b = vKind.w;
  vec3 col;
  if (vKind.x < 0.5) {
    // runaway: vacuum energy far above ours, nothing inside but the vacuum itself
    col = vec3(0.46, 0.60, 1.0) * (wall * 2.0 + young * 0.022) + vec3(0.17, 0.15, 0.55) * inside * 0.003;
  } else if (vKind.x < 1.5) {
    // collapsed: negative vacuum energy. Inside radius r2 the crunch has already happened,
    // and the space just outside it is on its way there
    float r2 = b < 1.0 ? sqrt(1.0 - b * b) : 0.0;
    float e1 = min(r2 + max(0.03, thin), 1.0 - w), e2 = min(r2 + 0.12, 1.0 - w);
    col = vec3(1.0, 0.44, 0.20) * (wall * 1.5 + young * 0.010);
    if (b < 1.0) col += vec3(1.0, 0.38, 0.10) * film(r2, e1, p2, tc, t0, t1) * 0.55 + vec3(1.0, 0.22, 0.05) * film(e1, e2, p2, tc, t0, t1) * 0.035;
    else col += vec3(0.55, 0.08, 0.03) * inside * 0.008;
  } else if (vKind.x < 2.5) {
    // unrolled: every dimension large and no vacuum energy; whatever it held thins out with age
    float s2 = span(0.50, p2, tc, t0, t1), s3 = span(0.83, p2, tc, t0, t1);
    col = vec3(0.42, 1.0, 0.84) * (wall * 1.5 + (s3 - s2) * 0.010 + (inside - s3) * 0.045);
  } else {
    // our kind of vacuum: a Big Bang under way at radius r1, and stars from there in to r2
    col = vec3(1.0, 0.80, 0.50) * (wall * 1.5 + young * 0.010);
    if (a < 1.0) {
      float r1 = sqrt(1.0 - a * a), r2 = b < 1.0 ? sqrt(1.0 - b * b) : 0.0;
      float wh = max(0.0045, thin), rh = max(r1 - wh, 0.0);
      // the map squeezes space toward the wall, so the same stars fill a thinner, brighter shell
      float squeeze = min(1.0 / (a * a * min(b * b, 1.0)), 9.0);
      col += vec3(1.0, 0.78, 0.44) * film(rh, r1, p2, tc, t0, t1) * (0.0045 / wh) * 4.0              // plasma
           + vec3(1.0, 0.74, 0.40) * film(min(r2, rh), rh, p2, tc, t0, t1) * 0.022 * squeeze        // galaxies
           + vec3(0.30, 0.20, 0.75) * (inside - span(r1 * r1, p2, tc, t0, t1)) * 0.008;             // still inflating
    } else col += vec3(0.30, 0.20, 0.75) * inside * 0.008;
  }
  col *= 0.85 + 0.7 * fract(seed * 7.13);
  col += vec3(1.0, 0.90, 0.76) * scar;
  gl_FragColor = vec4(col * vAlpha, 1.0);
}
`;

// Our own bubble, in the same outside view (the numbers are worked out in core/cosmology.js).
// From the middle outward: galaxies, younger with distance; the dark ages; a shell of plasma
// where the Big Bang is under way; space that has yet to stop inflating; the wall.
export const OUR_BUBBLE_FRAG = /* glsl */ `
precision highp float;
${NOISE}
${BUBBLE_COMMON}
uniform sampler2D tStarlight;  // light of the galaxies against radius, out to where the plasma begins
uniform vec2 uShell;           // radii of the plasma shell, inner and outer, in units of the wall's
uniform float uCore;           // 0..1: how much of the galaxies' light is drawn here, not as points
void main() {
  vec3 d = normalize(vRay);
  vec3 c = vC / vR;
  float tc = dot(c, d);
  vec3 off = c - tc * d;
  float p2 = dot(off, off);
  if (p2 >= 1.0) discard;
  float thin = 1.4 / max(vPx, 1.0);
  float w = max(0.006, thin);
  float all = span(1.0, p2, tc, 0.0, 1e6);
  float inside = span((1.0 - w) * (1.0 - w), p2, tc, 0.0, 1e6);
  float wall = (all - inside) * (0.006 / w);
  float young = inside - span(0.74, p2, tc, 0.0, 1e6);

  // plasma: opaque in reality, drawn as a film of light so that what is inside it shows
  float rb = uShell.y, wp = max(uShell.y - uShell.x, thin), ra = max(rb - wp, 0.0);
  float sb = span(rb * rb, p2, tc, 0.0, 1e6);
  float plasma = film(ra, rb, p2, tc, 0.0, 1e6) * ((uShell.y - uShell.x) / wp);

  // texture, where the shells are big enough on screen to show any
  float mottle = 1.0, sheen = 1.0;
  if (vPx > 48.0) {
    float sp = sqrt(max(rb * rb - p2, 0.0)), sw = sqrt(max(1.0 - p2, 0.0));
    float tf = tc - sp > 0.0 ? tc - sp : tc + sp, tw = tc - sw > 0.0 ? tc - sw : tc + sw;
    vec3 np = normalize(tf * d - c), nw = normalize(tw * d - c);
    mottle = 0.6 + 0.8 * fbm(np * 7.0 + 3.1);
    sheen = 0.75 + 0.5 * vnoise(nw * 3.0 + 11.0);
  }

  // the galaxies as a glow, for when they are too small on screen to draw one by one
  vec3 stars = vec3(0.0);
  if (uCore > 0.003) {
    float s = sqrt(max(ra * ra - p2, 0.0));
    float ta = max(tc - s, 0.0), tb = tc + s;
    if (tb > ta) {
      float dt = (tb - ta) / 12.0;
      for (int i = 0; i < 12; i++) stars += texture2D(tStarlight, vec2(length((ta + (float(i) + 0.5) * dt) * d - c) / ra, 0.5)).rgb;
      stars *= dt * uCore;
    }
  }

  vec3 col = vec3(0.66, 0.82, 1.0) * (wall * sheen * 1.8 + young * 0.010)
           + vec3(1.0, 0.80, 0.54) * plasma * mottle * 5.0
           + vec3(0.30, 0.20, 0.75) * (inside - sb) * 0.008
           + stars;
  gl_FragColor = vec4(col * vAlpha, 1.0);
}
`;

// ============================================================================= black holes
// A full-screen pass over the deep-sky image that ray-traces light through the Schwarzschild
// geometry of a (non-rotating) black hole. Every length is in Schwarzschild radii; the "hole
// frame" has the hole at the origin and +y along its spin axis.
//
// The trick that makes this cheap and exact: a light ray in Schwarzschild coordinates follows
//     x'' = -(3/2) h^2 x / r^5,   h = |x cross x'|
// (a particle in a 1/r^3 potential), when the parameter is the affine one with unit energy.
// So the bent path is integrated like an orbit, h is the conserved impact parameter, and
// whether a ray ends in the hole is known up front: it does when h^2 < 27/4 and it is heading
// inward (seen from outside the photon sphere at r = 3/2). The integrator and the constants
// below were checked against the exact shadow size and deflection angles (see the notes in
// blackholes.js); errors stay under about half a pixel outside the photon ring.
export const LENS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const LENS_FRAG = /* glsl */ `
precision highp float;
precision highp int;
${NOISE}
#define MAX_STEPS 320
varying vec2 vUv;
uniform sampler2D tDiffuse;    // the sky as rendered so far
uniform samplerCube tEnv;      // the same sky as a cube map in world axes, for rays bent off-screen
uniform sampler2D tBlackbody;  // rgb = thermal colour at unit luminance, a = ln(luminance), over ln(T)
uniform float uEnvOn;
uniform vec3 uCam;             // camera, hole frame
uniform float uFObs;           // sqrt(1 - 1/r) at the camera: the static observer's redshift factor
uniform mat3 uCamToHole;
uniform mat3 uHoleToWorld;
uniform vec2 uTanFov;
uniform vec2 uResolution;      // device pixels
uniform float uPixelScale;     // device pixels per radian
uniform int uMaxSteps;
uniform vec2 uStepK;           // step / radius, near the hole and far from it
uniform float uRStop;          // radius beyond which the remaining bend is applied analytically
uniform vec4 uDisk;            // thin disc: inner radius, outer radius, peak temperature (K), gain
uniform vec4 uFlow;            // hot flow: outer radius, thickness / radius, colour temperature (K), gain
uniform vec4 uJet;             // jet base: gain, speed / c, fade-out start, fade-out end
uniform float uPhase;          // rotation of the inner disc, in orbits of the innermost stable orbit
uniform float uSkyBoost;       // blueshift brightening of the sky for an observer deep in the well
uniform vec4 uGlow;            // unresolved source: centre (device px), diameter (device px), intensity
uniform vec4 uGlowColor;       // rgb, glow amount (as for stars)
uniform int uSamples;          // rays per pixel near the hole
uniform float uAaR;            // rays passing within this radius get the extra samples
uniform int uDebug;

const vec2 OFFS[4] = vec2[4](vec2(0.125, 0.375), vec2(-0.375, 0.125), vec2(0.375, -0.125), vec2(-0.125, -0.375));

vec4 blackbody(float T) {
  float u = (log(clamp(T, 800.0, 100000.0)) - 6.684612) / 4.828314;
  return textureLod(tBlackbody, vec2(u * 0.99609375 + 0.001953125, 0.5), 0.0);
}

// Turbulent streaks sheared by differential rotation. Two copies of the pattern run half a
// cycle apart and cross-fade, so the shear is renewed before it winds the texture into rings.
float streaks(float r, float phi) {
  float om = 6.2831853 * pow(r / 3.0, -1.5);
  float cyc = uPhase / 2.4;
  float t1 = fract(cyc), t2 = fract(cyc + 0.5);
  float w1 = 1.0 - abs(2.0 * t1 - 1.0);
  float lr = log(r) * 9.0;
  float a1 = phi + om * (t1 - 0.5) * 2.4, a2 = phi + om * (t2 - 0.5) * 2.4;
  float n1 = fbm(vec3(cos(a1) * 2.6, sin(a1) * 2.6, lr));
  float n2 = fbm(vec3(cos(a2) * 2.6 + 7.3, sin(a2) * 2.6 - 3.1, lr + 5.7));
  return mix(n2, n1, w1);
}

// Thin accretion disc. Each radius glows like a black body (temperature profile of a standard
// thin disc, zero at the innermost stable orbit); the observer sees that temperature times g,
// the combined Doppler and gravitational shift. hy is the y component of x cross v, which is
// (minus) the photon's angular momentum about the spin axis.
vec4 shadeDisk(vec3 p, float hy) {
  float r = length(p);
  if (r <= uDisk.x || r >= uDisk.y) return vec4(0.0);
  float xr = r / uDisk.x;
  float prof = (1.0 - inversesqrt(xr)) / (xr * xr * xr);
  float T = uDisk.z * pow(prof / 0.056654, 0.25);
  float g = sqrt(1.0 - 1.5 / r) / (uFObs * max(1.0 + sqrt(0.5 / (r * r * r)) * hy, 1e-3));
  float Tobs = g * T;
  vec4 bb = blackbody(Tobs);
  float s = streaks(r, atan(p.z, p.x));
  // colour from the temperature seen; brightness as its fourth power (the Stefan-Boltzmann law
  // carried through the shift, since intensity / frequency^3 is conserved along a ray)
  float q = Tobs / uDisk.z;
  float lum = q * q * q * q * (0.42 + 1.2 * s);
  lum = lum / (1.0 + lum * 0.13);      // shoulder: the approaching side would otherwise burn out
  float edge = smoothstep(uDisk.x, uDisk.x * 1.03, r) * (1.0 - smoothstep(uDisk.y * (0.6 + 0.3 * s), uDisk.y, r));
  return vec4(bb.rgb * (lum * uDisk.w), edge);
}

float clumps(float r, float phi, float q) {
  float om = 6.2831853 * pow(max(r, 3.0) / 3.0, -1.5);
  float cyc = uPhase / 1.8;
  float t1 = fract(cyc), t2 = fract(cyc + 0.5);
  float w1 = 1.0 - abs(2.0 * t1 - 1.0);
  float lr = log(r) * 1.7;
  float a1 = phi + om * (t1 - 0.5) * 1.8, a2 = phi + om * (t2 - 0.5) * 1.8;
  float n1 = vnoise(vec3(cos(a1) * 3.4, sin(a1) * 3.4 + q * 0.8, lr));
  float n2 = vnoise(vec3(cos(a2) * 3.4 + 4.1, sin(a2) * 3.4 - 2.7 + q * 0.8, lr + 3.3));
  return mix(n2, n1, w1);
}

// Hot accretion flow: thick, faint and transparent, so its glow adds up along the line of
// sight. The gas circles at the Keplerian rate outside the innermost stable orbit (r = 3) and
// plunges on the geodesic that leaves it inside. Returns emission per unit length.
vec3 flowGlow(vec3 p, vec3 v, float hy, float b) {
  float r = length(p);
  if (r >= uFlow.x || r < 1.02) return vec3(0.0);
  float rc = length(p.xz);
  float q = p.y / (uFlow.y * rc + 0.12);
  float dens = exp(-0.5 * q * q);
  if (dens < 0.003) return vec3(0.0);
  float f = 1.0 - 1.0 / r;
  float ut, om, ur;
  if (r >= 3.0) { ut = inversesqrt(1.0 - 1.5 / r); om = sqrt(0.5 / (r * r * r)); ur = 0.0; }
  else { ut = 0.942809 / f; om = 1.7320508 / (r * r * ut); ur = -0.33333333 * pow(max(3.0 / r - 1.0, 0.0), 1.5); }
  // photon energy in the gas frame, per unit energy at infinity
  float pr = sqrt(max(1.0 - f * b * b / (r * r), 0.0)) / f;
  float outward = dot(p, v) < 0.0 ? 1.0 : -1.0;   // the photon runs opposite to our backward ray
  float g = 1.0 / (uFObs * max(ut * (1.0 + om * hy) - outward * pr * ur, 1e-3));
  float radial = pow(r, -4.0) * (1.0 - smoothstep(uFlow.x * 0.5, uFlow.x, r));
  float n = clumps(r, atan(p.z, p.x), q);
  vec4 bb = blackbody(g * uFlow.z);
  return bb.rgb * (dens * radial * (0.55 + 0.9 * n) * uFlow.w * 12.0 * pow(g, 3.2));
}

// The base of a relativistic jet: a hollow funnel of plasma widening along the spin axis,
// brightened toward whoever it is pointed at.
vec3 jetGlow(vec3 p, vec3 v) {
  float z = abs(p.y);
  if (z < 1.6 || z > uJet.w) return vec3(0.0);
  float w = 0.45 + 0.6 * pow(z, 0.62);
  float q = length(p.xz) / w;
  if (q > 1.9) return vec3(0.0);
  float sheath = exp(-pow((q - 0.85) / 0.3, 2.0)) + 0.12 * exp(-2.0 * q * q);
  float along = pow(z + 1.0, -1.35) * smoothstep(2.2, 7.0, z) * (1.0 - smoothstep(uJet.z, uJet.w, z));
  float gam = inversesqrt(1.0 - uJet.y * uJet.y);
  float cosT = -sign(p.y) * normalize(v).y;
  float dop = 1.0 / (gam * (1.0 - uJet.y * cosT));
  return vec3(0.62, 0.78, 1.0) * (sheath * along * uJet.x * min(pow(dop, 2.6), 3.0));
}

// Follow one ray backward from the camera. d is its direction in the camera's local frame
// (a static observer), in hole axes. Outputs the light picked up on the way (col), how much
// of what lies behind still gets through (trans), where on the sky the ray ends up (dir) and
// what is there: sky = 1 the sky in direction dir, 0.5 everything at once (the ray circled
// the photon sphere), 0 the hole.
void trace(vec3 d, out vec3 col, out float trans, out vec3 dir, out float sky, out float rmin) {
  col = vec3(0.0); trans = 1.0; sky = 1.0;
  vec3 x = uCam;
  float r0 = length(x);
  vec3 rh = x / r0;
  float dr = dot(d, rh);
  vec3 v = dr * rh + (d - dr * rh) / uFObs;       // local direction -> coordinate velocity, unit energy
  vec3 hv = cross(x, v);
  float h2 = max(dot(hv, hv), 1e-12), b = sqrt(h2);
  rmin = r0;
  bool inward = dr < 0.0;
  bool captured = r0 > 1.5 ? (inward && h2 < 6.75) : !(!inward && h2 < 6.75);
  bool matter = uDisk.w > 0.0 || uFlow.w > 0.0 || uJet.x > 0.0;
  if (captured) {
    sky = 0.0;
    if (!matter) { dir = d; rmin = 1.0; return; }
  }
  // a ray that never comes inside the marching sphere only needs the weak-field bend below
  if (r0 < uRStop || (inward && b < uRStop)) {
    float fk = -1.5 * h2;
    for (int i = 0; i < MAX_STEPS; i++) {
      float r2 = dot(x, x), r = sqrt(r2);
      rmin = min(rmin, r);
      if (r < 1.03) { if (!captured) sky = 0.5; break; }
      if (r > uRStop && dot(x, v) > 0.0) break;
      if (i >= uMaxSteps) { if (!captured) sky = 0.5; break; }
      float dt = r * mix(uStepK.x, uStepK.y, smoothstep(4.0, 40.0, r));
      // classical Runge-Kutta
      vec3 k1 = fk * x / (r2 * r2 * r);
      vec3 xa = x + v * (0.5 * dt), va = v + k1 * (0.5 * dt);
      float a2 = dot(xa, xa);
      vec3 k2 = fk * xa / (a2 * a2 * sqrt(a2));
      vec3 xb = x + va * (0.5 * dt), vb = v + k2 * (0.5 * dt);
      float b2 = dot(xb, xb);
      vec3 k3 = fk * xb / (b2 * b2 * sqrt(b2));
      vec3 xc = x + vb * dt, vc = v + k3 * dt;
      float c2 = dot(xc, xc);
      vec3 k4 = fk * xc / (c2 * c2 * sqrt(c2));
      vec3 xn = x + (v + 2.0 * va + 2.0 * vb + vc) * (dt / 6.0);
      vec3 vn = v + (k1 + 2.0 * k2 + 2.0 * k3 + k4) * (dt / 6.0);
      vec3 seg = xn - x;
      if (uFlow.w > 0.0 && min(r, length(xn)) < uFlow.x) {
        col += trans * (flowGlow(x + seg * 0.25, v, hv.y, b) + flowGlow(x + seg * 0.75, vn, hv.y, b)) * (0.5 * length(seg));
      }
      if (uJet.x > 0.0) col += trans * jetGlow(x + seg * 0.5, v) * length(seg);
      if (uDisk.w > 0.0 && x.y * xn.y < 0.0) {
        vec4 e = shadeDisk(x + seg * (x.y / (x.y - xn.y)), hv.y);
        col += trans * e.rgb * e.a;
        trans *= 1.0 - e.a;
        if (trans < 0.004) { sky = 0.0; break; }
      }
      x = xn; v = vn;
    }
  }
  // what is left of the bend between here and infinity, to second order in 1/b
  float r = length(x);
  vec3 xh = x / r, vh = normalize(v);
  float mu = dot(xh, vh);
  vec3 perp = xh - mu * vh;
  float pl = length(perp);
  float bend = (1.0 - 1.5 * mu + 0.5 * mu * mu * mu) * (1.0 / b + 1.4726 / h2);
  dir = pl > 1e-7 ? normalize(vh - perp * (bend / pl)) : vh;
}

// The sky a ray ends on: taken from the frame itself where the bent ray still lands on screen
// (so the unlensed surroundings join seamlessly), from the cube map otherwise.
vec3 skyColor(vec3 dir, float sky, vec3 gx, vec3 gy, float foot) {
  if (sky < 0.25) return vec3(0.0);
  vec3 dirW = uHoleToWorld * dir;
  vec3 mean = uEnvOn > 0.5 ? textureLod(tEnv, dirW, 16.0).rgb : vec3(0.004, 0.0045, 0.006);
  if (sky < 0.75) return mean;
  vec3 dirC = dir * uCamToHole;
  vec2 suv = 0.5 + 0.5 * (dirC.xy / max(-dirC.z, 1e-5)) / uTanFov;
  vec2 m = smoothstep(vec2(0.0), vec2(0.03), suv) * (1.0 - smoothstep(vec2(0.97), vec2(1.0), suv));
  // where a wide patch of sky is squeezed into one pixel, the cube map's mip levels average it
  float on = dirC.z < 0.0 ? m.x * m.y * (uEnvOn > 0.5 ? 1.0 - smoothstep(1.6, 3.6, foot) : 1.0) : 0.0;
  vec3 scr = textureLod(tDiffuse, clamp(suv, 0.0, 1.0), 0.0).rgb;
  vec3 env = uEnvOn > 0.5 ? textureGrad(tEnv, dirW, gx, gy).rgb : mean;
  if (uDebug == 1) return env;
  if (uDebug == 2) return scr;
  return mix(env, scr, on);
}

void main() {
  vec2 px = 2.0 / uResolution;
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 col, dir; float trans, sky, rmin;
  vec2 o0 = uSamples > 1 ? OFFS[0] * px : vec2(0.0);
  trace(uCamToHole * normalize(vec3((ndc + o0) * uTanFov, -1.0)), col, trans, dir, sky, rmin);
  // how much sky one pixel covers after bending, from this ray's neighbours
  vec3 dirW = uHoleToWorld * dir;
  vec3 gx = dFdx(dirW), gy = dFdy(dirW);
  float foot = max(length(gx), length(gy)) * uPixelScale;
  vec3 acc = col + trans * skyColor(dir, sky, gx, gy, foot) * uSkyBoost;
  float n = 1.0;
  if (uSamples > 1 && rmin < uAaR) {
    for (int s = 1; s < 4; s++) {
      if (s >= uSamples) break;
      float rm;
      trace(uCamToHole * normalize(vec3((ndc + OFFS[s] * px) * uTanFov, -1.0)), col, trans, dir, sky, rm);
      acc += col + trans * skyColor(dir, sky, gx, gy, foot) * uSkyBoost;
      n += 1.0;
    }
  }
  vec3 outc = acc / n;
  // a source too small to resolve is drawn the way a star is
  if (uGlow.w > 0.0) {
    vec2 q = (gl_FragCoord.xy - uGlow.xy) / (0.5 * uGlow.z);
    float r2 = dot(q, q);
    if (r2 < 1.0) {
      float core = exp(-r2 * mix(3.2, 9.0, uGlowColor.a));
      float halo = uGlowColor.a * 0.22 * pow(1.0 - sqrt(r2), 2.0);
      outc += uGlowColor.rgb * uGlow.w * (core * (1.0 + 2.5 * uGlowColor.a) + halo);
    }
  }
  if (any(isnan(outc)) || any(isinf(outc))) outc = vec3(0.0);
  gl_FragColor = vec4(outc, 1.0);
}
`;

// A star seen as a disc: the companion of a black hole, or an S-star up close.
export const STARBALL_VERT = /* glsl */ `
varying vec3 vUnit;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vUnit = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const STARBALL_FRAG = /* glsl */ `
precision highp float;
${NOISE}
varying vec3 vUnit;
varying vec3 vWorldPos;
varying vec3 vNormalW;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
void main() {
  float mu = max(dot(normalize(vNormalW), normalize(-vWorldPos)), 0.0);
  float t = uTime * 0.02;
  vec3 unit = normalize(vUnit);
  float gran = 0.78 + 0.32 * fbm(unit * 9.0 + vec3(t, -t * 0.6, t * 0.3)) + 0.14 * fbm(unit * 38.0 + vec3(-t, t, 0.0));
  vec3 u = vec3(0.46, 0.58, 0.72);                 // limb darkening, stronger in the blue
  vec3 limb = 1.0 - u * (1.0 - pow(mu, 0.6));
  gl_FragColor = vec4(uColor * limb * gran * uIntensity, 1.0);
}
`;

// A relativistic jet as a tube of glowing plasma. Drawing both faces additively with weight
// |n.v| gives the brightness of a filled, uniformly emitting cylinder (it is the chord length
// through it). The tube is kept at least a pixel or so wide, dimmed to conserve its light, so a
// jet tens of thousands of light-years long is still a line when its galaxy is a dot.
export const JET_VERT = /* glsl */ `
attribute vec3 radial;      // unit vector from the axis to this vertex
attribute float radius;     // tube radius here, world units
attribute float along;      // 0 at the base, 1 at the tip (logarithmic in distance)
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uMinPx;
varying float vAlong;
varying float vThin;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  mat3 rot = mat3(modelMatrix);
  vec4 centre = modelMatrix * vec4(position, 1.0);
  float px = radius / max(length(centre.xyz), 1e-12) * uPointScale;
  float k = max(1.0, uMinPx / max(px, 1e-9));
  vThin = 1.0 / k;
  vAlong = along;
  vNormalW = normalize(rot * radial);
  vec3 wp = centre.xyz + vNormalW * (radius * k);
  vWorldPos = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
export const JET_FRAG = /* glsl */ `
precision highp float;
${NOISE}
varying float vAlong;
varying float vThin;
varying vec3 vWorldPos;
varying vec3 vNormalW;
uniform vec3 uColor;
uniform vec3 uFlowDir;     // direction the plasma moves, world axes
uniform float uBeta;
uniform float uIntensity;
uniform float uTime;
void main() {
  vec3 V = normalize(vWorldPos);
  float chord = abs(dot(normalize(vNormalW), V));
  // knots of brighter plasma drifting outward
  float kn = 0.5 + 1.1 * vnoise(vec3(vAlong * 34.0 - uTime * 0.05, 1.7, 0.3)) * vnoise(vec3(vAlong * 9.0 - uTime * 0.02, 5.1, 2.2)) * 2.0;
  // along is logarithmic in distance, so most of the jet's length lies near 1: keep it lit
  // out to the tip rather than fading with along
  float prof = smoothstep(0.0, 0.12, vAlong) * (1.0 - 0.45 * vAlong) * (1.0 - smoothstep(0.86, 1.0, vAlong));
  // relativistic beaming toward the viewer
  float gam = inversesqrt(1.0 - uBeta * uBeta);
  float dop = 1.0 / (gam * (1.0 - uBeta * dot(uFlowDir, -V)));
  gl_FragColor = vec4(uColor * (chord * kn * prof * vThin * uIntensity * min(pow(dop, 2.6), 3.0)), 1.0);
}
`;

// Pulsars: the spinning neutron star as a hard, hot point of light. `flash` is driven on the CPU
// from the beam geometry, so the star flares exactly as a beam sweeps across the line of sight.
export const PULSAR_STAR_VERT = /* glsl */ `
attribute vec3 color;
attribute float size;     // physical radius, world units (ly) — tiny, so a floor keeps it visible
attribute float flash;    // 0..~1.6, brightening as a beam points toward the viewer
uniform float uPixelRatio;
uniform float uPointScale;
uniform float uOpacity;
uniform float uMinPx;
varying vec3 vColor;
varying float vFlash;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = max(length(wp.xyz), 1e-9);
  float px = size / dist * uPointScale;
  // keep distant pulsars as faint, flashing markers rather than dimming them away entirely
  float soft = clamp((px * px) / (uMinPx * uMinPx), 0.35, 1.0);
  vFlash = flash;
  vColor = color * uOpacity * soft * (0.26 + flash);
  gl_Position = projectionMatrix * viewMatrix * wp;
  // the sprite swells a little at the peak of a pulse
  gl_PointSize = clamp(max(px, uMinPx) * (1.0 + 0.5 * flash), 1.0, 72.0) * uPixelRatio;
}
`;
export const PULSAR_STAR_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vFlash;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float r2 = r * r;
  float core = exp(-r2 * 34.0);           // tiny, intense neutron-star point
  float halo = exp(-r2 * 5.0) * 0.32;     // thin hot glow around it
  // faint diffraction spikes, sharpening only at the peak of a pulse
  float sp = max(0.0, 1.0 - abs(p.x) * 9.0) + max(0.0, 1.0 - abs(p.y) * 9.0);
  float g = (core + halo + core * sp * (0.25 + 0.6 * vFlash)) * (1.0 - smoothstep(0.65, 1.0, r));
  gl_FragColor = vec4(vColor * g, 1.0);
}
`;

// A beam: a volumetric searchlight along a magnetic pole. The quad is billboarded in the vertex
// shader around the beam axis so its broad face always meets the viewer; the fragment shades it
// bright along the core and flaring to the tip, with drifting striations for texture.
export const PULSAR_BEAM_VERT = /* glsl */ `
attribute float along;    // 0 at the star, 1 at the tip
attribute float side;     // -1..1 across the beam
uniform float uLength;    // beam length, world units
uniform float uCoreR;     // half-width at the star
uniform float uTipR;      // half-width at the tip (flare)
varying float vAlong;
varying float vSide;
varying float vFacing;
void main() {
  vAlong = along;
  vSide = side;
  // camera sits at the origin of this scene, so the apex direction is the view ray to the star
  vec3 apex = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axisW = normalize(mat3(modelMatrix) * vec3(0.0, -1.0, 0.0));
  vec3 vd = normalize(apex);
  vec3 c = cross(axisW, vd);
  float cl = length(c);
  vFacing = cl;                                  // 0 when the beam points straight at/away from us
  vec3 sideW = cl > 1e-4 ? c / cl : vec3(1.0, 0.0, 0.0);
  float halfW = mix(uCoreR, uTipR, along);
  vec3 wp = apex + axisW * (along * uLength) + sideW * (side * halfW);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
export const PULSAR_BEAM_FRAG = /* glsl */ `
precision highp float;
${NOISE}
varying float vAlong;
varying float vSide;
varying float vFacing;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uSeed;
void main() {
  float radial = exp(-vSide * vSide * 3.2);                        // bright core, soft edges
  float lp = smoothstep(0.0, 0.05, vAlong) * pow(1.0 - vAlong, 1.4); // hot at the star, fades to tip
  // knots of emission streaming outward along the beam
  float str = 0.7 + 0.6 * vnoise(vec3(vAlong * 16.0 - uTime * 0.6 + uSeed, vSide * 2.2, uSeed));
  float facing = smoothstep(0.04, 0.3, vFacing);                   // fade as it turns end-on
  float g = uOpacity * radial * lp * str * facing;
  gl_FragColor = vec4(uColor * g, 1.0);
}
`;
