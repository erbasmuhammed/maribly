// Surroundings for the hypothetical scenario replay: the same sky as the Ship page, an ocean shaded at the
// replay's scale (1 unit = 40 m) with wakes behind both ships, and a world to sail through: a coastline with a
// harbour town and its cranes, a lighthouse on a skerry, an offshore wind farm, channel buoys and passing vessels
// in different liveries. Unlike the Ship page the world is fixed and the ships move through it, so everything
// here is positioned in world coordinates and any story motion follows the replay clock (scrubbing moves it too).
// Purely decorative motion (swell, rotor blades, the lighthouse lamp) runs on the render clock.
import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applyPalette, City, coastGeo, colorUniforms, NOISE, SEA, seaPalette, SKY_FN, Sky, vesselParts, wakeTexture, type Kind, type SeaPalette } from "./Seascape";

import { useScenarioFrame } from "./scenarioFrame";

export type WakeShip = { x: number; z: number; yaw: number; len: number; speed: number; bend?: number; on?: boolean };
/** A patch of water the ocean shades itself: a shoal (sand under shallow water, surf on its edge) or the foam of a
 * contact. `amount` 0 switches it off; `progress` spreads the foam rings of a contact. */
export type SeaMark = { x: number; z: number; radius: number; amount: number; progress: number };

/** Low sun ahead and to the left of the default camera, so its glitter path crosses the water in view. */
export const SCENE_SUN = new THREE.Vector3(-0.42, 0.17, -0.89).normalize();

