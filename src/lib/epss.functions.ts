import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** EPSS (FIRST.org): the probability that a CVE is exploited in the next 30 days, and its percentile. Public API, no key. */
export const epssScores = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cves: z.array(z.string().regex(/^CVE-\d{4}-\d{4,}$/i)).max(300) }).parse(d))
  .handler(async ({ data }) => {
    const out: Record<string, { epss: number; percentile: number; date: string }> = {};
    const ids = [...new Set(data.cves.map((c) => c.toUpperCase()))];
    for (let i = 0; i < ids.length; i += 100) {
      const r = await fetch(`https://api.first.org/data/v1/epss?cve=${ids.slice(i, i + 100).join(",")}`, { signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`EPSS service answered ${r.status}`);
      const j = (await r.json()) as { data?: { cve: string; epss: string; percentile: string; date: string }[] };
      for (const x of j.data ?? []) out[x.cve.toUpperCase()] = { epss: Number(x.epss), percentile: Number(x.percentile), date: x.date };
    }
    return out;
  });
