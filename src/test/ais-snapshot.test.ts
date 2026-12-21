// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseRequestAuthError } from "@/integrations/supabase/request-auth.server";
import { Route } from "@/routes/api/public/ais-snapshot";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), db: vi.fn(), read: vi.fn(), membership: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@/lib/db.server", () => ({ serverDb: mocks.db }));
vi.mock("@/integrations/supabase/request-auth.server", () => ({
  verifySupabaseRequest: mocks.verify,
  SupabaseRequestAuthError: class extends Error {
    constructor(readonly status: number, message: string) { super(message); }
  },
}));

const get = (Route as unknown as { server: { handlers: { GET: (ctx: { request: Request }) => Promise<Response> } } }).server.handlers.GET;
const request = new Request("https://maribly.example/api/public/ais-snapshot");

afterEach(()=>vi.unstubAllGlobals());

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("AISSTREAM_API_KEY", "fake-test-key");
  mocks.verify.mockResolvedValue({
    userId: "member",
    supabase: { from: () => ({ select: () => ({ eq: () => ({ limit: mocks.membership }) }) }) },
  });
  mocks.membership.mockResolvedValue({ data: [{ role: "owner" }], error: null });
  mocks.db.mockReturnValue({ from: () => ({ select: () => ({ eq: () => ({ single: mocks.read }) }) }) });
});

describe("AIS snapshot access", () => {
  it("returns 401 without touching the server cache when authentication fails", async () => {
    mocks.verify.mockRejectedValue(new SupabaseRequestAuthError(401, "Unauthorized"));
    const response = await get({ request });
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("returns 403 to a signed-in non-member without touching the cache", async () => {
    mocks.membership.mockResolvedValue({ data: [], error: null });
    expect((await get({ request })).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it.each(["editor","viewer"])("refuses bulk positions to a %s", async role => {
    mocks.membership.mockResolvedValue({data:[{role}],error:null});
    expect((await get({request})).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("returns a private server-cached snapshot to the owner", async () => {
    const snapshot = { at: new Date().toISOString(), listenedMs: 20_000, vessels: [], source: "aisstream.io" };
    mocks.read.mockResolvedValue({ data: { value: { snapshot }, updated_at: snapshot.at }, error: null });
    const response = await get({ request });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual(snapshot);
    expect(mocks.verify).toHaveBeenCalledWith(request, true);
  });

  it("waits when another server instance is refreshing a cold cache", async () => {
    mocks.read.mockResolvedValue({ data: { value: { leaseUntil: Date.now() + 30000 }, updated_at: new Date().toISOString() }, error: null });
    const response = await get({ request });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ pending: true });
  });
});

describe("regional fallback",()=>{
  function fakeCache(){
    mocks.read.mockResolvedValue({data:{value:{},updated_at:new Date().toISOString()},error:null});
    const update=vi.fn(()=>({eq:()=>({eq:()=>({select:()=>({maybeSingle:async()=>({data:{key:"ais_snapshot"},error:null})}),error:null})})}));
    mocks.db.mockReturnValue({from:()=>({select:()=>({eq:()=>({single:mocks.read})}),update})});
    return update;
  }
  it.each([true,false])("returns a labelled regional sample without forwarding credentials, explicit choice %s",async explicit=>{
    const update=fakeCache();
    if(!explicit)vi.stubEnv("AISSTREAM_API_KEY","");
    const upstream=vi.fn(async()=>Response.json({type:"FeatureCollection",features:[{mmsi:123456780,geometry:{type:"Point",coordinates:[24.78,60.1]},properties:{timestampExternal:Date.now()}}]}));
    vi.stubGlobal("fetch",upstream);
    const response=await get({request:explicit?new Request(request.url+"?region=fi"):request});
    expect(response.status).toBe(200);
    const result=await response.json();
    expect(result.source).toBe("digitraffic.fi");
    expect(Boolean(result.fallback)).toBe(!explicit);
    expect(result.vessels).toEqual([{lat:60.1,lon:24.78,cog:null,sog:null}]);
    expect(upstream).toHaveBeenCalledTimes(explicit ? 1 : 17);
    expect(JSON.stringify(upstream.mock.calls)).not.toContain("fake-test-key");
    expect(update).toHaveBeenCalledTimes(2);
  });
  it("does not mark an empty upstream sample as fresh",async()=>{
    fakeCache();
    vi.stubGlobal("fetch",async()=>Response.json({type:"FeatureCollection",features:[]}));
    expect((await get({request:new Request(request.url+"?region=fi")})).status).toBe(502);
  });
});
