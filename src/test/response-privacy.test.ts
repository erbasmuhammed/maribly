// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import server from "@/server";
const {handle}=vi.hoisted(()=>({handle:vi.fn()}));
vi.mock("@tanstack/react-start/server-entry",()=>({default:{fetch:handle}}));
vi.mock("@/lib/error-capture",()=>({consumeLastCapturedError:vi.fn()}));
describe("Private response handling",()=>{
  it.each([
    {request:{headers:{authorization:"Bearer fixture"}},status:200},
    {request:{headers:{cookie:"fixture=true"}},status:200},
    {request:{method:"POST"},status:200},
    {request:{},status:401},
    {request:{},status:403},
    {request:{},status:500},
  ])("prevents caching case %#",async({request,status})=>{
    handle.mockResolvedValueOnce(new Response("fixture",{status,headers:{
      "cache-control":"public", "cdn-cache-control":"public","vercel-cdn-cache-control":"public"
    }}));
    const r=await server.fetch(new Request("https://example.test/",request),{},{});
    expect(r.status).toBe(status);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.has("cdn-cache-control")).toBe(false);
    expect(r.headers.has("vercel-cdn-cache-control")).toBe(false);
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("keeps static caching for a public response without cookies",async()=>{
    handle.mockResolvedValueOnce(new Response("fixture",{headers:{"cache-control":"public, max-age=60"}}));
    const r=await server.fetch(new Request("https://example.test/"),{},{});
    expect(r.headers.get("cache-control")).toBe("public, max-age=60");
  });
});
