import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { GNSS_SCENARIO, scenarioDefinition, scenarioState, type ReplayState, type ScenarioKind } from "@/lib/scenario";
import type { ScenarioBranch } from "@/lib/scenarioExperience";

export const M = 40;
export const SHIP_LEN = 6.4; // drawn length of a ship in scene units: enlarged about 3× against the 40 m unit, for readability
const X0 = GNSS_SCENARIO.ownSpeed * GNSS_SCENARIO.duration / M;
export const toX = (x: number) => x / M - X0;
export const toZ = (y: number) => -y / M;
export const OTHER_SHIFT = SHIP_LEN * 0.95;

export function createReplayTrail(kind: ScenarioKind, branch: ScenarioBranch, color: string) {
  const duration = scenarioDefinition(kind).duration;
  const points: number[] = [];
  for (let at = 0; at < duration; at += 6) {
    const p = scenarioState(kind, at, branch).own;
    points.push(toX(p.x), 0.05, toZ(p.y));
  }
  const end = scenarioState(kind, duration, branch).own;
  points.push(toX(end.x), 0.05, toZ(end.y));
  const geometry = new LineGeometry();
  geometry.setPositions(points);
  const material = new LineMaterial({ color, linewidth: 2.4 });
  const line = new Line2(geometry, material);
  line.frustumCulled = false;
  return { points, geometry, material, line, previous: 0 };
}

export function updateReplayTrail(path: ReturnType<typeof createReplayTrail>, s: ReplayState) {
  const segment = Math.min(path.points.length / 3 - 2, Math.floor(s.t / 6));
  const end = path.geometry.getAttribute("instanceEnd") as THREE.InterleavedBufferAttribute;
  // Restore a former endpoint before seeking, restarting or advancing to a different segment.
  const old = (path.previous + 1) * 3;
  end.setXYZ(path.previous, path.points[old]!, path.points[old + 1]!, path.points[old + 2]!);
  end.setXYZ(segment, toX(s.own.x), 0.05, toZ(s.own.y));
  end.data.needsUpdate = true;
  path.geometry.instanceCount = s.t > 0 ? segment + 1 : 0;
  path.previous = segment;
}
