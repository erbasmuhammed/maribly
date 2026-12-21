// Append-only extraction history (pure planning step, tested without a database).
// A new analysis of a report becomes a new version; earlier versions are marked superseded but kept, together with
// their expert reviews. Reviews whose mapping still exists in the new version are carried forward as copies that
// point back to the original decision; the originals stay attached to the version they were made on.

export type PreviousExtraction = { id: string; version?: number | null; superseded_at?: string | null; created_at: string };
export type ReviewRow = { id: string; extraction_id: string; report_id: string; mapping_type: string; mapping_key: string; decision: string; corrected_component_id: string | null; notes: string | null; reviewer?: string | null };

export type VersionPlan = {
  version: number;
  /** Earlier versions that are still current and must be marked superseded. */
  supersede: string[];
  /** Reviews to copy onto the new version (without id; the new extraction id is filled in by the caller). */
  carry: (Omit<ReviewRow, "id" | "extraction_id"> & { carried_from_review_id: string })[];
};

export function planExtractionVersion(previous: PreviousExtraction[], reviews: ReviewRow[], newKeys: Set<string>): VersionPlan {
  // Rows created before versioning have no version number; count them in creation order.
  const ordered = [...previous].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const highest = ordered.reduce((m, p, i) => Math.max(m, p.version ?? i + 1), 0);
  const current = ordered.filter((p) => !p.superseded_at);
  const latest = ordered[ordered.length - 1];
  const fromLatest = latest ? reviews.filter((r) => r.extraction_id === latest.id) : [];
  return {
    version: highest + 1,
    supersede: current.map((p) => p.id),
    carry: fromLatest.filter((r) => newKeys.has(`${r.mapping_type}|${r.mapping_key}`)).map((r) => ({
      report_id: r.report_id, mapping_type: r.mapping_type, mapping_key: r.mapping_key, decision: r.decision,
      corrected_component_id: r.corrected_component_id, notes: r.notes, reviewer: r.reviewer ?? null, carried_from_review_id: r.id,
    })),
  };
}

/** PostgREST/Postgres error for a column the database does not have yet (migration not applied). */
export const isMissingColumnError = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist|Could not find the .* column/i.test(e.message ?? ""));
