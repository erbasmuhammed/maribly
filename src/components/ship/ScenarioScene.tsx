// Family-specific hypothetical replay. 1 scene unit = 40 m; ships are enlarged for readability.
// GNSS retains its original real/displayed position model. Other families show the corresponding
// target deception, lost input/link, altered control, unavailable service or data disclosure.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { zoomSafeEvents, zoomSafeResize } from "./zoomSafe";
import { useUiZoom, zoomDpr } from "@/lib/uiScale";
import { Line } from "@react-three/drei";
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { buildHull, buildLivery } from "./hull";
import { EstonianFlag } from "./Flag";
import { vesselParts } from "./Seascape";
import { SCENE_SUN, ScenarioSea, type SeaMark, type WakeShip } from "./ScenarioSea";
import { CourseArrow, LinkBeam, Rings, SensorCone, Spray, useHologram } from "./ScenarioFx";
import { AdaptiveReplayResolution, ReplayTrail, ScenarioMotion, VesselPose } from "./ScenarioMotion";
import { M, OTHER_SHIFT, SHIP_LEN, toX, toZ } from "./replayTrail";
import { useScenarioFrame } from "./scenarioFrame";
import { useT } from "@/lib/i18n";
import { useDaylight } from "@/lib/daylight";
import { GNSS_SCENARIO, scenarioDefinition, scenarioState, type ScenarioKind, type ReplayState } from "@/lib/scenario";
import { scenarioExperience, type ScenarioBranch } from "@/lib/scenarioExperience";

const PAL = {
  dark: { bg: "#071723", water: "#0d3047", grid: "#1d4a66", track: "#cfe3ee", own: "#e8eef2", accent: "#f08a4b", ghost: "#4fd1ff", other: "#9aa9b5", otherAccent: "#c9534a", label: "rgba(7,23,35,.82)", text: "#e6f1f6" },
  light: { bg: "#dceaf2", water: "#5b8fb0", grid: "#7fa8c2", track: "#ffffff", own: "#ffffff", accent: "#e0662a", ghost: "#0a8fc7", other: "#56656f", otherAccent: "#b23b32", label: "rgba(255,255,255,.88)", text: "#10202c" },
};
type Pal = (typeof PAL)["dark"];

/** The own ship: the Ship page's vessel, painted. Hull in the scenario's accent colour, white upperworks with
 * dark window bands, a funnel band in the accent, deck containers, a turning radar scanner and the ensign. */
function ownGeometry() { const h = buildHull(); h.rail.dispose(); return { hull: h.hull, deck: h.deck, ...buildLivery() }; }
function disposeOwn(g: ReturnType<typeof ownGeometry>) { for (const x of [g.hull, g.deck, g.white, g.dark, g.accent, g.steel, ...g.boxes]) x.dispose(); }
const Vessel = memo(function Vessel({ color, accent, dark, flag = false }: { color: string; accent: string; dark: boolean; flag?: boolean }) {
  const g = useMemo(ownGeometry, []);
  useEffect(() => () => disposeOwn(g), [g]);
  const scanner = useRef<THREE.Mesh>(null);
  useFrame((st) => { if (scanner.current) scanner.current.rotation.y = st.clock.elapsedTime * 2.4; });
  const s = SHIP_LEN / 14;
  return (
    <group scale={[s, s, s]}>
      <mesh geometry={g.hull}><meshStandardMaterial color={accent} roughness={0.55} /></mesh>
      <mesh geometry={g.deck}><meshStandardMaterial color={dark ? "#74838d" : "#9fb0ba"} roughness={0.8} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.white}><meshStandardMaterial color={color} roughness={0.5} /></mesh>
      <mesh geometry={g.dark}><meshStandardMaterial color="#17242e" roughness={0.4} /></mesh>
      <mesh geometry={g.accent}><meshStandardMaterial color={accent} roughness={0.5} /></mesh>
      <mesh geometry={g.steel}><meshStandardMaterial color="#c6d0d6" roughness={0.45} metalness={0.3} /></mesh>
      {g.boxes.map((b, i) => <mesh key={i} geometry={b}><meshStandardMaterial color={["#2f6f95", "#3f8f8a", "#c9a14a"][i]!} roughness={0.75} flatShading /></mesh>)}
      <mesh ref={scanner} position={[-3.3, 3.2, 0]}><boxGeometry args={[1.1, 0.1, 0.14]} /><meshStandardMaterial color="#e9eef1" roughness={0.4} /></mesh>
      {[-1,1].map(side=><group key={side} position={[-3.3,2.95,side*.73]}>
        <mesh><sphereGeometry args={[.092,8,6]}/><meshBasicMaterial color={side>0?"#51edb0":"#ff593e"} toneMapped={false}/></mesh>
      </group>)}
      <mesh position={[-3.3,3.55,0]}><cylinderGeometry args={[.027,.04,.68,6]}/><meshStandardMaterial color="#dbe9ef"/></mesh>
      <mesh position={[-3.3,3.92,0]}><sphereGeometry args={[.083,8,6]}/><meshBasicMaterial color="#fff4cc" toneMapped={false}/></mesh>
      {flag && <EstonianFlag position={[-6.8, 0.93, 0]} scale={1.7} />}
    </group>
  );
});

