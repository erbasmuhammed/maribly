// Owner-only display samples from Open Waters, AISstream or Fintraffic.
import { SEA_AREAS } from "./gnssMap";

export type AisVessel = { lat: number; lon: number; cog: number | null; sog: number | null };
export type AisSnapshot = { at: string; listenedMs: number; vessels: AisVessel[]; source: "aisstream.io" | "digitraffic.fi" | "openwaters.io"; partial?: boolean; fallback?: boolean; stale?: boolean };

export const AIS_STREAM_URL = "wss://stream.aisstream.io/v0/stream";
/** How long one snapshot listens, and the most vessels it keeps (per box and in total). Anchored ships report every
 * few minutes, so a short listen mostly hears ships under way. */
export const LISTEN_MS = 20_000, MAX_PER_AREA = 250, MAX_TOTAL = 3000;
/** Class A and both class B position reports (small commercial, fishing and leisure craft use class B). */
export const POSITION_TYPES = ["PositionReport", "StandardClassBPositionReport", "ExtendedClassBPositionReport"] as const;
/** Busy waters on the main shipping lanes, listened to in addition to the boxes around the map's areas. */
const LANE_BOXES: [[number, number], [number, number]][] = [
  [[48, -7], [52.5, 3]], [[30, -6], [46, 36.5]], [[10, 32], [30, 44]], [[5, 43], [27, 62]], [[-2, 95], [24, 123]],
  [[20, 117], [42, 143]], [[52, 3], [58, 13]], [[35, -80], [45, -65]], [[25, -98], [31, -80]], [[30, -125], [49, -116]],
];

/** One box per sea area or port region on the map ([lat, lon] corners), so only traffic near them is streamed. */
export function areaBoxes(pad = { lat: 4, lon: 7 }): [[number, number], [number, number]][] {
  const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));
  return [...SEA_AREAS.map((a) => [[clamp(a.lat - pad.lat, 90), clamp(a.lon - pad.lon, 180)], [clamp(a.lat + pad.lat, 90), clamp(a.lon + pad.lon, 180)]] as [[number, number], [number, number]]), ...LANE_BOXES];
}

export function subscription(apiKey: string) {
  return JSON.stringify({ APIKey: apiKey, BoundingBoxes: areaBoxes(), FilterMessageTypes: POSITION_TYPES });
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** A position report as { mmsi, lat, lon, cog, sog }, or null. Unavailable AIS values (91/181, 360, 102.3) are dropped. */
export function parsePosition(raw: string): (AisVessel & { mmsi: string }) | null {
  let m: { MessageType?: string; MetaData?: Record<string, unknown>; Message?: Record<string, Record<string, unknown> | undefined> };
  try { m = JSON.parse(raw); } catch { return null; }
  if (!(POSITION_TYPES as readonly string[]).includes(m.MessageType ?? "")) return null;
  const meta = m.MetaData ?? {}; const pr = m.Message?.[m.MessageType!] ?? {};
  const lat = num(meta["latitude"] ?? meta["Latitude"] ?? pr["Latitude"]); const lon = num(meta["longitude"] ?? meta["Longitude"] ?? pr["Longitude"]);
  const mmsi = String(meta["MMSI"] ?? pr["UserID"] ?? "");
  if (lat === null || lon === null || !mmsi || Math.abs(lat) > 90 || Math.abs(lon) > 180 || pr["Valid"] === false) return null;
  const cog = num(pr["Cog"]); const sog = num(pr["Sog"]);
  return { mmsi, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, cog: cog !== null && cog < 360 ? Math.round(cog) : null, sog: sog !== null && sog < 102.2 ? Math.round(sog * 10) / 10 : null };
}

/** Keeps the latest position per vessel (MMSI is not kept), at most MAX_PER_AREA in each listened box and MAX_TOTAL overall. */
export function collect(reports: readonly (AisVessel & { mmsi: string })[]): AisVessel[] {
  const latest = new Map<string, AisVessel>();
  for (const r of reports) latest.set(r.mmsi, { lat: r.lat, lon: r.lon, cog: r.cog, sog: r.sog });
  const boxes = areaBoxes(); const perArea = new Array(boxes.length).fill(0) as number[];
  const out: AisVessel[] = [];
  for (const v of latest.values()) {
    if (out.length >= MAX_TOTAL) break;
    const i = boxes.findIndex(([[a, b], [c, d]]) => v.lat >= a && v.lat <= c && v.lon >= b && v.lon <= d);
    if (i < 0 || perArea[i]! >= MAX_PER_AREA) continue;
    perArea[i]!++; out.push(v);
  }
  return out;
}

/** Fintraffic AIS GeoJSON. Keep only the newest recent position per vessel.
 * No names, MMSIs or raw provider payloads leave this function. */
export function finnishSnapshot(payload:unknown,now:number): AisSnapshot | null {
  const fc = payload as {features?:unknown[];type?:unknown} | null;
  if(fc?.type!=="FeatureCollection" || !Array.isArray(fc.features)) return null;
  const latest = new Map<number,{at:number;v:AisVessel}>();
  for (const raw of fc.features) {
    const f=raw as {mmsi?:unknown;geometry?:{type?:unknown;coordinates?:unknown};properties?:Record<string,unknown>} | null;
    const points=f?.geometry?.coordinates, props=f?.properties;
    if(f?.geometry?.type!=="Point" || !Array.isArray(points) || !props) continue;
    const lon=num(points[0]),lat=num(points[1]),id=num(f.mmsi??props["mmsi"]),at=num(props["timestampExternal"]);
    if(id===null || !Number.isInteger(id) || id<1 || id>999999999 || at===null || at>now+60_000 || at<now-15*60_000 || (latest.get(id)?.at??0)>=at) continue;
    if(lat===null || lon===null || lat<52 || lat>71 || lon<9 || lon>33) continue;
    const cog=num(props["cog"]),sog=num(props["sog"]);
    latest.set(id,{at,v:{lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100,
      cog:cog!==null&&cog>=0&&cog<360?Math.round(cog)%360:null,
      sog:sog!==null&&sog>=0&&sog<102.2?Math.round(sog*10)/10:null}});
  }
  const recent=[...latest.values()].sort((a,b)=>b.at-a.at).slice(0,MAX_TOTAL);
  return recent.length?{source:"digitraffic.fi",at:new Date(recent[0]!.at).toISOString(),listenedMs:0,vessels:recent.map(r=>r.v)}:null;
}
