// "Intel on ship": builds an attack-path view strictly from one item's stored extraction plus the architecture graph.
// Nothing is invented: direct components, techniques, CVEs and evidence come from the extraction;
// potentially affected components come only from dependency edges.
import type { EdgeRow, ExtractionRow, Report } from "./data";
import type { NoveltyFinding } from "./analysis";
import { TACTIC_ORDER } from "./decision";

export type BaselineBadge = "New threat" | "New for this part" | "Already expected" | "Expected (similar)";
export const BADGE_OF: Record<string, BaselineBadge> = { NEW_TO_MODEL: "New threat", NEW_FOR_COMPONENT: "New for this part", ALREADY_MODELLED: "Already expected", COVERED_BY_EQUIVALENT: "Expected (similar)" };
export const BADGE_RANK: BaselineBadge[] = ["New threat", "New for this part", "Expected (similar)", "Already expected"];

export type PathTechnique = { id: string; name: string; framework: string; tactic: string; tacticIndex: number; badge: BaselineBadge | null; evidence: string[]; mapping_type?: string | undefined };
export type PathDirect = { id: string; confidence: number; rationale: string; evidence: string; evidence_verified: boolean; techniques: PathTechnique[]; cves: string[]; badge: BaselineBadge | null };
export type PathInferred = { id: string; depth: number; via: string; relation: string };
export type EvidenceLink = { from: string; to: string; evidence: string; phrase: string };
export type AffectedTogether = { components: string[]; evidence: string };
/** Explicit movement/propagation wording. Co-mention in one sentence is NOT an attack path. */
const MOVEMENT = /\b(pivot(?:ed|ing|s)?\s+(?:from|to|into)|lateral(?:ly)?\s+mov(?:e|ed|ement)|moved?\s+(?:laterally|from|to|into)|used\s+[^.;]{1,80}?\s+to\s+(?:reach|access|compromise|gain access to|move to|pivot)|then\s+(?:compromised|accessed|moved|pivoted|reached|spread)|(?:propagat|spread)(?:e|es|ed|ing)?\s+(?:to|into|across)|(?:access(?:ed)?|reach(?:ed)?|compromis(?:e|ed))\s+[^.;]{1,80}?\s+(?:via|through)|via\s+the\s+compromised)\b/i;
const mentions = (s: string, name: string, id: string) => s.includes(id) || (name.length > 3 && s.toLowerCase().includes(name.toLowerCase()));
export type IntelPath = { reportId: string; title: string; source: string; date: string; url: string | null; direct: PathDirect[]; inferred: PathInferred[]; inferredEdges: Map<string, string>; links: EvidenceLink[]; together: AffectedTogether[] };

const tacticRank = (framework: string, tactics: string[] | undefined) => {
  const order = TACTIC_ORDER[framework] ?? [];
  const idx = (tactics ?? []).map((t) => order.findIndex((o) => o.toLowerCase() === t.toLowerCase())).filter((i) => i >= 0);
  return idx.length ? Math.min(...idx) : 99;
};

