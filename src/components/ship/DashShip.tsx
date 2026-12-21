// Dashboard hero scene (lazy-loaded): procedural autonomous cargo vessel on an animated sea, translucent
// Layer 2/3 glass decks above; components glow purple by 7-day CTI activity. Everything is built in code
// (no model or texture files). Pixel ratio capped; rendering pauses off-screen and for reduced motion.
import { useDaylight } from "@/lib/daylight";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { zoomSafeEvents, zoomSafeResize } from "./zoomSafe";
import { useUiZoom, zoomDpr } from "@/lib/uiScale";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { PreviewSea } from "./PreviewSea";
import { PreviewFittings, containerCladding } from "./PreviewFittings";
import { buildHull } from "./hull";
import { EstonianFlag } from "./Flag";
import { DECK_SIZE, DECK_X, nodePositions, type ShipNode } from "./layout";

export type DashNode = ShipNode & { items7d: number; openGaps: number };
/** Where the ship sits in the canvas: share of the width and height it may fill, and a horizontal shift (share of the
 * width, positive = to the right) so text can sit beside it. */
export type ShipFrame = { w: number; h: number; shift: number; lift?: number };
type Props = { nodes: DashNode[]; dark: boolean; reducedMotion: boolean; onOpen: (id: string) => void;
  /** "night" keeps the dark sea whatever the time of day (for heroes with light text). */
  palette?: "daylight" | "night";
  /** Active parts light up one after another, each with one sonar ping, when the scene first appears. */
  intro?: boolean;
  layers?: boolean;
  frame?: ShipFrame;
  /** false: a decorative scene with no hover, selection or dragging. */
  interactive?: boolean };

// Preview-only exploded spacing; leave the full Ship layout unchanged.
const PREVIEW_DECK_Y = { "2": 6.3, "3": 7.1 } as const;
const SWING = THREE.MathUtils.degToRad(17);
const ELEVATION = THREE.MathUtils.degToRad(22);
const deckAt = (x: number) => { const t = (x + 7) / 14; return 0.92 + 0.5 * Math.pow(Math.max(0, t - 0.45) / 0.55, 2); };

const PALETTE = {
  dark: { skyTop: "#061520", skyBottom: "#0f2f45", fog: "#0d2a3d", water: "#0f3651", hull: "#1d455e", bottom: "#ab4936", stripe: "#9bc6d4", deck: "#3d6370", house: "#e6eff1", window: "#143e5a", accent: "#1194b8", containers: ["#336a82", "#48a99d", "#d9a051", "#7498ac", "#c26345", "#3e82aa", "#c5d3d5"] },
  light: { skyTop: "#c9dfeb", skyBottom: "#eef4f7", fog: "#e1ecf1", water: "#2c6c93", hull: "#173a52", bottom: "#8c4a3a", stripe: "#ffffff", deck: "#6f8797", house: "#f5f8fa", window: "#173a52", accent: "#1d6a97", containers: ["#2f6f95", "#4a9a92", "#d0a253", "#7a93a6", "#a86a52"] },
};
type Pal = (typeof PALETTE)["dark"];

/** Gentle wave height (shared by water vertices and the ship bob so they agree). */
const wave = (x: number, z: number, t: number) =>
  0.09 * Math.sin(x * 0.35 + t * 0.9) + 0.06 * Math.sin(z * 0.5 - t * 0.7) + 0.035 * Math.sin((x + z) * 0.9 + t * 1.6);

