// Open-sea surroundings for the full Ship scene: sky dome, shaded ocean with a moving wake, passing
// vessels, buoys and a distant coastline. The ship stays at the origin and the world flows past it
// (towards -x) so the vessel reads as under way. Everything is procedural; no textures are loaded.
import { Harbour } from "./Harbour";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Own speed through the water in scene units per second (hull is 14 units long). */
export const SHIP_SPEED = 1.6;

export type SeaPalette = {
  skyTop: string; horizon: string; deep: string; shallow: string; foam: string; sun: string; cloud: string; stars: number;
  land: string; landFar: string; lights: boolean;
};
export const SEA: Record<"dark" | "light", SeaPalette> = {
  dark: { skyTop: "#030a12", horizon: "#152c43", deep: "#02101a", shallow: "#0a3146", foam: "#7f9db1", sun: "#d3e2ff", cloud: "#1b2d3f", stars: 1, land: "#06121b", landFar: "#0b1d2b", lights: true },
  light: { skyTop: "#4d8cc2", horizon: "#d3e3ec", deep: "#0a3954", shallow: "#2a8199", foam: "#f5f9fb", sun: "#fff4dc", cloud: "#ffffff", stars: 0, land: "#4f6a5c", landFar: "#7d9590", lights: false },
};
/** Palette for a daylight level (0 night … 1 day): colours blend through dawn and dusk. */
export function seaPalette(day: number): SeaPalette {
  const d = Math.min(1, Math.max(0, day));
  const mix = (a: string, b: string) => `#${new THREE.Color(a).lerp(new THREE.Color(b), d).getHexString()}`;
  const n = SEA.dark, l = SEA.light;
  return { skyTop: mix(n.skyTop, l.skyTop), horizon: mix(n.horizon, l.horizon), deep: mix(n.deep, l.deep), shallow: mix(n.shallow, l.shallow), foam: mix(n.foam, l.foam),
    sun: mix(n.sun, l.sun), cloud: mix(n.cloud, l.cloud), stars: 1 - d, land: mix(n.land, l.land), landFar: mix(n.landFar, l.landFar), lights: d < 0.45 };
}
/** Sun (day) or moon (night) direction: opposite the default camera so the glitter path faces the viewer. */
export const SUN_DIR = new THREE.Vector3(-0.62, 0.2, -0.76).normalize();

export const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), u.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

// Sum of directional sine waves with deep-water dispersion. Returns (height, dh/dx, dh/dz).
const WAVES = /* glsl */ `
  uniform float uTime; uniform float uSpeed;
  vec3 wv(vec2 q, vec2 d, float L, float A, float t){
    float k = 6.28318 / L; float c = sqrt(9.8 / k) * 0.55; float ph = k * (dot(d, q) - c * t); float ck = A * k * cos(ph);
    return vec3(A * sin(ph), ck * d.x, ck * d.y);
  }
  vec2 flow(vec2 p){ return vec2(p.x + uTime * uSpeed, p.y); }
  vec3 swell(vec2 p){ vec2 q = flow(p); float t = uTime;
    return wv(q, normalize(vec2(1.0, 0.35)), 23.0, 0.15, t) + wv(q, normalize(vec2(0.7, -0.6)), 14.0, 0.085, t)
         + wv(q, normalize(vec2(-0.2, 1.0)), 9.0, 0.045, t) + wv(q, normalize(vec2(0.95, 0.1)), 5.3, 0.022, t); }
  vec3 ripples(vec2 p){ vec2 q = flow(p); float t = uTime;
    return wv(q, normalize(vec2(0.3, 1.0)), 2.7, 0.012, t) + wv(q, normalize(vec2(-0.8, 0.5)), 1.9, 0.008, t)
         + wv(q, normalize(vec2(1.0, -0.2)), 1.3, 0.006, t) + wv(q, normalize(vec2(0.5, 0.85)), 0.9, 0.0042, t)
         + wv(q, normalize(vec2(-0.4, -0.9)), 0.62, 0.003, t); }
`;

export const SKY_FN = /* glsl */ `
  uniform vec3 uSkyTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir;
  vec3 skyColor(vec3 r){ float h = clamp(r.y, 0.0, 1.0); return mix(uHorizon, uSkyTop, pow(h, 0.7)); }
`;