/** Directional wave normals at replay scale plus foam for whitecaps and the two ships' Kelvin wakes. */
function Ocean({ pal, own, other, shoal, impact }: { pal: SeaPalette; own: WakeShip; other: WakeShip; shoal?: SeaMark | undefined; impact?: SeaMark | undefined }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    fog: true, toneMapped: false,
    uniforms: { ...THREE.UniformsLib.fog, ...colorUniforms(pal), uSunDir: { value: SCENE_SUN }, uTime: { value: 0 },
      uBend: { value: 0 }, uOwn: { value: new THREE.Vector4() }, uOther: { value: new THREE.Vector4() }, uLen: { value: new THREE.Vector2(11, 11) },
      uShoal: { value: new THREE.Vector4() }, uImpact: { value: new THREE.Vector4() } },
    vertexShader: /* glsl */ `varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main(){ vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_FN} ${NOISE}
      float fbm2(vec2 p){ return 0.667 * noise(p) + 0.333 * noise(p * 2.03); } // two octaves: enough for broad shapes
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uTime;
      uniform float uBend; uniform vec4 uOwn; uniform vec4 uOther; uniform vec2 uLen; uniform vec4 uShoal; uniform vec4 uImpact; varying vec3 vWorld;
      #include <fog_pars_fragment>
      // One wave train. A train whose length nears the size of a pixel (px, world units) is faded out instead of
      // drawn: towards the horizon it would otherwise beat against the pixel grid as moiré stripes.
      vec3 wv(vec2 q, vec2 d, float L, float A, float t, float px){
        float keep = 1.0 - smoothstep(0.14, 0.4, px / L);
        if (keep <= 0.0) return vec3(0.0);
        float k = 6.28318 / L; float c = sqrt(9.8 / k) * 0.35; float ph = k * (dot(d, q) - c * t); float ck = A * k * cos(ph);
        return vec3(A * sin(ph), ck * d.x, ck * d.y) * keep;
      }
      vec3 waves(vec2 q, float t, float px){
        // incommensurate lengths and spread directions so crossings never line up into a grid
        return wv(q, normalize(vec2(1.0, 0.31)), 9.7, 0.075, t, px) + wv(q, normalize(vec2(0.55, -0.83)), 6.3, 0.055, t, px) + wv(q, normalize(vec2(-0.32, 0.95)), 4.1, 0.04, t, px)
             + wv(q, normalize(vec2(0.93, -0.36)), 2.6, 0.024, t, px) + wv(q, normalize(vec2(-0.71, 0.7)), 1.57, 0.013, t, px) + wv(q, normalize(vec2(0.2, 0.98)), 0.93, 0.007, t, px);
      }
      // Kelvin wake of one ship: s = (x, z, yaw, speed), L = hull length. Returns foam amount.
      float wake(vec2 p, vec4 s, float L, vec2 q, float bend){
        if (s.w < 0.01 || L <= 0.0) return 0.0;
        vec2 d = vec2(cos(s.z), -sin(s.z)); vec2 rel = p - s.xy;
        float along = dot(rel, d); float side = dot(rel, vec2(-d.y, d.x));
        // Most ocean pixels are outside either wake: avoid eight noise octaves there.
        if (along > L * 0.6 || along < -L * 8.0 || abs(side) > L + max(-along, 0.0) * 0.5) return 0.0;
        float up = max(-along - L * 0.5, 0.0) / (L / 14.0);
        // Approximate the recent curved path behind a turning hull. Keep the bow wave aligned.
        side -= bend * min(180.0, up*up*0.16);
        float ys = abs(side) / (L / 14.0);
        float arms = exp(-pow((ys - (1.0 + up * 0.3)) / (0.2 + up * 0.04), 2.0));
        float wash = exp(-pow(ys / (0.8 + up * 0.08), 2.0));
        vec2 washFlow = q + d * uTime * clamp(s.w * 0.048, 0.0, 0.45);
          float n1 = fbm(washFlow * 0.9), n2 = fbm(washFlow * 2.3 + 7.0);
        float w = (arms * smoothstep(0.4, 0.75, n1 + 0.1) * 0.55 + wash * smoothstep(0.29, 0.72, n2 * 0.6 + n1 * 0.5) * 1.08) * exp(-up / 26.0) * smoothstep(-0.5, 0.4, -along - L * 0.45);
        float e = length(vec2(along / (L * 0.52), side / (L * 0.1)));
        float hull = exp(-pow((e - 1.0) * 6.0, 2.0)) * smoothstep(0.32, 0.7, n2) * smoothstep(0.0, 0.5, along / L + 0.2);
        float bow = smoothstep(0.10, 0.46, along / L) * hull;
          return (w + hull * 0.58 + bow * 0.34) * smoothstep(0.0,5.8,s.w);
      }
      // Darker water under and close around a hull, so a ship sits in the sea instead of floating on it.
      float under(vec2 p, vec4 s, float L){
        if (L <= 0.0) return 0.0;
        vec2 d = vec2(cos(s.z), -sin(s.z)); vec2 rel = p - s.xy;
        float e = length(vec2(dot(rel, d) / (L * 0.56), dot(rel, vec2(-d.y, d.x)) / (L * 0.17)));
        return 1.0 - smoothstep(0.7, 1.3, e);
      }
      void main(){
        vec2 xz = vWorld.xz;
        // Fog is already opaque beyond this distance; do not shade invisible waves.
        #ifdef USE_FOG
          if (vFogDepth >= fogFar) { gl_FragColor = vec4(uHorizon, 1.0);
            #include <colorspace_fragment>
            return;
          }
        #endif
        float px = max(length(dFdx(xz)), length(dFdy(xz)));
        float detail = 1.0 - smoothstep(0.04, 0.22, px);
        float far = smoothstep(0.05, 0.6, px); // 0 near the camera, 1 where waves are no longer resolved
        // slow domain warp breaks up the remaining regularity of the summed waves
        vec2 warp = vec2(fbm2(xz * 0.046 + 3.1 + uTime * 0.018), fbm2(xz * 0.039 + 8.7 - uTime * 0.014)) * 7.0;
        vec3 s = waves(xz + warp, uTime, px);
        s.yz *= 0.66 + 0.22*sin(warp.x*1.9+warp.y);
        vec2 nq = (xz + warp) * 0.9 + vec2(uTime * 0.12, uTime * 0.08);
        float n0 = 0.0, nx = 0.0, nz = 0.0;
        if (detail > 0.001) { n0 = fbm(nq); nx = fbm(nq + vec2(0.06, 0.0)); nz = fbm(nq + vec2(0.0, 0.06)); }
        float chop = 0.25 * detail;
        // broad, slow undulation with no direction of its own: it carries the surface where the wave trains fade
        vec2 bq = xz * 0.16 + vec2(uTime * 0.03, -uTime * 0.02); float mid = 1.0 - smoothstep(0.25, 1.1, px);
        float b0 = 0.0, bx = 0.0, bz = 0.0;
        if (mid > 0.001) { b0 = fbm2(bq); bx = fbm2(bq + vec2(0.12, 0.0)); bz = fbm2(bq + vec2(0.0, 0.12)); }
        vec3 N = normalize(vec3(-s.y - (nx - n0) * chop - (bx - b0) * 0.56 * mid, 1.0, -s.z - (nz - n0) * chop - (bz - b0) * 0.56 * mid));
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float sr = max(dot(R, uSunDir), 0.0);
        // Sun glitter: tight sparkles on resolved waves, a broad soft path where the surface is only roughness.
        vec3 refl = skyColor(R) + uSun * (pow(sr, mix(420.0, 46.0, far)) * mix(1.9, 0.42, far) + pow(sr, 14.0) * 0.07);
        float crest = clamp(s.x * 3.0 + 0.45, 0.0, 1.0);
        vec3 body = mix(uDeep, uShallow, 0.2 + crest * 0.32);

        // shoal: sand under shallow water, surf where the swell breaks on its edge
        float surf = 0.0;
        if (uShoal.w > 0.0) {
          vec2 r = xz - uShoal.xy; r.x /= 1.5;
          float d = length(r) / uShoal.z + (fbm(xz * 0.35) - 0.5) * 0.4;
          float sh = (1.0 - smoothstep(0.3, 1.45, d)) * uShoal.w;
          body = mix(body, mix(uShallow, vec3(0.33, 0.8, 0.76), 0.65), sh * 0.9);
          body = mix(body, vec3(0.8, 0.72, 0.53), smoothstep(0.62, 0.96, sh) * 0.92);
          fres *= 1.0 - sh * 0.75;
          surf = exp(-pow((d - 0.7) / 0.1, 2.0)) * smoothstep(0.32, 0.66, fbm(xz * 1.3 + vec2(uTime * 0.25, 0.0)))
               + exp(-pow((d - 0.47) / 0.07, 2.0)) * smoothstep(0.42, 0.72, fbm(xz * 1.7 - vec2(0.0, uTime * 0.2))) * 0.75;
          surf *= uShoal.w;
        }
        float shade = max(under(xz, uOwn, uLen.x), under(xz, uOther, uLen.y));
        body *= 1.0 - shade * 0.42; fres *= 1.0 - shade * 0.45;

        vec3 c = mix(body, refl, fres * 0.85);
        float foam = smoothstep(0.84, 0.98, fbm((xz + warp) * 0.22 + uTime * 0.03) * 0.55 + crest * 0.45) * 0.12 * detail + surf;
        foam += wake(xz, uOwn, uLen.x, xz, uBend) + wake(xz, uOther, uLen.y, xz + 31.0, 0.0);
        // contact: churned water where the hulls meet and foam rings running outwards
        if (uImpact.w > 0.0) {
          float d = length(xz - uImpact.xy), p = uImpact.z;
          float n = smoothstep(0.25, 0.62, fbm(xz * 1.6 + uTime * 0.2));
          float rings = exp(-pow((d - (0.9 + p * 5.6)) / (0.28 + p * 0.5), 2.0)) * (1.0 - p * 0.7) + exp(-pow((d - (0.5 + p * 3.1)) / 0.3, 2.0)) * 0.7 * (1.0 - p * 0.45);
          foam += (rings * n + exp(-pow(d / 1.7, 2.0)) * n * 0.85) * uImpact.w;
        }
        c = mix(c, uFoam, clamp(foam, 0.0, 1.0) * 0.9);
        gl_FragColor = vec4(c, 1.0);
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizon, smoothstep(fogNear, fogFar, vFogDepth));
        #endif
        #include <colorspace_fragment>
      }`,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => applyPalette(mat, pal), [mat, pal]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((st) => {
    const u = mat.uniforms;
    u["uTime"]!.value = st.clock.elapsedTime;
    u["uBend"]!.value = own.bend ?? 0;
    (u["uOwn"]!.value as THREE.Vector4).set(own.x, own.z, own.yaw, own.speed);
    (u["uOther"]!.value as THREE.Vector4).set(other.x, other.z, other.yaw, other.speed);
    (u["uLen"]!.value as THREE.Vector2).set(own.len, other.on === false ? 0 : other.len);
    (u["uShoal"]!.value as THREE.Vector4).set(shoal?.x ?? 0, shoal?.z ?? 0, shoal?.radius ?? 1, shoal?.amount ?? 0);
    (u["uImpact"]!.value as THREE.Vector4).set(impact?.x ?? 0, impact?.z ?? 0, impact?.progress ?? 0, impact?.amount ?? 0);
  });
  return <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} renderOrder={-5}><planeGeometry args={[3000, 3000, 1, 1]} /></mesh>;
}