function Box({ p, s, c, e = 0 }: { p: [number, number, number]; s: [number, number, number]; c: string; e?: number }) {
  return <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.55} metalness={0.15} emissive={e ? c : "#000000"} emissiveIntensity={e} /></mesh>;
}
function Cyl({ p, r, h, c, rt }: { p: [number, number, number]; r: number; h: number; c: string; rt?: number }) {
  return <mesh position={p} castShadow><cylinderGeometry args={[rt ?? r, r, h, 20]} /><meshStandardMaterial color={c} roughness={0.45} metalness={0.3} /></mesh>;
}
function Dome({ p, r, c }: { p: [number, number, number]; r: number; c: string }) {
  return <mesh position={p} castShadow><sphereGeometry args={[r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={c} roughness={0.3} /></mesh>;
}

function Containers({ pal }: { pal: Pal }) {
  const cladding = useMemo(containerCladding, []);
  useEffect(() => () => cladding.dispose(), [cladding]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const slots = useMemo(() => {
    const out: [number, number, number, number][] = [];
    const heights = [3, 3, 3, 3, 4, 3, 2, 3, 2, 3, 3, 3, 2, 3, 2, 2, 2, 2];
    let k = 0;
    for (let bay = 0; bay < 6; bay++) for (let row = -1; row <= 1; row++) {
      const x = -1.2 + bay * 0.95, h = heights[(k++) % heights.length]! - (bay === 5 && row !== 0 ? 1 : 0);
      for (let tier = 0; tier < h; tier++) out.push([x, deckAt(x) + 0.24 + tier * 0.44, row * 0.62, (bay * 2 + row + tier * 3 + 7) % pal.containers.length]);
    }
    return out;
  }, [pal]);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    slots.forEach(([x, y, z, ci], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(pal.containers[ci]!)); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [slots, pal]);
  return <instancedMesh key={slots.length} ref={ref} args={[undefined, undefined, slots.length]} castShadow receiveShadow><boxGeometry args={[0.88, 0.42, 0.58]} /><meshStandardMaterial map={cladding} roughness={0.64} metalness={0.12} /></instancedMesh>;
}

function Radar() {
  const r = useRef<THREE.Mesh>(null);
  useFrame((_, d) => { if (r.current) r.current.rotation.y += Math.min(d, 0.05) * 1.4; });
  return <mesh ref={r} position={[-3, 4.15, 0]} castShadow><boxGeometry args={[0.12, 0.08, 1.3]} /><meshStandardMaterial color="#c4d6e0" roughness={0.4} /></mesh>;
}

function Vessel({ pal, dark }: { pal: Pal; dark: boolean }) {
  const hull = useMemo(buildHull, []);
  const hullMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: pal.hull, roughness: 0.45, metalness: 0.25 });
    const bottom = new THREE.Color(pal.bottom), stripe = new THREE.Color(pal.stripe);
    m.onBeforeCompile = (s) => {
      s.uniforms["uBottom"] = { value: bottom }; s.uniforms["uStripe"] = { value: stripe };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY = position.y;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY;\nuniform vec3 uBottom;\nuniform vec3 uStripe;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.60 + 0.45*smoothstep(0.0,1.1,vY); if (vY < 0.16) diffuseColor.rgb = uBottom; else if (vY < 0.20) diffuseColor.rgb = uStripe; else if (vY > 0.83 && vY < 0.875) diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, 0.7);");
    };
    m.customProgramCacheKey = () => (dark ? "hull-d" : "hull-l");
    return m;
  }, [pal, dark]);
  const H = pal.house, b = 0.95; // superstructure base ≈ main deck aft
  return (
    <group>
      <mesh geometry={hull.hull} material={hullMat} castShadow receiveShadow />
      <mesh geometry={hull.deck}><meshStandardMaterial color={pal.deck} side={THREE.DoubleSide} roughness={0.8} /></mesh>
      <lineSegments geometry={hull.rail}><lineBasicMaterial color={dark ? "#8ab5c2" : "#b3c9cb"} transparent opacity={0.8}/></lineSegments>
      <PreviewFittings dark={dark} />
      {/* bridge superstructure (aft), three tiers + wings + window band */}
      <Box p={[-4.1, b + 0.55, 0]} s={[2.3, 1.1, 2.2]} c={H} />
      <Box p={[-3.9, b + 1.45, 0]} s={[1.9, 0.7, 2.0]} c={H} />
      <Box p={[-3.8, b + 2.1, 0]} s={[1.7, 0.6, 2.0]} c={H} />
      <Box p={[-3.2, b + 2.32, 0]} s={[0.5, 0.12, 3.0]} c={H} />
      <Box p={[-3.0, b + 2.12, 0]} s={[0.12, 0.24, 1.9]} c={pal.window} e={dark ? 0.6 : 0} />
      <Box p={[-3.8, b + 2.12, 1.01]} s={[1.5, 0.24, 0.02]} c={pal.window} e={dark ? 0.6 : 0} />
      <Box p={[-3.8, b + 2.12, -1.01]} s={[1.5, 0.24, 0.02]} c={pal.window} e={dark ? 0.6 : 0} />
      <Box p={[-3.8, b + 2.45, 0]} s={[1.8, 0.06, 2.1]} c={H} />
      {/* funnel */}
      <Cyl p={[-5.3, b + 1.9, 0]} r={0.36} rt={0.3} h={1.3} c={H} />
      <Cyl p={[-5.3, b + 2.3, 0]} r={0.315} h={0.2} c={pal.accent} />
      <Cyl p={[-5.3, b + 2.6, 0]} r={0.29} h={0.06} c="#1c2a35" />
      {/* mast, yard arms, radar, GNSS / SATCOM / AIS domes */}
      <Cyl p={[-3, 4.55, 0]} r={0.06} rt={0.04} h={2.4} c="#c4d6e0" />
      <Box p={[-3, 5.25, 0]} s={[0.06, 0.06, 1.6]} c="#c4d6e0" />
      <Box p={[-3, 4.5, 0]} s={[0.06, 0.06, 2.0]} c="#c4d6e0" />
      <Radar />
      <Dome p={[-3, 5.75, 0]} r={0.14} c="#f2f7fa" />
      <Dome p={[-3, 5.28, 0.75]} r={0.12} c="#f2f7fa" />
      <Dome p={[-3, 5.28, -0.75]} r={0.12} c="#f2f7fa" />
      <Dome p={[-3.6, b + 2.5, 0.7]} r={0.2} c="#f2f7fa" />
      <Containers pal={pal} />
      {/* bow mooring / forecastle detail */}
      <Box p={[5.6, deckAt(5.6) + 0.12, 0]} s={[0.5, 0.2, 0.8]} c={H} />
    </group>
  );
}