export function colorUniforms(pal: SeaPalette) {
  return {
    uSkyTop: { value: new THREE.Color(pal.skyTop) }, uHorizon: { value: new THREE.Color(pal.horizon) }, uSun: { value: new THREE.Color(pal.sun) },
    uDeep: { value: new THREE.Color(pal.deep) }, uShallow: { value: new THREE.Color(pal.shallow) }, uFoam: { value: new THREE.Color(pal.foam) },
    uCloud: { value: new THREE.Color(pal.cloud) }, uStars: { value: pal.stars },
  };
}
export function applyPalette(mat: THREE.ShaderMaterial, pal: SeaPalette) {
  const u = colorUniforms(pal);
  for (const [k, v] of Object.entries(u)) { const cur = mat.uniforms[k]; if (!cur) continue; if (cur.value instanceof THREE.Color) cur.value.copy(v.value as THREE.Color); else cur.value = v.value; }
}

// ---------- sky ----------
/** Sky dome: gradient, sun or moon with its glow, stars at night and cloud banks lit from the sun's side.
 * `sunDir` lets a scene place the sun for its own camera (the scenario replay looks the other way). */
export function Sky({ pal, sunDir = SUN_DIR }: { pal: SeaPalette; sunDir?: THREE.Vector3 }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { ...colorUniforms(pal), uSunDir: { value: sunDir }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${SKY_FN} uniform vec3 uCloud; uniform vec3 uDeep; uniform float uStars; uniform float uTime; varying vec3 vDir;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = skyColor(d);
        float s = max(dot(d, uSunDir), 0.0);
        // warm haze low on the sun's side of the sky, then the disc and its glow
        c += uSun * pow(s, 3.0) * 0.10 * (1.0 - smoothstep(0.0, 0.35, h));
        c += uSun * (pow(s, 900.0) * 3.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.08);
        // stars (night only), thinned towards the horizon
        vec2 sp = d.xz / (h + 0.35) * 260.0; float st = step(0.9975, hash(floor(sp))) * smoothstep(0.08, 0.45, h);
        c += vec3(0.85, 0.9, 1.0) * st * uStars * (0.55 + 0.45 * hash(floor(sp) + 3.1));
        // cloud banks drifting astern: broad shapes with a finer edge, brighter on the side that faces the sun
        vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(uTime * 0.012, 0.0);
        float band = smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.22, 0.55, h));
        if (band > 0.001) {
          float n = fbm(cp), fine = noise(cp * 2.9 + 4.0);
          float cover = smoothstep(0.50, 0.80, n + (fine - 0.5) * 0.2);
          float lit = clamp(0.6 + (noise((cp + normalize(uSunDir.xz + 0.0001) * 0.2) * 1.4) - noise(cp * 1.4)) * 2.2, 0.0, 1.0);
          vec3 cloud = mix(mix(uCloud, uHorizon, 0.45) * 0.86, uCloud, lit) + uSun * pow(s, 10.0) * 0.18;
          c = mix(c, cloud, cover * band * 0.62);
        }
        if (h < 0.0) c = mix(uHorizon, uDeep, smoothstep(-0.06, -0.22, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => applyPalette(mat, pal), [mat, pal]);
  useEffect(() => { mat.uniforms["uSunDir"]!.value = sunDir; }, [mat, sunDir]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => { mat.uniforms["uTime"]!.value = s.clock.elapsedTime; });
  return <mesh material={mat} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[900, 32, 16]} /></mesh>;
}

// ---------- ocean ----------
/** Grid that is dense under the ship and coarse towards the horizon (x = R·(0.15u + 0.85u³)). */
function oceanGeometry(R: number, n: number) {
  const g = new THREE.PlaneGeometry(2, 2, n, n); g.rotateX(-Math.PI / 2);
  const p = g.attributes["position"] as THREE.BufferAttribute;
  const f = (u: number) => R * (0.15 * u + 0.85 * u * u * u);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)), 0, f(p.getZ(i)));
  g.computeBoundingSphere(); return g;
}

