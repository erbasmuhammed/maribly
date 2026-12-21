// Procedural 3D "digital twin" of the autonomous ship. Browser-only: always load via React.lazy.
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { zoomSafeEvents, zoomSafeResize } from "./zoomSafe";
import { useUiZoom, zoomDpr } from "@/lib/uiScale";
import { Html, Line, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { buildHull, buildTop, buildLivery } from "./hull";
import { DECK_X, DECK_Y, ENGINE_ROOM, FLOW_COLORS, flowType, nodePositions, type Placement, type ShipEdge, type ShipNode } from "./layout";
import { Fittings, markHull, paintHull } from "./Harbour";
import { Seascape } from "./Seascape";
import { EstonianFlag } from "./Flag";
import { flowHops, type FlowHop } from "@/lib/pathFlow";
import { useT } from "@/lib/i18n";
import { useDaylight } from "@/lib/daylight";
import { PinProjection, ReaderPins, readerNodes, type PinHost } from "./ReaderPins";
import { readerView } from "./readerLayout";

export type ShipSceneProps = {
  reader?: "related" | "all";
  readerWindow?: {start:number;count:number} | undefined;
  rotate?:boolean;
  stopRotation?:()=>void;
  section?:string;
  vesselKind?:string;
  lighting?:"auto"|"day"|"night";
  nodes: ShipNode[];
  edges: ShipEdge[];
  colorOf: (id: string) => string;
  pulse?: Set<string>;
  /** Components with new feed intel in the last 7 days — subtle purple glow. */
  glow?: Set<string> | undefined;
  labels?: boolean;
  /** "plates" (default): flat ship-shaped decks; "ghost": Layers 2 and 3 as holographic copies of the hull. */
  deckStyle?: "ghost" | "plates";
  layers?: Set<string> | undefined;
  docked?: boolean;
  /** Intel-on-ship overlay built from one item's extraction (see lib/intelPath). */
  intel?: ShipIntel | null;
  selected?: string | null;
  onSelect?: (id: string) => void;
  interactive?: boolean;
  dark: boolean;
  resetKey?: number;
  /** Lightweight mode for the dashboard: ship only, no post-processing, low pixel ratio. */
  hero?: boolean;
  /** Phone layout: only the tapped part gets a label, short deck titles, smaller intel card. */
  compact?: boolean;
};

export type ShipIntel = {
  litDirect: Set<string>; inferred: Map<string, { relation: string; depth: number; via: string }>; showInferred: boolean;
  inferredEdges: Map<string, string>; links: { from: string; to: string; evidence: string; phrase: string }[];
  cards: Map<string, { techniques: string[]; cves: string[]; badge: string | null }>; focus: string | null;
  /** Components the article names without security evidence: shown, but in a quieter colour. */
  mentioned?: Set<string>;
  /** Attack path replay: parts per phase (in order), the dependency reach, and the step shown now
   * (stages.length = the reach step). Drawn as arrows growing along the path; the camera follows them. */
  flow?: { step: number; stages: string[][]; reach: { id: string; via: string }[]; hops?: FlowHop[] };
};
/** Shared between the flow arrows (writer) and the camera rig (reader). */
type Follow = { active: boolean; target: THREE.Vector3; span: number; step: number };
const CORAL = "#f08a4b", AMBER = "#ffb347", MENTION = "#7cc4e8";
const GLOW = new THREE.Color("#bfe3f5");
const VIEW_DIR = new THREE.Vector3(0.46, 0.213, 0.89).normalize(); // starboard bow, slightly elevated (low enough that the decks read as floating above the ship)

function useRunning(el: React.RefObject<HTMLDivElement | null>) {
  const [vis, setVis] = useState(true); const [inView, setInView] = useState(true);
  useEffect(() => { const f = () => setVis(!document.hidden); document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    if (!el.current) return; const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting)); io.observe(el.current); return () => io.disconnect();
  }, [el]);
  return vis && inView;
}