/** The own ship as a screen shows it: the same shape as a hologram, standing on a marker ring. */
const GhostVessel = memo(function GhostVessel({ color }: { color: string }) {
  const g = useMemo(ownGeometry, []);
  useEffect(() => () => disposeOwn(g), [g]);
  const holo = useHologram(color);
  const s = SHIP_LEN / 14;
  return <>
    <group scale={[s, s, s]}>{[g.hull, g.deck, g.white, g.dark, ...g.boxes].map((x, i) => <mesh key={i} geometry={x} material={holo} renderOrder={5} />)}</group>
    <Rings radius={SHIP_LEN * 0.72} color={color} fill={0.05} count={2} speed={0.25} opacity={0.8} />
  </>;
});

// ---------- label declutter ----------
// Every caption registers here; once per frame they are projected to the screen and, in priority order, pushed
// up (or down, for captions that hang below their object) until they no longer overlap one already placed.
type LabelEntry = { hang: boolean; prio: number; offset: number };
const LabelRegistry = createContext<Map<THREE.Sprite, LabelEntry> | null>(null);

function Declutter({ registry }: { registry: Map<THREE.Sprite, LabelEntry> }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const P = camera.projectionMatrix.elements;
    const items: { sp: THREE.Sprite; e: LabelEntry; x: number; y: number; w: number; h: number }[] = [];
    registry.forEach((e, sp) => {
      if (!sp.visible || !sp.parent) return;
      sp.getWorldPosition(v).project(camera);
      if (v.z > 1 || v.z < -1) return;
      const h = sp.scale.y * P[5]! * size.height / 2, w = sp.scale.x * P[0]! * size.width / 2;
      items.push({ sp, e, x: (v.x + 1) / 2 * size.width, y: (1 - v.y) / 2 * size.height, w, h });
    });
    items.sort((a, b) => b.e.prio - a.e.prio);
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    const PAD = 5;
    for (const [rank,it] of items.entries()) {
      // Keep the contact message visible without stacking four labels over one hull.
      const muted = (rank>0 && items[0]!.e.prio>=20) || (size.width<520 && (rank>1 || (items[0]!.e.prio>=15&&rank>0))) || it.x < -5 || it.x > size.width+5;
      (it.sp.material as THREE.SpriteMaterial).opacity=muted?0:1;
      if(muted)continue;
      const dir = it.e.hang ? 1 : -1; // screen y grows downwards
      let shift = 0;
      // keep the caption inside the canvas horizontally (narrow phone views cut long captions otherwise)
      const left = it.x - it.w / 2, right = it.x + it.w / 2;
      const dx = left < 4 ? 4 - left : right > size.width - 4 ? size.width - 4 - right : 0;
      const rect = () => { const top = it.e.hang ? it.y + shift : it.y - it.h - shift; return { l: it.x + dx - it.w / 2, r: it.x + dx + it.w / 2, t: top, b: top + it.h }; };
      for (let k = 0; k < 8; k++) {
        const r = rect();
        const hit = placed.find((q) => r.l < q.r + PAD && r.r > q.l - PAD && r.t < q.b + PAD && r.b > q.t - PAD);
        if (!hit) break;
        shift += dir < 0 ? r.b - (hit.t - PAD) : (hit.b + PAD) - r.t;
      }
      const bounds=rect();
      if(bounds.t<4 || bounds.b>size.height-4){(it.sp.material as THREE.SpriteMaterial).opacity=0;continue;}
      placed.push(bounds);
      it.e.offset += (shift - it.e.offset) * 0.25; // ease so captions glide instead of jumping
      it.sp.center.y = it.e.hang ? 1 + it.e.offset / it.h : -it.e.offset / it.h;
      it.sp.center.x = 0.5 - dx / it.w;
    }
  });
  return null;
}

/** Constant-size text tag drawn on a canvas texture (no DOM inside the canvas). `prio` decides who keeps its
 * place when captions overlap (ships first). */