function Ocean({ pal, hero, calm }: { pal: SeaPalette; hero: boolean; calm:boolean }) {
  const geo = useMemo(() => oceanGeometry(460, hero ? 120 : 200), [hero]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, toneMapped: false,
    uniforms: { ...THREE.UniformsLib.fog, ...colorUniforms(pal), uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uGlare: { value: calm ? 0.095 : 1 }, uSpeed: { value: SHIP_SPEED }, uWake: { value: hero ? 0 : 1 } },
    vertexShader: /* glsl */ `
      ${WAVES}
      varying vec3 vWorld; varying float vH;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        float near = 1.0 - smoothstep(120.0, 300.0, length(p.xz));
        vec3 s = swell(p.xz); p.y += s.x * near; vH = s.x;
        vec4 world = modelMatrix * vec4(p, 1.0); vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${WAVES} ${SKY_FN} ${NOISE}
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uWake; uniform float uGlare;
      varying vec3 vWorld; varying float vH;
      #include <fog_pars_fragment>
      void main(){
        vec2 xz = vWorld.xz;
        float dist = length(xz - cameraPosition.xz);
        float detail = 1.0 - smoothstep(14.0, 80.0, dist);
        vec3 s = swell(xz) + ripples(xz) * detail;
        // irregular capillary chop so the surface never reads as parallel stripes
        vec2 nq = flow(xz) * 0.9 + vec2(0.0, uTime * 0.15);
        float n0 = fbm(nq), nx = fbm(nq + vec2(0.08, 0.0)), nz = fbm(nq + vec2(0.0, 0.08));
        float chop = 0.55 * (1.0 - smoothstep(30.0, 140.0, dist));
        vec3 N = normalize(vec3(-s.y - (nx - n0) * chop, 1.0, -s.z - (nz - n0) * chop));
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float sr = max(dot(R, uSunDir), 0.0);
        vec3 refl = skyColor(R) + uSun * uGlare * (pow(sr, 700.0) * 5.0 + pow(sr, 48.0) * 0.18);
        float crest = clamp(vH * 3.2 + 0.4, 0.0, 1.0);
        vec3 body = mix(uDeep, uShallow, 0.18 + crest * 0.3);
        vec3 c = mix(body, refl, fres);

        // whitecaps
        vec2 q = flow(xz);
        float foam = smoothstep(0.82, 0.98, fbm(q * 1.1) * 0.5 + crest * 0.5) * 0.18 * detail;
        // own wake: Kelvin arms (~19.5°) plus the propeller wash, fading astern
        float ux = -7.05 - xz.x; float up = max(ux, 0.0);
        float edge = 1.0 + up * 0.354 + 0.075 * sin(up*1.8 - uTime*1.5);
        float arms = exp(-pow(abs(abs(xz.y) - edge) / (0.18 + up * 0.035), 2.0));
        float wash = exp(-pow(abs(xz.y) / (0.75 + up * 0.07), 2.0)) * (0.82 + 0.18 * cos(2.1 * up - 3.8 * uTime));
        float n1 = fbm(q * 1.4), n2 = fbm(q * 3.1 + 7.0);
        float wake = (arms * smoothstep(0.4, 0.75, n1 + 0.1) * 0.55 + wash * smoothstep(0.35, 0.75, n2 * 0.6 + n1 * 0.5) * 0.85)
                   * exp(-up / 30.0) * smoothstep(-0.8, 0.6, ux);
        // bow wave and hull contact line
        float e = length(vec2(xz.x / 7.25, xz.y / 1.32));
        float hull = exp(-pow(abs(e - 1.0) * 7.0, 2.0)) * smoothstep(0.32, 0.7, n2) * (0.35 + 0.9 * smoothstep(2.5, 7.0, xz.x));
        // Aerated water peels away from the stem and trails down each shoulder.
        float run = clamp(7.0 - xz.x, 0.0, 14.0);
        float bowZ = 1.26 * (1.0 - exp(-.62 * run)) + run*.093 + .23*(n1-.45);
        float bowD = (abs(xz.y)-bowZ)/(.18 + .032*run);
        float bow = exp(-bowD*bowD) * (1.0-smoothstep(6.6,7.3,xz.x))
                  * smoothstep(-8.0,4.0,xz.x) * (.2+.78*smoothstep(.22,.74,n2));
        // A broken near-field hull reflection without a second camera or render pass.
        float side = max(0.0,abs(xz.y)-1.12);
        float mirrorX = xz.x - side*V.x/max(.26,abs(V.z)) + .58*(n2-.45);
        float reach = .65 + .84*(1.0-smoothstep(.1,2.0,abs(mirrorX+3.3))) + .72*n1;
        float shade = (1.0-smoothstep(5.2,7.5,abs(mirrorX))) * (1.0-smoothstep(.0,reach*2.35,side));
        c = mix(c, uDeep*.57, shade*(.38+.32*n2)*uWake);
        c += uShallow * (.32*wash + .23*arms) * exp(-up/22.0) * smoothstep(-1.0,.4,ux) * uWake;
        foam = clamp(foam + (1.24*wake + hull + bow) * uWake, 0.0, 1.0);
        c = mix(c, uFoam, foam * 0.92);

        // glass cut-away under the hull so below-waterline components stay visible
        float ez = length(vec2((xz.x + 0.4) / 9.6, xz.y / 2.7));
        float alpha = mix(0.40, 0.99, smoothstep(0.72, 1.23, ez));
        alpha = max(alpha, foam);
        gl_FragColor = vec4(c, alpha);
        // fog towards our own horizon colour (the built-in fogColor is in output space when there is no composer)
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizon, smoothstep(fogNear, fogFar, vFogDepth));
        #endif
        #include <colorspace_fragment>
      }`,
  }), [hero,calm]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => applyPalette(mat, pal), [mat, pal]);
  useFrame((s) => { mat.uniforms["uTime"]!.value = s.clock.elapsedTime; });
  return <mesh geometry={geo} material={mat} renderOrder={2} frustumCulled={false} />;
}