export default function ShipScene(p: ShipSceneProps) {
  const uiZoom = useUiZoom();
  const wrap = useRef<HTMLDivElement>(null);
  const running = useRunning(wrap);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const portal = useMemo(() => overlay ? { current: overlay } : null, [overlay]);
  const layers = p.hero ? new Set(["1"]) : p.layers;
  const pinHost = useRef<HTMLDivElement>(null);
  const pins = p.reader ? readerNodes(p.nodes,p.intel,p.reader,p.readerWindow) : [];
  const pinKey = pins.map(n=>n.id).join(",");
  const anchors = useMemo(()=>{
    if(!pinKey) return null;
    const positions = nodePositions(p.nodes,!!p.docked);
    return pinKey.split(",").flatMap(id=>positions.get(id)?.pos ?? []);
  },[pinKey,p.nodes,p.docked]);
  // Day and night follow the viewer's local clock, not the site theme (the theme still styles the page around it).
  const localDay=useDaylight();
  const day=p.lighting==="day"?1:p.lighting==="night"?0:localDay;
  const night = day < 0.5;
  const follow = useRef<Follow>({ active: false, target: new THREE.Vector3(), span: 0, step: -1 });
  return (
    <div ref={wrap} data-ship-scene className="absolute inset-0">
      <div ref={setOverlay} className="pointer-events-none absolute inset-0" />
      {portal && <Canvas resize={zoomSafeResize} events={zoomSafeEvents} frameloop={running ? "always" : "never"} dpr={zoomDpr(p.compact || p.hero ? [0.75, 1] : [1, 1.5], uiZoom)} camera={{ position: [30, 18, 34], fov: 40, far: 1200 }} gl={{ antialias: !p.hero, powerPreference: "high-performance", preserveDrawingBuffer: !p.hero }}>
        <Seascape dark={night} hero={!!p.hero} day={day} calm={!!p.reader||p.section!==undefined} />
        <ambientLight intensity={0.45 + 0.45 * day} />
        {p.reader && <directionalLight position={[4,7,12]} color="#e2f5ff" intensity={night ? 1.15 : .45}/>} 
        <directionalLight position={[10, 14, 8]} intensity={0.97 + 0.58 * day} color={night ? "#a9cdef" : "#ffead2"} />
        <directionalLight position={[-12, 5, -10]} intensity={1.1} color="#7cc4e8" />
        <World pinHost={pinHost} {...p} dark={night} layers={layers} portal={portal} follow={follow} />
        <Rig rotate={p.rotate} stopRotation={p.stopRotation} readerAnchors={anchors} interactive={!!p.interactive} focus={p.intel?.flow ? null : p.intel?.focus ?? p.selected ?? null} follow={follow} following={!!p.intel?.flow} nodes={p.nodes} docked={!!p.docked} resetKey={p.resetKey ?? 0}
          frame={p.hero ? { center: new THREE.Vector3(-0.4, 1.6, 0), radius: 5.4 } : { center: new THREE.Vector3(-0.5, 4.6, 0), radius: 9.5 }} />
        {!p.hero && !p.reader && !p.compact && (
          <EffectComposer multisampling={0}>
            <Bloom intensity={night ? 0.59 : 0.24} luminanceThreshold={0.85} luminanceSmoothing={0.15} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>}
      {p.reader && p.intel && <ReaderPins offset={p.readerWindow?.start??0} host={pinHost} nodes={pins} intel={p.intel} selected={p.intel.focus} select={p.onSelect}/>} 
    </div>
  );
}

// ---------- hull (lofted) ----------

function fresnelMaterial(dark: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: { ...THREE.UniformsLib.fog, uBase: { value: new THREE.Color(dark ? "#173247" : "#5d86a3") }, uRim: { value: new THREE.Color(dark ? "#7cc4e8" : "#ffffff") }, uAlpha: { value: dark ? 0.62 : 0.55 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      #include <fog_pars_vertex>
      void main(){ vec4 mvPosition = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mvPosition.xyz); gl_Position = projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 uBase; uniform vec3 uRim; uniform float uAlpha; varying vec3 vN; varying vec3 vV;
      #include <fog_pars_fragment>
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); vec3 c = mix(uBase, uRim, f*0.85); float light = 0.55 + 0.45*max(dot(normalize(vN), normalize(vec3(0.4,0.8,0.5))),0.0);
      gl_FragColor = vec4(c*light + uRim*f*0.35, uAlpha + f*0.3);
      #include <fog_fragment>
      }`,
  });
}

/** Superstructure, mast, funnel, radome, containers — merged into a single geometry. */
function Ship({ dark, section,kind }: { dark: boolean; section?:string;kind?:string }) {
  const paint=useMemo(()=>buildLivery(kind),[kind]);
  const cutaway=section==="engine";
  const h = useMemo(() => { const hull = buildHull(); markHull(hull.hull); return hull; }, []);
  const enamel = useMemo(paintHull, []);
  useEffect(() => () => enamel.dispose(), [enamel]);
  const top = useMemo(buildTop, []);
  const topEdges = useMemo(() => new THREE.EdgesGeometry(top, 25), [top]);
  const hullEdges = useMemo(() => new THREE.EdgesGeometry(h.hull, 32), [h]);
  const hullMat = useMemo(() => fresnelMaterial(dark), [dark]);
  const topMat = useMemo(() => fresnelMaterial(dark), [dark]);
  const er = useMemo(() => new THREE.BoxGeometry(...ENGINE_ROOM.size), []);
  const erEdges = useMemo(() => new THREE.EdgesGeometry(er), [er]);
  const edge = dark ? "#a9d6ee" : "#ffffff";
  const prop = useRef<THREE.Group>(null); const radar = useRef<THREE.Mesh>(null);
  useFrame((_, d) => { const dt = Math.min(d, 0.05); if (prop.current) prop.current.rotation.x += dt * 4; if (radar.current) radar.current.rotation.y += dt * 1.6; });
  return (
    <group>
      {cutaway?<mesh geometry={h.hull} material={hullMat} renderOrder={1} />:<mesh geometry={h.hull}><meshStandardMaterial map={enamel} metalness={.12} roughness={.5} emissive={dark?"#0b2433":"#06141c"} emissiveIntensity={.42} side={THREE.DoubleSide}/></mesh>}
      <lineSegments geometry={hullEdges}><lineBasicMaterial color={edge} transparent opacity={cutaway ? .9 : .28} /></lineSegments>
      {h.lines.map((l, i) => <Line key={i} points={l} color={i === 2 ? "#7cc4e8" : edge} lineWidth={1.35} transparent opacity={cutaway ? .95 : .56} />)}
      <mesh geometry={h.deck}><meshStandardMaterial color={dark ? "#132c3c" : "#d3e1ea"} transparent opacity={0.85} side={THREE.DoubleSide} /></mesh>
      <lineSegments geometry={h.rail}><lineBasicMaterial color={edge} transparent opacity={0.55} /></lineSegments>
      {cutaway?<mesh geometry={top} material={topMat} renderOrder={1} />:<>
        <Fittings night={dark} />
        <mesh geometry={paint.white}><meshStandardMaterial color="#f0f7ff" roughness={.6} emissive="#376786" emissiveIntensity={dark?.32:.06}/></mesh>
        <mesh geometry={paint.dark}><meshStandardMaterial color="#102839" roughness={.27} metalness={.32}/></mesh>
        <mesh geometry={paint.accent}><meshStandardMaterial color="#fb873e"/></mesh>
        <mesh geometry={paint.steel}><meshStandardMaterial color="#94afbe" metalness={.55} roughness={.4}/></mesh>
        {paint.boxes.map((geo,i)=><mesh key={i} geometry={geo}><meshStandardMaterial color={["#18868b","#de783e","#3f709b"][i]!} roughness={.73}/></mesh>)}
        {[-1,1].map(s=><mesh key={s} position={[-3,3.09,1.35*s]}><sphereGeometry args={[.054,8,6]}/><meshBasicMaterial color={s>0?"#3cffac":"#ff5447"}/></mesh>)}
      </>}
      {cutaway&&<lineSegments geometry={topEdges}><lineBasicMaterial color={edge} transparent opacity={0.9} /></lineSegments>}
      {/* bridge window strip */}
      {cutaway&&<mesh position={[-2.34, 2.78, 0]}><boxGeometry args={[0.02, 0.18, 2.5]} /><meshBasicMaterial color="#bfe3f5" toneMapped={false} /></mesh>}
      {/* ghosted engine-room cut-away */}
      <mesh geometry={er} position={ENGINE_ROOM.center}><meshBasicMaterial color="#ff9a3c" transparent opacity={cutaway?.22:.07} depthWrite={false} /></mesh>
      <lineSegments geometry={erEdges} position={ENGINE_ROOM.center}><lineDashedMaterial color="#ffb070" transparent opacity={0.7} /></lineSegments>
      {[[-3,6.26,0],[5.3,2.83,0],[-6.72,1.18,0]].map(([x,y,z],i)=><mesh key={i} position={[x!,y!,z!]}><sphereGeometry args={[.044,8,6]}/><meshBasicMaterial color={dark?"#ffedbc":"#fffdfa"} toneMapped={false}/></mesh>)}
      <mesh ref={radar} position={[-3, 5.08, 1.0]}><boxGeometry args={[0.7, 0.05, 0.08]} /><meshBasicMaterial color={edge} /></mesh>
      <EstonianFlag position={[-6.8, 0.93, 0]} />
      <group ref={prop} position={[-7.25, -0.5, 0]}>
        {[0, 1, 2, 3].map((i) => <mesh key={i} rotation={[(i * Math.PI) / 2, 0, 0.3]} position={[0, 0, 0]}><boxGeometry args={[0.05, 0.62, 0.17]} /><meshBasicMaterial color="#7cc4e8" /></mesh>)}
      </group>
    </group>
  );
}

type LabelPortal = { current: HTMLDivElement };

/** Deck outline in plan view: square stern, straight sides, pointed bow (+x), so the data layers read as decks of this ship. */
const PLATE = { len: 13.4, beam: 4.9 };
function plateOutline(scale = 1) {
  const L = (PLATE.len / 2) * scale, B = (PLATE.beam / 2) * scale, s = new THREE.Shape();
  s.moveTo(-L, -B * 0.82); s.quadraticCurveTo(-L, -B, -L + 0.5 * scale, -B); s.lineTo(L * 0.42, -B);
  s.quadraticCurveTo(L * 0.9, -B * 0.92, L, 0); s.quadraticCurveTo(L * 0.9, B * 0.92, L * 0.42, B);
  s.lineTo(-L + 0.5 * scale, B); s.quadraticCurveTo(-L, B, -L, B * 0.82); s.closePath();
  return s;
}
const toDeck = (pts: THREE.Vector2[], y = 0) => pts.map((v) => new THREE.Vector3(v.x, y, -v.y));

/** A data deck hovering over the ship: translucent fill, bright rim, faint inner rim and a stern-side name tab. */
function Plate({ y, layer, label, dark, portal }: { y: number; layer: string; label: string; dark: boolean; portal: LabelPortal }) {
  const fill = useMemo(() => { const g = new THREE.ShapeGeometry(plateOutline(), 24); g.rotateX(-Math.PI / 2); return g; }, []);
  const rim = useMemo(() => toDeck(plateOutline().getPoints(40)), []);
  const inner = useMemo(() => toDeck(plateOutline(0.9).getPoints(40), 0.01), []);
  const tint = layer === "2" ? "#a78bfa" : "#5fb4e6";
  return (
    <group position={[DECK_X, y, 0]}>
      <mesh geometry={fill} renderOrder={2}><meshBasicMaterial color={tint} transparent opacity={dark ? 0.1 : 0.16} depthWrite={false} side={THREE.DoubleSide} /></mesh>
      <Line points={rim} color={tint} lineWidth={1.8} transparent opacity={0.95} toneMapped={false} />
      <Line points={inner} color={tint} lineWidth={1} transparent opacity={0.28} dashed dashSize={0.25} gapSize={0.18} />
      <Html portal={portal} position={[-PLATE.len / 2 + 0.2, 0.05, PLATE.beam / 2 + 0.05]} zIndexRange={[5, 0]} className="pointer-events-none">
        <div data-deck-title={label} className="flex -translate-y-1/2 transition-opacity duration-150 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card/90 py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold shadow-sm" style={{ borderColor: `${tint}99`, color: tint }}>
          <span className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9.5px] font-bold" style={{ background: tint, color: "#0b1620" }}>L{layer}</span>{label}
        </div>
      </Html>
    </group>
  );
}

/** Digital-twin deck: a translucent, flattened copy of this ship's own hull in the layer's colour, so Layers 2
 * and 3 read as the vessel's software twins stacked above it. Widened to hold the layer's parts. */
function GhostDeck({ y, layer, label, dark, portal, count }: { y: number; layer: string; label: string; dark: boolean; portal: LabelPortal; count: number }) {
  const h = useMemo(buildHull, []);
  const edges = useMemo(() => new THREE.EdgesGeometry(h.hull, 32), [h]);
  useEffect(() => () => { edges.dispose(); }, [edges]);
  const tint = layer === "2" ? "#a78bfa" : "#5fb4e6";
  const tr = useT();
  // Holographic look: the hull's own mesh as a wireframe grid, plus a faint solid skin.
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: dark ? 0.06 : 0.09, depthWrite: false, side: THREE.DoubleSide }), [tint, dark]);
  const wire = useMemo(() => new THREE.MeshBasicMaterial({ color: tint, wireframe: true, transparent: true, opacity: dark ? 0.22 : 0.3, depthWrite: false, toneMapped: false }), [tint, dark]);
  const deckMat = useMemo(() => new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: dark ? 0.16 : 0.22, depthWrite: false, side: THREE.DoubleSide }), [tint, dark]);
  const sx = 1.0, sy = 0.62, sz = 2.05; // deck level of the hull (≈1.1 local) lands on y
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.y = y - 1.1 * sy + Math.sin(clock.elapsedTime * 0.9 + (layer === "2" ? 0 : 1.7)) * 0.04; });
  return (
    <group>
      <group ref={ref} position={[0, y - 1.1 * sy, 0]} scale={[sx, sy, sz]}>
        <mesh geometry={h.hull} material={mat} renderOrder={2} />
        <mesh geometry={h.hull} material={wire} renderOrder={2} />
        <mesh geometry={h.deck} material={deckMat} renderOrder={2} />
        <lineSegments geometry={edges}><lineBasicMaterial color={tint} transparent opacity={0.55} toneMapped={false} /></lineSegments>
        {h.lines.map((l, i) => <Line key={i} points={l} color={tint} lineWidth={i === 2 ? 1.2 : 1.8} transparent opacity={i === 2 ? 0.35 : 0.9} toneMapped={false} />)}
      </group>
      <Html portal={portal} position={[-7.2, y + 0.1, 2.6]} zIndexRange={[5, 0]} className="pointer-events-none">
        <div data-deck-title={label} className="flex -translate-y-1/2 transition-opacity duration-150 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card/90 py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold shadow-sm" style={{ borderColor: `${tint}99`, color: tint }}>
          <span className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9.5px] font-bold" style={{ background: tint, color: "#0b1620" }}>L{layer}</span>{label}
          {count > 0 && <span className="ml-0.5 rounded-full px-1.5 text-[9.5px] font-bold" style={{ background: `${tint}33` }} title={tr("Parts on this layer with news this week")}>{count}</span>}
        </div>
      </Html>
    </group>
  );
}

/** Light column from the mast to the top deck: the data layers are fed by and sit on this ship. */
function Spine({ top, decks, dark }: { top: number; decks: number[]; dark: boolean }) {
  const base = 5.15, x = -3, h = top - base;
  return (
    <group>
      <mesh position={[x, base + h / 2, 0]}><cylinderGeometry args={[0.035, 0.035, h, 8]} /><meshBasicMaterial color="#7cc4e8" transparent opacity={dark ? 0.75 : 0.9} toneMapped={false} /></mesh>
      <mesh position={[x, base + h / 2, 0]}><cylinderGeometry args={[0.16, 0.16, h, 16, 1, true]} /><meshBasicMaterial color="#7cc4e8" transparent opacity={0.08} depthWrite={false} side={THREE.DoubleSide} /></mesh>
      {decks.map((y) => <mesh key={y} position={[x, y + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.18, 0.3, 24]} /><meshBasicMaterial color="#bfe3f5" transparent opacity={0.85} toneMapped={false} side={THREE.DoubleSide} /></mesh>)}
    </group>
  );
}

// ---------- graph ----------
const layerOf = (id: string) => id.split(".")[0] ?? "";

function World(p: ShipSceneProps & { pinHost: PinHost; portal: LabelPortal; follow: React.MutableRefObject<Follow> }) {
  const ship = useRef<THREE.Group>(null);
  const [hover, setHover] = useState<string | null>(null);
  const tr = useT();
  useFrame((s) => {
    if (!ship.current) return; const t = s.clock.elapsedTime;
    ship.current.position.y = Math.sin(t * 0.8) * 0.05; ship.current.rotation.z = Math.sin(t * 0.6) * 0.008; ship.current.rotation.x = Math.sin(t * 0.47) * 0.012;
  });
  const shown = p.layers ?? new Set(["1", "2", "3"]);
  const all = useMemo(() => nodePositions(p.nodes, !!p.docked), [p.nodes, p.docked]);
  const vis = (id: string) => all.has(id) && shown.has(layerOf(id));
  const nodes = p.reader ? readerNodes(p.nodes,p.intel,p.reader,p.readerWindow).filter(n=>vis(n.id)) : p.nodes.filter(n=>vis(n.id));

  const it = p.intel ?? null;
  const affected = (id: string) => !!it && (it.litDirect.has(id) || (it.showInferred && it.inferred.has(id)));
  const litEdges = useMemo(() => {
    const m = new Map<string, number>();
    if (it?.showInferred) for (const [k,via] of it.inferredEdges) {
      if(p.reader){m.set(via+">"+k,0);m.set(k+">"+via,0);}
      else m.set(k,0);
    }
    return m;
  }, [it,p.reader]);

  const focus = hover ?? p.selected ?? null;
  const curves = useMemo(() => p.edges.filter((e) => vis(e.from_id) && vis(e.to_id)).map((e) => {
    const a = all.get(e.from_id)!.pos, b = all.get(e.to_id)!.pos;
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.y += 0.5 + a.distanceTo(b) * 0.12;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    return { key: `${e.from_id}>${e.to_id}`, from: e.from_id, to: e.to_id, curve, pts: curve.getPoints(24), color: FLOW_COLORS[flowType(e)], cross: layerOf(e.from_id) !== layerOf(e.to_id) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [p.edges, all, [...shown].join()]);

  const leaders = useMemo(() => {
    const pts: number[] = [];
    for (const n of nodes) { const pl = all.get(n.id)!; if (pl.mount) pts.push(pl.pos.x, pl.pos.y, pl.pos.z, pl.mount.x, pl.mount.y, pl.mount.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, nodes.map(n=>n.id).join(",")]);

  // Attack path replay arrows: built once per path (not per step) from the stored phases and reach.
  const fl = it?.flow;
  const flowKey = fl ? JSON.stringify([fl.stages, fl.reach, fl.hops ?? null]) : "";
  const flow = useMemo(() => {
    if (!fl) return null;
    const pos = (id: string) => all.get(id)!.pos;
    const hops = fl.hops
      ? fl.hops.filter((h) => vis(h.to) && (!h.from || vis(h.from)))
      : flowHops(fl.stages.map((s) => s.filter(vis)), fl.reach.filter((r) => vis(r.id) && vis(r.via)), (a, b) => pos(a).distanceTo(pos(b)));
    const entries = hops.filter((h) => h.kind === "entry");
    const firstStep = Math.min(...entries.map((h) => h.step));
    const first = entries.filter((h) => h.step === firstStep).map((h) => h.to);
    const c = first.reduce((acc, id) => acc.add(pos(id)), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, first.length));
    // Entry marker: outside the hull, abeam to starboard and above, on the side the camera starts from.
    const origin = c.clone().add(new THREE.Vector3(1.4, 4.2, 6.2));
    const segs: FlowSeg[] = hops.map((h, i) => {
      const a = h.from ? pos(h.from) : origin, b = pos(h.to);
      if (h.from === h.to) return { key: `${i}`, step: h.step, kind: h.kind, a, b, curve: null, len: 0 };
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.y += 0.6 + a.distanceTo(b) * 0.2;
      const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
      return { key: `${i}`, step: h.step, kind: h.kind, a, b, curve, len: curve.getLength() };
    });
    return { origin, segs, entry: hops.some((h) => h.kind === "entry") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowKey, all, [...shown].join()]);

  // The one part whose intel card is open (hover > selection > replay step). Its card already names it, so its own
  // label is hidden and the card counts as an obstacle for every other label.
  const cardFor = hover ?? p.selected ?? it?.focus ?? null;
  const cardId = it && cardFor && it.litDirect.has(cardFor) && vis(cardFor) ? cardFor : null;

  const nodeColor = (id: string) => (it ? (it.mentioned?.has(id) ? MENTION : it.litDirect.has(id) ? CORAL : affected(id) ? AMBER : "#3a4a5c") : p.colorOf(id));

  return (
    <group ref={ship}>
      <Ship kind={p.vesselKind??"Container ship"} dark={p.dark} section={p.section??"all"} />
      {!p.reader && !p.docked && (shown.has("2") || shown.has("3")) && <Spine top={Math.max(...(["2", "3"] as const).filter((l) => shown.has(l)).map((l) => DECK_Y[l]))} decks={(["2", "3"] as const).filter((l) => shown.has(l)).map((l) => DECK_Y[l])} dark={p.dark} />}
      {!p.reader && !p.docked && (["2", "3"] as const).filter((l) => shown.has(l)).map((l) => {
        const label = tr(l === "3" ? (p.compact ? "Decision inputs" : "Decision inputs & decision support") : (p.compact ? "Decision-making" : "Decision-making & autonomy"));
        const count = [...(p.glow ?? [])].filter((id) => layerOf(id) === l).length;
        return p.deckStyle === "ghost"
          ? <GhostDeck key={l} y={DECK_Y[l]} layer={l} label={label} dark={p.dark} portal={p.portal} count={count} />
          : <Plate key={l} y={DECK_Y[l]} layer={l} label={label} dark={p.dark} portal={p.portal} />;
      })}
      <lineSegments geometry={leaders}><lineBasicMaterial color={p.dark ? "#9fbfd3" : "#6f8fa6"} transparent opacity={0.7} /></lineSegments>
      {curves.map((c) => {
        const lit = !!it && litEdges.has(c.key);
        if(p.reader && (!lit || (p.readerWindow && (!nodes.some(n=>n.id===c.from) || !nodes.some(n=>n.id===c.to))))) return null;
        const hot = !it && !!focus && (c.from === focus || c.to === focus);
        // Calm by default: links are faint until a part is hovered or selected, then only its own links light up.
        const opacity = it ? (lit ? 0.6 : 0.07) : hot ? 1 : focus ? 0.06 : c.cross ? 0.05 : 0.2;
        return <Line key={c.key} points={c.pts} color={it ? (lit ? AMBER : "#3a4a5c") : c.color} lineWidth={lit ? 2 : hot ? 2.6 : 1.3} dashed={lit} dashSize={0.18} gapSize={0.14} transparent opacity={opacity} toneMapped={!(lit || hot)} />;
      })}
      {it && it.links.filter((l) => it.litDirect.has(l.from) && it.litDirect.has(l.to) && all.has(l.from) && all.has(l.to)).map((l) => <EvidenceArrow key={`${l.from}>${l.to}`} a={all.get(l.from)!.pos} b={all.get(l.to)!.pos} label={l.phrase} portal={p.portal} />)}
      {!p.reader && <Particles curves={curves} attack={it ? { edges: litEdges, step: 0 } : null} focus={it ? null : focus} />}
      {flow && fl && <FlowLayer segs={flow.segs} origin={flow.origin} entry={flow.entry} step={fl.step} follow={p.follow} portal={p.portal} />}
      {!p.reader && it && <IntelCards portal={p.portal} all={all} intel={it} id={cardId} names={new Map(nodes.map((n) => [n.id, n.name]))} compact={!!p.compact} />}
      {!!nodes.length && <Nodes nodes={nodes} all={all} color={nodeColor} dim={(id) => !!it && !affected(id)} pulse={it ? undefined : p.pulse} glow={it ? undefined : p.glow}
        selected={p.selected ?? null} hover={hover} setHover={p.interactive ? setHover : undefined} onSelect={p.interactive ? p.onSelect : undefined} />}
      {!p.reader && !p.hero && <Labels portal={p.portal} nodes={nodes} all={all} show={!!p.labels} hover={hover} selected={p.selected ?? null} carded={cardId} forced={(id) => !p.compact && affected(id)} priority={(id) => (p.pulse?.has(id) ? 2 : layerOf(id) === "1" ? 1 : 0)} />}
      {p.reader && <PinProjection ship={ship} host={p.pinHost} all={all} selected={p.selected ?? null}/>} 
    </group>
  );
}

function EvidenceArrow({ a, b, label, portal }: { a: THREE.Vector3; b: THREE.Vector3; label: string; portal: LabelPortal }) {
  const dir = b.clone().sub(a); const len = dir.length(); const n = dir.clone().normalize();
  const tip = b.clone().sub(n.clone().multiplyScalar(0.26));
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), [n.x, n.y, n.z]); // eslint-disable-line react-hooks/exhaustive-deps
  const mid = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.25, 0));
  return (
    <group>
      <Line points={[a.clone().add(n.clone().multiplyScalar(0.22)), tip]} color={CORAL} lineWidth={3} toneMapped={false} />
      <mesh position={tip} quaternion={q}><coneGeometry args={[0.09, 0.24, 10]} /><meshBasicMaterial color={CORAL} toneMapped={false} /></mesh>
      {len > 0.5 && <Html portal={portal} position={mid} center zIndexRange={[25, 0]} className="pointer-events-auto">
        <div data-intel-label title={label} className="max-w-[220px] truncate rounded border border-direct/60 bg-card/95 px-1.5 py-0.5 text-[10px] text-foreground shadow">“{label}”</div>
      </Html>}
    </group>
  );
}

// ---------- attack path replay ----------
type FlowSeg = { key: string; step: number; kind: "entry" | "attack" | "reach"; a: THREE.Vector3; b: THREE.Vector3; curve: THREE.QuadraticBezierCurve3 | null; len: number };
const GROW = 1.7, TUBE_SEG = 48, RADIAL = 6;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
/** How far an arrow has grown: earlier steps are complete, the current step grows over GROW seconds. */
const grown = (seg: FlowSeg, step: number, startAt: number, now: number) => (seg.step < step ? 1 : seg.step > step ? 0 : ease((now - startAt) / GROW));
/** Stop the arrow head just short of the target node. */
const headEnd = (seg: FlowSeg) => (seg.len ? Math.max(0.5, 1 - 0.26 / seg.len) : 1);
const UP = new THREE.Vector3(0, 1, 0);

function FlowLayer({ segs, origin, entry, step, follow, portal }: { segs: FlowSeg[]; origin: THREE.Vector3; entry: boolean; step: number; follow: React.MutableRefObject<Follow>; portal: LabelPortal }) {
  const startAt = useMemo(() => performance.now() / 1000, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = segs.filter((s) => s.step <= step);
  const v = useMemo(() => new THREE.Vector3(), []);
  const marker = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (marker.current) marker.current.rotation.y += Math.min(d, 0.05) * 1.4;
    const cur = segs.filter((s) => s.step === step);
    const f = follow.current;
    if (!cur.length) { f.active = false; return; }
    const now = performance.now() / 1000;
    f.target.set(0, 0, 0); let span = 0; let done = true;
    for (const s of cur) {
      const g = grown(s, step, startAt, now); if (g < 1) done = false;
      if (s.curve) s.curve.getPoint(Math.min(g, headEnd(s)), v); else v.copy(s.b);
      f.target.add(v); span = Math.max(span, v.distanceTo(s.a));
    }
    f.target.multiplyScalar(1 / cur.length);
    // Once every arrow of this step has arrived, frame the parts it reached.
    if (done) span = cur.reduce((m, s) => Math.max(m, s.b.distanceTo(f.target) * 2), 0);
    f.span = span; f.step = step; f.active = true;
  });
  return (
    <group>
      {entry && <group position={origin}>
        <mesh ref={marker}><octahedronGeometry args={[0.26, 0]} /><meshBasicMaterial color={CORAL} toneMapped={false} wireframe /></mesh>
        <Html portal={portal} position={[0, 0.42, 0]} center zIndexRange={[24, 0]} className="pointer-events-none">
          <div data-intel-label className="whitespace-nowrap rounded border border-direct/60 bg-card/95 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow">Entry</div>
        </Html>
      </group>}
      {shown.map((s) => <FlowSegment key={s.key} seg={s} step={step} startAt={startAt} />)}
    </group>
  );
}

/** One arrow: a tube revealed from source to target, a cone head, a glow while it travels, a ring when it lands,
 * then small comets running along it so the direction stays readable. */
function FlowSegment({ seg, step, startAt }: { seg: FlowSeg; step: number; startAt: number }) {
  const reach = seg.kind === "reach";
  const color = reach ? AMBER : CORAL;
  const tube = useMemo(() => (seg.curve ? new THREE.TubeGeometry(seg.curve, TUBE_SEG, reach ? 0.04 : 0.066, RADIAL, false) : null), [seg.curve, reach]);
  useEffect(() => () => tube?.dispose(), [tube]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const head = useRef<THREE.Mesh>(null), glow = useRef<THREE.Mesh>(null), ring = useRef<THREE.Mesh>(null), ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const comets = useRef<(THREE.Mesh | null)[]>([]);
  const v = useMemo(() => new THREE.Vector3(), []), tan = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, clock }) => {
    const now = performance.now() / 1000;
    const g = grown(seg, step, startAt, now); const current = seg.step === step; const end = headEnd(seg);
    const u = Math.min(g, end);
    if (tube) tube.setDrawRange(0, Math.floor(u * TUBE_SEG) * RADIAL * 6);
    if (mat.current) mat.current.opacity = current ? 0.95 : reach ? 0.5 : 0.65;
    if (seg.curve) seg.curve.getPoint(u, v); else v.copy(seg.b);
    if (head.current && seg.curve) { seg.curve.getTangent(u, tan); head.current.position.copy(v); head.current.quaternion.setFromUnitVectors(UP, tan.normalize()); head.current.visible = g > 0.03; }
    if (glow.current) { glow.current.visible = current && g > 0.03 && g < 1 && !!seg.curve; glow.current.position.copy(v); glow.current.scale.setScalar(1 + Math.sin(now * 14) * 0.15); }
    comets.current.forEach((m, k) => {
      if (!m || !seg.curve) return;
      m.visible = g >= 1; if (!m.visible) return;
      seg.curve.getPoint(((clock.elapsedTime * (reach ? 0.32 : 0.45) + k / 3) % 1) * end, m.position);
    });
    if (ring.current && ringMat.current) {
      const q = (now - startAt - GROW * (seg.curve ? 1 : 0.2)) / 0.9;
      ring.current.visible = current && q >= 0 && q <= 1;
      ring.current.scale.setScalar(0.5 + q * 1.6); ringMat.current.opacity = 0.9 * (1 - q);
      ring.current.quaternion.copy(camera.quaternion);
    }
  });
  return (
    <group>
      {tube && <mesh geometry={tube} renderOrder={10}><meshBasicMaterial ref={mat} color={color} toneMapped={false} transparent depthWrite={false} depthTest={false} /></mesh>}
      {seg.curve && <mesh ref={head} visible={false} renderOrder={11}><coneGeometry args={[reach ? 0.11 : 0.16, reach ? 0.3 : 0.42, 14]} /><meshBasicMaterial color={color} toneMapped={false} depthTest={false} transparent /></mesh>}
      {seg.curve && <mesh ref={glow} visible={false} renderOrder={12}><sphereGeometry args={[0.16, 14, 14]} /><meshBasicMaterial color="#fff4e0" toneMapped={false} transparent opacity={0.9} depthTest={false} /></mesh>}
      {seg.curve && [0, 1, 2].map((k) => <mesh key={k} ref={(m) => { comets.current[k] = m; }} visible={false} renderOrder={12}><sphereGeometry args={[reach ? 0.055 : 0.075, 8, 8]} /><meshBasicMaterial color="#fff0d8" toneMapped={false} depthTest={false} transparent /></mesh>)}
      <mesh ref={ring} position={seg.b} visible={false} renderOrder={12}><ringGeometry args={[0.28, 0.36, 32]} /><meshBasicMaterial ref={ringMat} color={color} toneMapped={false} transparent depthWrite={false} depthTest={false} side={THREE.DoubleSide} /></mesh>
    </group>
  );
}

/** At most one expanded card (hover > selection > current replay step); every other affected node shows only its collision-managed id chip. */
function IntelCards({ portal, all, intel, id, names, compact = false }: { portal: LabelPortal; all: Map<string, Placement>; intel: ShipIntel; id: string | null; names?: Map<string, string>; compact?: boolean }) {
  if (!id || !all.has(id)) return null;
  const c = intel.cards.get(id);
  return (
    <Html portal={portal} key={`d-${id}`} position={all.get(id)!.pos.clone().add(new THREE.Vector3(0, 0.9, 0))} zIndexRange={[40, 0]} className="pointer-events-none">
      <div data-intel-label data-intel-card className={`w-max ${compact ? "max-w-[170px]" : "max-w-[240px]"} -translate-x-1/2 -translate-y-full space-y-0.5 rounded-md border-2 border-direct bg-card/95 px-2 py-1 text-[10px] leading-tight text-foreground shadow-lg`}>
        <div className="flex items-start gap-1.5"><span className="min-w-0 font-semibold">{names?.get(id) ?? id} <span className="font-mono text-[9px] font-normal text-muted-foreground">{id}</span></span>{c?.badge && <span className="mt-px shrink-0 whitespace-nowrap rounded bg-muted px-1 text-[9px] font-medium">{c.badge}</span>}</div>
        {c?.techniques.slice(0, compact ? 2 : 5).map((t) => <div key={t} className="truncate">{t}</div>)}
        {c && c.techniques.length > (compact ? 2 : 5) && <div className="text-muted-foreground">+{c.techniques.length - (compact ? 2 : 5)} more</div>}
        {!!c?.cves.length && <div className="flex flex-wrap gap-0.5 pt-0.5">{c.cves.map((v) => <span key={v} className="rounded border border-direct/50 px-1 font-mono text-[9px]">{v}</span>)}</div>}
      </div>
    </Html>
  );
}

function Particles({ curves, attack, focus }: { curves: { key: string; from: string; to: string; curve: THREE.QuadraticBezierCurve3; color: string; cross: boolean }[]; attack: { edges: Map<string, number>; step: number } | null; focus: string | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const PER = 2; const n = Math.max(1, curves.length * PER);
  const m = useMemo(() => new THREE.Matrix4(), []); const v = useMemo(() => new THREE.Vector3(), []); const col = useMemo(() => new THREE.Color(), []);
  useEffect(() => {
    const mesh = ref.current; if (!mesh) return;
    curves.forEach((c, i) => { for (let k = 0; k < PER; k++) mesh.setColorAt(i * PER + k, col.set(attack ? "#ffb347" : c.color)); });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [curves, attack, col]);
  useFrame((s) => {
    const mesh = ref.current; if (!mesh) return; const t = s.clock.elapsedTime;
    curves.forEach((c, i) => {
      const ai = attack?.edges.get(c.key);
      const on = attack ? ai !== undefined && ai <= attack.step : focus ? c.from === focus || c.to === focus : false;
      for (let k = 0; k < PER; k++) {
        c.curve.getPoint((t * 0.32 + k / PER + i * 0.137) % 1, v);
        const sc = on ? 1 : 0; m.makeScale(sc, sc, sc).setPosition(v); mesh.setMatrixAt(i * PER + k, m);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={n} ref={ref} args={[undefined, undefined, n]} frustumCulled={false}>
      <sphereGeometry args={[0.055, 6, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** All nodes in one instanced mesh (hover/click via instanceId). */
function Nodes({ nodes, all, color, dim, pulse, glow, selected, hover, setHover, onSelect }: {
  nodes: ShipNode[]; all: Map<string, Placement>; color: (id: string) => string; dim: (id: string) => boolean; pulse: Set<string> | undefined; glow: Set<string> | undefined;
  selected: string | null; hover: string | null; setHover: ((id: string | null) => void) | undefined; onSelect: ((id: string) => void) | undefined;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const scales = useRef<number[]>([]);
  const m = useMemo(() => new THREE.Matrix4(), []); const c = useMemo(() => new THREE.Color(), []);
  useEffect(() => {
    const mesh = ref.current; if (!mesh) return;
    nodes.forEach((n, i) => { c.set(color(n.id)); if (glow?.has(n.id)) c.lerp(GLOW, 0.35); if (dim(n.id)) c.multiplyScalar(0.45); else c.multiplyScalar(n.id === selected ? 2.2 : 1.5); mesh.setColorAt(i, c); });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  useFrame((s) => {
    const mesh = ref.current; if (!mesh) return; const t = s.clock.elapsedTime;
    nodes.forEach((n, i) => {
      const goal = (pulse?.has(n.id) ? 1 + Math.sin(t * 3 + i) * 0.2 : 1) * (n.id === hover || n.id === selected ? 1.45 : 1);
      const cur = (scales.current[i] = THREE.MathUtils.lerp(scales.current[i] ?? 1, goal, 0.2));
      m.makeScale(cur, cur, cur).setPosition(all.get(n.id)!.pos); mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    // InstancedMesh raycasting tests a cached bounding sphere first. If the pointer moved before the first
    // frame (or while the paused loop left every instance at the origin), that sphere stays tiny and no
    // click ever hits; recompute it from the current instance positions (34 nodes, negligible cost).
    mesh.computeBoundingSphere();
  });
  const id = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId !== undefined ? nodes[e.instanceId]?.id : undefined);
  const sel = selected ? all.get(selected)?.pos : undefined;
  return (
    <>
      <instancedMesh key={nodes.length} ref={ref} args={[undefined, undefined, Math.max(1, nodes.length)]} frustumCulled={false}
        onPointerMove={(e) => { if (!setHover) return; e.stopPropagation(); const i = id(e); if (i && i !== hover) { setHover(i); document.body.style.cursor = "pointer"; } }}
        onPointerOut={() => { setHover?.(null); document.body.style.cursor = ""; }}
        onClick={(e) => { if (!onSelect) return; e.stopPropagation(); const i = id(e); if (i) onSelect(i); }}>
        <icosahedronGeometry args={[0.2, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {sel && <mesh position={sel} rotation-x={Math.PI / 2}><torusGeometry args={[0.36, 0.018, 6, 32]} /><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>}
    </>
  );
}

/** Screen-space label placement: each label tries candidate offsets around its node and takes the first free slot;
 * displaced labels get a leader line back to their node so every id stays readable at default zoom. */
/** Readable short label: acronym in brackets or leading acronym, else the first words. */
function shortLabel(name: string) {
  const ac = /\b([A-Z]{2,}(?:\s*\/\s*[A-Z]{2,})*)\b/.exec(name)?.[1];
  if (ac && ac.length <= 12) return ac.replace(/\s*\/\s*/g, "/");
  return name.length > 22 ? `${name.slice(0, 20).trimEnd()}…` : name;
}
const OFFSETS: [number, number][] = [[0, -22], [36, -22], [-36, -22], [0, -46], [48, 0], [-48, 0], [0, 22], [56, -46], [-56, -46], [0, -70], [64, 24], [-64, 24], [72, -70], [-72, -70], [0, 46]];
// The dense architecture view needs additional space around the bridge. Try
// nearest free positions first, with a larger search radius on wide screens.
const WIDE_OFFSETS = [...OFFSETS];
for(let r=1;r<=12;r++){
  for(let i=-r;i<=r;i++){
    WIDE_OFFSETS.push([r*34,i*32],[-r*34,i*32]);
    if(Math.abs(i)<r)WIDE_OFFSETS.push([i*34,-r*32],[i*34,r*32]);
  }
}
function Labels({ nodes, all, show, hover, selected, carded = null, forced, priority, portal }: {
  portal: LabelPortal; carded?: string | null;
  nodes: ShipNode[]; all: Map<string, Placement>; show: boolean; hover: string | null; selected: string | null; forced: (id: string) => boolean; priority: (id: string) => number;
}) {
  const refs = useRef(new Map<string, { box: HTMLDivElement; line: HTMLDivElement }>());
  const { camera, size, gl } = useThree();
  const frame = useRef(0); const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (frame.current++ % 2) return;
    if(!show&&!selected&&!hover&&!carded&&!nodes.some(n=>forced(n.id))&&!gl.domElement.closest("[data-ship-scene]")?.querySelector("[data-intel-label]")){
      gl.domElement.closest("[data-ship-scene]")?.querySelectorAll<HTMLElement>("[data-deck-title]").forEach(el=>{
        if(el.style.opacity==="0")el.style.opacity="";
      });
      refs.current.forEach(({box,line})=>{
        if(box.style.opacity!=="0")box.style.opacity="0";
        if(line.style.opacity!=="0")line.style.opacity="0";
      });
      return;
    }
    const cr = gl.domElement.getBoundingClientRect();
    if(!cr.width||!cr.height)return;
    const sx=size.width/cr.width,sy=size.height/cr.height;
    for(const n of nodes){
      const el=refs.current.get(n.id);
      if(!el)continue;
      const expanded=n.id===selected||n.id===hover?"1":"";
      if(el.box.dataset["expanded"]!==expanded)el.box.dataset["expanded"]=expanded;
    }
    const items = nodes.map((n) => {
      const special = n.id === hover || n.id === selected; const must = special || forced(n.id);
      v.copy(all.get(n.id)!.pos).project(camera);
      const box=refs.current.get(n.id)?.box;
      const at=box?.parentElement?.getBoundingClientRect();
      const x=at?(at.left-cr.left)*sx:(v.x*.5+.5)*size.width;
      const y=at?(at.top-cr.top)*sy:(-v.y*.5+.5)*size.height;
      const text = special ? `${n.name} ${n.id}` : shortLabel(n.name);
      return { id: n.id, must, special, x, y, w:box?.offsetWidth||text.length*6.6+14, h:box?.offsetHeight||22, pr: (special ? 100 : must ? 50 : 0) + priority(n.id) - v.z };
    }).sort((a, b) => b.pr - a.pr);
    // Node dots are obstacles too, so labels never cover another node.
    const placed: { x: number; y: number; w: number; h: number }[] = items.map((it) => ({ x: it.x - 5, y: it.y - 5, w: 10, h: 10 }));
    // Deck titles and the open intel card are obstacles: id labels never cover the Layer 2/3 titles or the card.
    const scene = gl.domElement.closest("[data-ship-scene]") ?? document;
    // Intel labels (the open card, "Entry", evidence quotes) are fixed to their 3D anchors: they are obstacles for the
    // name labels, and a deck title under one of them fades out instead of showing through half-covered.
    const intelBoxes = [...scene.querySelectorAll<HTMLElement>("[data-intel-label]")].map((t) => t.getBoundingClientRect()).filter((b) => b.width);
    const reserve=(b:DOMRect)=>placed.push({x:(b.left-cr.left)*sx-4,y:(b.top-cr.top)*sy-4,w:b.width*sx+8,h:b.height*sy+8});
    intelBoxes.forEach(reserve);
    gl.domElement.closest("[data-ship-canvas]")?.querySelectorAll<HTMLElement>(".desk-ship-key,[data-scene-occluder]").forEach(el=>{
      const b=el.getBoundingClientRect();
      if(b.width&&b.height)reserve(b);
    });
    scene.querySelectorAll<HTMLElement>("[data-deck-title]").forEach((t) => {
      const b = t.getBoundingClientRect(); if (!b.width) return;
      const under = intelBoxes.some((q) => b.left < q.right + 4 && b.right > q.left - 4 && b.top < q.bottom + 4 && b.bottom > q.top - 4);
      t.style.opacity = under ? "0" : ""; if (under) return;
      reserve(b);
    });
    const hit = (r: { x: number; y: number; w: number; h: number }) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    for (const it of items) {
      const el = refs.current.get(it.id); if (!el) continue;
      let chosen: [number, number] | null = null;
      if (it.id === carded) { el.box.style.opacity = "0"; el.line.style.opacity = "0"; continue; }
      if ((show || it.must)&&it.x>=0&&it.x<=size.width&&it.y>=0&&it.y<=size.height) for (const o of (size.width>=680?WIDE_OFFSETS:OFFSETS)) {
        const r = { x: it.x + o[0] - it.w / 2 - 2, y: it.y + o[1] - it.h / 2 - 2, w: it.w + 4, h: it.h + 4 };
        if (r.x>=4 && r.y>=4 && r.x+r.w<=size.width-4 && r.y+r.h<=size.height-4 && !hit(r)) { chosen = o; placed.push(r); break; }
      }
      // A focused label gets a free edge slot if the mast is too crowded.
      if(!chosen&&it.special&&it.x>=0&&it.x<=size.width&&it.y>=0&&it.y<=size.height){
        const x=THREE.MathUtils.clamp(it.x-it.w/2-3,6,Math.max(6,size.width-it.w-12));
        for(let top=7;top+it.h+10<size.height;top+=it.h+9){
          const r={x,y:top,w:it.w+6,h:it.h+6};
          if(x+r.w>size.width-4||hit(r))continue;
          chosen=[x+r.w/2-it.x,top+r.h/2-it.y];placed.push(r);break;
        }
      }
      el.box.style.opacity = chosen ? "1" : "0";
      el.line.style.opacity = chosen && (chosen[0] !== 0 || chosen[1] !== -22) ? "0.7" : "0";
      if (chosen) {
        const [dx, dy] = chosen;
        el.box.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        const len = Math.max(0, Math.hypot(dx, dy) - 9);
        el.line.style.width = `${len}px`;
        el.line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      }

    }
  });
  return (
    <>
      {nodes.map((n) => (
        <Html portal={portal} key={n.id} position={all.get(n.id)!.pos} zIndexRange={[20, 0]} className="pointer-events-none">
          <div className="relative h-0 w-0">
            <div ref={(el) => { const cur = refs.current.get(n.id); if (el) refs.current.set(n.id, { box: cur?.box ?? (el.nextSibling as HTMLDivElement), line: el }); }}
              style={{ opacity: 0 }} className="absolute left-0 top-0 h-px origin-left bg-foreground/70 transition-opacity duration-150" />
            <div ref={(el) => { const cur = refs.current.get(n.id); if (el) refs.current.set(n.id, { line: cur?.line ?? (el.previousSibling as HTMLDivElement), box: el }); else refs.current.delete(n.id); }} style={{ opacity: 0 }}
              data-system-label={n.id} className="group absolute left-0 top-0 whitespace-nowrap rounded-md border border-foreground/15 bg-card/95 px-2 py-0.5 leading-tight text-foreground shadow-md backdrop-blur-sm transition-opacity duration-150">
              <span className="font-sans text-[11px] font-medium group-data-[expanded=1]:hidden">{shortLabel(n.name)}</span><span className="hidden font-sans text-[11.5px] font-medium group-data-[expanded=1]:inline">{n.name}</span><span className="ml-1.5 hidden font-mono text-[10px] text-muted-foreground group-data-[expanded=1]:inline">{n.id}</span>
            </div>
          </div>
        </Html>
      ))}
    </>
  );
}

// ---------- camera ----------
type Inset = { t: number; r: number; b: number; l: number };
const NO_INSET: Inset = { t: 0, r: 0, b: 0, l: 0 };
/** Space (layout px) taken on each side by panels laid over the scene, from the elements marked data-scene-occluder
 * next to it. Snapped to 8 px so small layout changes do not move the camera; at most 40% of the width / 35% of the height. */
function measureInsets(canvas: HTMLCanvasElement, size: { width: number; height: number }): Inset {
  const host = canvas.closest("[data-ship-scene]")?.parentElement; if (!host) return NO_INSET;
  const cr = canvas.getBoundingClientRect(); if (!cr.width || !cr.height) return NO_INSET;
  const sx = size.width / cr.width, sy = size.height / cr.height; // on-screen px -> layout px (the page may be CSS-zoomed)
  const o = { t: 0, r: 0, b: 0, l: 0 };
  host.querySelectorAll<HTMLElement>("[data-scene-occluder]").forEach((el) => {
    const b = el.getBoundingClientRect(); if (!b.width || !b.height) return;
    const side = el.dataset["sceneOccluder"];
    if (side === "right") o.r = Math.max(o.r, (cr.right - b.left + 12) * sx);
    else if (side === "left") o.l = Math.max(o.l, (b.right - cr.left + 12) * sx);
    else if (side === "bottom") o.b = Math.max(o.b, (cr.bottom - b.top + 12) * sy);
    else if (side === "top") o.t = Math.max(o.t, (b.bottom - cr.top + 12) * sy);
  });
  const snap = (v: number, max: number) => Math.round(Math.min(Math.max(0, v), max) / 8) * 8;
  return { t: snap(o.t, size.height * 0.35), r: snap(o.r, size.width * 0.4), b: snap(o.b, size.height * 0.35), l: snap(o.l, size.width * 0.4) };
}
function Rig({ rotate, stopRotation, readerAnchors, interactive, focus, nodes, docked, resetKey, frame, follow, following = false }: { rotate:boolean|undefined; stopRotation:(()=>void)|undefined; readerAnchors: THREE.Vector3[] | null; interactive: boolean; focus: string | null; nodes: ShipNode[]; docked: boolean; resetKey: number; frame: { center: THREE.Vector3; radius: number }; follow?: React.MutableRefObject<Follow>; following?: boolean }) {
  const ctl = useRef<OrbitControlsImpl>(null);
  const { camera, size, gl } = useThree();
  const goal = useRef<{ cam: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const [auto, setAuto] = useState(!readerAnchors);
  // Panels laid over the scene (item panel, replay bar, live ticker) mark themselves with data-scene-occluder; the
  // view is shifted and fitted into the area they leave free, so the ship never sits behind a panel.
  const [inset, setInset] = useState<Inset>(NO_INSET);
  const insetRef = useRef(inset); const tick = useRef(0);
  useFrame(() => {
    if (tick.current++ % 12) return;
    const next = measureInsets(gl.domElement, size);
    const cur = insetRef.current;
    if (next.t !== cur.t || next.r !== cur.r || next.b !== cur.b || next.l !== cur.l) { insetRef.current = next; setInset(next); }
  });
  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const dx = (inset.r - inset.l) / 2, dy = (inset.b - inset.t) / 2;
    if (dx || dy) persp.setViewOffset(size.width, size.height, dx, dy, size.width, size.height); else persp.clearViewOffset();
    persp.updateProjectionMatrix();
  }, [camera, size.width, size.height, inset]);
  useEffect(() => () => { (camera as THREE.PerspectiveCamera).clearViewOffset(); }, [camera]);
  const freeW = Math.max(1, size.width - inset.l - inset.r), freeH = Math.max(1, size.height - inset.t - inset.b);
  /** How much of the view the panels take: close-ups step back by this factor so they stay in the free area. */
  const crowd = Math.max(size.width / freeW, size.height / freeH);
  const crowdRef = useRef(crowd); crowdRef.current = crowd;
  const cx = frame.center.x, cy = frame.center.y, cz = frame.center.z, R = frame.radius;
  const home = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera; const t = Math.tan(THREE.MathUtils.degToRad(persp.fov) / 2);
    if(readerAnchors) return readerView(freeW,freeH,persp.fov,readerAnchors);
    const H = Math.max(1, size.height);
    const vf = 2 * Math.atan(t * (freeH / H)), hf = 2 * Math.atan(t * (freeW / H));
    // The enclosing sphere includes the stern gear, keel nodes, both deck edges
    // and their labels, so it already carries a margin at every aspect ratio.
    const dist = (R * 0.94) / Math.sin(Math.min(vf, hf) / 2);
    const target = new THREE.Vector3(cx, cy, cz);
    return { target, cam: target.clone().add(VIEW_DIR.clone().multiplyScalar(dist)) };
  }, [readerAnchors,camera, size.height, freeW, freeH, cx, cy, cz, R]);
  // Intro glide, Reset, and re-fit when the view's size or free area changes (only while the camera is at home).
  const atHome = useRef(true);
  useEffect(() => { atHome.current = true; goal.current = home; }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (atHome.current) goal.current = home; }, [home]);
  useEffect(()=>{
    if(!readerAnchors || following) return;
    const pos = focus ? nodePositions(nodes,docked).get(focus)?.pos : undefined;
    atHome.current=!pos;
    goal.current=pos ? readerView(freeW,freeH,(camera as THREE.PerspectiveCamera).fov,readerAnchors,pos) : home;
    if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches && ctl.current){
      camera.position.copy(goal.current.cam);ctl.current.target.copy(goal.current.target);ctl.current.update();goal.current=null;
    }
  },[readerAnchors,following,focus,freeW,freeH,nodes,docked,camera,home,resetKey]);
  useEffect(() => { if (resetKey) setAuto(!readerAnchors); }, [resetKey,readerAnchors]);
  useEffect(() => {
    if (readerAnchors || !focus) return; const pl = nodePositions(nodes, docked).get(focus); if (!pl) return;
    const dir = camera.position.clone().sub(pl.pos).setY(0).normalize();
    // Narrow (phone) screens see less sideways, so step back further to keep neighbours in view.
    // Far enough to keep the neighbouring parts and some deck in view around the selected part.
    // The view leans a third of the way back towards the ship's centre and stays fairly level, so the selected part
    // is close but the ship and both decks stay in view instead of a deck filling the screen.
    const back = 15 * Math.max(1, 1.3 / Math.max(0.3, size.width / Math.max(1, size.height))) * crowdRef.current;
    const target = pl.pos.clone().lerp(new THREE.Vector3(cx, cy, cz), 0.3);
    goal.current = { target, cam: target.clone().add(dir.multiplyScalar(back)).add(new THREE.Vector3(0, back * 0.28, 0)) };
    atHome.current = false; setAuto(false);
  }, [focus, nodes, docked, camera]); // eslint-disable-line react-hooks/exhaustive-deps
  // Attack path replay: chase the travelling arrow heads, slowly circling, until the user takes the camera
  // (then wait for the next step).
  const grabbed = useRef<number | null>(null);
  useEffect(() => { if (following) { atHome.current = false; setAuto(false); } else grabbed.current = null; }, [following]);
  useFrame((_, d) => {
    const f = follow?.current; const c0 = ctl.current;
    if (following && f?.active && c0 && grabbed.current !== f.step) {
      const dir = camera.position.clone().sub(c0.target).setY(0);
      if (dir.lengthSq() < 1e-4) dir.set(VIEW_DIR.x, 0, VIEW_DIR.z);
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.min(d, 0.05) * 0.12);
      const phone = Math.max(1, 1.3 / Math.max(0.3, size.width / Math.max(1, size.height)));
      // A slow, wide chase: the arrow stays in view together with the ship and both decks, never a deck filling the screen.
      const back = THREE.MathUtils.clamp(17 + f.span * 1.2, 18, 30) * phone * crowdRef.current;
      const target = f.target.clone().lerp(new THREE.Vector3(cx, cy, cz), 0.4);
      goal.current = readerAnchors ? readerView(size.width,size.height,(camera as THREE.PerspectiveCamera).fov,readerAnchors,f.target) :
        { target, cam: target.clone().add(dir.multiplyScalar(back)).add(new THREE.Vector3(0, back * 0.3, 0)) };
    }
    const g = goal.current; const c = ctl.current; if (!g || !c) return;
    const a = 1 - Math.exp(-4.3 * Math.min(d, 0.075));
    camera.position.lerp(g.cam, a); c.target.lerp(g.target, a); c.update();
    if (camera.position.distanceTo(g.cam) < 0.03 && c.target.distanceTo(g.target) < 0.03) goal.current = null;
  });
  return (
    <OrbitControls ref={ctl} makeDefault enableDamping dampingFactor={0.08} enabled={interactive} enablePan={interactive}
      autoRotate={!following&&(rotate??auto)} autoRotateSpeed={interactive ? 0.19 : 0.36} minDistance={4} maxDistance={readerAnchors ? 140 : 60} minPolarAngle={0.2} maxPolarAngle={Math.PI / 2.05}
      onStart={() => { stopRotation?.(); goal.current = null; atHome.current = false; setAuto(false); if (follow?.current.active) grabbed.current = follow.current.step; }} />
  );
}