function Label({ text, pal, tone, lift = 4, hang = false, prio = 5 }: { text: string; pal: Pal; tone: string; lift?: number; hang?: boolean; prio?: number }) {
  const registry = useContext(LabelRegistry);
  const sprite = useRef<THREE.Sprite>(null);
  // Captions are written in English and translated here; dynamic ones arrive already translated (no key → unchanged).
  const tr = useT();
  const width=useThree(state=>state.size.width);
  text = width<520 && prio===10?"A":width<520 && prio===9?"B":tr(text);
  useEffect(() => {
    const sp = sprite.current; if (!sp || !registry) return;
    registry.set(sp, { hang, prio, offset: 0 });
    return () => { registry.delete(sp); };
  }, [registry, hang, prio]);
  const tex = useMemo(() => {
    const px = 2, fs = 22 * px, pad = 10 * px, bar = 5 * px;
    const c = document.createElement("canvas"); const g = c.getContext("2d")!;
    g.font = `500 ${fs}px Inter, system-ui, sans-serif`;
    const w = Math.ceil(g.measureText(text).width) + pad * 2 + bar, h = fs + pad * 1.4;
    c.width = w; c.height = h;
    g.font = `500 ${fs}px Inter, system-ui, sans-serif`;
    g.fillStyle = pal.label; g.beginPath(); g.roundRect(0, 0, w, h, 10 * px); g.fill();
    g.fillStyle = tone; g.fillRect(0, 0, bar, h);
    g.fillStyle = pal.text; g.textBaseline = "middle"; g.fillText(text, bar + pad, h / 2 + px);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return { t, aspect: w / h };
  }, [text, pal, tone]);
  useEffect(() => () => tex.t.dispose(), [tex]);
  const hgt = width<520 ? 0.052 : 0.045;
  // One Vector2 per label: a new object on every render would reset the declutter offset each frame.
  const center = useMemo(() => new THREE.Vector2(0.5, hang ? 1 : 0), [hang]);
  return (
    <sprite ref={sprite} position={[0, lift, 0]} scale={[hgt * tex.aspect, hgt, 1]} center={center} renderOrder={10}>
      <spriteMaterial map={tex.t} sizeAttenuation={false} depthTest={false} transparent />
    </sprite>
  );
}

/** The other vessel in its own livery: a container ship with a navy hull and mixed boxes. As `ghost` it is the
 * false target a screen shows: the same ship as a hologram on a marker ring. */
const OtherShip = memo(function OtherShip({ ghost }: { ghost?: string }) {
  const p = useMemo(() => vesselParts("container"), []);
  useEffect(() => () => { p.hull.dispose(); p.white.dispose(); p.cargo.forEach((c) => c.g.dispose()); }, [p]);
  const holo = useHologram(ghost ?? "#ffffff");
  const k = SHIP_LEN / p.L * 0.88;
  if (ghost) return <>
    <group scale={[k, k * 1.15, k * 1.15]}>{[p.hull, p.white, ...p.cargo.map((c) => c.g)].map((x, i) => <mesh key={i} geometry={x} material={holo} renderOrder={5} />)}</group>
    <Rings radius={SHIP_LEN * 0.72} color={ghost} fill={0.05} count={2} speed={0.25} opacity={0.8} />
  </>;
  return <group scale={[k, k * 1.15, k * 1.15]}>
    <mesh geometry={p.hull}><meshStandardMaterial color="#1d3a5c" roughness={0.6} flatShading /></mesh>
    <mesh geometry={p.white}><meshStandardMaterial color="#eef2f5" roughness={0.55} flatShading /></mesh>
    {p.cargo.map((c, i) => <mesh key={i} geometry={c.g}><meshStandardMaterial color={c.c} roughness={0.75} flatShading /></mesh>)}
  </group>;
});