// ---------- passing traffic ----------
export type Kind = "container" | "tanker" | "ferry" | "fishing";
/** Traffic sails the same way as our ship, a little faster, so it overtakes from astern, pulls ahead and
 * loops back in behind. `speed` is speed through the water; relative motion is speed - SHIP_SPEED. */
type Vessel = { kind: Kind; z: number; speed: number; x0: number; scale: number; hull: string };
const FLEET: Vessel[] = [
  { kind: "container", z: -46, speed: 3.3, x0: 16, scale: .86, hull: "#1d3446" },
  { kind: "tanker", z: 30, speed: 2.5, x0: -120, scale: 1.7, hull: "#5b2a25" },
  { kind: "ferry", z: 16, speed: 3.9, x0: 210, scale: 0.85, hull: "#e9eef1" },
  { kind: "fishing", z: -55, speed: 2.2, x0: -49, scale: .64, hull: "#2b4f6b" },
  { kind: "container", z: 64, speed: 3.0, x0: 130, scale: 1.4, hull: "#3a2f2a" },
  { kind: "tanker", z: -92, speed: 2.8, x0: -113, scale: 1.05, hull: "#24313b" },
];
const SPAN = 520; // traffic loops over x ∈ [-260, 260]

/** Hull planform (square stern, pointed bow) extruded upwards; y = 0 is the waterline. */
function hullGeo(L: number, B: number, H: number, draft: number) {
  const s = new THREE.Shape();
  s.moveTo(-L / 2, -B / 2); s.lineTo(L / 2 - B * 1.3, -B / 2); s.quadraticCurveTo(L / 2 - B * 0.2, -B * 0.42, L / 2, 0);
  s.quadraticCurveTo(L / 2 - B * 0.2, B * 0.42, L / 2 - B * 1.3, B / 2); s.lineTo(-L / 2, B / 2); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, -draft, 0); return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; };
/** Upright cylinder standing on y (or lying across the beam with `across`). */
const cyl = (r: number, h: number, x: number, y: number, z: number, across = false, top = r) => { const g = new THREE.CylinderGeometry(top, r, h, 10); if (across) { g.rotateX(Math.PI / 2); g.translate(x, y, z); } else g.translate(x, y + h / 2, z); return g; };

const WINDOW = "#182732", STEEL = "#aab6be", FUNNEL = "#26343f", BOOT = "#7d2b25";
const BOXES = ["#2f6f95", "#b8553f", "#3f8f8a", "#c9a14a", "#56738a", "#8a5a48", "#d8dde0"];

/** Low-poly vessel in three paint groups: the hull (caller's colour), the white upperworks, and everything else
 * (`cargo`, one merged geometry per colour): boot-topping, decks, windows, funnels, masts, containers, boats. */
