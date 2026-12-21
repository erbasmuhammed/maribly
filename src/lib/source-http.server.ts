import { lookup } from "node:dns/promises";
import { request, type RequestOptions } from "node:https";
import { BlockList, isIP } from "node:net";

const nonPublic = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) nonPublic.addSubnet(network, bits);
for (const [network, bits] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) nonPublic.addSubnet(network, bits, "ipv6");
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !nonPublic.check(address);
  return family === 6 && globalIpv6.check(address, "ipv6") && !nonPublic.check(address, "ipv6");
}

export function publicSourceUrl(input: string | URL): URL {
  const url = new URL(input);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      (isIP(host) ? !isPublicAddress(host) : !host.includes(".") || /(?:^|\.)(?:localhost|local|internal)$/.test(host))) {
    throw new Error("Source must use a public HTTPS address");
  }
  return url;
}

/** Reuse only the source's configured query fields. Credentials go to the fixed endpoint. */
export function providerUrl(stored: string, endpoint: string, parameters: readonly string[]): URL {
  const source = new URL(stored);
  const target = new URL(endpoint);
  for (const key of parameters) {
    const value = source.searchParams.get(key);
    if (value !== null) target.searchParams.set(key, value);
  }
  return target;
}

type SourceRequest = {
  signal: AbortSignal;
  headers?: HeadersInit;
  method?: string;
  body?: string;
  followRedirects?: boolean;
  maxBytes?: number;
  /** Past the size limit, end the body there instead of failing. For feeds only: they list the newest entries first
   * and are read entry by entry, so the entries that arrived whole are still usable. */
  truncate?: boolean;
};

function requestSource(url: URL, options: SourceRequest): Promise<Response> {
  return new Promise((resolve, reject) => {
    const headers = new Headers(options.headers);
    // Avoid unbounded decompression and keep the same byte limit for every provider.
    headers.set("Accept-Encoding", "identity");
    const requestOptions: RequestOptions & { autoSelectFamily: boolean } = {
      method: options.method ?? "GET",
      headers: Object.fromEntries(headers),
      signal: options.signal,
      agent: false,
      autoSelectFamily: false,
      // Check the DNS answers used by this connection, not a separate preflight resolution.
      lookup(host, _lookupOptions, callback) {
        void lookup(host, { all: true }).then((addresses) => {
          if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
            callback(new Error("Source resolved to a non-public address"), "", 0);
            return;
          }
          const selected = addresses.find(({ family }) => family === 4) ?? addresses[0]!;
          callback(null, selected.address, selected.family);
        }, (error: Error) => callback(error, "", 0));
      },
    };
    const req = request(url, requestOptions, (message) => {
      const status = message.statusCode ?? 502;
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(message.headers)) {
        if (value !== undefined) responseHeaders.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
      const noBody = status === 204 || status === 205 || status === 304;
      if (noBody || (status >= 300 && status < 400)) {
        message.destroy();
        resolve(new Response(null, { status, headers: responseHeaders }));
        return;
      }
      const limit = options.maxBytes ?? 24 * 1024 * 1024;
      const encoding = responseHeaders.get("content-encoding");
      if ((!options.truncate && Number(responseHeaders.get("content-length")) > limit) || (encoding && encoding !== "identity")) {
        message.destroy();
        reject(new Error("Unsupported source response encoding or size"));
        return;
      }
      // Read the body by hand rather than through Readable.toWeb, so a truncated feed can stop the download at the
      // limit (a large feed used to be drained to the end unread, which took minutes).
      let bytes = 0, done = false;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const finish = (error?: Error) => { if (done) return; done = true; if (error) controller.error(error); else controller.close(); };
          message.on("data", (chunk: Buffer) => {
            if (done) return;
            const room = limit - bytes;
            bytes += chunk.byteLength;
            if (bytes <= limit) { controller.enqueue(new Uint8Array(chunk)); return; }
            // Truncating: pass on what fits and stop reading. Otherwise the response is too large.
            if (options.truncate) { if (room > 0) controller.enqueue(new Uint8Array(chunk.subarray(0, room))); finish(); }
            else finish(new Error("Source response exceeded the size limit"));
            message.destroy();
          });
          message.on("end", () => finish());
          message.on("error", (error) => finish(error));
          message.on("close", () => finish(message.complete ? undefined : new Error("Source response ended early")));
        },
        cancel() { done = true; message.destroy(); },
      });
      resolve(new Response(body, { status, headers: responseHeaders }));
    });
    req.on("error", reject);
    req.end(options.body);
  });
}

const redirectCodes = new Set([301, 302, 303, 307, 308]);

export async function fetchPublicSource(input: string, options: SourceRequest): Promise<{ response: Response; url: string }> {
  let url = publicSourceUrl(input);
  const headers = new Headers(options.headers);
  const credentialed = ["authorization", "cookie", "x-api-key", "x-otx-api-key"].some((name) => headers.has(name)) || url.searchParams.has("api_key");
  for (let hop = 0; ; hop++) {
    const response = await requestSource(url, options);
    if (!redirectCodes.has(response.status)) return { response, url: url.href };
    if (credentialed || options.followRedirects === false || (options.method && options.method !== "GET") || hop >= 4) {
      throw new Error("Source redirect refused");
    }
    const location = response.headers.get("location");
    if (!location) throw new Error("Source redirect missing a destination");
    url = publicSourceUrl(new URL(location, url));
  }
}
