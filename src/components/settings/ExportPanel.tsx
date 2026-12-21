import { fetchComponents, fetchExtractionsFull, fetchReports, fetchReviews } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/Flag";
import { download } from "@/lib/download";


import { csvCell } from "@/lib/csvSafe";

async function buildRows() {
  const [reports, ex, reviews] = await Promise.all([fetchReports(), fetchExtractionsFull(), fetchReviews()]);
  const rTitle = new Map(reports.map((r) => [r.id, r.title]));
  const rows: Record<string, unknown>[] = [];
  for (const e of ex) {
    const label = (type: string, key: string) => reviews.find((r) => r.extraction_id === e.id && r.mapping_type === type && r.mapping_key === key);
    const push = (type: string, key: string, extra: Record<string, unknown>) => {
      const l = label(type, key);
      rows.push({ report_id: e.report_id, report_title: rTitle.get(e.report_id), extraction_id: e.id, model: e.model, mapping_type: type, mapping_key: key,
        ...extra, expert_decision: l?.decision ?? "", corrected_component_id: l?.corrected_component_id ?? "" });
    };
    const v = e.validated;
    v.direct_components.forEach((d) => push("direct_component", d.component_id, { confidence: d.confidence, id_valid: d.component_known, evidence_verified: d.evidence_verified, path: "", evidence_text: d.evidence_text }));
    e.propagation.forEach((p) => push("downstream_component", p.component_id, { confidence: "", id_valid: "", evidence_verified: "", path: p.path.join(" -> "), evidence_text: "" }));
    v.ttps.forEach((t) => push("ttp", `${t.framework}|${t.id}`, { confidence: "", validation_status: t.status ?? "", official_name: t.official_name ?? "", ai_name: t.name, ttp_mapping_type: t.mapping_type ?? "", id_valid: t.id_valid, evidence_verified: t.evidence_verified, path: "", evidence_text: t.evidence_text }));
    v.cves.forEach((c) => push("cve", c.id, { confidence: "", validation_status: c.status ?? "", id_valid: c.id_valid, evidence_verified: c.evidence_verified, path: "", evidence_text: c.evidence_text }));
  }
  return { rows, reports, ex, reviews };
}

export function ExportPanel() {
  async function json() {
    const [{ reports, ex, reviews }, components] = await Promise.all([buildRows(), fetchComponents()]);
    download("maritime-cti-dataset.json", JSON.stringify({ app: "Maribly", exported_at: new Date().toISOString(), components, reports, extractions: ex, expert_reviews: reviews }, null, 2), "application/json");
  }
  async function csv() {
    const { rows } = await buildRows();
    const cols = ["report_id", "report_title", "extraction_id", "model", "mapping_type", "mapping_key", "confidence", "validation_status", "official_name", "ai_name", "ttp_mapping_type", "id_valid", "evidence_verified", "path", "evidence_text", "expert_decision", "corrected_component_id"];
    download("maritime-cti-mappings.csv", [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n"), "text/csv");
  }
  return (
    <div className="max-w-3xl space-y-4">
      <Section title="Downloads">
        <div className="divide-y text-xs">
          <div className="flex items-center justify-between gap-4 p-4"><p>Full JSON: components, reports, all extractions (raw validation flags and propagation) and expert reviews.</p><Button size="sm" onClick={json}>JSON</Button></div>
          <div className="flex items-center justify-between gap-4 p-4"><p>Flat CSV: one row per mapping (direct, downstream, TTP, CVE) with expert decision — ready for precision/recall.</p><Button size="sm" onClick={csv}>CSV</Button></div>
        </div>
      </Section>
    </div>
  );
}
