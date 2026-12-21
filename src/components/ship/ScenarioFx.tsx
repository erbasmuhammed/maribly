// Visual cues for the scenario replay: status rings on the water, a sensor's field of view, the remote link,
// the hologram look of a position that exists only on a screen, course arrows and contact spray.
// What a cue shows (its size, colour, whether it is broken) comes from the replay state the caller passes in;
// only the idle motion inside a cue (a pulse travelling outwards, a sweep) runs on the render clock.
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];
const UV_VERTEX = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A disc on the water: a thin outline, a faint fill and pulses travelling outwards. `broken` dashes the outline
 * (a track that is no longer being updated); `speed` 0 holds the pulses still. */
export function Rings({ radius, color, opacity = 1, fill = 0.07, count = 3, speed = 0.3, broken = false, y = 0.12 }: { radius: number; color: string; opacity?: number; fill?: number; count?: number; speed?: number; broken?: boolean; y?: number }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uOpacity: { value: opacity }, uFill: { value: fill }, uCount: { value: count }, uSpeed: { value: speed }, uBroken: { value: broken ? 1 : 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uOpacity, uFill, uCount, uSpeed, uBroken; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
        float aa = fwidth(r) * 1.5 + 0.008;
        float ph = fract(r * uCount - uTime * uSpeed);
        float pulse = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.1, 0.6, ph)) * (1.0 - r) * smoothstep(0.0, 0.15, r);
        float edge = 1.0 - smoothstep(0.0, aa, abs(r - (1.0 - aa)));
        float dash = mix(1.0, step(0.5, fract(atan(p.y, p.x) * 3.8197)), uBroken);
        float a = uFill * (1.0 - r * 0.55) + pulse * 0.5 + edge * dash;
        gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0) * uOpacity);
        #include <colorspace_fragment>
      }`,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const u = mat.uniforms; (u["uColor"]!.value as THREE.Color).set(color); u["uOpacity"]!.value = opacity; u["uFill"]!.value = fill; u["uCount"]!.value = count; u["uSpeed"]!.value = speed; u["uBroken"]!.value = broken ? 1 : 0; }, [mat, color, opacity, fill, count, speed, broken]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => { mat.uniforms["uTime"]!.value = s.clock.elapsedTime; });
  return <mesh material={mat} rotation={FLAT} position={[0, y, 0]} scale={[radius, radius, 1]} renderOrder={3}><planeGeometry args={[2, 2]} /></mesh>;
}

/** A sensor's field of view on the water: 120° ahead of the ship out to `range`, with range arcs and a slow
 * sweep. `unreliable` lets parts of the picture drop out. */
export function SensorCone({ range, color, unreliable = false }: { range: number; color: string; unreliable?: boolean }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uNoise: { value: unreliable ? 1 : 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uNoise; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); float ang = atan(p.y, p.x);
        float aa = fwidth(r) * 1.5 + 0.004;
        float body = 0.1 + 0.2 * (1.0 - r);
        float arcs = (1.0 - smoothstep(0.0, aa, abs(fract(r * 4.0 + 0.5) - 0.5) / 4.0)) * 0.22;
        float rim = (1.0 - smoothstep(0.0, aa * 1.5, abs(r - (1.0 - aa * 1.5)))) * 0.6;
        float sweepAt = sin(uTime * 0.8) * 0.98; // radians either side of ahead
        float sweep = exp(-pow((ang - sweepAt) / 0.06, 2.0)) * 0.32 * (1.0 - r * 0.6);
        float side = (1.0 - smoothstep(0.0, 0.02 + aa, 1.0472 - abs(ang))) * 0.45; // the two edges of the sector
        float a = body + arcs + rim + sweep + side;
        // an unreliable picture: sectors of it blink out
        float drop = step(0.45, hash(vec2(floor(ang * 9.0), floor(uTime * 5.0) + floor(r * 5.0))));
        a *= mix(1.0, 0.25 + 0.75 * drop, uNoise);
        gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { (mat.uniforms["uColor"]!.value as THREE.Color).set(color); mat.uniforms["uNoise"]!.value = unreliable ? 1 : 0; }, [mat, color, unreliable]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => { mat.uniforms["uTime"]!.value = s.clock.elapsedTime; });
  return <mesh material={mat} rotation={FLAT} position={[0, 0.1, 0]} scale={[range, range, 1]} renderOrder={3}><circleGeometry args={[1, 48, -Math.PI / 3, (Math.PI * 2) / 3]} /></mesh>;
}

/** Material for something that exists only on a screen (a spoofed position, a false target): see-through,
 * bright on its silhouette, with slow scan lines. */
export function useHologram(color: string, opacity = 1) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vY = (modelMatrix * vec4(position, 1.0)).y; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uOpacity; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float scan = 0.78 + 0.22 * sin(vY * 30.0 - uTime * 2.2);
        gl_FragColor = vec4(uColor * (0.9 + 0.5 * f), (0.2 + 0.65 * f) * scan * uOpacity);
        #include <colorspace_fragment>
      }`,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { (mat.uniforms["uColor"]!.value as THREE.Color).set(color); mat.uniforms["uOpacity"]!.value = opacity; }, [mat, color, opacity]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => { mat.uniforms["uTime"]!.value = s.clock.elapsedTime; });
  return mat;
}

