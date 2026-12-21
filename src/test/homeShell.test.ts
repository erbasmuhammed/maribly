// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import server from "@/server";

const { handle } = vi.hoisted(() => ({ handle: vi.fn() }));
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: handle } }));
vi.mock("@/lib/error-capture", () => ({ consumeLastCapturedError: vi.fn() }));

describe("Welcome shell caching", () => {
  async function load(path: string, request: HeadersInit = {}, response: HeadersInit = {}) {
    const headers = new Headers(response);
    headers.set("Content-Type", "text/html; charset=utf-8");
    handle.mockResolvedValueOnce(new Response("shell", { headers }));
    return (await server.fetch(new Request("https://example.test" + path, { headers: request }), {}, {})).headers;
  }
  it("limits the CDN policy to the plain anonymous home document", async () => {
    expect((await load("/")).get("Vercel-CDN-Cache-Control")).toBe("public, s-maxage=300");
    for (const url of ["/?view=1", "/auth", "/review", "/feed"]) {
      expect((await load(url)).has("Vercel-CDN-Cache-Control")).toBe(false);
    }
    expect((await load("/", {}, {"Cache-Control":"no-store"})).has("Vercel-CDN-Cache-Control")).toBe(false);
  });
  it("excludes sessions, reviews and responses that set cookies", async () => {
    for (const name of ["cookie", "authorization", "X-Maribly-Review"]) {
      const headers = await load("/", { [name]: "fixture" });
      expect(headers.get("Cache-Control")).toBe("private, no-store");
      expect(headers.has("Vercel-CDN-Cache-Control")).toBe(false);
    }
    expect((await load("/", {}, {"Set-Cookie":"fixture=1"})).has("Vercel-CDN-Cache-Control")).toBe(false);
  });
});
