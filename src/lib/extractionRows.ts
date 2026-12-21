import type { ExtractionRow } from "./data";

/** Latest extraction per report (rows arrive newest first). Pure, so offline tools can use it without a database client. */
export function latestByReport(ex: ExtractionRow[]) {
  const m = new Map<string, ExtractionRow>();
  for (const e of ex) if (!m.has(e.report_id)) m.set(e.report_id, e);
  return m;
}
