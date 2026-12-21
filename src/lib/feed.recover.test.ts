import { expect, it } from "vitest";
import { recoverInterrupted } from "./feed.server";

/** Minimal query adapter for the recovery step. */
function db(tables: Record<string, Record<string, unknown>[]>) {
  return { from(table: string) {
    let rows = tables[table]!; let patch: Record<string, unknown> | undefined;
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q; },
      is: (k: string, v: unknown) => { rows = rows.filter((r) => (r[k] ?? null) === v); return q; },
      lt: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) < v); return q; },
      in: (k: string, vs: unknown[]) => { rows = rows.filter((r) => vs.includes(r[k])); return q; },
      update: (v: Record<string, unknown>) => { patch = v; return q; },
      then: (res: (v: unknown) => unknown) => { if (patch) rows.forEach((r) => Object.assign(r, patch)); return Promise.resolve({ data: rows, error: null }).then(res); },
    };
    return q;
  } };
}

it("closes runs stopped by the platform and puts half-processed items back in the queue", async () => {
  const now = Date.parse("2026-11-03T10:00:00Z");
  const ago = (min: number) => new Date(now - min * 60e3).toISOString();
  const runs = [{ id: "old", started_at: ago(180), finished_at: null }, { id: "live", started_at: ago(2), finished_at: null }];
  const items = [
    { id: "t-old", status: "triaging", processing_started_at: null },
    { id: "t-live", status: "triaging", processing_started_at: ago(1) },
    { id: "e-old", status: "extracting", processing_started_at: ago(30) },
    { id: "e-live", status: "extracting", processing_started_at: ago(3) },
  ];
  const r = await recoverInterrupted(db({ feed_runs: runs, feed_items: items }) as never, now);
  expect(r).toEqual({ runs: 1, triaging: 1, extracting: 1, noVerdict: 0 });
  expect(runs.find((x) => x.id === "old")!.finished_at).not.toBeNull();
  expect(runs.find((x) => x.id === "live")!.finished_at).toBeNull();
  expect(items.map((i) => [i.id, i.status])).toEqual([["t-old", "queued"], ["t-live", "triaging"], ["e-old", "relevant"], ["e-live", "extracting"]]);
});
