// Provenance helpers (pure): fingerprints of the knowledge base and baseline actually used, and stable hashes of
// rendered prompts. Only hashes and sizes are stored, never the prompt text or the source material itself.
import { sha256Hex, stableStringify } from "./sha256";

export const ADDED_FROM_NEWS = "Added from news";

type KbLike = { framework: string; technique_id: string; name: string; deprecated: boolean; replaced_by?: string | null; name_sha256?: string | null; kb_version?: string };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0); // code-point order, locale independent

export type KbFingerprint = Record<string, { version: string | null; technique_count: number; sha256: string }>;
/** Per framework: SHA-256 over the sorted lines `id|sha256(normalised name)|deprecated|replaced_by`. The name enters
 * as its hash, so a KB copy that only carries name hashes (EMB3D in the public package) has the same fingerprint. */
export function kbFingerprint(rows: KbLike[], versions: Record<string, string | null> = {}): KbFingerprint {
  const by = new Map<string, KbLike[]>();
  for (const r of rows) by.set(r.framework, [...(by.get(r.framework) ?? []), r]);
  const out: KbFingerprint = {};
  for (const fw of [...by.keys()].sort(cmp)) {
    const list = by.get(fw)!;
    const lines = list.map((r) => `${r.technique_id}|${r.name ? sha256Hex(norm(r.name)) : r.name_sha256 ?? ""}|${r.deprecated ? 1 : 0}|${r.replaced_by ?? ""}`).sort(cmp);
    out[fw] = { version: versions[fw] ?? list.find((r) => r.kb_version)?.kb_version ?? null, technique_count: list.length, sha256: sha256Hex(lines.join("\n")) };
  }
  return out;
}

type BaselineLike = { component_id: string; threat_id: string; framework: string; consequence: string; max_residual_risk: number | null; records: number; origin?: string | null };
/** Rows an analyst added from the news (origin column after migration 20261020, consequence marker before it). */
export const isAnalystAdded = (r: Pick<BaselineLike, "consequence" | "origin">) => r.origin === "analyst_added" || (!r.origin && r.consequence === ADDED_FROM_NEWS);
/** The frozen research baseline: imported rows only, without analyst additions. */
export const researchBaseline = <T extends BaselineLike>(rows: T[]): T[] => rows.filter((r) => !isAnalystAdded(r));

export type BaselineFingerprint = { rows: number; records: number; imported: number; analyst_added: number; sha256: string };
/** SHA-256 over the sorted lines `component\tframework\tthreat\tconsequence\tmax_residual_risk\trecords`. */
export function baselineFingerprint(rows: BaselineLike[]): BaselineFingerprint {
  const lines = rows.map((r) => [r.component_id, r.framework, r.threat_id, r.consequence, r.max_residual_risk ?? "", r.records].join("\t")).sort(cmp);
  return { rows: rows.length, records: rows.reduce((s, r) => s + r.records, 0), imported: rows.filter((r) => !isAnalystAdded(r)).length, analyst_added: rows.filter(isAnalystAdded).length, sha256: sha256Hex(lines.join("\n")) };
}

/** Which hashing scheme produced a stored prompt tag. */
export type PromptTagScheme = "sha256-rendered" | "sha256-template" | "legacy-code-hash" | "manual" | "unknown";
export function promptTagScheme(tag: string | null | undefined): PromptTagScheme {
  const t = String(tag ?? "");
  if (/#sha256:[0-9a-f]{16}\b/.test(t)) return "sha256-rendered";
  if (/#tpl:[0-9a-f]{16}\b/.test(t)) return "sha256-template";
  if (/#[0-9a-f]{12}\b/.test(t)) return "legacy-code-hash"; // FNV-1a of compiled function source (before Phase 2)
  if (/manual|strict-prefilter/.test(t)) return "manual";
  return "unknown";
}

export type PromptProvenance = {
  scheme: "sha256-rendered-v1"; template_version: string; template_sha256: string;
  prompt_sha256: string; system_sha256: string; user_sha256: string; tool_sha256: string;
  system_chars: number; user_chars: number;
  context: Record<string, unknown>;
};
/** Hashes of the exact messages and tool schema sent to the model. `template` is the prompt rendered without any
 * per-item or per-database content, so it identifies the prompt wording of a software version. */
export function promptProvenance(p: { template_version: string; template: string; system: string; user: string; tool: unknown; context: Record<string, unknown> }): PromptProvenance {
  const tool = stableStringify(p.tool);
  return {
    scheme: "sha256-rendered-v1", template_version: p.template_version, template_sha256: sha256Hex(`${p.template}\n${tool}`),
    prompt_sha256: sha256Hex(stableStringify({ system: p.system, user: p.user, tool })), system_sha256: sha256Hex(p.system), user_sha256: sha256Hex(p.user), tool_sha256: sha256Hex(tool),
    system_chars: p.system.length, user_chars: p.user.length, context: p.context,
  };
}
export const renderedTag = (p: Pick<PromptProvenance, "template_version" | "prompt_sha256">) => `${p.template_version}#sha256:${p.prompt_sha256.slice(0, 16)}`;
export const templateTag = (p: Pick<PromptProvenance, "template_version" | "template_sha256">) => `${p.template_version}#tpl:${p.template_sha256.slice(0, 16)}`;