export function vesselParts(kind: Kind) {
  const white: THREE.BufferGeometry[] = []; const by = new Map<string, THREE.BufferGeometry[]>();
  const paint = (c: string, ...g: THREE.BufferGeometry[]) => { by.set(c, [...(by.get(c) ?? []), ...g]); };
  let L = 14, B = 2.2;
  const fishing = kind === "fishing";
  const H = fishing ? 0.9 : 1.25, draft = fishing ? 0.35 : 0.45, deck = H - draft;
  // A window band is a dark box a hair larger than the house it runs round.
  const house = (w: number, h: number, d: number, x: number, y: number, band = 0.2) => { white.push(box(w, h, d, x, y, 0)); if (band) paint(WINDOW, box(w + 0.03, band, d + 0.03, x, y + h - band - 0.1, 0)); };
  if (kind === "container") {
    L = 16; B = 2.4;
    paint("#59636b", box(L * 0.84, 0.05, B * 0.9, -0.4, deck, 0));
    house(1.5, 2.5, B * 0.9, -6.3, deck, 0); house(1.15, 0.55, B * 1.08, -6.2, deck + 2.5, 0.22); // accommodation, bridge with wings
    paint(FUNNEL, box(0.7, 1.5, 0.9, -7.35, deck, 0)); paint("#c9534a", box(0.72, 0.28, 0.92, -7.35, deck + 0.95, 0));
    paint(STEEL, cyl(0.05, 1.3, -6.2, deck + 3.05, 0), box(0.08, 0.08, 0.9, -6.2, deck + 4.0, 0), cyl(0.045, 1.5, 7.0, deck, 0));
    // Nine bays, three rows across, two to four tiers: stacks step down towards the bow.
    for (let bay = 0; bay < 9; bay++) for (let row = -1; row <= 1; row++) {
      const tiers = Math.max(1, 2 + ((bay * 7 + row * 3 + 11) % 3) - (bay > 6 ? 1 : 0));
      for (let t = 0; t < tiers; t++) paint(BOXES[(bay * 5 + (row + 1) * 3 + t * 2) % BOXES.length]!, box(1.02, 0.4, 0.7, -4.75 + bay * 1.18, deck + 0.05 + t * 0.42, row * 0.74));
    }
  } else if (kind === "tanker") {
    L = 17; B = 2.6;
    paint("#7a4a3e", box(L * 0.8, 0.05, B * 0.9, 0.4, deck, 0));
    house(2.0, 2.2, B * 0.86, -6.9, deck, 0); house(1.25, 0.5, B * 1.02, -6.7, deck + 2.2, 0.2);
    paint(FUNNEL, box(0.8, 1.5, 1.0, -8.0, deck, 0)); paint("#d7b24a", box(0.82, 0.28, 1.02, -8.0, deck + 0.95, 0));
    // deck piping: a centre rack, cross-overs, the manifold amidships and two hose cranes
    paint(STEEL, box(11.4, 0.14, 0.5, 0.6, deck + 0.18, 0), box(0.5, 0.42, B * 0.9, 0.5, deck + 0.1, 0), cyl(0.05, 1.3, -6.7, deck + 2.7, 0), cyl(0.045, 1.2, 7.6, deck, 0));
    for (let i = 0; i < 5; i++) paint(STEEL, box(0.1, 0.1, B * 0.72, -4.2 + i * 2.35, deck + 0.2, 0));
    for (const x of [-1.6, 2.6]) paint("#d8dde0", cyl(0.07, 1.25, x, deck, 0), box(1.5, 0.08, 0.08, x + 0.7, deck + 1.2, 0));
  } else if (kind === "ferry") {
    L = 12; B = 2.4;
    house(9.4, 0.9, B * 0.96, -0.4, deck, 0.2); house(7.6, 0.8, B * 0.88, -0.7, deck + 0.9, 0.2); house(2.4, 0.7, B * 0.78, 2.2, deck + 1.7, 0.22);
    paint("#c0392b", box(0.9, 1.0, 0.9, -3.2, deck + 1.7, 0)); paint("#1f4f7a", box(0.92, 0.22, 0.92, -3.2, deck + 2.25, 0));
    paint(STEEL, cyl(0.045, 1.2, 2.2, deck + 2.4, 0));
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) paint("#e08a3c", box(0.9, 0.24, 0.3, -3.4 + i * 1.5, deck + 1.72, side * B * 0.4)); // lifeboats
  } else {
    L = 6; B = 1.6;
    house(1.3, 1.0, 1.1, 0.9, deck, 0.24);
    paint("#3d4b55", box(2.4, 0.05, B * 0.8, -1.4, deck, 0)); // working deck
    paint(STEEL, cyl(0.05, 2.4, -0.1, deck, 0), cyl(0.04, 1.5, -2.5, deck, -0.5), cyl(0.04, 1.5, -2.5, deck, 0.5), box(0.07, 0.07, 1.1, -2.5, deck + 1.5, 0), box(1.9, 0.06, 0.06, -1.05, deck + 1.9, 0));
    paint("#e08a3c", cyl(0.26, 0.9, -1.5, deck + 0.3, 0, true)); // net drum
  }
  paint(BOOT, hullGeo(L * 1.004, B * 1.03, draft + 0.07, draft)); // boot-topping: a red band at the waterline
  const cargo = [...by].map(([c, list]) => ({ g: mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!, c }));
  for (const list of by.values()) for (const g of list) g.dispose();
  const whiteGeo = mergeGeometries(white)!; for (const g of white) g.dispose();
  return { hull: hullGeo(L, B, H, draft), white: whiteGeo, cargo, L, B };
}