/** The remote link from the ship's mast up and away towards the shore station or satellite. Up: dashes and data
 * packets travel along it. Down: it ends at a break after a third of the way and nothing moves. */
export function LinkBeam({ from, color, down }: { from: [number, number, number]; color: string; down: boolean }) {
  const to = useMemo<[number, number, number]>(() => [from[0] - 13, from[1] + 12, from[2] - 22], [from]);
  const at = (k: number): [number, number, number] => [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k];
  const line = useRef<{ material: { dashOffset: number } }>(null);
  const packets = useRef<(THREE.Mesh | null)[]>([]);
  const cut = useRef<THREE.Mesh>(null);
  useFrame((s, delta) => {
    const t = s.clock.elapsedTime;
    if (line.current && !down) line.current.material.dashOffset -= delta * 2.2;
    packets.current.forEach((m, i) => { if (!m) return; const k = (t * 0.22 + i / 3) % 1; m.position.set(...at(k)); m.scale.setScalar(0.24 * Math.sin(Math.PI * k) + 0.03); });
    if (cut.current) cut.current.scale.setScalar(0.42 + Math.sin(t * 5) * 0.08);
  });
  return <>
    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
    <Line ref={line as any} points={down ? [from, at(0.3)] : [from, to]} color={color} lineWidth={down ? 2.4 : 2.6} dashed dashSize={down ? 0.45 : 0.9} gapSize={down ? 0.5 : 0.45} transparent opacity={0.95} />
    {down && <Line points={[at(0.46), to]} color={color} lineWidth={1.2} dashed dashSize={0.25} gapSize={1.3} transparent opacity={0.4} />}
    {down
      ? <mesh ref={cut} position={at(0.38)}><octahedronGeometry args={[1, 0]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
      : [0, 1, 2].map((i) => <mesh key={i} ref={(el) => { packets.current[i] = el; }}><sphereGeometry args={[1, 10, 8]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>)}
    {/* the antenna the link leaves from */}
    <mesh position={from}><sphereGeometry args={[0.2, 12, 10]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
  </>;
}

/** A flat arrow lying on the water, pointing along +x from its origin. */
export function CourseArrow({ length, color, opacity = 0.9, width = 0.2 }: { length: number; color: string; opacity?: number; width?: number }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape(); const head = 1.0, hw = width * 2.6, L = Math.max(head + 0.2, length);
    s.moveTo(0, -width / 2); s.lineTo(L - head, -width / 2); s.lineTo(L - head, -hw); s.lineTo(L, 0); s.lineTo(L - head, hw); s.lineTo(L - head, width / 2); s.lineTo(0, width / 2); s.closePath();
    return new THREE.ShapeGeometry(s);
  }, [length, width]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} rotation={FLAT} position={[0, 0.14, 0]} renderOrder={4}><meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}

/** Water thrown up at a contact. Each drop flies a fixed arc as `progress` runs 0 → 1, so scrubbing replays it. */
export function Spray({ progress, color, count = 34 }: { progress: number; color: string; count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const drops = useMemo(() => Array.from({ length: count }, (_, i) => { const r = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); }; return { a: r(12.9898) * Math.PI * 2, reach: 0.8 + r(78.233) * 3.4, height: 1.2 + r(37.719) * 3.2, size: 0.07 + r(93.989) * 0.11, delay: r(51.13) * 0.25 }; }), [count]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current; if (!m) return;
    drops.forEach((d, i) => {
      const k = Math.min(1, Math.max(0, (progress - d.delay) / (1 - d.delay)));
      o.position.set(Math.cos(d.a) * d.reach * k, 4 * d.height * k * (1 - k), Math.sin(d.a) * d.reach * k);
      const s = k <= 0 || k >= 1 ? 0 : d.size * (1.4 - k * 0.6); o.scale.set(s, s * 1.5, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [drops, o, progress]);
  return <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}><sphereGeometry args={[1, 7, 5]} /><meshBasicMaterial color={color} transparent opacity={0.9} toneMapped={false} /></instancedMesh>;
}
