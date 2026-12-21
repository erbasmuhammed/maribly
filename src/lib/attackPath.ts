// Attack path for one news item, built only from its stored, validated extraction (no AI, nothing added):
// techniques the article supports, grouped into one ATT&CK-style phase order across frameworks, the ship
// parts each one touches, one quote each, parts that depend on them (architecture context, not reported),
// and, per phase, the defences the threat model already lists for the parts that phase touches.
import { countsAsGap, type PropagationPath, type Validated } from "./analysis";

/** One phase order across ATT&CK ICS/Enterprise, ATLAS and EMB3D (device weakness categories). */
const PHASES: { key: string; label: string; match: string[] }[] = [
  { key: "recon", label: "Reconnaissance", match: ["reconnaissance", "resource-development"] },
  { key: "access", label: "Initial access", match: ["initial-access", "ai-model-access"] },
  { key: "weakness", label: "Device weakness", match: ["hardware", "system-software", "application-software", "networking"] },
  { key: "execution", label: "Execution", match: ["execution"] },
  { key: "foothold", label: "Persistence and privilege", match: ["persistence", "privilege-escalation", "credential-access"] },
  { key: "evasion", label: "Evasion", match: ["evasion", "defense-evasion", "stealth", "defense-impairment"] },
  { key: "discovery", label: "Discovery", match: ["discovery"] },
  { key: "lateral", label: "Lateral movement", match: ["lateral-movement"] },
  { key: "collection", label: "Collection and control", match: ["collection", "command-and-control", "ai-attack-adaptation", "exfiltration"] },
  { key: "inhibit", label: "Inhibit response", match: ["inhibit-response-function"] },
  { key: "impair", label: "Impair process control", match: ["impair-process-control"] },
  { key: "impact", label: "Impact", match: ["impact"] },
];
const OTHER = { key: "other", label: "Other described behaviour" };
const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, "-");
export function phaseOf(tactics: string[] | undefined): { key: string; label: string; order: number } {
  let best = -1;
  for (const t of tactics ?? []) {
    const i = PHASES.findIndex((p) => p.match.includes(norm(t)));
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best < 0 ? { ...OTHER, order: PHASES.length - 0.5 } : { key: PHASES[best]!.key, label: PHASES[best]!.label, order: best };
}

export type PathStep = { id: string; name: string; framework: string; stated: boolean; components: string[]; quote: string; verified: boolean };
export type PathDefence = { component: string; items: string[] };
/** parts: ship parts this phase touches (in order of first mention); defences: the threat model's mitigations for them. */
export type PathStage = { key: string; label: string; order: number; steps: PathStep[]; parts: string[]; defences: PathDefence[] };
export type AttackPath = {
  stages: PathStage[];
  /** "observed" when at least one step is observed activity or a vulnerability; otherwise the article only describes a possibility. */
  basis: "observed" | "described";
  entry: string[];
  reach: { id: string; via: string; depth: number }[];
  defences: PathDefence[];
};

export function buildAttackPath(v: Validated, propagation: PropagationPath[], mitigations: Record<string, string[]> = {}, maxReach = 6): AttackPath {
  const direct = v.direct_components.filter((d) => d.component_known !== false && d.evidence_verified !== false).map((d) => d.component_id);
  const ttps = v.ttps.filter((t) => t.id_valid !== false && t.evidence_verified !== false && (!t.status || t.status === "VALID" || t.status === "NAME_MISMATCH"));
  const byStage = new Map<string, PathStage>();
  const seen = new Set<string>();
  for (const t of ttps) {
    const k = `${t.framework}|${t.id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const ph = phaseOf(t.official_tactics);
    const comps = (t.component_ids?.length ? t.component_ids : direct).filter((c) => direct.includes(c));
    const quote = (t.evidence_sentences ?? [t.evidence_text]).find((q) => q && q.trim()) ?? "";
    const stage = byStage.get(ph.key) ?? { key: ph.key, label: ph.label, order: ph.order, steps: [], parts: [], defences: [] };
    stage.steps.push({ id: t.id, name: t.official_name ?? t.name, framework: t.framework, stated: t.mapping_type === "explicit", components: comps, quote: quote.trim(), verified: !!t.evidence_verified });
    byStage.set(ph.key, stage);
  }
  const stages = [...byStage.values()].sort((a, b) => a.order - b.order);
  const defencesFor = (parts: string[], n: number) => parts.map((c) => ({ component: c, items: (mitigations[c] ?? []).slice(0, n) })).filter((d) => d.items.length);
  for (const s of stages) {
    s.steps.sort((a, b) => Number(b.stated) - Number(a.stated) || a.id.localeCompare(b.id));
    s.parts = [...new Set(s.steps.flatMap((x) => x.components))];
    s.defences = defencesFor(s.parts, 3);
  }
  const basis = ttps.some((t) => countsAsGap(t.evidence_type)) ? "observed" : "described";
  const entry = [...new Set(stages[0]?.steps.flatMap((s) => s.components) ?? [])];
  const reach = propagation
    .filter((p) => !direct.includes(p.component_id) && p.depth <= 2)
    .sort((a, b) => a.depth - b.depth || a.component_id.localeCompare(b.component_id))
    .filter((p, i, a) => a.findIndex((x) => x.component_id === p.component_id) === i)
    .slice(0, maxReach)
    .map((p) => ({ id: p.component_id, via: p.path[p.path.length - 2] ?? p.from_component_id, depth: p.depth }));
  const defences = defencesFor(entry, 4);
  return { stages, basis, entry, reach, defences };
}