/** Preview-only node positions: keep mast/bridge mounts, lift hidden engine-room/keel nodes to visible stern/side spots. */
function previewPos(id: string, base: THREE.Vector3) {
  const p = base.clone(); const layer = id.split(".")[0];
  if (layer !== "1") return p;
  if (id.startsWith("1.2.")) { // propulsion & steering at the stern
    const i = Number(id.split(".")[2] ?? 0);
    return new THREE.Vector3(-6.3 + (i % 3) * 0.45, i > 3 ? 0.5 : 1.35, i % 2 ? 0.7 : -0.7);
  }
  if (p.y > 3.6) p.y = 3.6 + (p.y - 3.6) * 0.7; // mast nodes follow the shorter preview mast
  if (p.y < 0.4) return new THREE.Vector3(p.x, 0.5, 1.35); // keel/underwater sensors shown at the waterline side
  return p;
}

const INTRO_START = 0.9, INTRO_STEP = 0.32, LIGHT_S = 0.45, PING_S = 1.7;

function Nodes({ nodes, dark, intro, setHover, onOpen }: { nodes: DashNode[]; dark: boolean; intro: boolean; setHover: ((h: { n: DashNode; x: number; y: number } | null) => void) | null; onOpen: ((id: string) => void) | null }) {
  const pos = useMemo(() => nodePositions(nodes, false), [nodes]);
  const max = Math.max(1, ...nodes.map((n) => n.items7d));
  const dim = useMemo(() => new THREE.Color(dark ? "#4c6577" : "#9fb3c0"), [dark]), hot = useMemo(() => new THREE.Color(dark ? "#8fd3f5" : "#1d6a97"), [dark]);
  // Most active part first, so the sequence reads as a ranking.
  const order = useMemo(() => new Map(nodes.filter((n) => n.items7d > 0).sort((a, b) => b.items7d - a.items7d).map((n, i) => [n.id, i])), [nodes]);
  return (
    <>
      {nodes.map((n) => {
        const p = pos.get(n.id); if (!p) return null;
        const t = n.items7d / max;
        const radius = n.items7d ? 0.17 + 0.11 * t : 0.13;
        const position = previewPos(n.id, p.pos);
        const layer = n.id.split(".")[0];
        if (layer === "2" || layer === "3") { position.y = PREVIEW_DECK_Y[layer] + 0.01 + radius; position.z *= 0.7; }
        const col = n.items7d ? dim.clone().lerp(hot, 0.35 + 0.65 * t) : dim;
        const glow = n.items7d ? 0.5 + 1.2 * t : 0;
        const rank = order.get(n.id);
        return <NodeMesh key={n.id} n={n} position={position} radius={radius} color={col} dim={dim} hot={hot} glow={glow}
          delay={intro && rank !== undefined ? INTRO_START + rank * INTRO_STEP : null} setHover={setHover} onOpen={onOpen} />;
      })}
    </>
  );
}