type CameraMode = "Follow"|"Bridge"|"Top-down"|"Target"|"Free";
function Follow({ mode, kind, zoom, yaw, pitch, branch, encounter }: { mode:CameraMode; kind: ScenarioKind; zoom: number; yaw: number; pitch: number; branch: ScenarioBranch; encounter: boolean }) {
  const frame = useScenarioFrame();
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3());
  const first = useRef(true);
  const lastTime = useRef(0);
  const vectors = useMemo(() => ({ base: new THREE.Vector3(-0.03, 0.4, 0.92).normalize(), dir: new THREE.Vector3(), aim: new THREE.Vector3(), own: new THREE.Vector3(), want: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  useEffect(() => { first.current = true; }, [kind, branch]);
  useFrame((_, delta) => {
    const s = frame.current.state, t = s.t;
    const aspect = size.width / Math.max(1, size.height);
    const ox = toX(s.own.x) - SHIP_LEN * (aspect < 1.3 ? 2.2 : 1.8), tx = toX(s.other.x) + OTHER_SHIFT + SHIP_LEN * 2.6;
    // How far ahead the frame reaches before the oncoming vessel is near. Families whose cue sits on that vessel
    // (its AIS track, a camera's detection, a false target beside it) look further ahead, so the cue is in view.
    const paired = encounter && mode==="Follow" && ["traffic","radar","vision","fusion"].includes(scenarioExperience(kind).instrument);
    const reveal = paired ? THREE.MathUtils.smoothstep(t / scenarioDefinition(kind).duration, 0.02, scenarioExperience(kind).timing[0]) : 0;
    const ahead = paired ? 1.15 : 0.84;
    // The oncoming vessel sails nearer the camera, where the same distance covers more of the picture: leave it
    // room on its side of the frame.
    const extent=tx+(encounter?Math.max(0,tx-ox)*0.16:0);
    const far = THREE.MathUtils.lerp(Math.min(extent, ox + (aspect < 1.3 ? 40 : 56) * ahead), extent, reveal);
    const cx = (ox + far) / 2;
    const span = Math.max(27, far - ox);
    // Fit the span across the horizontal field of view from a fixed ~58° elevation.
    const vfov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov ?? 50);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const dist = Math.max(span / 2 / Math.tan(hfov / 2), (GNSS_SCENARIO.offset / M + 14) / 2 / Math.tan(vfov / 2)) * 1.08;
    // Default ≈23° elevation; the viewer can turn (yaw) and tilt (pitch) it.
    const base = vectors.base;
    const el0 = Math.asin(base.y) + reveal*0.26 + (mode==="Follow" && !paired ? 0.17 * THREE.MathUtils.smoothstep(s.progress,0.2,0.85) : 0), az0 = Math.atan2(base.x, base.z);
    const el = mode==="Top-down"?Math.PI*.49:THREE.MathUtils.clamp(el0 + pitch, THREE.MathUtils.degToRad(8), THREE.MathUtils.degToRad(84)), az = az0 + yaw;
    const dir = vectors.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    // Aim at the own ship's track, and between the two tracks once the oncoming vessel is in the frame (it sails
    // nearer the camera, so aiming at the own ship alone would push it to the bottom edge).
    const near = encounter ? Math.max(reveal,1 - THREE.MathUtils.smoothstep(tx - ox, 44, 96)) : 0;
    const aim = vectors.aim.set(cx, 0, toZ(s.own.y) + (toZ(s.other.y) - toZ(s.own.y)) * 0.5 * near + (aspect < 1.3 ? 0.5 : 0));
    // Zooming in (zoom < 1) moves closer and drifts the aim towards the own ship, which carries the story.
    aim.lerp(vectors.own.set(toX(s.own.x) + SHIP_LEN, 0, toZ(s.own.y)), THREE.MathUtils.clamp((1 - zoom) / 0.7, 0, 1));
    // Narrow views start a little closer: the encounter otherwise sits in a thin strip with open water below.
    // (A narrow view is already close: closing in further would cut the ships off at its sides.)
    const incidentFocus = mode==="Follow"&&(branch === "escalation" || kind === "gnss_spoofing") ? 1 - (aspect < 1.3 ? 0.1 : 0.26) * THREE.MathUtils.smoothstep(s.t / scenarioDefinition(kind).duration, 0.72, 0.9) : 1;
    const want = vectors.want.copy(aim).addScaledVector(dir, dist * zoom * incidentFocus * (aspect < 1.3 && !paired ? 0.93 : 1));
    // Scrubbing or changing family must not leave the new ship off-screen while the old camera catches up.
    const jump = Math.abs(t - lastTime.current) > 5; lastTime.current = t;
    const k = first.current || jump || delta>.3 ? 1 : 1 - Math.exp(-5 * delta); first.current = false;
    // Look past the ships rather than straight at them: the camera keeps its height over the encounter (so
    // sideways distances stay readable) but tips up until the horizon, the coast and a band of sky are in view,
    // with the ships in the lower half. A steep (near top-down) view looks straight at the ships again.
    const lift = THREE.MathUtils.degToRad(6) * (1 - THREE.MathUtils.smoothstep(el, THREE.MathUtils.degToRad(36), THREE.MathUtils.degToRad(62)));
    const axis = Math.max(el * 0.62, el - lift); // a low view tips up less: it already shows the horizon
    const height = want.y, reach = height / Math.tan(axis), flat = Math.hypot(dir.x, dir.z) || 1;
    const look = vectors.look.set(want.x - dir.x / flat * reach, 0, want.z - dir.z / flat * reach);
    if(mode==="Bridge" || (mode==="Target"&&encounter)){
      const onboard=mode==="Bridge", sign=onboard?1:-1;
      const pos=onboard?s.own:s.other, heading=onboard?THREE.MathUtils.degToRad(s.headingError):0;
      const dx=Math.cos(heading)*sign,dz=Math.sin(heading)*sign;
      const px=toX(pos.x)+(onboard?0:OTHER_SHIFT),pz=toZ(pos.y);
      want.set(px-dx*1.65,2.1*zoom+.55,pz-dz*1.65);
      look.set(px+dx*18,.6,pz+dz*18);
    }else if(mode==="Free"){
      aim.set(toX(s.own.x),0,toZ(s.own.y));
      want.copy(aim).addScaledVector(dir,zoom*32);look.copy(aim);
    }
    camera.position.lerp(want, k);
    target.current.lerp(look, k);
    camera.lookAt(target.current);
  });
  return null;
}

function World({ mode, kind, t, pal, dark, zoom, yaw: camYaw, pitch: camPitch, day, branch }: { mode:CameraMode; kind: ScenarioKind; t: number; pal: Pal; dark: boolean; zoom: number; yaw: number; pitch: number; day: number; branch: ScenarioBranch }) {
  const s = scenarioState(kind, t, branch);
  const frame = useScenarioFrame();
  const def = scenarioDefinition(kind);
  const experience = scenarioExperience(kind);
  const grounding = branch === "escalation" && experience.escalation?.incident === "grounding";
  const encounter = !grounding && (branch === "escalation" && experience.escalation?.incident !== "stop" || experience.view === "sea" || ["vision", "traffic", "radar", "fusion", "clock", "alarm"].includes(experience.instrument));
  const otherStart = useMemo(() => scenarioState(kind, 0, branch).other.x, [kind, branch]);
  const end = useMemo(() => scenarioState(kind, def.duration, branch), [kind, def.duration, branch]);
  const planned = useMemo<[number, number, number][]>(() => kind === "control_loss" && grounding ? [[toX(0) - 10, 0.04, 0], [toX(end.own.x * 0.4), 0.04, 0], [toX(end.own.x), 0.04, toZ(-560)]] : [[toX(0) - 10, 0.04, 0], [toX(otherStart), 0.04, 0]], [kind, grounding, end.own.x, otherStart]);
  const otherTrack = useMemo<[number, number, number][]>(() => [[toX(otherStart), 0.04, toZ(s.other.y)], [toX(0) - 10, 0.04, toZ(s.other.y)]], [otherStart, s.other.y]);
  const wakes = useMemo<{ own: WakeShip; other: WakeShip }>(() => ({ own: { x: 0, z: 0, yaw: 0, len: SHIP_LEN, speed: 0 }, other: { x: 0, z: 0, yaw: Math.PI, len: SHIP_LEN, speed: 0, on: true } }), []);
  // The ocean shades the shoal and the foam of a contact itself; these follow the replay every frame.
  const shoalAt = useMemo(() => ({ x: toX(end.own.x) + SHIP_LEN / 2, z: toZ(end.own.y) }), [end.own.x, end.own.y]);
  const marks = useMemo<{ shoal: SeaMark; impact: SeaMark }>(() => ({ shoal: { x: 0, z: 0, radius: 4.6, amount: 0, progress: 0 }, impact: { x: 0, z: 0, radius: 1, amount: 0, progress: 0 } }), []);
  useFrame(() => {
    const { state: st, next } = frame.current;
    Object.assign(wakes.own, { x: toX(st.own.x), z: toZ(st.own.y), yaw: -THREE.MathUtils.degToRad(st.headingError), bend: THREE.MathUtils.clamp((st.headingError-next.headingError)*0.32,-0.09,0.09), speed: Math.hypot(next.own.x - st.own.x, next.own.y - st.own.y)/Math.max(0.001,next.t-st.t) });
    Object.assign(wakes.other, { x: toX(st.other.x) + OTHER_SHIFT, z: toZ(st.other.y), speed: encounter ? Math.abs(next.other.x - st.other.x) : 0, on: encounter });
    Object.assign(marks.shoal, { x: shoalAt.x, z: shoalAt.z, amount: grounding ? 1 : 0 });
    Object.assign(marks.impact, { x: toX(st.own.x) + SHIP_LEN / 2, z: toZ(st.own.y), progress: st.incidentProgress, amount: st.impact ? (grounding ? 0.55 : 1) : 0 });
  }, -1);
  const impact = s.impact;
  const split = s.showOwnGhost;
  const gap = Math.hypot(toX(s.own.x) - toX(s.other.x) - OTHER_SHIFT, toZ(s.own.y) - toZ(s.other.y));
  return (
    <>
      {/* Key light from the viewer's side so the ships' near sides are lit; the low sun rims them from beyond. */}
      <directionalLight position={[-45, 60, 55]} intensity={0.75 + 0.6 * day} color={day < 0.5 ? "#cfe0ff" : "#fff6e6"} />
      <directionalLight position={[SCENE_SUN.x * 100, SCENE_SUN.y * 100 + 25, SCENE_SUN.z * 100]} intensity={0.55} color="#ffe9c4" />
      <directionalLight position={[70, 30, 40]} intensity={0.35} />
      <ScenarioSea dark={dark} day={day} xRange={[toX(0), toX(otherStart)]} zOther={toZ(s.other.y)} own={wakes.own} other={wakes.other} shoal={marks.shoal} impact={marks.impact} />
      {grounding && <Shoal x={shoalAt.x} z={shoalAt.z} pal={pal} />}

      {/* Planned track (what the ship thinks it follows) and the oncoming vessel's track */}
      <Line points={planned} color={pal.track} lineWidth={1.3} dashed dashSize={2} gapSize={1.4} transparent opacity={0.75} />
      {encounter && <Line points={otherTrack} color={pal.other} lineWidth={1.1} dashed dashSize={1.5} gapSize={1.5} transparent opacity={0.65} />}
      <ReplayTrail kind={kind} branch={branch} color={pal.accent} />

      {/* Spoofed position shown to the autonomy */}
      {split && <VesselPose pose="shown">
        <GhostVessel color={pal.ghost} />
        <Label text="GNSS" pal={pal} tone={pal.ghost} />
      </VesselPose>}
      {split && <Line points={[[toX(s.shown.x), 0.6, toZ(s.shown.y)], [toX(s.own.x), 0.6, toZ(s.own.y)]]} color={pal.otherAccent} lineWidth={1.5} dashed dashSize={0.6} gapSize={0.5} />}

      {/* AIS/radar deception moves the displayed traffic target, never the real vessel. */}
      {s.showTargetGhost && <>
        <VesselPose pose="target">
          {kind==="radar_deception"?<><Rings radius={4.5} color="#7effc0" fill={0.14} count={3} speed={0.55}/><Line points={[[-2,0.3,0],[0,0.3,1.3],[2,0.3,0],[0,0.3,-1.3],[-2,0.3,0]]} color="#a8fcd5" lineWidth={2.2}/></>:<><OtherShip ghost={pal.ghost} /><Line points={[[4.8,0.22,0],[-3.4,0.22,-2.1],[-3.4,0.22,2.1],[4.8,0.22,0]]} color={pal.ghost} lineWidth={2} dashed dashSize={0.7} gapSize={0.32}/></>}
          <Label text={kind==="radar_deception"?"Radar echo":"AIS target"} pal={pal} tone={pal.ghost} />
        </VesselPose>
        <Line points={[[toX(s.targetShown.x) + OTHER_SHIFT, 0.6, toZ(s.targetShown.y)], [toX(s.other.x) + OTHER_SHIFT, 0.6, toZ(s.other.y)]]} color={pal.otherAccent} lineWidth={1.5} dashed dashSize={0.6} gapSize={0.5} />
      </>}

      {/* Real ship */}
      <VesselPose pose="own" grounding={grounding}>
        <Vessel color={pal.own} accent={pal.accent} dark={dark} flag />
        <Label text={split ? "Real position" : "Own ship (autonomous)"} pal={pal} tone={pal.accent} prio={10} />
      </VesselPose>

      {/* Oncoming vessel (sails west) */}
      {encounter && <VesselPose pose="other" grounding={grounding}>
        <OtherShip />
        {def.mode !== "model" && <Label text={s.t > def.onset && def.mode === "blind" && kind !== "gnss_jamming" ? "Real vessel — scene ground truth" : "Oncoming vessel"} pal={pal} tone={pal.otherAccent} prio={9} />}
      </VesselPose>}

      {impact && <Impact x={toX(s.own.x) + SHIP_LEN / 2} z={toZ(s.own.y)} progress={s.incidentProgress} pal={pal} grounding={grounding} />}
      {s.incident === "near_miss" && <>
        <Line points={[[toX(s.own.x), 0.25, toZ(s.own.y)], [toX(s.other.x) + OTHER_SHIFT, 0.25, toZ(s.other.y)]]} color={pal.otherAccent} lineWidth={1.6} dashed dashSize={0.4} gapSize={0.3} />
        <group position={[(toX(s.own.x) + toX(s.other.x) + OTHER_SHIFT) / 2, 0, toZ((s.own.y + s.other.y) / 2)]}>
          <Rings radius={gap / 2 + SHIP_LEN * 0.7} color={pal.otherAccent} fill={0.08} count={3} speed={0.5} y={0.1} />
          <group position={[0, 1, 0]}><Label text="Unsafe close encounter" pal={pal} tone={pal.otherAccent} lift={2.3} prio={15} /></group>
        </group>
      </>}
      {kind !== "gnss_spoofing" && <SystemEffect kind={kind} state={s} pal={pal} />}
      <Follow mode={mode} kind={kind} zoom={zoom} yaw={camYaw} pitch={camPitch} branch={branch} encounter={encounter} />
    </>
  );
}

const MAST: [number, number, number] = [-1.1, 2.3, 0];

// Equipment is represented by cues on and around the ships, never floating oversized laptops or servers.
// Detailed mechanisms live in the instrument view, separate from the physical sea scale. Every cue rides with
// its ship each frame (VesselPose), so it never trails behind the hull between panel updates.
function SystemEffect({ kind, state: s, pal }: { kind: ScenarioKind; state: ReplayState; pal: Pal }) {
  const e = scenarioExperience(kind);
  const fix=useMemo(()=>scenarioState(kind,scenarioDefinition(kind).duration*scenarioExperience(kind).timing[0],s.branch),[kind,s.branch]);
  const bad = s.progress > 0, tone = bad ? pal.otherAccent : pal.ghost;
  // Satellite positioning: the circle the ship could be anywhere inside grows as the fix is lost.
  if (kind === "gnss_jamming") return <>
    {bad&&<group position={[toX(fix.own.x),.24,toZ(fix.own.y)]}><Rings radius={1.6} color={pal.ghost} speed={0} count={1} broken/><Label text="Last fix" tone={pal.ghost} pal={pal} lift={1.8}/></group>}
    <VesselPose pose="level">
    <Rings radius={2 + s.progress * 9} color={tone} fill={bad ? 0.12 : 0.05} count={bad ? 4 : 2} speed={bad ? 0.5 : 0.2} />
    <Label text={bad ? "Position uncertainty growing" : "Satellite fix"} pal={pal} tone={tone} lift={2.6} />
  </VesselPose></>;
  // AIS: the other vessel's reports ping outwards while they arrive; a stale track is a fading, broken circle.
  if (kind === "ais_disruption") return bad ? <group position={[toX(fix.other.x)+OTHER_SHIFT,0.2,toZ(fix.other.y)]}>
    <Rings radius={3.6} color={tone} opacity={Math.max(.32,1-s.progress*.68)} fill={.05} count={2} speed={0} broken/>
    <Label text="AIS track stale" pal={pal} tone={tone} lift={2.5}/>
  </group> : <VesselPose pose="otherLevel">
    <Rings radius={3.6} color={pal.ghost} fill={.05} count={2} speed={.4}/>
    <Label text="AIS track live" pal={pal} tone={tone} lift={2.5}/>
  </VesselPose>;
  if (e.instrument === "vision") {
    const range = kind === "sensor_disruption" ? 20 * (1 - s.progress * 0.8) : 20;
    return <>
      <VesselPose pose="level"><group position={[SHIP_LEN / 2, 0, 0]}>{bad&&kind==="sensor_disruption"&&<><Line points={[[0,0.22,0],[18,0.22,5],[18,0.22,-5],[0,0.22,0]]} dashed dashSize={0.7} gapSize={0.45} color="#ff9465" lineWidth={1.8}/>{[6,8,10,12,14,16].map(x=><Line key={x} points={[[x,0.18,-x*.25],[x+2,0.18,x*.25]]} transparent opacity={x>=range ? .8 : .1} color="#ffc187" lineWidth={1.6}/>)}</>}<SensorCone range={range} color={tone} unreliable={bad} /></group></VesselPose>
      <VesselPose pose="otherLevel"><Label text={bad ? "Real vessel; detection unreliable" : "Vessel detected"} pal={pal} tone={tone} lift={3} /></VesselPose>
    </>;
  }
  if (e.instrument === "chart" && bad && s.branch === "direct") return <VesselPose pose="level">
    <Line points={[[3, 0.15, 0], [10, 0.15, -8 * s.progress], [23, 0.15, -8 * s.progress]]} color={pal.otherAccent} lineWidth={2.2} dashed dashSize={0.6} gapSize={0.4} />
    <group position={[23, 0, -8 * s.progress]}><CourseArrow length={1.4} color={pal.otherAccent} width={0.24} /></group>
    <group position={[12, 0, -8 * s.progress]}><Label text="Unsafe proposed route" pal={pal} tone={tone} lift={1} /></group>
  </VesselPose>;
  if (e.instrument === "link") return <VesselPose pose="level">
    <LinkBeam from={MAST} color={tone} down={bad} />
    <group position={[-5.5, 5.4, -7.5]}><Label text={bad ? "Remote link unavailable" : "Remote centre link"} pal={pal} tone={tone} lift={0.6} /></group>
  </VesselPose>;
  // Any other onboard function: a status ring around the ship (calm while normal, urgent once affected). When the
  // ship no longer steers the planned course, two arrows from the bow show the course asked for and the one made good.
  const off = Math.abs(s.headingError) > 0.4;
  if(kind==="sensor_spoofing")return <VesselPose pose="level">
    <Line points={[[0,.2,0],[12,.2,-3],[17,.2,0]]} color={pal.ghost} lineWidth={2} />
    <Line points={[[0,.2,0],[12,.2,3+6*s.progress],[17,.2,6*s.progress]]} color={tone} lineWidth={2} dashed dashSize={.65} gapSize={.35}/>
    <group position={[17,.22,6*s.progress]}><Rings radius={1.8} color={tone} count={2} speed={.5}/></group>
  </VesselPose>;
  return <>
    <VesselPose pose="level">
      <Rings radius={SHIP_LEN * 0.82} color={tone} fill={bad ? 0.09 : 0.04} count={bad ? 3 : 2} speed={bad ? 0.55 : 0.2} opacity={bad ? 0.62 : 0.38} />
      {off && <group position={[SHIP_LEN * 0.6, 0, 0]}><CourseArrow length={6.5} color={pal.track} opacity={0.5} width={0.16} /></group>}
    </VesselPose>
    {off && <VesselPose pose="own"><group position={[SHIP_LEN * 0.6, 0, 0]}><CourseArrow length={6.5} color={pal.otherAccent} /></group></VesselPose>}
  </>;
}

// x, z, size, turn: low rocks ahead of and around the place where the bow comes to rest (the origin)
const ROCKS: [number, number, number, number][] = [[3.4, -0.5, 1.0, 0.3], [1.9, 1.5, 0.65, 1.1], [4.6, 1.1, 0.55, 2.2], [1.4, -1.7, 0.5, 0.6], [5.6, -0.6, 0.4, 1.7], [-1.2, 1.9, 0.4, 2.9], [0.2, -2.3, 0.32, 0.9]];
/** The shoal: the ocean draws its sand and surf; here are the rocks that dry on it and the yellow marks round it. */
function Shoal({ x, z, pal }: { x: number; z: number; pal: Pal }) {
  return <group position={[x, 0, z]}>
    {ROCKS.map(([rx, rz, size, turn], i) => <mesh key={i} position={[rx, size * 0.12, rz]} rotation={[0, turn, 0]} scale={[size * 1.5, size * 0.38, size]}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={i % 2 ? "#8d8169" : "#a39478"} roughness={1} flatShading /></mesh>)}
    {[[-6.8, -3.4], [0.5, -4.4], [7, -2.6]].map(([bx, bz], i) => <group key={i} position={[bx!, 0, bz!]} scale={0.42}>
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.55, 0.65, 0.6, 12]} /><meshStandardMaterial color="#e8b923" roughness={0.6} /></mesh>
      <mesh position={[0, 1.3, 0]}><cylinderGeometry args={[0.08, 0.08, 1.7, 6]} /><meshStandardMaterial color="#e8b923" roughness={0.6} /></mesh>
      {[Math.PI / 4, -Math.PI / 4].map((r) => <mesh key={r} position={[0, 2.25, 0]} rotation={[0, 0, r]}><boxGeometry args={[0.8, 0.13, 0.13]} /><meshStandardMaterial color="#e8b923" roughness={0.6} /></mesh>)}
    </group>)}
    <Label text="Marked shoal / channel boundary" pal={pal} tone="#edc373" lift={2.5} />
  </group>;
}

