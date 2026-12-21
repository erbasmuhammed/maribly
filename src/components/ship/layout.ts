// Browser-safe placement + edge classification for the 3D ship (no three.js scene code).
import { Vector3 } from "three";

export type ShipNode = { id: string; name: string };
export type ShipEdge = { from_id: string; to_id: string; relation: string };
export type FlowType = "sensing" | "processing" | "command" | "comms";

export const FLOW_COLORS: Record<FlowType, string> = { sensing: "#4ea8ff", processing: "#b07cff", command: "#ff9a3c", comms: "#3fdc8c" };
export const FLOW_LABEL: Record<FlowType, string> = { sensing: "Sensing / data acquisition", processing: "Decision & data processing", command: "Command / actuation", comms: "Communication / human interface" };

/** Infers the flow type from source/target ids and the relation text. */
export function flowType(e: ShipEdge): FlowType {
  const r = e.relation.toLowerCase(); const a = e.from_id, b = e.to_id;
  if (/command|actuat|control signal|setpoint|steer|propul|engine/.test(r) || b.startsWith("1.2")) return "command";
  if (/communicat|human|operator|remote|override|display|alert|vts|gmdss|radio/.test(r) || a.startsWith("1.1") || b.startsWith("1.1") || a === "2.5" || b === "2.5") return "comms";
  if (a.startsWith("1.3") || a.startsWith("1.4")) return "sensing";
  return "processing";
}

// Ship frame: bow +x (≈7), stern -x (≈-7), y up (waterline 0, deck ≈0.9–1.35), starboard +z.
type V = [number, number, number];
/** Layer-1 node position + exact mounting point on the ship (leader line drawn between them). */
const PHYS: Record<string, { node: V; mount: V }> = {
  // mast (top + two yard arms)
  "1.3.4": { node: [-3, 6.75, 0], mount: [-3, 6.25, 0] },
  "1.3.2": { node: [-3, 6.05, 1.45], mount: [-3, 5.8, 0.75] },
  "1.1.4": { node: [-3, 6.05, -1.45], mount: [-3, 5.8, -0.75] },
  "1.3.3": { node: [-3, 4.95, 1.9], mount: [-3, 5.0, 1.0] },
  "1.4.5": { node: [-3, 4.95, -1.9], mount: [-3, 5.0, -1.0] },
  // bridge roof
  "1.1.3": { node: [-4.0, 4.0, 0], mount: [-3.9, 3.45, 0] },
  "1.1.1": { node: [-2.2, 3.75, 1.35], mount: [-2.7, 3.05, 0.95] },
  "1.1.2": { node: [-4.6, 3.75, 1.35], mount: [-4.2, 3.05, 0.95] },
  "1.1.5": { node: [-3.4, 3.75, -1.6], mount: [-3.4, 3.05, -1.0] },
  // bridge front + inside bridge
  "1.4.2": { node: [-1.55, 2.95, 1.05], mount: [-2.38, 2.75, 0.75] },
  "1.4.4": { node: [-1.55, 2.95, -1.05], mount: [-2.38, 2.75, -0.75] },
  "1.3.1": { node: [-1.35, 2.2, 0], mount: [-2.9, 2.65, 0] },
  "1.3.5": { node: [-1.6, 1.55, 1.0], mount: [-3.2, 2.6, 0.45] },
  "1.4.1": { node: [-1.6, 1.55, -1.0], mount: [-3.2, 2.6, -0.45] },
  "1.4.7": { node: [-1.2, 1.25, 0], mount: [-2.7, 2.6, 0.2] },
  // keel
  "1.4.3": { node: [4.6, -1.35, 0], mount: [4.6, -0.6, 0] },
  "1.4.6": { node: [0.6, -1.55, 0], mount: [0.6, -0.82, 0] },
  // engine room (cut-away box) + stern gear
  "1.2.1": { node: [-5.5, 0.45, 0.5], mount: [-5.5, 0.45, 0.5] },
  "1.2.4": { node: [-4.8, -0.15, -0.45], mount: [-4.8, -0.15, -0.45] },
  "1.2.5": { node: [-6.25, -0.15, -0.45], mount: [-6.25, -0.15, -0.45] },
  "1.2.2": { node: [-7.3, -1.2, 0.75], mount: [-7.25, -0.5, 0] },
  "1.2.3": { node: [-8.3, -0.35, 0], mount: [-7.7, -0.35, 0] },
};
export const ENGINE_ROOM = { center: [-5.5, 0.2, 0] as V, size: [2.4, 1.3, 1.7] as V };
export const DECK_Y = { "2": 7.6, "3": 9.8 } as const; // numeric order bottom-up, as in the architecture figure
export const DECK_SIZE: [number, number] = [15, 5.6];
export const DECK_X = -0.5;

export type Placement = { pos: Vector3; mount: Vector3 | null };

export function nodePositions(nodes: ShipNode[], docked: boolean) {
  const m = new Map<string, Placement>();
  const byLayer = (l: string) => nodes.filter((n) => n.id.split(".")[0] === l).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const extra: ShipNode[] = [];
  for (const n of nodes) {
    const p = PHYS[n.id];
    if (p) { const pos = new Vector3(...p.node), mount = new Vector3(...p.mount); m.set(n.id, { pos, mount: pos.distanceTo(mount) > 0.05 ? mount : null }); }
    else if (n.id.startsWith("1.")) extra.push(n);
  }
  extra.forEach((n, i) => m.set(n.id, { pos: new Vector3(1 + i * 0.8, 1.6, 1.4), mount: new Vector3(1 + i * 0.8, 1.0, 0.9) }));
  const l2 = byLayer("2"), l3 = byLayer("3");
  if (docked) {
    // "server room" below deck, midships
    [...l3, ...l2].forEach((n, i) => m.set(n.id, { pos: new Vector3(-0.6 + (i % 6) * 0.85, i < 6 ? 0.35 : -0.3, i % 2 ? 0.4 : -0.4), mount: null }));
  } else {
    const deck = (arr: ShipNode[], y: number) => {
      const cols = Math.min(arr.length, 4) || 1; const rows = Math.ceil(arr.length / cols);
      arr.forEach((n, i) => { const c = i % cols, r = Math.floor(i / cols); m.set(n.id, { pos: new Vector3(DECK_X + (c - (cols - 1) / 2) * 3.2, y + 0.18, (r - (rows - 1) / 2) * 2.2), mount: null }); });
    };
    deck(l3, DECK_Y["3"]); deck(l2, DECK_Y["2"]);
  }
  nodes.filter((n) => !m.has(n.id)).forEach((n, i, a) => { const t = (i / a.length) * Math.PI * 2; m.set(n.id, { pos: new Vector3(Math.cos(t) * 9, 2, Math.sin(t) * 4), mount: null }); });
  return m;
}

export function hasWebGL() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
