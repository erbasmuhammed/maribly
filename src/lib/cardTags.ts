// Attack-type tags for news cards, derived only from stored data with the same fixed rules that pick the
// hypothetical scenario families (src/lib/scenario.ts). No AI call; the generic component fallback is not a tag.
import type { Validated } from "./analysis";
import { relatedComponents, type NewsKind } from "./newsKind";
import { pickScenarios, scenarioArticleInput, type ScenarioKind } from "./scenario";

export const ATTACK_TAG: Partial<Record<ScenarioKind, string>> = {
  gnss_spoofing: "GNSS spoofing", gnss_jamming: "GNSS jamming", ais_spoofing: "AIS spoofing", ais_disruption: "AIS disruption",
  radar_deception: "Radar deception", sensor_disruption: "Sensor blinding", sensor_spoofing: "Sensor spoofing",
  communication_denial: "Comms jamming", communication_interception: "Interception", remote_control_takeover: "Remote takeover",
  propulsion_tampering: "Propulsion tampering", steering_tampering: "Steering tampering", chart_tampering: "Chart tampering",
  ml_evasion: "Adversarial ML", model_poisoning: "Data poisoning", model_backdoor: "Model backdoor", prompt_injection: "Prompt injection",
  data_tampering: "Data tampering", ransomware: "Ransomware", credential_compromise: "Phishing / credentials", data_exfiltration: "Data theft",
  supply_chain_compromise: "Supply chain", firmware_tampering: "Firmware tampering", service_denial: "Denial of service",
  communication_spoofing: "Unauthorized messages", control_loss: "Loss of control",
  model_extraction: "Model theft", training_data_inference: "Training-data inference", ai_resource_exhaustion: "AI resource exhaustion",
  rag_poisoning: "Retrieval poisoning", agent_memory_poisoning: "Agent memory poisoning", agent_tool_abuse: "Agent tool abuse",
  autonomous_replication: "AI replication", sensor_fusion_tampering: "Fusion manipulation", route_planner_tampering: "Planner manipulation",
  situational_awareness_tampering: "Alarm manipulation", collision_avoidance_tampering: "Avoidance logic manipulation", time_sync_replay: "Time / replay attack",
};

/** Security kinds only: an item analysed as "no security finding" (or not analysed yet) gets no attack tag. */
const TAGGED_KINDS = new Set<NewsKind>(["observed_attack", "vulnerability", "guidance", "hypothetical", "security"]);

type V = Pick<Validated, "ttps" | "cves" | "direct_components">;
export function attackTags(article: { title: string; summary?: string | null }, v: V | null | undefined, kind: NewsKind, max = 2): string[] {
  if (!v || !TAGGED_KINDS.has(kind)) return [];
  const tags = pickScenarios(scenarioArticleInput(article, relatedComponents(v), v)).map((p) => ATTACK_TAG[p.kind]).filter((x): x is string => !!x);
  return [...new Set(tags)].slice(0, max);
}