function NodeMesh({ n, position, radius, color, dim, hot, glow, delay, setHover, onOpen }: { n: DashNode; position: THREE.Vector3; radius: number; color: THREE.Color; dim: THREE.Color; hot: THREE.Color; glow: number; delay: number | null;
  setHover: ((h: { n: DashNode; x: number; y: number } | null) => void) | null; onOpen: ((id: string) => void) | null }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const ping = useRef<THREE.Mesh>(null);
  const pingMat = useRef<THREE.MeshBasicMaterial>(null);
  const t0 = useRef<number | null>(null);
  const done = useRef(delay === null);
  useFrame(({ clock }) => {
    if (done.current || delay === null || !mat.current) return;
    if (t0.current === null) t0.current = clock.elapsedTime;
    const e = clock.elapsedTime - t0.current - delay;
    const k = THREE.MathUtils.clamp(e / LIGHT_S, 0, 1);
    mat.current.color.copy(dim).lerp(color, k);
    mat.current.emissiveIntensity = glow * k;
    if (ping.current && pingMat.current) {
      const on = e > 0 && e < PING_S;
      ping.current.visible = on;
      if (on) { const q = e / PING_S; ping.current.scale.setScalar(1 + q * 4.5); pingMat.current.opacity = 0.55 * Math.pow(1 - q, 1.6); }
    }
    if (e >= PING_S) done.current = true;
  });
  const move = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover?.({ n, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY }); document.body.style.cursor = "pointer"; };
  const start = delay !== null;
  return (
    <group position={position}>
      <mesh {...(setHover && onOpen ? { onPointerMove: move, onPointerOut: () => { setHover(null); document.body.style.cursor = ""; },
        onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); document.body.style.cursor = ""; onOpen(n.id); } } : {})}>
        <icosahedronGeometry args={[radius, 2]} />
        <meshStandardMaterial ref={mat} color={start ? dim : color} emissive={n.items7d ? hot : "#000000"} emissiveIntensity={start ? 0 : glow} roughness={0.35} />
      </mesh>
      {start && <mesh ref={ping} visible={false}>
        <sphereGeometry args={[radius, 24, 16]} />
        <meshBasicMaterial ref={pingMat} color={hot} transparent opacity={0} depthWrite={false} />
      </mesh>}
    </group>
  );
}

