// Withholding of EMB3D threat names from redistributable data (dataset 1.2.0 on). The EMB3D Terms of Use do not
// permit redistributing EMB3D names, but stored model output names the EMB3D techniques it proposed. The name is
// replaced by the SHA-256 of its normalised form, which validateTtp compares with the knowledge base's name hash, so
// every validation result stays exactly what the plain name gave. Pure; used by scripts/repro/freeze-items.ts and
// scripts/repro/withhold-emb3d-names.ts, and tested in src/test/redaction.test.ts.
import { nameHash, type Extraction } from "./analysis";
import { sha256Hex, stableStringify } from "./sha256";

export type WithheldName = { technique: string; field: string; name_sha256: string };
export type Redaction = {
  rule: string;
  emb3d_names_withheld: WithheldName[];
  /** SHA-256 of the stable JSON of the stored model output before withholding; the private archive holds that version. */
  raw_sha256_before: string;
};

export const EMB3D_REDACTION_RULE = "EMB3D technique names in the stored model output replaced by name_sha256 (SHA-256 of the normalised name); everything else unchanged";

export function withholdEmb3dModelNames(raw: Extraction): { raw: Extraction; redaction: Redaction | null } {
  const withheld: WithheldName[] = [];
  const ttps = (raw.ttps ?? []).map((t, i) => {
    if (t.framework !== "EMB3D" || !t.name?.trim()) return t;
    const h = nameHash(t.name);
    withheld.push({ technique: t.id, field: `extraction.raw.ttps[${i}].name`, name_sha256: h });
    return { ...t, name: "", name_sha256: h };
  });
  if (!withheld.length) return { raw, redaction: null };
  return { raw: { ...raw, ttps }, redaction: { rule: EMB3D_REDACTION_RULE, emb3d_names_withheld: withheld, raw_sha256_before: sha256Hex(stableStringify(raw)) } };
}