const COAST_Z = -235;

/** Ship-to-shore gantry cranes on the quay: legs, a boom reaching over the water and its stays. One geometry. */
function craneGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); parts.push(g); };
  for (let i = 0; i < 4; i++) {
    const x = i * 9;
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) box(0.45, 9, 0.45, x + dx, 4.5, dz); // legs
    box(3.8, 0.5, 0.5, x, 9, -1.6); box(3.8, 0.5, 0.5, x, 9, 1.6); box(0.5, 0.5, 3.7, x - 1.6, 9, 0); box(0.5, 0.5, 3.7, x + 1.6, 9, 0);
    const up = i === 1; // one boom is raised, as when no ship is alongside
    if (up) { const g = new THREE.BoxGeometry(0.5, 0.5, 9); g.rotateX(-1.1); g.translate(x, 13, 5.3); parts.push(g); } else box(0.5, 0.5, 13, x, 9.6, 5);
    box(0.5, 0.5, 5.5, x, 9.6, -4); // back reach
    box(0.5, 4, 0.5, x, 11.8, -0.6); // A-frame
    box(2.2, 1.1, 1.6, x, 10.4, -3.2); // machinery house
  }
  const g = mergeGeometries(parts)!; for (const p of parts) p.dispose(); return g;
}

/** Static coastline beyond the tracks: far ridge, near hills, harbour towns, quay cranes; and a chain of low
 * islands on the open side, so a viewer who turns the camera round still finds a horizon with land on it. */
