// Plain-language labels: names first, ids second (rendered muted by callers).

const SOURCE_RULES: [RegExp, string][] = [
  [/\bNVD CVE API\b/i, "NVD"], [/\bAI\/autonomy stack\b/i, "autonomy software"], [/\bGitHub Security Advisories\b/i, "GitHub advisories"],
  [/\bnavigational warnings\b/i, "nav warnings"], [/\s*\((?:RSS|Atom|feed|API)\)/gi, ""], [/\s+(?:RSS|Atom) feed$/i, ""],
];
/** "NVD CVE API — AI/autonomy stack" → "NVD · autonomy software". */
export function shortSource(name: string | null | undefined): string {
  if (!name) return "Source";
  let s = name;
  for (const [re, to] of SOURCE_RULES) s = s.replace(re, to);
  return s.replace(/\s+[—–-]\s+/g, " · ").replace(/\s{2,}/g, " ").trim();
}

/** The publisher alone, short enough for the meta line of a news row: "CISA all cybersecurity advisories" → "CISA",
 * "CISA ICS advisories" → "CISA ICS", "NVD 2.0" → "NVD", "arXiv · maritime cyber security" → "arXiv". */
export function publisherLabel(name: string | null | undefined): string {
  const s = shortSource(name).split(" · ")[0] ?? "";
  return s.replace(/\s+\d+(?:\.\d+)+$/, "")
    .replace(/\s+(?:all\s+)?(?:cyber\s*security\s+|security\s+)?(?:advisories|alerts|vulnerability notes|vulnerability bulletins)(?:\s*\(.*\))?$/i, "")
    .trim() || s;
}

/** Publisher boilerplate at the start of a feed summary ("View CSAF Summary", "CVE-2026-1234 Query:") is not news. */
export function cleanSnippet(text: string | null | undefined): string {
  return (text ?? "").replace(/^\s*View\s+CSAF\s+Summary\s*/i, "").replace(/^\s*CVE-\d{4}-\d+\s+Query:\s*/i, "").trim();
}

/** Technique label pieces: name first, id second. */
export const techLabel = (t: { id: string; name?: string | null; official_name?: string | null }) => ({ name: t.official_name || t.name || t.id, id: t.id });

/** "1 technique · GNSS receiver" style summary for an analysed item. */
export function itemSummary(ttps: number, components: string[]): string {
  const t = ttps ? `${ttps} technique${ttps === 1 ? "" : "s"}` : "";
  const c = components.length ? (components.length === 1 ? components[0]! : `${components[0]} +${components.length - 1}`) : "";
  return [t, c].filter(Boolean).join(" · ");
}
