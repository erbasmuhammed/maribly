import type { ExtractionRow } from "./data";

// One short-lived, authenticated ciphertext per tab. No key, token, source
// article, raw model output, user flags or reviews are written by this cache.
// Its only consumer rechecks all IDs and revisions with RLS before reuse.
const slot = "maribly:versions:v1";
const ttl = 5 * 60_000;
const maxBytes = 1_500_000;
let sessionKey: Promise<CryptoKey | null> | undefined;
let generation = 0;
const bytes = (s: string) => new TextEncoder().encode(s);

async function derive(token: string, owner: string) {
  const material = await crypto.subtle.importKey("raw", bytes(token), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name:"HKDF", hash:"SHA-256", salt:bytes(owner), info:bytes(slot) }, material,
    { name:"AES-GCM", length:256 }, false, ["encrypt","decrypt"],
  );
}

export function startReaderSession(owner: string, token: string) {
  generation++;
  sessionKey = owner && token ? derive(token, owner).catch(() => null) : undefined;
}

export function endReaderSession() {
  generation++;
  sessionKey = undefined;
  try { sessionStorage.removeItem(slot); } catch { /* optional */ }
}

function encode(buf: Uint8Array) {
  let s = "";
  for (let i=0; i<buf.length; i+=8192) s += String.fromCharCode(...buf.subarray(i,i+8192));
  return btoa(s);
}
const decode = (s:string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Capture the authorized session *before* starting the network request.
export function versionWriter() {
  const active = sessionKey;
  return (rows: ExtractionRow[]) => {
    if (active && active === sessionKey) void rememberVersions(rows);
  };
}

export async function rememberVersions(rows: ExtractionRow[], now = Date.now()) {
  if (!sessionKey || !rows.length || typeof CompressionStream === "undefined") return;
  const job = ++generation;
  try {
    const key = await sessionKey;
    if (!key || job !== generation) return;
    const json = JSON.stringify(rows.map(({id, report_id, model, created_at, updated_at, validated, propagation, app_version}) =>
      ({id, report_id, model, created_at, updated_at, validated, propagation, app_version})));
    const compressed = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    if (compressed.byteLength > maxBytes || job !== generation) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(String(now))},key,compressed);
    if (job === generation) sessionStorage.setItem(slot, JSON.stringify([now, encode(iv), encode(new Uint8Array(cipher))]));
  } catch { /* Capacity limits and disabled storage cannot block live data. */ }
}

export async function previousVersions(now = Date.now()): Promise<ExtractionRow[] | undefined> {
  const active = sessionKey;
  if (!active) return;
  try {
    const stored = sessionStorage.getItem(slot);
    if (!stored) return;
    const [at,iv,cipher] = JSON.parse(stored);
    if (!Number.isFinite(at) || now < at || now-at >= ttl) {
      sessionStorage.removeItem(slot);
      return;
    }
    const key = await active;
    if (!key || active !== sessionKey) return;
    const data = await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(iv),additionalData:bytes(String(at))},key,decode(cipher));
    const rows = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
    if (active === sessionKey && Array.isArray(rows)) return rows;
  } catch { /* Corruption, key rotation or a different login means a cold read. */ }
  return undefined;
}
