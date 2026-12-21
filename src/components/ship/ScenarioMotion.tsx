import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { scenarioDefinition, scenarioState, type ScenarioKind } from "@/lib/scenario";
import type { ScenarioBranch } from "@/lib/scenarioExperience";
import { Motion, useScenarioFrame } from "./scenarioFrame";
import { createReplayTrail, updateReplayTrail, OTHER_SHIFT, toX, toZ } from "./replayTrail";

/** Read the replay clock once per WebGL frame. React only updates captions and topology at 10 Hz. */
export function ScenarioMotion({ kind, t, playhead, branch, children }: { kind: ScenarioKind; t: number; playhead?: RefObject<number> | undefined; branch: ScenarioBranch; children: ReactNode }) {
  const duration = scenarioDefinition(kind).duration;
  const frame = useMemo(() => ({ current: { state: scenarioState(kind, 0, branch), next: scenarioState(kind, 1, branch) } }), [kind, branch]);
  useFrame(() => {
    const at = playhead?.current ?? t;
    if (at === frame.current.state.t) return;
    frame.current.state = scenarioState(kind, at, branch);
    frame.current.next = scenarioState(kind, Math.min(duration, at + 1), branch);
  }, -2);
  return <Motion.Provider value={frame}>{children}</Motion.Provider>;
}

/** Move existing objects at display refresh rate, without rebuilding their geometry or the panel.
 * `level` and `otherLevel` follow a ship's position without its heading or motion (for cues lying on the water).
 * Real hulls also heave, roll and pitch a little in the swell; that idle motion runs on the render clock. */
export function VesselPose({ pose, grounding = false, children }: { pose: "own" | "other" | "shown" | "target" | "level" | "otherLevel"; grounding?: boolean; children: ReactNode }) {
  const frame = useScenarioFrame(), group = useRef<THREE.Group>(null);
  useFrame((st) => {
    const g = group.current;
    if (!g) return;
    const s = frame.current.state, now = st.clock.elapsedTime;
    // An aground or holed hull no longer rides the swell.
    const ride = s.impact ? 0.25 : 1;
    if (pose === "own") {
      g.position.set(toX(s.own.x), (s.impact ? -0.09 : 0) + Math.sin(now * 0.9) * 0.035 * ride, toZ(s.own.y));
      g.rotation.set((s.impact ? 0.06 : 0) + Math.sin(now * 0.7) * 0.02 * ride, -THREE.MathUtils.degToRad(s.headingError), (s.impact && grounding ? 0.045 : 0) + Math.sin(now * 0.9 + 1.2) * 0.012 * ride);
    } else if (pose === "level") {
      g.position.set(toX(s.own.x), 0, toZ(s.own.y));
    } else if (pose === "otherLevel") {
      g.position.set(toX(s.other.x) + OTHER_SHIFT, 0, toZ(s.other.y));
    } else if (pose === "other") {
      g.position.set(toX(s.other.x) + OTHER_SHIFT, Math.sin(now * 0.8 + 2) * 0.03 * ride, toZ(s.other.y));
      g.rotation.set(Math.sin(now * 0.6 + 1) * 0.016 * ride, Math.PI, (s.impact && !grounding ? -0.035 : 0) + Math.sin(now * 0.85) * 0.01 * ride);
    } else {
      const p = pose === "shown" ? s.shown : s.targetShown;
      g.position.set(toX(p.x) + (pose === "target" ? OTHER_SHIFT : 0), 0, toZ(p.y));
      g.rotation.set(0, pose === "target" ? Math.PI : 0, 0);
    }
  });
  return <group ref={group}>{children}</group>;
}

/** Allocate the full path once, then reveal segments and move just the current endpoint in-place. */
export function ReplayTrail({ kind, branch, color }: { kind: ScenarioKind; branch: ScenarioBranch; color: string }) {
  const frame = useScenarioFrame();
  const { size } = useThree();
  const path = useMemo(() => createReplayTrail(kind, branch, color), [kind, branch, color]);
  useEffect(() => { path.material.resolution.set(size.width, size.height); }, [path, size.width, size.height]);
  useEffect(() => () => { path.geometry.dispose(); path.material.dispose(); }, [path]);
  useFrame(() => updateReplayTrail(path, frame.current.state));
  return <primitive object={path.line} dispose={null} />;
}


/** Lower pixel work on sustained slow frames, with a floor and no oscillating quality changes. */
export function AdaptiveReplayResolution({ onChange }: { onChange: (dpr: number) => void }) {
  const { gl } = useThree();
  const sample = useRef({ seconds: 0, frames: 0, warmup: 0, stable:0, ceiling:0 });
  useFrame((_, delta) => {
    if (delta > 1) return; // ignore a tab-restoration gap, but still adapt at very low frame rates
    const s = sample.current;
    if(!s.ceiling)s.ceiling=gl.getPixelRatio();
    if (s.warmup < 0.75) { s.warmup += delta; return; }
    s.seconds += delta; s.frames++;
    if (s.seconds < 1) return;
    if (s.seconds / s.frames > 1 / 45 && gl.getPixelRatio() > 0.75) onChange(Math.max(0.75, gl.getPixelRatio() * 0.8));
    s.stable=s.frames/s.seconds>56?s.stable+1:0;
    if(s.stable>=6 && gl.getPixelRatio()<s.ceiling){onChange(Math.min(s.ceiling,gl.getPixelRatio()+.1));s.stable=0;}
    s.seconds = 0; s.frames = 0;
  });
  return null;
}