const Coast = memo(function Coast({ pal }: { pal: SeaPalette }) {
  const near = useMemo(() => coastGeo(1.7, 40, false), []);
  const far = useMemo(() => coastGeo(4.1, 60, false), []);
  const isles = useMemo(() => coastGeo(2.9, 30, true), []);
  const cranes = useMemo(craneGeo, []);
  useEffect(() => () => { near.dispose(); far.dispose(); isles.dispose(); cranes.dispose(); }, [near, far, isles, cranes]);
  return (<>
    <mesh geometry={isles} position={[0, 0, 300]} rotation-y={Math.PI} scale={[1, 1.4, 1]}><meshStandardMaterial color={pal.landFar} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>
    <group position={[0, 0, COAST_Z]}>
      <mesh geometry={far} position={[60, 0, -120]} scale={[1, 2.3, 1]}><meshStandardMaterial color={pal.landFar} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>
      <mesh geometry={near} scale={[1, 1.35, 1]}><meshStandardMaterial color={pal.land} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>
      <group scale={[1, 1.7, 1.5]}><City pal={pal} /></group>
      <mesh geometry={cranes} position={[-78, 0.5, 15]}><meshStandardMaterial color={pal.lights ? "#3a2a22" : "#d4622f"} roughness={0.7} flatShading /></mesh>
    </group>
  </>);
});