export function wakeTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256; const g = c.getContext("2d")!;
  for (let y = 0; y < 256; y++) {
    const t = y / 255; const half = 6 + t * 26; const a = (1 - t) * 0.85;
    const grad = g.createLinearGradient(32 - half, 0, 32 + half, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(0.12, `rgba(255,255,255,${a})`); grad.addColorStop(0.3, `rgba(255,255,255,${a * 0.25})`);
    grad.addColorStop(0.5, `rgba(255,255,255,${a * 0.6})`); grad.addColorStop(0.7, `rgba(255,255,255,${a * 0.25})`); grad.addColorStop(0.88, `rgba(255,255,255,${a})`); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, y, 64, 1);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function Ship2({ v, pal, wake }: { v: Vessel; pal: SeaPalette; wake: THREE.Texture }) {
  const ref = useRef<THREE.Group>(null);
  const parts = useMemo(() => vesselParts(v.kind), [v.kind]);
  const rel = v.speed - SHIP_SPEED; // positive: moves ahead of us, then wraps round to astern
  const phase = useMemo(() => Math.random() * 10, []);
  useFrame((s) => {
    const g = ref.current; if (!g) return; const t = s.clock.elapsedTime;
    const x = ((((v.x0 + rel * t) + SPAN / 2) % SPAN) + SPAN) % SPAN - SPAN / 2;
    g.position.set(x, Math.sin(t * 0.7 + phase) * 0.06 * v.scale, v.z);
    g.rotation.set(Math.sin(t * 0.55 + phase) * 0.012, 0, Math.sin(t * 0.8 + phase) * 0.02);
  });
  const lamp = (c: string, x: number, y: number, z: number) => (
    <mesh position={[x, y, z]}><sphereGeometry args={[0.09, 6, 6]} /><meshBasicMaterial color={c} toneMapped={false} /></mesh>
  );
  const topY = v.kind === "ferry" ? 3.7 : v.kind === "fishing" ? 2.95 : v.kind === "tanker" ? 4.2 : 4.4;
  const mastX = v.kind === "container" ? -6.9 : v.kind === "tanker" ? -7.5 : v.kind === "ferry" ? 0.4 : -1.2;
  return (
    <group ref={ref} scale={v.scale}>
      <mesh geometry={parts.hull}><meshStandardMaterial color={v.hull} roughness={0.75} flatShading /></mesh>
      <mesh geometry={parts.white}><meshStandardMaterial color={pal.lights ? "#9fb0bb" : "#f2f5f7"} roughness={0.6} flatShading /></mesh>
      {parts.cargo.map((c, i) => <mesh key={i} geometry={c.g}><meshStandardMaterial color={c.c} roughness={0.8} flatShading /></mesh>)}
      {/* wake behind the stern, lying on the water */}
      <mesh position={[-parts.L / 2 - 7, 0.03, 0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
        <planeGeometry args={[parts.B * 3.2, 14]} />
        <meshBasicMaterial map={wake} transparent opacity={pal.lights ? 0.22 : 0.55} depthWrite={false} toneMapped={false} />
      </mesh>
      {pal.lights && <>
        {lamp("#fff6dd", mastX, topY, 0)}
        {lamp("#ff3b30", parts.L * 0.05, 1.6, -parts.B / 2 - 0.05)}
        {lamp("#30d158", parts.L * 0.05, 1.6, parts.B / 2 + 0.05)}
        {lamp("#fff6dd", -parts.L / 2 + 0.2, 1.4, 0)}
        {v.kind === "ferry" && [...Array(8)].map((_, i) => <mesh key={i} position={[-4.2 + i * 1.05, 1.45, parts.B * 0.47]}><boxGeometry args={[0.5, 0.18, 0.02]} /><meshBasicMaterial color="#ffd89a" toneMapped={false} /></mesh>)}
      </>}
    </group>
  );
}

function Traffic({ pal }: { pal: SeaPalette }) {
  const wake = useMemo(wakeTexture, []);
  return <>{FLEET.map((v, i) => <Ship2 key={i} v={v} pal={pal} wake={wake} />)}</>;
}

// ---------- channel buoys ----------
function Buoys({ pal }: { pal: SeaPalette }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const lights = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const BUOYS = useMemo(() => [{ z: -14, x0: 22, c: "#d0342c", cone: false }, { z: 12, x0: -7, c: "#1f9d55", cone: true }, { z: -12, x0: 170, c: "#d0342c", cone: false }, { z: 10, x0: -80, c: "#1f9d55", cone: true }], []);
  const LOOP = 300;
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    BUOYS.forEach((b, i) => {
      const g = refs.current[i]; if (!g) return;
      const x = ((((b.x0 - SHIP_SPEED * t) + LOOP / 2) % LOOP) + LOOP) % LOOP - LOOP / 2;
      g.position.set(x, Math.sin(t * 1.3 + i) * 0.08, b.z); g.rotation.set(Math.sin(t * 1.1 + i) * 0.08, 0, Math.cos(t * 0.9 + i) * 0.08);
      const m = lights.current[i]; if (m) m.opacity = (t + i * 0.7) % 3 < 0.35 ? 1 : 0.08;
    });
  });
  return (
    <>
      {BUOYS.map((b, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.45, 0.55, 0.5, 12]} /><meshStandardMaterial color={b.c} roughness={0.6} /></mesh>
          <mesh position={[0, 0.9, 0]}>{b.cone ? <coneGeometry args={[0.32, 1.0, 10]} /> : <cylinderGeometry args={[0.3, 0.3, 1.0, 10]} />}<meshStandardMaterial color={b.c} roughness={0.6} /></mesh>
          <mesh position={[0, 1.6, 0]}><sphereGeometry args={[0.11, 8, 8]} />
            <meshBasicMaterial ref={(el) => { lights.current[i] = el; }} color={b.c === "#d0342c" ? "#ff4d40" : "#48ff8a"} transparent opacity={pal.lights ? 1 : 0.5} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

// ---------- coastline ----------
const TILE = 700;
/** Periodic 1D value noise (period = TILE) so coast tiles repeat seamlessly. */
function vnoise(seed: number, x: number, cell: number) {
  const n = Math.round(TILE / cell); const u = ((x + TILE / 2) / cell % n + n) % n; const i = Math.floor(u), f = u - i;
  const r = (k: number) => { const v = Math.sin(((k % n) + 1) * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const s = f * f * (3 - 2 * f); return r(i) * (1 - s) + r(i + 1) * s;
}
function ridge(seed: number, x: number) {
  const big = vnoise(seed, x, 58), mid = vnoise(seed + 1, x, 19), small = vnoise(seed + 2, x, 6);
  return Math.pow(big, 1.8) * 30 + mid * 7 + small * 1.8 - 2;
}
/** One coast tile: a mountain silhouette whose ends match so tiles repeat seamlessly. */
export function coastGeo(seed: number, depth: number, gaps: boolean) {
  const N = 280; const pos: number[] = []; const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const x = -TILE / 2 + (i / N) * TILE;
    let h = ridge(seed, x);
    if (gaps) h = h * Math.max(0, vnoise(seed + 5, x, 90) * 2.2 - 1.1) - 1;
    pos.push(x, -2, 0, x, Math.max(-1, h), -depth * 0.35, x, Math.max(-1, h * 0.7), -depth);
    if (i < N) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Deterministic pseudo-random sequence so the skyline is the same on every load. */
function rng(seed: number) { let r = seed * 9301 + 49297; return () => ((r = (r * 9301 + 49297) % 233280) / 233280); }
/** Harbour cities on a flat apron in front of the coast: instanced buildings, window lights and a lit quay. */
const CITY_X = [-235, -55, 240];
function cityData(seed: number) {
  const rnd = rng(seed);
  const boxes: { x: number; z: number; w: number; d: number; h: number }[] = [];
  const lights: number[] = []; const tint: number[] = [];
  const warm = new THREE.Color("#ffcf85"), cool = new THREE.Color("#e6efff"), amber = new THREE.Color("#ffb45c");
  for (const cx of CITY_X) {
    const n = 130;
    for (let i = 0; i < n; i++) {
      const dx = (rnd() - 0.5) * 78, dz = 1.5 + rnd() * 10;
      const centre = 1 - Math.min(1, Math.abs(dx) / 35); // taller towers towards the middle
      const h = 0.8 + rnd() * 2.4 + Math.pow(rnd(), 3) * 9 * centre;
      const w = 1.2 + rnd() * 2.2, d = 1.2 + rnd() * 2;
      boxes.push({ x: cx + dx, z: dz, w, d, h });
      const floors = Math.max(1, Math.floor(h / 0.7));
      for (let f = 0; f < floors; f++) for (let k = 0; k < 2; k++) {
        if (rnd() < 0.3) continue; // some windows dark
        lights.push(cx + dx + (rnd() - 0.5) * w * 0.9, 0.5 + f * 0.7 + 0.35, dz + d / 2 + 0.05);
        const c = rnd() < 0.7 ? warm : cool; tint.push(c.r, c.g, c.b);
      }
    }
    for (let q = -40; q <= 40; q += 2.2) { lights.push(cx + q, 1.0, 0.2); tint.push(amber.r, amber.g, amber.b); } // quay lamps
  }
  const pts = new THREE.BufferGeometry();
  pts.setAttribute("position", new THREE.Float32BufferAttribute(lights, 3));
  pts.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  return { boxes, pts };
}
export function City({ pal }: { pal: SeaPalette }) {
  const data = useMemo(() => cityData(7), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current; if (!m) return; const o = new THREE.Object3D();
    data.boxes.forEach((b, i) => { o.position.set(b.x, 0.4 + b.h / 2, b.z); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true;
  }, [data]);
  return (
    <>
      {CITY_X.map((cx) => <mesh key={cx} position={[cx, 0.1, 6.5]}><boxGeometry args={[92, 0.6, 14]} /><meshStandardMaterial color={pal.lights ? "#0b1822" : "#8f9a94"} roughness={1} /></mesh>)}
      <instancedMesh ref={ref} args={[undefined, undefined, data.boxes.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={pal.lights ? "#101d27" : "#d9dcd6"} roughness={0.85} />
      </instancedMesh>
      {pal.lights && <points geometry={data.pts}><pointsMaterial vertexColors size={0.9} sizeAttenuation transparent opacity={0.95} toneMapped={false} /></points>}
    </>
  );
}

function Coast({ pal }: { pal: SeaPalette }) {
  const near = useMemo(() => coastGeo(1.7, 40, false), []);
  const far = useMemo(() => coastGeo(4.1, 60, false), []);
  const isles = useMemo(() => coastGeo(2.9, 30, true), []);
  const group = useRef<THREE.Group>(null); const islesRef = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Group>(null);
  useFrame((s) => {
    const t = s.clock.elapsedTime; const off = ((-SHIP_SPEED * t) % TILE + TILE) % TILE - TILE / 2;
    if (group.current) group.current.position.x = off;
    if (islesRef.current) islesRef.current.position.x = ((off + 250) % TILE + TILE) % TILE - TILE / 2;
    if (beam.current) beam.current.rotation.y = t * 0.9;
  });
  const tiles = [-TILE, 0, TILE];
  return (
    <>
      <group ref={group}>
        {tiles.map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh geometry={far} position={[90, 0, -235]}><meshStandardMaterial color={pal.landFar} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>
            <mesh geometry={near} position={[0, 0, -170]}><meshStandardMaterial color={pal.land} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>
            <group position={[0, 0, -170]}><City pal={pal} /></group>
            {/* lighthouse on a headland */}
            <group position={[140, 0, -163]}>
              <mesh position={[0, 3.5, 0]}><cylinderGeometry args={[0.7, 1.1, 7, 10]} /><meshStandardMaterial color={pal.lights ? "#33424d" : "#f4f1ea"} roughness={0.7} /></mesh>
              <mesh position={[0, 7.4, 0]}><sphereGeometry args={[0.6, 10, 8]} /><meshBasicMaterial color="#fff1c4" toneMapped={false} /></mesh>
              {pal.lights && x === 0 && <group ref={beam} position={[0, 7.4, 0]}>
                <mesh position={[14, 0, 0]} rotation={[0, 0, Math.PI / 2]}><coneGeometry args={[2.4, 28, 16, 1, true]} /><meshBasicMaterial color="#fff1c4" transparent opacity={0.07} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>
              </group>}
            </group>
          </group>
        ))}
      </group>
      <group ref={islesRef}>
        {tiles.map((x) => <mesh key={x} geometry={isles} position={[x, 0, 190]} rotation-y={Math.PI}><meshStandardMaterial color={pal.landFar} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>)}
      </group>
    </>
  );
}

/** The whole seascape. `hero` keeps only the sky and the ocean for lightweight previews. */
export function Seascape({ dark, hero = false, calm = false, day }: { dark: boolean; hero?: boolean; calm?:boolean; day?: number }) {
  // With `day` the sea follows the viewer's local time of day; without it, the site theme.
  const key = day === undefined ? -1 : Math.round(day * 50) / 50;
  const pal = useMemo(() => {
    const base = key < 0 ? SEA[dark ? "dark" : "light"] : seaPalette(key);
    if (hero) return base;
    const d = key < 0 ? (dark ? 0 : 1) : key;
    const tint = (a: string,b: string) => "#" + new THREE.Color(a).lerp(new THREE.Color(b),d).getHexString();
    return { ...base, skyTop:tint("#041025","#2165a8"),horizon:tint("#203c59","#b9d8e6"),
      deep:tint("#031422","#063653"),shallow:tint("#095067","#058f9d"),
      land:tint("#081c28","#345b5a"),landFar:tint("#102a42","#557b88") };
  },[key,dark,hero]);
  return (
    <>
      <fog attach="fog" args={[pal.horizon, 45, 330]} />
      <hemisphereLight args={[pal.skyTop, pal.deep, dark ? 0.35 : 0.6]} />
      <Sky pal={pal} />
      <Ocean calm={calm} pal={pal} hero={hero} />
      {!hero && <><Traffic pal={pal} /><Buoys pal={pal} /><Coast pal={pal} /><Harbour night={pal.lights} speed={SHIP_SPEED} /></>}
    </>
  );
}