export function buildIntelPath(e: ExtractionRow, r: Report, edges: EdgeRow[], findings: NoveltyFinding[], maxDepth: number, date: string, names: Record<string, string> = {}): IntelPath {
  const v = e.validated;
  const directIds = v.direct_components.filter((d) => d.component_known !== false).map((d) => d.component_id);
  const direct: PathDirect[] = v.direct_components.filter((d) => d.component_known !== false).map((d) => {
    const mine = findings.filter((f) => f.component_id === d.component_id);
    const techniques = v.ttps
      .filter((t) => t.status !== "NOT_FOUND" && t.status !== "BAD_FORMAT" && (t.component_ids?.length ? t.component_ids.includes(d.component_id) : true))
      .filter((t, i, a) => a.findIndex((x) => x.id === t.id && x.framework === t.framework) === i)
      .map((t) => {
        const f = mine.find((x) => x.ttp.id === t.id && x.ttp.framework === t.framework);
        const ti = tacticRank(t.framework, t.official_tactics);
        return { id: t.id, name: t.official_name ?? t.name, framework: t.framework, tactic: t.official_tactics?.[0] ?? "", tacticIndex: ti, badge: f ? BADGE_OF[f.novelty] ?? null : null, evidence: t.evidence_by_component?.[d.component_id] ?? t.evidence_sentences ?? [t.evidence_text], mapping_type: t.mapping_type };
      })
      .sort((a, b) => a.tacticIndex - b.tacticIndex || a.id.localeCompare(b.id));
    const badges = techniques.map((t) => t.badge).filter((b): b is BaselineBadge => !!b);
    const badge = BADGE_RANK.find((b) => badges.includes(b)) ?? null;
    // CVEs are attributed to a component only when their evidence sentence is also this component's evidence; otherwise listed for every direct component.
    const cves = v.cves.filter((c) => c.status !== "BAD_FORMAT" && c.status !== "NOT_FOUND").map((c) => c.id);
    return { id: d.component_id, confidence: d.confidence, rationale: d.rationale, evidence: d.evidence_text, evidence_verified: !!d.evidence_verified, techniques, cves: [...new Set(cves)], badge };
  });
  // Evidence-based links: one quoted sentence attributed to two direct components, oriented along an architecture edge when one exists.
  const sentencesOf = new Map<string, Set<string>>();
  for (const d of v.direct_components) if (d.evidence_text) sentencesOf.set(d.component_id, new Set([d.evidence_text.trim()]));
  for (const t of v.ttps) for (const [cid, ss] of Object.entries(t.evidence_by_component ?? {})) if (directIds.includes(cid)) { const s = sentencesOf.get(cid) ?? new Set(); ss.forEach((x) => s.add(x.trim())); sentencesOf.set(cid, s); }
  const links: EvidenceLink[] = []; const togetherMap = new Map<string, Set<string>>();
  for (let i = 0; i < directIds.length; i++) for (let j = i + 1; j < directIds.length; j++) {
    const a = directIds[i]!, b = directIds[j]!;
    const shared = [...(sentencesOf.get(a) ?? [])].find((s) => s.length > 20 && sentencesOf.get(b)?.has(s));
    if (!shared) continue;
    // A solid arrow needs explicit movement wording that names both components; otherwise they are independently affected.
    const m = MOVEMENT.exec(shared);
    const named = !names[a] || !names[b] || (mentions(shared, names[a]!, a) && mentions(shared, names[b]!, b));
    if (!m || !named) { togetherMap.set(shared, (togetherMap.get(shared) ?? new Set()).add(a).add(b)); continue; }
    const reverse = edges.some((x) => x.from_id === b && x.to_id === a) && !edges.some((x) => x.from_id === a && x.to_id === b);
    links.push(reverse ? { from: b, to: a, evidence: shared, phrase: m[0] } : { from: a, to: b, evidence: shared, phrase: m[0] });
  }
  // Architecture inference: BFS over dependency edges from every direct component.
  const inferred = new Map<string, PathInferred>(); const inferredEdges = new Map<string, string>();
  let frontier = directIds.slice();
  for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
    const next: string[] = [];
    for (const n of frontier) for (const x of edges) {
      if (x.from_id !== n || directIds.includes(x.to_id)) continue;
      const key = `${x.from_id}>${x.to_id}`;
      if (!inferredEdges.has(key) && (!inferred.has(x.to_id) || inferred.get(x.to_id)!.depth === depth)) inferredEdges.set(key, x.relation || "dependency");
      if (!inferred.has(x.to_id)) { inferred.set(x.to_id, { id: x.to_id, depth, via: x.from_id, relation: x.relation || "dependency" }); next.push(x.to_id); }
    }
    frontier = next;
  }
  return { reportId: r.id, title: r.title, source: r.source, date, url: r.url, direct, inferred: [...inferred.values()], inferredEdges, links, together: [...togetherMap].map(([evidence, ids]) => ({ evidence, components: [...ids] })) };
}

/** Replay steps: 0 = item appears; 1..N = direct components; N+1 = inferred propagation. */
export const stepCount = (p: IntelPath) => p.direct.length + (p.inferred.length ? 2 : 1);

export function pathJson(p: IntelPath, depth: number) {
  return {
    item_id: p.reportId, title: p.title, source: p.source, date: p.date, url: p.url, max_depth: depth,
    evidence_based: { components: p.direct.map((d) => ({ component_id: d.id, confidence: d.confidence, evidence: d.evidence, rationale: d.rationale, baseline: d.badge, techniques: d.techniques.map((t) => ({ id: t.id, name: t.name, framework: t.framework, tactic: t.tactic, baseline: t.badge, evidence: t.evidence })), cves: d.cves })), links: p.links, affected_together: p.together },
    architecture_inference: { note: "Potentially affected — architecture dependency, not reported", components: p.inferred, edges: [...p.inferredEdges].map(([k, relation]) => { const [from, to] = k.split(">"); return { from, to, relation }; }) },
  };
}