function Impact({ x, z, progress, pal, grounding }: { x: number; z: number; progress: number; pal: Pal; grounding: boolean }) {
  // Water thrown up at the contact (the ocean adds the churned patch and the foam rings), with no unexplained
  // fireball. Deterministic when scrubbing.
  return <group position={[x, 0.2, z]}>
    <Spray progress={progress} color={grounding ? "#e6dcc0" : "#f1f8fb"} />
    <Label text={grounding ? "Grounding: hull on shoal" : "Collision: bow contact"} pal={pal} tone={pal.otherAccent} lift={3.4} prio={20} />
  </group>;
}
function SettleCamera({mode,zoom,yaw,pitch,time,idle}:{mode:CameraMode; zoom:number; yaw:number; pitch:number; time:number; idle:boolean}){
  const invalidate=useThree(s=>s.invalidate);
  useEffect(()=>{
    if(!idle)return;
    const end=performance.now()+800;
    let id=0;
    const draw=()=>{invalidate();if(performance.now()<end)id=requestAnimationFrame(draw);};
    draw();return ()=>cancelAnimationFrame(id);
  },[mode,zoom,yaw,pitch,time,idle,invalidate]);
  return null;
}
export default function ScenarioScene({ mode="Follow", playing=false, kind, t, playhead, dark, zoom = 1, yaw = 0, pitch = 0, branch = "direct" }: { mode?:CameraMode; playing?:boolean; kind: ScenarioKind; t: number; playhead?: RefObject<number>; dark: boolean; zoom?: number; yaw?: number; pitch?: number; branch?: ScenarioBranch }) {
  const [visible,setVisible]=useState(true);
  const surface=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=surface.current;
    if(!el||typeof IntersectionObserver==="undefined")return;
    const obs=new IntersectionObserver(([entry])=>setVisible(Boolean(entry?.isIntersecting)));obs.observe(el);return ()=>obs.disconnect();
  },[]);
  const pal = dark ? PAL.dark : PAL.light;
  const registry = useMemo(() => new Map<THREE.Sprite, LabelEntry>(), []);
  const day = Math.max(0.55, useDaylight()); // training encounters remain readable during the viewer's night
  const uiZoom = useUiZoom();
  const [pixelRatio, setPixelRatio] = useState<number | null>(null);
  const initialDpr = useMemo(() => zoomDpr([0.75, 1.5], uiZoom), [uiZoom]);
  return (
    <div ref={surface} className="absolute inset-0">
    <Canvas frameloop={visible&&playing?"always":"demand"} resize={zoomSafeResize} events={zoomSafeEvents} dpr={pixelRatio ?? initialDpr} camera={{ fov: 50, near: 0.5, far: 2000, position: [-60, 60, 80] }} gl={{ antialias: true }}>
      <SettleCamera mode={mode} zoom={zoom} yaw={yaw} pitch={pitch} time={t} idle={!playing&&visible}/>
      {visible&&playing&&<AdaptiveReplayResolution onChange={setPixelRatio} />}
      <ScenarioMotion kind={kind} t={t} playhead={playhead} branch={branch}>
        <LabelRegistry.Provider value={registry}>
          <World mode={mode} kind={kind} t={t} pal={pal} dark={dark} zoom={zoom} yaw={yaw} pitch={pitch} day={day} branch={branch} />
        </LabelRegistry.Provider>
        <Declutter registry={registry} />
      </ScenarioMotion>
    </Canvas></div>
  );
}