/** A lighthouse on a low skerry between the track and the coast. The lamp turns on the render clock. */
const Lighthouse = memo(function Lighthouse({ pal, x, z }: { pal: SeaPalette; x: number; z: number }) {
  const beam = useRef<THREE.Group>(null);
  useFrame((s) => { if (beam.current) beam.current.rotation.y = s.clock.elapsedTime * 0.9; });
  const rock = pal.lights ? "#1b252c" : "#6f6a60";
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.2, 0]} scale={[9, 1.5, 5.5]}><dodecahedronGeometry args={[1, 1]} /><meshStandardMaterial color={rock} roughness={1} flatShading /></mesh>
      <mesh position={[5.5, 0.1, 1.5]} scale={[4, 0.9, 3]}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={rock} roughness={1} flatShading /></mesh>
      <mesh position={[-6.5, 0, -1]} scale={[2.6, 0.7, 2]}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={rock} roughness={1} flatShading /></mesh>
      <mesh position={[0, 5.2, 0]}><cylinderGeometry args={[0.75, 1.15, 8, 14]} /><meshStandardMaterial color={pal.lights ? "#c9d0d4" : "#f6f3ec"} roughness={0.7} /></mesh>
      {[3.2, 6.2].map((y) => <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[1.06 - (y - 1.2) * 0.05, 1.13 - (y - 1.2) * 0.05, 1.3, 14]} /><meshStandardMaterial color="#c0392b" roughness={0.7} /></mesh>)}
      <mesh position={[0, 9.35, 0]}><cylinderGeometry args={[1.05, 1.05, 0.2, 14]} /><meshStandardMaterial color="#26323a" roughness={0.6} /></mesh>
      <mesh position={[0, 9.95, 0]}><cylinderGeometry args={[0.6, 0.6, 1, 12]} /><meshBasicMaterial color="#fff1c4" toneMapped={false} /></mesh>
      <mesh position={[0, 10.8, 0]}><coneGeometry args={[0.85, 0.8, 12]} /><meshStandardMaterial color="#c0392b" roughness={0.6} /></mesh>
      <mesh position={[2.6, 1.6, 0.6]}><boxGeometry args={[2.4, 1.3, 1.8]} /><meshStandardMaterial color={pal.lights ? "#aab3b8" : "#efeae0"} roughness={0.8} /></mesh>
      <mesh position={[2.6, 2.55, 0.6]} rotation={[0, 0, 0]} scale={[1, 0.5, 1]}><coneGeometry args={[1.75, 1.2, 4]} /><meshStandardMaterial color="#8d3b30" roughness={0.8} flatShading /></mesh>
      {pal.lights && <group ref={beam} position={[0, 9.95, 0]}>
        <mesh position={[18, 0, 0]} rotation={[0, 0, Math.PI / 2]}><coneGeometry args={[3, 36, 16, 1, true]} /><meshBasicMaterial color="#fff1c4" transparent opacity={0.08} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>
      </group>}
    </group>
  );
});

/** Offshore wind turbines: towers and nacelles are one mesh; each rotor turns at its own pace. */
const WindFarm = memo(function WindFarm({ pal, x, z }: { pal: SeaPalette; x: number; z: number }) {
  const sites = useMemo(() => Array.from({ length: 10 }, (_, i) => ({ x: (i % 5) * 26 + (i >= 5 ? 13 : 0), z: i >= 5 ? -30 : 0, phase: i * 1.37, rate: 0.75 + ((i * 7) % 5) * 0.06 })), []);
  const { towers, bases, rotor } = useMemo(() => {
    const t: THREE.BufferGeometry[] = [], b: THREE.BufferGeometry[] = [];
    for (const s of sites) {
      const tower = new THREE.CylinderGeometry(0.22, 0.42, 11, 10); tower.translate(s.x, 6.5, s.z); t.push(tower);
      const nac = new THREE.BoxGeometry(0.75, 0.75, 1.7); nac.translate(s.x, 12.2, s.z + 0.25); t.push(nac);
      const base = new THREE.CylinderGeometry(0.6, 0.6, 1.3, 10); base.translate(s.x, 0.6, s.z); b.push(base);
    }
    const blades: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) { const g = new THREE.BoxGeometry(0.42, 6.4, 0.1); g.translate(0, 3.3, 0); g.rotateZ((k * 2 * Math.PI) / 3); blades.push(g); }
    const hub = new THREE.SphereGeometry(0.42, 10, 8); blades.push(hub);
    const out = { towers: mergeGeometries(t)!, bases: mergeGeometries(b)!, rotor: mergeGeometries(blades.map((g) => (g.index ? g.toNonIndexed() : g)))! };
    for (const g of [...t, ...b, ...blades]) g.dispose();
    return out;
  }, [sites]);
  useEffect(() => () => { towers.dispose(); bases.dispose(); rotor.dispose(); }, [towers, bases, rotor]);
  const rotors = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((s) => { const t = s.clock.elapsedTime; sites.forEach((site, i) => { const m = rotors.current[i]; if (m) m.rotation.z = site.phase + t * site.rate; }); });
  const white = pal.lights ? "#8f9da6" : "#f3f5f6";
  return (
    <group position={[x, 0, z]}>
      <mesh geometry={towers}><meshStandardMaterial color={white} roughness={0.6} /></mesh>
      <mesh geometry={bases}><meshStandardMaterial color="#e3b23c" roughness={0.7} /></mesh>
      {sites.map((site, i) => <mesh key={i} ref={(el) => { rotors.current[i] = el; }} geometry={rotor} position={[site.x, 12.2, site.z + 1.2]}><meshStandardMaterial color={white} roughness={0.6} /></mesh>)}
    </group>
  );
});