function Deck({ y, dark }: { y: number; dark: boolean }) {
  return (
    <mesh position={[DECK_X, y, 0]}>
      <boxGeometry args={[DECK_SIZE[0], 0.03, DECK_SIZE[1] * 0.7]} />
      <meshPhysicalMaterial color={dark ? "#5fb0dd" : "#3d86b5"} transparent opacity={dark ? 0.14 : 0.12} roughness={0.1} depthWrite={false} />
    </mesh>
  );
}

function FitCamera({ ship, frame, layers }: { layers: boolean; ship: React.RefObject<THREE.Group | null>; frame: ShipFrame }) {
  const { camera, size, controls } = useThree();
  useEffect(() => {
    const group = ship.current;
    if (!group || !(camera instanceof THREE.OrthographicCamera)) return;
    group.updateWorldMatrix(true, true);
    const points: THREE.Vector3[] = [];
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
      // Eight corners per mesh suffice for the fit. Do not copy every sphere vertex on resize.
      const geo = object.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bounds = geo.boundingBox;
      if (!bounds) return;
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) points.push(new THREE.Vector3(x,y,z).applyMatrix4(object.matrixWorld));
      }
    });
    if (!points.length) return;
    // Fit the entire small rotation envelope, not only the first frame.
    const envelope = points.flatMap((point) => [-SWING, -SWING / 2, 0, SWING / 2, SWING].map((angle) => point.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)));
    const bounds = new THREE.Box3().setFromPoints(envelope);
    const center = bounds.getCenter(new THREE.Vector3());
    const direction = new THREE.Vector3(0.6, Math.tan(ELEVATION) * Math.hypot(0.6, 1), 1).normalize();
    camera.position.copy(center).add(direction);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const point of envelope) {
      const corner = point.clone().sub(center);
      const x = corner.dot(right), y = corner.dot(up);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    center.addScaledVector(right, (minX + maxX) / 2).addScaledVector(up, (minY + maxY) / 2);
    camera.zoom = Math.min(size.width * frame.w / (maxX - minX), size.height * frame.h / (maxY - minY));
    // Moving the camera left moves the ship right on screen.
    center.addScaledVector(right, -(size.width * frame.shift) / camera.zoom);
    if (frame.lift) center.addScaledVector(up, -(size.height * frame.lift) / camera.zoom);
    camera.position.copy(center).addScaledVector(direction, 40);
    camera.lookAt(center);
    if (controls && "target" in controls) {
      const orbit = controls as unknown as { target: THREE.Vector3; update: () => void };
      orbit.target.copy(center); orbit.update();
    }
    camera.updateProjectionMatrix();
  }, [camera, controls, size.width, size.height, ship, frame.w, frame.h, frame.shift, frame.lift, layers]);
  return null;
}

function Spin({ on, children }: { on: boolean; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, d) => { if (on && g.current) { time.current += Math.min(d, 0.05) * 0.092; g.current.rotation.y = Math.sin(time.current) * SWING; } });
  return <group ref={g}>{children}</group>;
}

/** Slow bob + roll + pitch following the wave function at the hull centre. */
function Bob({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, d) => {
    time.current += Math.min(d, 0.05); const t = time.current; if (!g.current) return;
    g.current.position.y = wave(0, 0, t) * 0.6;
    g.current.rotation.x = Math.sin(t * 0.55) * 0.022; // roll
    g.current.rotation.z = Math.sin(t * 0.42 + 1) * 0.008; // pitch
  });
  return <group ref={g}>{children}</group>;
}

const DEFAULT_FRAME: ShipFrame = { w: 0.8, h: 0.95, shift: 0 };

