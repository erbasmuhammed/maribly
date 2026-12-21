// Reader-facing classification of one news item, derived only from its stored extraction.
import { threatComponents, type Validated } from "./analysis";
import { isPublisherIndex } from "./publisherIndex";

export type NewsKind = "observed_attack" | "vulnerability" | "guidance" | "hypothetical" | "security" | "general" | "pending";

export const NEWS_KIND_LABEL: Record<NewsKind, string> = {
  observed_attack: "Observed attack",
  vulnerability: "Vulnerability",
  guidance: "Advisory or guidance",
  hypothetical: "Research or hypothetical",
  security: "Security finding",
  general: "No security finding",
  pending: "Not analysed yet",
};

export const NEWS_KIND_HINT: Record<NewsKind, string> = {
  observed_attack: "The article reports an attack or incident that actually happened.",
  vulnerability: "The article describes a flaw or a CVE; it is not evidence of an attack.",
  guidance: "Recommendations or defensive guidance; not a confirmed attack or a new flaw.",
  hypothetical: "Possible or theoretical scenarios, such as research findings.",
  security: "Security techniques were found, but the article does not itself describe an attack that happened, a flaw or guidance.",
  general: "No valid technique or CVE was found in the stored text. An empty result is a valid outcome.",
  pending: "This item has not been analysed yet.",
};

type V = Pick<Validated, "ttps" | "cves" | "direct_components">;

/** A news kind needs a valid technique or a checked CVE; component mentions alone never make a security finding. */
export function newsKind(v: V | null | undefined): NewsKind {
  if (!v) return "pending";
  const ttps = v.ttps.filter((t) => t.id_valid !== false);
  const cves = v.cves.filter((c) => c.status !== "BAD_FORMAT" && c.status !== "NOT_FOUND");
  if (!ttps.length && !cves.length) return "general";
  // "Observed attack" claims that an attack actually happened, so it needs a technique the report describes itself
  // (not an analyst inference) with its quote found in the text. Otherwise the item is classed by its other evidence.
  const observed = ttps.some((t) => t.evidence_type === "observed_activity" && t.mapping_type !== "inferred" && t.evidence_verified !== false);
  if (observed) return "observed_attack";
  const types = new Set(ttps.filter((t) => t.evidence_type !== "observed_activity").map((t) => t.evidence_type).filter(Boolean));
  if (types.has("vulnerability") || cves.length) return "vulnerability";
  if (types.has("guidance_or_mitigation")) return "guidance";
  if (types.has("hypothetical_threat")) return "hypothetical";
  return "security";
}

/** Direct components split by whether security evidence supports them. */
export function relatedComponents(v: V | null | undefined) {
  if (!v) return { evidence: [] as string[], mentioned: [] as string[] };
  const threat = threatComponents(v);
  const ids = [...new Set(v.direct_components.filter((d) => d.component_known !== false).map((d) => d.component_id))];
  return { evidence: ids.filter((id) => threat.has(id)), mentioned: ids.filter((id) => !threat.has(id)) };
}

export type ContentDepth = "title" | "summary" | "full";
export const DEPTH_LABEL: Record<ContentDepth, string> = { title: "Title only", summary: "Summary only", full: "Full text" };
export const DEPTH_HINT: Record<ContentDepth, string> = {
  title: "Only the headline and link were collected. Any analysis rests on the title alone.",
  summary: "Only the publisher's short summary was collected (copyright). Details in the full article are not analysed.",
  full: "The full public-domain text was collected and analysed.",
};
export function contentDepth(source: { url: string; content_policy: string; kind?: string } | undefined): ContentDepth {
  if (!source) return "summary";
  if (isPublisherIndex(source.url)) return "title";
  return source.content_policy === "full" || source.kind === "manual" ? "full" : "summary";
}
