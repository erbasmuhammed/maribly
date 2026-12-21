/**
 * Minimal stand-in for the Supabase API gateway, for the local demo stack only (127.0.0.1):
 *   /rest/v1/*  -> PostgREST     /auth/v1/* -> Supabase Auth (GoTrue)
 * Adds permissive CORS for the local dev server. Never expose this outside localhost.
 *   bun scripts/dev/demo-stack/gateway.ts   (GATEWAY_PORT, POSTGREST_URL, GOTRUE_URL)
 */
const port = Number(process.env["GATEWAY_PORT"] ?? 54321);
const rest = process.env["POSTGREST_URL"] ?? "http://127.0.0.1:54330";
const auth = process.env["GOTRUE_URL"] ?? "http://127.0.0.1:54331";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, prefer, range, accept-profile, content-profile, x-client-info, x-supabase-api-version",
  "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS, HEAD",
  "access-control-expose-headers": "content-range, range, x-total-count",
};

Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const route = url.pathname.startsWith("/rest/v1") ? { base: rest, strip: "/rest/v1" } : url.pathname.startsWith("/auth/v1") ? { base: auth, strip: "/auth/v1" } : null;
    if (!route) return new Response("not found", { status: 404, headers: cors });
    const headers = new Headers(req.headers);
    headers.delete("host");
    // Like the hosted gateway: a request carrying only the apikey is made with that key's role.
    if (!headers.get("authorization") && headers.get("apikey")) headers.set("authorization", `Bearer ${headers.get("apikey")}`);
    const target = route.base + (url.pathname.slice(route.strip.length) || "/") + url.search;
    const res = await fetch(target, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(), redirect: "manual" });
    const out = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    out.delete("content-encoding"); out.delete("content-length");
    return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
  },
});
console.log(`gateway on http://127.0.0.1:${port} (rest ${rest}, auth ${auth})`);