export default function DashShip({ nodes, dark: _theme, reducedMotion, onOpen, palette = "daylight", intro = false, frame = DEFAULT_FRAME, interactive = true, layers = true }: Props) {
  const uiZoom = useUiZoom();
  const visibleNodes = useMemo(() => layers ? nodes : nodes.filter(n => n.items7d > 0 && n.id.startsWith("1.")), [nodes, layers]);
  // The preview ship follows the viewer's local time of day, like the full Ship scene, unless a night sea is asked for.
  const daylight = useDaylight();
  const dark = palette === "night" || daylight < 0.5;
  const [hover, setHover] = useState<{ n: DashNode; x: number; y: number } | null>(null);
  useEffect(() => { setHover(null); }, [layers]);
  const [over, setOver] = useState(false);
  const [visible, setVisible] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);
  const ship = useRef<THREE.Group>(null);
  const pal = dark ? PALETTE.dark : PALETTE.light;
  useEffect(() => {
    const el = wrap.current; if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.01 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div ref={wrap} className="absolute inset-0" style={{ background: `linear-gradient(to bottom, ${pal.skyTop}, ${pal.skyBottom} 55%, ${pal.fog})` }} onPointerEnter={interactive ? () => setOver(true) : undefined} onPointerLeave={interactive ? () => { setOver(false); setHover(null); } : undefined}>
      <Canvas resize={zoomSafeResize} events={zoomSafeEvents} orthographic dpr={zoomDpr([1, 1.5], uiZoom)} frameloop={visible && !reducedMotion ? "always" : "demand"} camera={{ position: [14, 7.5, 12], zoom: 25, near: 0.1, far: 400 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
        <fog attach="fog" args={[pal.fog, 36, 72]} />
        <ambientLight intensity={dark ? 0.9 : 0.8} />
        <hemisphereLight args={[dark ? "#bcdcef" : "#ffffff", dark ? "#0e2b3f" : "#9fb8d0", dark ? 0.9 : 0.8]} />
        <directionalLight position={[10, 16, 8]} intensity={dark ? 1.8 : 1.9} color={dark ? "#e3f1f8" : "#fff6e8"} />
        <directionalLight position={[-12, 3, -8]} intensity={dark ? 1.6 : 0.8} color={dark ? "#5fb0dd" : "#bcdcef"} />
        <directionalLight position={[-8, 4, 10]} intensity={dark ? 0.7 : 0.5} />
        <Spin on={!over && !reducedMotion}>
          <PreviewSea dark={dark} />
          <group ref={ship} scale={[1, 0.82, 1]}>
            <Bob>
              <Vessel pal={pal} dark={dark} />
              <EstonianFlag position={[-6.8, 0.93, 0]} scale={[1.1, 1.1 / 0.8, 1.1]} />
              {layers && <><Deck y={PREVIEW_DECK_Y["3"]} dark={dark} /><Deck y={PREVIEW_DECK_Y["2"]} dark={dark} /></>}
              <Nodes nodes={visibleNodes} dark={dark} intro={intro && !reducedMotion} setHover={interactive ? setHover : null} onOpen={interactive ? onOpen : null} />
            </Bob>
          </group>
        </Spin>
        <FitCamera ship={ship} frame={frame} layers={layers} />
        <OrbitControls makeDefault enabled={interactive} enablePan={false} enableZoom={false} minPolarAngle={Math.PI / 2 - THREE.MathUtils.degToRad(25)} maxPolarAngle={Math.PI / 2 - THREE.MathUtils.degToRad(20)} minAzimuthAngle={Math.atan2(0.6, 1) - SWING} maxAzimuthAngle={Math.atan2(0.6, 1) + SWING} />
      </Canvas>
      {hover && (
        <div role="tooltip" className="pointer-events-none absolute z-10 w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md" style={{ left: Math.min(hover.x + 14, 9999), top: hover.y + 14 }}>
          <div className="font-medium"><span className="font-mono text-muted-foreground">{hover.n.id}</span> {hover.n.name}</div>
          <div className="mt-1 flex gap-3 tabular-nums text-muted-foreground"><span>{hover.n.items7d} items · 7d</span><span>{hover.n.openGaps} open gaps</span></div>
        </div>
      )}
    </div>
  );
}
