import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CveFacts = { id: string; cvss: number | null; cvss_version: string | null; kev: boolean | null };

/** CVSS base score and CISA KEV flag per CVE, from NVD CVE API 2.0 (cached in cve_cache). Members only. */
export const getCveFacts = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().regex(/^CVE-\d{4}-\d{4,}$/i)).max(20) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_member", { _user_id: context.userId });
    if (!member) throw new Response("Forbidden", { status: 403 });
    const { serverDb } = await import("./db.server");
    const sb = serverDb();
    const ids = [...new Set(data.ids.map((i) => i.toUpperCase()))];
    const { data: cached } = await sb.from("cve_cache").select("cve_id,cvss,cvss_version,kev,facts_checked_at").in("cve_id", ids);
    const out = new Map<string, CveFacts>();
    for (const c of cached ?? []) if (c.facts_checked_at) out.set(c.cve_id, { id: c.cve_id, cvss: c.cvss === null ? null : Number(c.cvss), cvss_version: c.cvss_version, kev: c.kev });
    let calls = 0;
    for (const id of ids) {
      if (out.has(id) || calls >= 4) continue;
      if (calls++) await new Promise((r) => setTimeout(r, 6500));
      try {
        const res = await fetch(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(id)}`, { headers: { "User-Agent": "maritime-cti-mapper (research prototype)" } });
        if (!res.ok) continue;
        type M = { cvssData: { baseScore: number; version: string } }[];
        const j = (await res.json()) as { vulnerabilities?: { cve: { cisaExploitAdd?: string; metrics?: { cvssMetricV40?: M; cvssMetricV31?: M; cvssMetricV30?: M; cvssMetricV2?: M } } }[] };
        const v = j.vulnerabilities?.[0]?.cve; if (!v) continue;
        const m = v.metrics?.cvssMetricV40?.[0] ?? v.metrics?.cvssMetricV31?.[0] ?? v.metrics?.cvssMetricV30?.[0] ?? v.metrics?.cvssMetricV2?.[0];
        const f: CveFacts = { id, cvss: m?.cvssData.baseScore ?? null, cvss_version: m?.cvssData.version ?? null, kev: !!v.cisaExploitAdd };
        out.set(id, f);
        await sb.from("cve_cache").upsert({ cve_id: id, status: "VALID", cvss: f.cvss, cvss_version: f.cvss_version, kev: f.kev, facts_checked_at: new Date().toISOString(), checked_at: new Date().toISOString() }, { onConflict: "cve_id" });
      } catch { /* leave unknown */ }
    }
    return ids.map((id) => out.get(id) ?? { id, cvss: null, cvss_version: null, kev: null });
  });
