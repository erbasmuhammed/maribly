import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireEditor, requireOwner } from "./editor-middleware";

export const runExtraction = createServerFn({ method: "POST" })
  .middleware([requireEditor])
  .inputValidator((d) => z.object({ reportId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { serverDb } = await import("./db.server");
    const { extractionsLeftToday, pausedReason, bumpUsage } = await import("./feed.server");
    const sb = serverDb();
    const paused = await pausedReason(sb);
    if (paused) throw new Error(`AI paused: ${paused}`);
    if ((await extractionsLeftToday(sb)) <= 0) throw new Error("Daily AI processing cap reached.");
    await bumpUsage(sb, { extractions: 1 });
    const { extractReport } = await import("./extract.server");
    let out: Awaited<ReturnType<typeof extractReport>>;
    try { out = await extractReport(data.reportId); }
    catch (e) {
      // Report-page runs used to lose the provider error. Keep it on an unfinished feed item
      // so the exact cause is visible later; a completed item keeps its earlier result.
      const msg = (e as Error).message.slice(0, 500);
      await sb.from("feed_items").update({ status: "failed", error: msg }).eq("report_id", data.reportId).neq("status", "done").then(undefined, () => undefined);
      throw e;
    }
    const { ensureReportFeedItem } = await import("./feed.server");
    await ensureReportFeedItem(sb, data.reportId, out.model, out.promptTag).catch(() => undefined);
    return { extractionId: out.extractionId, model: out.model, promptTag: out.promptTag };
  });

export const syncKnowledgeBase = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async () => {
    const { runKbSync } = await import("./kb.server");
    return runKbSync();
  });

/** Owner-only: apply the current deterministic validation rules to the stored model output of one report.
 * Stores a new extraction version; nothing is overwritten and no AI is called. */
export const revalidateStored = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ reportId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { revalidateExtraction } = await import("./extract.server");
    return { extractionId: await revalidateExtraction(data.reportId) };
  });
