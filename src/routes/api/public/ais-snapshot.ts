import { createFileRoute } from "@tanstack/react-router";
import { AIS_STREAM_URL, LISTEN_MS, finnishSnapshot, collect, parsePosition, subscription, type AisSnapshot } from "@/lib/aisSnapshot";

import { SupabaseRequestAuthError, verifySupabaseRequest } from "@/integrations/supabase/request-auth.server";
import { worldSnapshot } from "@/lib/worldAis.server";
import { serverDb } from "@/lib/db.server";

const FRESH_MS = 50_000;
const STALE_MS = 5 * 60_000;
const LEASE_MS = LISTEN_MS + 33_000;

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "Vary": "Authorization" },
  });
}

async function listen(apiKey: string): Promise<AisSnapshot> {
  const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WS) throw new Error("WebSocket is not available in this runtime");
  const started = Date.now();
  const reports: NonNullable<ReturnType<typeof parsePosition>>[] = [];
  await new Promise<void>((resolve, reject) => {
    const ws = new WS(AIS_STREAM_URL);
    const done = () => { clearTimeout(timer); try { ws.close(); } catch { /* already closed */ } resolve(); };
    const timer = setTimeout(done, LISTEN_MS);
    ws.onopen = () => ws.send(subscription(apiKey));
    ws.onmessage = async (e: MessageEvent) => {
      const raw = typeof e.data === "string" ? e.data : e.data instanceof Blob ? await e.data.text() : new TextDecoder().decode(e.data as ArrayBuffer);
      const p = parsePosition(raw); if (p) reports.push(p);
      if (reports.length > 60_000) done();
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("AIS stream connection failed")); };
    ws.onclose = () => { clearTimeout(timer); resolve(); };
  });
  return { at: new Date().toISOString(), listenedMs: Date.now() - started, vessels: collect(reports), source: "aisstream.io" };
}

async function regional() {
  const response=await fetch("https://meri.digitraffic.fi/api/ais/v1/locations",{
    headers:{"Digitraffic-User":"Maribly/1.0 maribly.com","Accept":"application/json"},
    signal:AbortSignal.timeout(8500),redirect:"error",cache:"no-store"
  });
  if(!response.ok) throw new Error("Regional AIS unavailable");
  const sample=finnishSnapshot(await response.json(),Date.now());
  if(!sample) throw new Error("No recent regional positions");
  return sample;
}

async function sample(key:string|undefined,finland:boolean):Promise<AisSnapshot>{
  if(finland) return regional();
  try {
    return await worldSnapshot();
  } catch { /* Continue with the existing stream or the Baltic backup. */ }
  if(key && Date.now()<Date.UTC(2027,0,1)){
    try{
      const primary=await listen(key);
      if(primary.vessels.length) return {...primary, fallback:true};
    } catch { /* The regional provider uses no account credentials. */ }
  }
  return {...await regional(),fallback:true};
}

type CacheEntry = { snapshot?: AisSnapshot; finland?: AisSnapshot; leaseUntil?: number };

async function snapshotResponse(key: string|undefined, finland:boolean) {
  const sb = serverDb();
  const row = await sb.from("app_meta").select("value,updated_at").eq("key", "ais_snapshot").single();
  if (row.error) return json({ error: "AIS snapshot cache unavailable." }, 503);

  const cache = row.data.value as CacheEntry;
  const now = Date.now();
  const slot=finland?"finland":"snapshot";
  const previous = cache[slot];
  const age = previous ? now - Date.parse(previous.at) : Infinity;
  if (previous && age < FRESH_MS) return json(previous);

  // The conditional update claims one refresh across all server instances.
  const waiting = () => previous?.vessels.length && age < STALE_MS
    ? json({...previous,stale:true})
    : json({ pending: true }, 202);
  if ((cache.leaseUntil ?? 0) > now) return waiting();
  const claimAt = new Date(Math.max(now, Date.parse(row.data.updated_at) + 1)).toISOString();
  const claim = await sb.from("app_meta")
    .update({ value: { ...cache, leaseUntil: now + LEASE_MS } as never, updated_at: claimAt })
    .eq("key", "ais_snapshot").eq("updated_at", row.data.updated_at)
    .select("key").maybeSingle();
  if (claim.error) return json({ error: "AIS snapshot cache unavailable." }, 503);
  if (!claim.data) return waiting();

  try {
    const snapshot = await sample(key,finland);
    const saved = await sb.from("app_meta")
      .update({ value: { ...cache,[slot]:snapshot,leaseUntil:0 } as never, updated_at: new Date(Math.max(Date.now(), Date.parse(claimAt) + 1)).toISOString() })
      .eq("key", "ais_snapshot").eq("updated_at", claimAt);
    if (saved.error) console.error("Failed to save AIS snapshot");
    return json(snapshot);
  } catch {
    // Keep the lease until expiry so an upstream failure does not cause a retry storm.
    if (previous?.vessels.length && age < STALE_MS) return json({...previous,stale:true});
    return json({ error: "AIS stream unavailable." }, 502);
  }
}

export const Route = createFileRoute("/api/public/ais-snapshot")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { supabase, userId } = await verifySupabaseRequest(request, true);
          const membership = await supabase.from("user_roles").select("role").eq("user_id", userId).limit(1);
          if (membership.error) return json({ error: "Membership verification unavailable." }, 503);
          if (!membership.data.some(row => row.role === "owner")) return json({ error: "Owner access required." }, 403);
        } catch (error) {
          if (error instanceof SupabaseRequestAuthError) return json({ error: error.message }, error.status);
          return json({ error: "Session verification unavailable." }, 503);
        }

        const key = process.env["AISSTREAM_API_KEY"];
        return snapshotResponse(key,new URL(request.url).searchParams.get("region")==="fi");
      },
    },
  },
});
