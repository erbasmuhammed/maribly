// @vitest-environment node
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPublicSource, isPublicAddress, providerUrl, publicSourceUrl } from "./source-http.server";

const mocks = vi.hoisted(() => ({ request: vi.fn(), lookup: vi.fn() }));
vi.mock("node:https", () => ({ request: mocks.request }));
vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));

function upstream(status: number, headers: Record<string, string> = {}) {
  const message = Object.assign(Readable.from([Buffer.from("response")]), { statusCode: status, headers });
  return message;
}

beforeEach(() => {
  mocks.request.mockReset();
  mocks.lookup.mockReset();
});

describe("outbound source requests", () => {
  it.each(["127.0.0.1", "10.12.0.1", "169.254.169.254", "100.100.100.200", "192.168.1.1", "::1", "fe80::1", "::ffff:127.0.0.1", "fc00::1"])("rejects non-public address %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it("allows public addresses and rejects disguised local URLs", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
    for (const url of ["https://2130706433/", "https://0x7f000001/", "https://[::ffff:7f00:1]/", "https://api.example.com:8443/", "https://user@api.example.com/", "http://api.example.com/"]) {
      expect(() => publicSourceUrl(url)).toThrow();
    }
  });

  it("takes only allowed query values from a configurable provider source", () => {
    const url = providerUrl("https://untrusted.example/capture?search=ship&api_key=ignore&other=ignore", "https://api.openalex.org/works", ["search"]);
    expect(url.href).toBe("https://api.openalex.org/works?search=ship");
  });

  it("rejects mixed public and private DNS answers for the connection", async () => {
    mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }, { address: "127.0.0.1", family: 4 }]);
    mocks.request.mockImplementation((url, options) => {
      const req = Object.assign(new EventEmitter(), { end() {
        options.lookup(url.hostname, {}, (error: Error | null) => req.emit("error", error));
      } });
      return req;
    });
    await expect(fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000) }))
      .rejects.toThrow("non-public address");
  });

  it.each([
    ["https://api.example.com/feed", { "X-API-Key": "dummy-key" }],
    ["https://api.example.com/feed?api_key=dummy-key", {}],
  ])("refuses redirects when credentials are present", async (url, headers) => {
    mocks.request.mockImplementation((_url, _options, callback) => Object.assign(new EventEmitter(), {
      end() { callback(upstream(302, { location: "https://untrusted.example/capture" })); },
    }));
    await expect(fetchPublicSource(url, { signal: AbortSignal.timeout(5000), headers: headers as Record<string, string> }))
      .rejects.toThrow("redirect refused");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("checks an uncredentialed redirect before opening a second connection", async () => {
    mocks.request.mockImplementation((_url, _options, callback) => Object.assign(new EventEmitter(), {
      end() { callback(upstream(302, { location: "https://169.254.169.254/latest" })); },
    }));
    await expect(fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000) }))
      .rejects.toThrow("public HTTPS");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("ends a response at the size limit when the caller asks for that", async () => {
    mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    const big = () => Object.assign(Readable.from([Buffer.from("aaaa"), Buffer.from("bbbb"), Buffer.from("cccc")]), { statusCode: 200, headers: {} });
    mocks.request.mockImplementation((_url, _options, callback) => Object.assign(new EventEmitter(), { end() { callback(big()); } }));
    const cut = await fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000), maxBytes: 6, truncate: true });
    expect(await cut.response.text()).toBe("aaaabb");
  });

  it("stops downloading a truncated feed at the limit instead of draining the rest", async () => {
    mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    let read = 0;
    const endless = Object.assign(new Readable({ read() { read++; this.push(Buffer.from("xxxx")); } }), { statusCode: 200, headers: {} });
    mocks.request.mockImplementation((_url, _options, callback) => Object.assign(new EventEmitter(), { end() { callback(endless); } }));
    const cut = await fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000), maxBytes: 10, truncate: true });
    expect(await cut.response.text()).toBe("xxxxxxxxxx");
    expect(endless.destroyed).toBe(true);
    expect(read).toBeLessThan(10);
  });

  it("fails a response over the size limit when truncating was not asked for", async () => {
    mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    const big = Object.assign(Readable.from([Buffer.from("aaaa"), Buffer.from("bbbb")]), { statusCode: 200, headers: {} });
    mocks.request.mockImplementation((_url, _options, callback) => Object.assign(new EventEmitter(), { end() { callback(big); } }));
    const res = await fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000), maxBytes: 6 });
    await expect(res.response.text()).rejects.toThrow("size limit");
  });

  it("follows a legitimate redirect and returns the final response and URL", async () => {
    mocks.request.mockImplementation((url, _options, callback) => Object.assign(new EventEmitter(), {
      end() {
        callback(url.pathname === "/" ? upstream(302, { location: "/feed" }) : upstream(200));
      },
    }));
    const result = await fetchPublicSource("https://feed.example.com/", { signal: AbortSignal.timeout(5000) });
    expect(result.url).toBe("https://feed.example.com/feed");
    expect(await result.response.text()).toBe("response");
  });
});
