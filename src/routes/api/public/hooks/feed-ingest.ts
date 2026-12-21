import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Scheduled ingestion. Requires the server-only secret token in the Authorization header,
// does a full run every 3 hours (intervening calls process the backlog),
// refuses to run more than once per 30 minutes, and stays bounded by the daily AI cap.
export const Route = createFileRoute("/api/public/hooks/feed-ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const match = /^Bearer ([A-Za-z0-9]+)$/.exec(request.headers.get("authorization") ?? "");
        if (!match) return json({ error: "Unauthorized" }, 401);
        const { serverDb } = await import("@/lib/db.server");
        const sb = serverDb();
        const { data: row } = await sb.from("cron_tokens").select("token").eq("name", "feed_ingest").maybeSingle();
        if (!row?.token) return json({ error: "Server configuration error" }, 500);
        const { createHash, timingSafeEqual } = await import("node:crypto");
        const d = (v: string) => createHash("sha256").update(v, "utf8").digest();
        if (!timingSafeEqual(d(match[1]!), d(row.token))) return json({ error: "Unauthorized" }, 401);

        const now = new Date();
        const [full, any] = await Promise.all([
          sb.from("feed_runs").select("started_at").eq("trigger", "schedule").order("started_at", { ascending: false }).limit(1),
          sb.from("feed_runs").select("started_at").in("trigger", ["schedule","schedule_queue"]).order("started_at", { ascending: false }).limit(1),
        ]);
        if (full.error || any.error) return json({ error: "Schedule unavailable" }, 503);
        const { scheduledWork } = await import("@/lib/schedule");
        const mode = scheduledWork(now, full.data?.[0] ? Date.parse(full.data[0].started_at) : null,
          any.data?.[0] ? Date.parse(any.data[0].started_at) : null);
        const log = (trigger: string, error: string) =>
          sb.from("feed_runs").insert({ trigger, finished_at: new Date().toISOString(), summary: { error } as never });
        if (mode === "skip") {
          const msg = "Refused: a scheduled run already happened in the last 30 minutes.";
          await log("schedule_skipped", msg);
          return json({ skipped: msg }, 429);
        }

        const { runIngestion, pausedReason, extractionsLeftToday } = await import("@/lib/feed.server");
        try {
          if (mode === "queue") {
            const waiting = await sb.from("feed_items").select("id").eq("status", "relevant").limit(1);
            if (waiting.error) return json({ error: "Queue unavailable" }, 503);
            if (!waiting.data?.length || await pausedReason(sb) || await extractionsLeftToday(sb) < 1)
              return json({ skipped: "No work available within the current analysis budget." });
            return json(await runIngestion({ trigger: "schedule_queue", force: false, maxSources: 0,
              maxTriageItems: 0, maxExtractions: 8, budgetMs: 155_000 }));
          }
          // One shared run for every user: fetch due sources, AI-check new items, then analyse the most relevant
          // ones until the daily cap or a time budget well inside the 300 s function limit.
          return json(await runIngestion({ trigger: "schedule", force: false, maxExtractions: 8, maxTriageItems: 80, budgetMs: 170_000 }));
        } catch (e) {
          await log(mode === "queue" ? "schedule_queue_failed" : "schedule_failed", e instanceof Error ? e.message : String(e));
          return json({ error: "Run failed" }, 500);
        }
      },
    },
  },
});
