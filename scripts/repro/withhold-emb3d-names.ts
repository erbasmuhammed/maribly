/**
 * Applies the EMB3D name rule (src/lib/redaction.ts) to the frozen items in repro/inputs/items/, in place.
 * Idempotent: an item that holds no EMB3D name is left byte-identical. Each changed item records what was withheld
 * in provenance.redaction. The source text and every other field of the stored model output stay unchanged.
 *
 *   bun scripts/repro/withhold-emb3d-names.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { withholdEmb3dModelNames } from "../../src/lib/redaction";

const DIR = "repro/inputs/items";
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json")).sort()) {
  const path = `${DIR}/${f}`;
  const item = JSON.parse(readFileSync(path, "utf8"));
  const { raw, redaction } = withholdEmb3dModelNames(item.extraction.raw);
  if (!redaction) { console.log(`${f}: no EMB3D name`); continue; }
  item.extraction.raw = raw;
  item.provenance = { ...item.provenance, redaction };
  writeFileSync(path, `${JSON.stringify(item, null, 2)}\n`);
  console.log(`${f}: withheld ${redaction.emb3d_names_withheld.map((w) => w.technique).join(", ")}`);
}
