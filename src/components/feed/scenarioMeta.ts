// Presentation metadata for the scenario families: a navigator group and an icon per bridge instrument.
// Purely visual; the catalogue (src/lib/scenarioCatalog.ts) and replay rules stay the single source of truth.
import {
  BellOff, BrainCircuit, Clock, Combine, Copy, Cpu, Eye, EyeOff, FileText, Gauge, KeyRound, Layers, Map as MapIcon, MemoryStick,
  PackageOpen, Radar, RadioTower, Satellite, ScanEye, Ship, ShipWheel, Workflow, Wrench, type LucideIcon,
} from "lucide-react";
import { SCENARIO_KINDS, type ScenarioKind } from "@/lib/scenario";
import { scenarioExperience, type Instrument } from "@/lib/scenarioExperience";

export const INSTRUMENT_ICON: Record<Instrument, LucideIcon> = {
  position: Satellite, traffic: Ship, radar: Radar, vision: ScanEye, link: RadioTower, helm: ShipWheel, engine: Gauge, chart: MapIcon,
  model: BrainCircuit, document: FileText, memory: MemoryStick, tools: Wrench, pipeline: Workflow, identity: KeyRound, privacy: EyeOff,
  update: PackageOpen, firmware: Cpu, queue: Layers, fusion: Combine, alarm: BellOff, clock: Clock, replicas: Copy,
};
export const scenarioIcon = (kind: ScenarioKind): LucideIcon => INSTRUMENT_ICON[scenarioExperience(kind).instrument] ?? Eye;

const AI: ScenarioKind[] = ["ml_evasion", "model_poisoning", "model_backdoor", "prompt_injection", "model_extraction", "training_data_inference", "ai_resource_exhaustion", "rag_poisoning", "agent_memory_poisoning", "agent_tool_abuse", "autonomous_replication"];
const L3: ScenarioKind[] = ["sensor_fusion_tampering", "route_planner_tampering", "situational_awareness_tampering", "collision_avoidance_tampering", "time_sync_replay"];
const NAV: ScenarioKind[] = ["gnss_spoofing", "gnss_jamming", "ais_spoofing", "ais_disruption", "radar_deception", "sensor_disruption", "sensor_spoofing", "chart_tampering"];
const CONTROL: ScenarioKind[] = ["remote_control_takeover", "steering_tampering", "propulsion_tampering", "control_loss", "firmware_tampering", "communication_denial", "communication_spoofing", "communication_interception"];

export type ScenarioGroup = { id: string; label: string; short: string; kinds: ScenarioKind[] };
const known = new Set<ScenarioKind>([...NAV, ...CONTROL, ...AI, ...L3]);
/** Every family appears in exactly one group; anything not listed explicitly falls into "IT & data". */
export const SCENARIO_GROUPS: ScenarioGroup[] = [
  { id: "nav", label: "Navigation & sensing", short: "Navigation", kinds: NAV },
  { id: "control", label: "Control & communications", short: "Control", kinds: CONTROL },
  { id: "it", label: "IT & data", short: "IT & data", kinds: SCENARIO_KINDS.filter((k) => !known.has(k)) },
  { id: "ai", label: "AI / ATLAS scenarios", short: "AI", kinds: AI },
  { id: "l3", label: "Layer 3 decision inputs", short: "Layer 3", kinds: L3 },
].map((g) => ({ ...g, kinds: g.kinds.filter((k) => SCENARIO_KINDS.includes(k)) }));
export const scenarioGroup = (kind: ScenarioKind) => SCENARIO_GROUPS.find((g) => g.kinds.includes(kind))!;
