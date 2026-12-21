// Imported only by the local demo entry and the server-side review handler.
// Project safe fields explicitly. Never send raw extractions or a workspace export.
import architecture from "../../repro/inputs/architecture.json";
import replay from "../../repro/expected/replay-output-v3.json";

type Source = {
  id: string;
  title: string;
  source: { name: string; url: string; published_date: string };
  extraction: { raw: { ttps: { id: string; framework: string; evidence_text?: string }[] } };
};

export function readSample() {
  const sources = Object.values(
    import.meta.glob<Source>("../../repro/inputs/items/*.json", { eager: true, import: "default" }),
  );
  const reports = replay.items.map((item) => {
    const input = sources.find((s) => s.id === item.id);
    if (!input) throw new Error("Missing replay source");
    const { name, url, published_date } = input.source;
    const rows = replay.findings.qualified
      .filter((f) => f.item === item.id)
      .map((f) => {
        const match = input.extraction.raw.ttps.find(
          (t) => t.id === f.technique && t.framework === f.framework,
        );
        const technique = item.ttps.find(
          (t) => t.id === f.technique && t.framework === f.framework,
        );
        return {
          component: f.component_id,
          framework: f.framework,
          technique: f.technique,
          name: technique?.official_name ?? "",
          evidence: match?.evidence_text ?? "",
          score: f.confidence,
          status: f.novelty,
          via: f.covered_by,
          context: f.context_only,
          review: f.gap_status === "candidate",
          type: f.evidence_type,
        };
      });
    return {
      id: item.id,
      title: input.title,
      source: name,
      url,
      date: published_date,
      rows,
      cves: item.cves.filter((c) => c.verdict === "VALID").map((c) => c.id),
      direct: item.direct_components.filter((c) => c.component_known).map((c) => c.component_id),
      checks: item.ttps.map((t) => ({ id: t.id, status: t.status })),
    };
  });
  return {
    reports,
    findings: replay.gaps.distinct.length,
    nodes: architecture.components.map(({ id, name, description }) => ({ id, name, description })),
    edges: architecture.edges.map(({ from, to, relation }) => ({
      from_id: from,
      to_id: to,
      relation,
    })),
  };
}
export type Sample = ReturnType<typeof readSample>;