/** Lateral channel marks along the route (red to port, green to starboard), bobbing in the swell. */
const Buoys = memo(function Buoys({ pal, xs, zPort, zStar }: { pal: SeaPalette; xs: number[]; zPort: number; zStar: number }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const lamps = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const list = useMemo(() => xs.flatMap((x, i) => [{ x, z: zPort, red: true, k: i * 2 }, { x: x + 18, z: zStar, red: false, k: i * 2 + 1 }]), [xs, zPort, zStar]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    list.forEach((b, i) => {
      const g = refs.current[i]; if (g) { g.position.y = Math.sin(t * 1.3 + b.k) * 0.04; g.rotation.set(Math.sin(t * 1.1 + b.k) * 0.1, 0, Math.cos(t * 0.9 + b.k) * 0.1); }
      const m = lamps.current[i]; if (m) m.opacity = (t + b.k * 0.7) % 3 < 0.35 ? 1 : 0.15;
    });
  });
  const c = (red: boolean) => (red ? "#d0342c" : "#1f9d55");
  return <>{list.map((b, i) => (
    <group key={i} position={[b.x, 0, b.z]}><group ref={(el) => { refs.current[i] = el; }} scale={0.42}>
      <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.62, 0.7, 0.5, 14]} /><meshStandardMaterial color={c(b.red)} roughness={0.6} /></mesh>
      <mesh position={[0, 0.42, 0]}><cylinderGeometry args={[0.5, 0.62, 0.14, 14]} /><meshStandardMaterial color="#20282e" roughness={0.6} /></mesh>
      <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.07, 0.07, 1.5, 6]} /><meshStandardMaterial color="#cdd5da" roughness={0.5} /></mesh>
      <mesh position={[0, 1.55, 0]}>{b.red ? <cylinderGeometry args={[0.3, 0.3, 0.55, 10]} /> : <coneGeometry args={[0.34, 0.6, 10]} />}<meshStandardMaterial color={c(b.red)} roughness={0.6} /></mesh>
      <mesh position={[0, 2.05, 0]}><sphereGeometry args={[0.13, 8, 8]} /><meshBasicMaterial ref={(el) => { lamps.current[i] = el; }} color={b.red ? "#ff4d40" : "#48ff8a"} transparent opacity={pal.lights ? 1 : 0.5} toneMapped={false} /></mesh>
    </group></group>
  ))}</>;
});

type Liner = { kind: Kind; hull: string; z: number; x0: number; v: number; scale: number };
/** Background traffic in different liveries; positions follow the replay clock t (seconds), the gentle
 * heave and roll the render clock. A vessel with v = 0 lies at anchor. */
