/**
 * Freezes the items listed in repro/selection.json from a Maribly dataset export into repro/inputs/items/.
 *
 *   bun scripts/repro/freeze-items.ts --export <maribly-dataset-YYYY-MM-DD.json>
 *
 * The export is the owner's Settings › Export › JSON download (components, reports, extractions with raw LLM
 * output). Only items from openly licensed or public-domain sources are accepted; the stored text and the stored
 * LLM output are copied unchanged, except that EMB3D technique names in the model output are withheld (replaced by
 * their SHA-256; src/lib/redaction.ts), because the EMB3D Terms of Use do not permit redistributing them. CVE statuses are taken from the stored validated output (the NVD lookup made
 * at extraction time), so the replay never calls NVD.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { FrozenItem } from "../../src/lib/replay";
import { withholdEmb3dModelNames, type Redaction } from "../../src/lib/redaction";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const exportPath = arg("--export");
if (!exportPath) { console.error("Usage: bun scripts/repro/freeze-items.ts --export <dataset export JSON>"); process.exit(2); }

type StoredValidated = {
  ttps?: { framework: string; id: string; status?: string; evidence_verified?: boolean }[];
  cves?: { id: string; status?: string; nvd_description?: string | null; evidence_verified?: boolean }[];
  direct_components?: { component_id: string; component_known?: boolean; evidence_verified?: boolean }[];
};
type Licence = { publisher: string; licence: string };
/** Hosts whose content may be redistributed, with the terms recorded on each frozen item. */
function licenceFor(url: string, title: string, source: string): Licence | null {
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (host === "cisa.gov" || host.endsWith(".cisa.gov")) {
    // Joint advisories (AA…) are co-sealed by partner agencies, some outside the U.S.; they are not frozen.
    if (/\/cybersecurity-advisories\/aa\d/i.test(url)) return null;
    return { publisher: "Cybersecurity and Infrastructure Security Agency (CISA)", licence: "U.S. Government work authored by CISA, not subject to copyright in the United States (17 U.S.C. § 105); marked TLP:CLEAR." };
  }
  if (host === "nvd.nist.gov" && /^KEV:/.test(title)) return { publisher: "CISA Known Exploited Vulnerabilities catalog (record text) / NIST NVD (link)", licence: "U.S. Government work, not subject to copyright in the United States (17 U.S.C. § 105)." };
  if (host === "nvd.nist.gov") return { publisher: "NIST National Vulnerability Database (CVE record description)", licence: "The description text is the CVE® record description, redistributable under the CVE Program Terms of Use (copyright licence granted by The MITRE Corporation for reproduction and distribution, https://www.cve.org/Legal/TermsOfUse); NVD-added data is a U.S. Government work (17 U.S.C. § 105)." };
  if (host === "msi.nga.mil") return { publisher: "National Geospatial-Intelligence Agency, Maritime Safety Information", licence: "U.S. Government work, not subject to copyright in the United States (17 U.S.C. § 105)." };
  if (host === "arxiv.org" || host === "export.arxiv.org") return { publisher: `arXiv (${source})`, licence: "arXiv descriptive metadata (title and abstract; the stored text is the first 700 characters of the abstract), CC0 1.0 per the arXiv API Terms of Use (https://info.arxiv.org/help/api/tou.html), which define descriptive metadata as including the abstract. The paper itself keeps its authors' licence and is not included." };
  return null;
}

const d = JSON.parse(readFileSync(exportPath, "utf8")) as {
  exported_at: string;
  reports: { id: string; source: string; title: string; url: string; published_date: string | null; content: string; is_synthetic?: boolean }[];
  extractions: { id: string; report_id: string; model: string; raw: FrozenItem["extraction"]["raw"]; validated: StoredValidated; created_at: string; updated_at: string; app_version: string }[];
};
const exportSha = createHash("sha256").update(readFileSync(exportPath)).digest("hex");
const selection = JSON.parse(readFileSync("repro/selection.json", "utf8")) as { items: { slug: string; report_id: string; purpose: string }[] };
mkdirSync("repro/inputs/items", { recursive: true });
for (const s of selection.items) {
  const r = d.reports.find((x) => x.id === s.report_id);
  const ex = d.extractions.filter((x) => x.report_id === s.report_id);
  if (!r || ex.length !== 1) throw new Error(`${s.slug}: expected one report and one extraction, found ${r ? 1 : 0} / ${ex.length}`);
  if (r.is_synthetic) throw new Error(`${s.slug}: synthetic reports are not allowed`);
  const lic = licenceFor(r.url, r.title, r.source);
  if (!lic) throw new Error(`${s.slug}: ${r.url} is not from an openly licensed source`);
  const e = ex[0]!;
  const cve_checks = Object.fromEntries((e.validated.cves ?? []).map((c) => [c.id, { status: (c.status ?? "UNCHECKED") as FrozenItem["extraction"]["cve_checks"][string]["status"], description: c.nvd_description ?? null }]));
  // What production's deterministic validation stored at extraction time, kept so the replay can be checked against it.
  const production_validation = {
    ttps: (e.validated.ttps ?? []).map((t) => ({ framework: t.framework, id: t.id, status: t.status ?? null, evidence_verified: t.evidence_verified ?? null })),
    cves: (e.validated.cves ?? []).map((c) => ({ id: c.id, status: c.status ?? null, evidence_verified: c.evidence_verified ?? null })),
    direct_components: (e.validated.direct_components ?? []).map((d) => ({ component_id: d.component_id, component_known: d.component_known ?? null, evidence_verified: d.evidence_verified ?? null })),
  };
  const { raw, redaction } = withholdEmb3dModelNames(e.raw);
  const item: FrozenItem & { purpose: string; provenance: Record<string, string | Redaction>; production_validation: typeof production_validation } = {
    id: s.slug, purpose: s.purpose,
    source: { name: r.source, url: r.url, publisher: lic.publisher, licence: lic.licence, published_date: r.published_date, retrieved_from: "Maribly production database via the owner's dataset export" },
    title: r.title, content: r.content,
    extraction: { raw, model: e.model, app_version: e.app_version, created_at: e.created_at, updated_at: e.updated_at, cve_checks },
    production_validation,
    provenance: { export_exported_at: d.exported_at, export_sha256: exportSha, report_id: r.id, extraction_id: e.id, content_sha256: createHash("sha256").update(r.content).digest("hex"), ...(redaction ? { redaction } : {}) },
  };
  writeFileSync(`repro/inputs/items/${s.slug}.json`, `${JSON.stringify(item, null, 2)}\n`);
  console.log(`${s.slug}: ${r.content.length} chars, ${e.raw.ttps?.length ?? 0} techniques, model ${e.model.split(" ")[0]}`);
}
