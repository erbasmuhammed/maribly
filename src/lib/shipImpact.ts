import { isSectorTrend } from "./readerSignals";
import { isMaritimeCyberNews } from "./topicFilter";
import { isNonEventHeadline } from "./incidentMap";
// What a news item means for a ship, in plain words, built only from stored data: the analysis (news kind,
// components with security evidence, CVE checks), the reference architecture's component descriptions and the
// fixed scenario templates (their hand-written "what if", outcome and checks). Nothing here calls an AI model,
// so the same item always reads the same way. Pure; tested in src/lib/shipImpact.test.ts.
import type { Component, Validated } from "./analysis";
import type { NewsKind } from "./newsKind";
import { relatedComponents } from "./newsKind";
import { pickScenarios, scenarioArticleInput, SCENARIOS, type ScenarioKind } from "./scenario";

export type Urgency = "act" | "watch" | "background";
export const URGENCY_LABEL: Record<Urgency, string> = { act: "Look now", watch: "Keep an eye on", background: "Background" };
export const URGENCY_HINT: Record<Urgency, string> = {
  act: "Known to be exploited or an attack that happened, on a ship part linked by security evidence.",
  watch: "A flaw or security finding on a ship part, or a known exploited flaw or attack without a linked ship part.",
  background: "Research, guidance or general news: useful context, nothing to act on yet.",
};

type V = Pick<Validated, "ttps" | "cves" | "direct_components">;

/** How soon a reader should look at an item, with the reasons in plain words. Fixed rules, no scoring model. */
export function shipUrgency(kind: NewsKind, v: V | null | undefined, kev: readonly string[] = [], shore = false): { level: Urgency; reasons: string[] } {
  const parts = relatedComponents(v).evidence.length;
  // An incident at a maritime organisation on shore (company or port IT) is worth watching, never "look now" for a ship.
  if (shore && !parts) return kind === "observed_attack" || kev.length ? { level: "watch", reasons: ["An incident at a maritime organisation on shore"] } : { level: "background", reasons: ["On shore: company or port IT"] };
  const reasons: string[] = [];
  if (kev.length) reasons.push("Listed as known exploited (CISA KEV)");
  if (kind === "observed_attack") reasons.push(parts ? "An attack that happened, on a linked ship part" : "An attack that happened");
  // "Look now" needs a ship part: a known exploited flaw in office software is not urgent for a ship by itself.
  if (parts && (kev.length || kind === "observed_attack")) return { level: "act", reasons: kev.length && kind !== "observed_attack" ? [...reasons, "On a linked ship part"] : reasons };
  if (kind === "vulnerability" || kind === "security") {
    if (parts) return { level: "watch", reasons: [kind === "vulnerability" ? "A flaw affecting a linked ship part" : "A security finding on a linked ship part"] };
  }
  if (kev.length || kind === "observed_attack") return { level: "watch", reasons: [...reasons, "No ship part linked by security evidence"] };
  return { level: "background", reasons: [kind === "hypothetical" ? "Research or a possible scenario" : kind === "guidance" ? "Advice or guidance" : kind === "pending" ? "Not analysed yet" : "No ship part linked by security evidence"] };
}

export type ImpactSystem = { id: string; name: string; role: string; evidence: boolean };
export type ShipImpact = {
  urgency: { level: Urgency; reasons: string[] };
  systems: ImpactSystem[];
  scenario: ScenarioKind | null;
  /** The template's "what if" for an autonomous ship (hypothetical), and its worst-case outcome. */
  whatIf: string | null;
  outcome: string | null;
  checks: string[];
};

/** First sentence of a component description, so a non-specialist knows what the part does. */
export function roleOf(description: string | undefined, max = 150): string {
  const s = (description ?? "").replace(/\s+/g, " ").trim();
  const first = s.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? s;
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

type Article = { title: string; summary?: string | null; triage_criterion?: string | null };
export function articleUrgency(article: Article, kind: NewsKind, v: V | null | undefined, kev: readonly string[] = []) {
  if (isSectorTrend(article.title)) return { level: "watch" as const, reasons: ["Fleet statistics describe a trend across vessels. Check local evidence before escalating."] };
  const urgency = shipUrgency(kind, v, kev, article.triage_criterion === "shore");
  if (urgency.level === "act" && article.triage_criterion !== undefined) {
    const direct = v?.direct_components.some(d => {
      if (!(d.confidence >= 0.6 && d.evidence_verified && d.component_known)) return false;
      const observed = v.ttps.some(t => t.status === "VALID" && t.evidence_verified && t.id_valid
        && t.mapping_type === "explicit" && t.component_ids?.includes(d.component_id) && t.evidence_type === "observed_activity");
      const exploited = d.evidence_type === "vulnerability" && v.cves.some(c => c.status === "VALID"
        && c.evidence_verified && kev.includes(c.id) && d.evidence_text?.toUpperCase().split(/[^A-Z0-9-]+/).includes(c.id));
      return observed || exploited;
    });
    if (article.triage_criterion !== "maritime" || !isMaritimeCyberNews(article) || !direct || isNonEventHeadline(article.title)) {
      return { level: "watch" as const, reasons: ["Check the affected product and vessel inventory before assuming shipboard exposure."] };
    }
  }
  return urgency;
}

export function shipImpact(article: Article, kind: NewsKind, v: V | null | undefined, components: readonly Component[], kev: readonly string[] = []): ShipImpact {
  const urgency = articleUrgency(article, kind, v, kev);
  const rel = relatedComponents(v);
  const byId = new Map(components.map((c) => [c.id, c]));
  const ids = rel.evidence.length ? rel.evidence.map((id) => [id, true] as const) : rel.mentioned.map((id) => [id, false] as const);
  const systems = ids.slice(0, 3).map(([id, evidence]) => { const c = byId.get(id); return { id, name: c?.name ?? id, role: roleOf(c?.description), evidence }; });
  const pick = v ? pickScenarios(scenarioArticleInput(article, rel, v))[0] ?? null : null;
  const def = pick ? SCENARIOS[pick.kind] : null;
  const checks = def ? def.mitigations.slice(0, 3)
    : [...new Set(systems.flatMap((s) => byId.get(s.id)?.baseline_mitigations ?? []))].slice(0, 3);
  return { urgency, systems, scenario: pick?.kind ?? null, whatIf: def?.headline ?? null, outcome: def?.outcome ?? null, checks };
}