const Traffic = memo(function Traffic({ pal, fleet }: { pal: SeaPalette; fleet: Liner[] }) {
  const frame = useScenarioFrame();
  const ships = useRef<(THREE.Group | null)[]>([]);
  const wake = useMemo(wakeTexture, []);
  useEffect(() => () => wake.dispose(), [wake]);
  const parts = useMemo(() => fleet.map((f) => vesselParts(f.kind)), [fleet]);
  useEffect(() => () => { for (const p of parts) { p.hull.dispose(); p.white.dispose(); p.cargo.forEach((c) => c.g.dispose()); } }, [parts]);
  useFrame((s) => {
    const t = frame.current.state.t, now = s.clock.elapsedTime;
    fleet.forEach((f, i) => {
      const g = ships.current[i]; if (!g) return;
      g.position.x = f.x0 + f.v * t / 40; g.position.y = Math.sin(now * 0.7 + i * 2.1) * 0.03 * f.scale;
      g.rotation.x = Math.sin(now * 0.8 + i) * 0.02; g.rotation.z = Math.sin(now * 0.55 + i * 1.7) * 0.012;
    });
  });
  return <>{fleet.map((f, i) => {
    const p = parts[i]!; const west = f.v < 0;
    return (
      <group key={i} ref={(el) => { ships.current[i] = el; }} position={[f.x0, 0, f.z]} rotation={[0, west ? Math.PI : 0, 0]} scale={f.scale}>
        <mesh geometry={p.hull}><meshStandardMaterial color={f.hull} roughness={0.7} flatShading /></mesh>
        <mesh geometry={p.white}><meshStandardMaterial color={pal.lights ? "#9fb0bb" : "#f2f5f7"} roughness={0.6} flatShading /></mesh>
        {p.cargo.map((c, k) => <mesh key={k} geometry={c.g}><meshStandardMaterial color={c.c} roughness={0.8} flatShading /></mesh>)}
        {f.v !== 0 && <mesh position={[-p.L / 2 - 7, 0.03, 0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}><planeGeometry args={[p.B * 3.2, 14]} /><meshBasicMaterial map={wake} transparent opacity={pal.lights ? 0.18 : 0.38} depthWrite={false} toneMapped={false} /></mesh>}
      </group>
    );
  })}</>;
});

/** Everything around the two scenario ships. `xRange` is the replay's x range; tracks run along z = 0 and zOther
 * (nearer the default camera); the coast and the scenery lie beyond the own ship's track. */
export function ScenarioSea({ dark, day, own, other, xRange, zOther, shoal, impact }: { dark: boolean; day?: number; own: WakeShip; other: WakeShip; xRange: [number, number]; zOther: number; shoal?: SeaMark | undefined; impact?: SeaMark | undefined }) {
  // With `day` the sea follows the viewer's local time of day; without it, the site theme.
  const key = day === undefined ? -1 : Math.round(day * 50) / 50;
  const pal = useMemo(() => (key < 0 ? SEA[dark ? "dark" : "light"] : seaPalette(key)), [key, dark]);
  const [x0, x1] = xRange; const mid = (x0 + x1) / 2;
  const fleet = useMemo<Liner[]>(() => [
    { kind: "container", hull: "#1f5f8b", z: -52, x0: x0 - 34, v: 7, scale: 0.42 },
    { kind: "ferry", hull: "#f2f4f6", z: -92, x0: x1 + 30, v: -8, scale: 0.4 },
    { kind: "tanker", hull: "#7a2a22", z: -128, x0: mid - 10, v: 4, scale: 0.5 },
    { kind: "fishing", hull: "#2e7d4f", z: -30, x0: mid + 34, v: 1.5, scale: 0.3 },
    { kind: "fishing", hull: "#c7a03a", z: zOther + 15, x0: x0 + 44, v: 1.2, scale: 0.28 },
    // at anchor off the harbour
    { kind: "tanker", hull: "#24313b", z: COAST_Z + 62, x0: -30, v: 0, scale: 0.62 },
    { kind: "container", hull: "#3a2f2a", z: COAST_Z + 48, x0: -118, v: 0, scale: 0.6 },
  ], [x0, x1, mid, zOther]);
  const buoyXs = useMemo(() => { const out: number[] = []; for (let x = x0 - 20; x <= x1 + 40; x += 56) out.push(x); return out; }, [x0, x1]);
  return (
    <>
      <fog attach="fog" args={[pal.horizon, 112, 610]} />
      <hemisphereLight args={[pal.skyTop, pal.deep, dark ? 0.6 : 0.8]} />
      <Sky pal={pal} sunDir={SCENE_SUN} />
      <Ocean pal={pal} own={own} other={other} shoal={shoal} impact={impact} />
      <Coast pal={pal} />
      <Lighthouse pal={pal} x={x0 + 46} z={-64} />
      <WindFarm pal={pal} x={mid + 34} z={-138} />
      <Buoys pal={pal} xs={buoyXs} zPort={-9} zStar={zOther + 9} />
      <Traffic pal={pal} fleet={fleet} />
    </>
  );
}
