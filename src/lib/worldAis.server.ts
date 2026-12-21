import { MAX_TOTAL, type AisSnapshot, type AisVessel } from "./aisSnapshot";

// Open Waters authorizes global map tiles independently of its stream area cap.
// Sixteen z=2 tiles, once per refresh, requested only while the owner views AIS.
const root = "https://ais.openwaters.io/v1/vessels/tiles/2/";
const maxBytes = 4 * 1024 * 1024;
const decoder = new TextDecoder();

// Minimal bounded Mapbox Vector Tile reader. Accept point geometry only.
// Length-delimited fields are views into the response, never copies.
class Reader {
  pos = 0;
  constructor(readonly bytes: Uint8Array) {}
  get more() { return this.pos < this.bytes.length; }
  uint() {
    let v = 0;
    for (let i = 0; i < 8 && this.more; i++) {
      const b = this.bytes[this.pos++]!;
      v += (b & 127) * 2 ** (7 * i);
      if (b < 128 && Number.isSafeInteger(v)) return v;
    }
    throw Error("Invalid tile integer");
  }
  block(n: number) {
    if (n > this.bytes.length - this.pos) throw Error("Truncated tile");
    const start = this.pos;
    this.pos += n;
    return this.bytes.subarray(start, this.pos);
  }
  fields(read: (field: number, value: Uint8Array | number) => void) {
    while (this.more) {
      const tag = this.uint(), wire = tag % 8, field = Math.floor(tag / 8);
      if (!field) throw Error("Invalid tile field");
      if (wire === 0) read(field, this.uint());
      else if (wire === 2) read(field, this.block(this.uint()));
      else if (wire === 1 || wire === 5) read(field, this.block(wire === 1 ? 8 : 4));
      else throw Error("Invalid tile encoding");
    }
  }
}

const signed = (n: number) => n % 2 ? -(n + 1) / 2 : n / 2;
function scalar(bytes: Uint8Array) {
  let result: string | number | undefined;
  new Reader(bytes).fields((field, value) => {
    if (typeof value === "number") result = field === 6 ? signed(value) : value;
    else if (field === 1 && value.length < 256) result = decoder.decode(value);
    else if (field === 2 || field === 3) {
      const view = new DataView(value.buffer, value.byteOffset, value.length);
      result = field === 2 ? view.getFloat32(0, true) : view.getFloat64(0, true);
    }
  });
  return result;
}

type Point = { id: number; age: number; v: AisVessel };
export function readTile(tile: Uint8Array, x: number, y: number, delay = 0): Point[] {
  if (tile.length > maxBytes) throw Error("Oversized tile");
  const points: Point[] = [];
  new Reader(tile).fields((field, layer) => {
    if (field !== 3 || typeof layer === "number") return;
    let extent = 4096, name = "";
    const keys: string[] = [], values: ReturnType<typeof scalar>[] = [], features: Uint8Array[] = [];
    new Reader(layer).fields((key, value) => {
      if (typeof value === "number") {
        if (key === 5) extent = value;
      } else if (key === 1) name = decoder.decode(value);
      else if (key === 2) features.push(value);
      else if (key === 3) keys.push(decoder.decode(value));
      else if (key === 4) values.push(scalar(value));
      if (features.length > 50000 || keys.length > 256 || values.length > 300000) throw Error("Invalid layer");
    });
    if (name !== "vessels" || !extent) return;
    for (const feature of features) {
      let id = 0, type = 0, gx = -1, gy = -1;
      const props: Record<string, unknown> = Object.create(null);
      new Reader(feature).fields((key, value) => {
        if (typeof value === "number") {
          if (key === 1) id = value;
          if (key === 3) type = value;
        } else if (key === 2) {
          const tags = new Reader(value);
          while (tags.more) {
            const k = keys[tags.uint()], v = values[tags.uint()];
            if (k) props[k] = v;
          }
        } else if (key === 4) {
          const geom = new Reader(value);
          if (geom.uint() === 9) { gx = signed(geom.uint()); gy = signed(geom.uint()); }
        }
      });
      if (type !== 1 || props["kind"] !== "vessel" || gx < 0 || gy < 0 || gx > extent || gy > extent) continue;
      const source = props["source"];
      if (typeof source !== "string" || !/^(?:aishub|digitraffic|kystverket|(?:station|udp|peer|mmsi|volunteer)(?::.*)?)$/.test(source)) continue;
      const secs = props["age_s"], cog = props["cog"], sog = props["sog"];
      if (!id || id > 999999999 || typeof secs !== "number" || !(secs >= 0 && secs + delay <= 300)) continue;
      const lon = 90 * (x + gx / extent) - 180;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (y + gy / extent) / 2))) * 180 / Math.PI;
      points.push({id, age: secs + delay, v: {
        lat: +lat.toFixed(2), lon: +lon.toFixed(2),
        cog: typeof cog === "number" && cog >= 0 && cog < 360 ? Math.round(cog) % 360 : null,
        sog: typeof sog === "number" && sog >= 0 && sog < 102.2 ? +sog.toFixed(1) : null,
      }});
    }
  });
  return points;
}

async function fetchTile(i: number, signal: AbortSignal) {
  const x = i % 4, y = Math.floor(i / 4);
  const response = await fetch(root + x + "/" + y + "?kind=vessel&max_age=5m", {
    signal, redirect: "error", cache: "no-store",
    headers: {"User-Agent":"Maribly/1.0 (+https://maribly.com/contact)"},
  });
  if (response.status === 204) return [];
  if (!response.ok || !response.body) throw Error("World AIS unavailable");
  const reader = response.body.getReader(), data = new Uint8Array(maxBytes);
  let length = 0;
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    if (length + value.length > maxBytes) {
      await reader.cancel();
      throw Error("Oversized response");
    }
    data.set(value, length);
    length += value.length;
  }
  return readTile(data.subarray(0, length), x, y, Math.max(0, Number(response.headers.get("age"))));
}

export async function worldSnapshot(): Promise<AisSnapshot> {
  const signal = AbortSignal.timeout(11500);
  // Limit concurrency and distribute the first batch over both hemispheres.
  const tiles: PromiseSettledResult<Point[]>[] = [];
  for (const batch of [[0,2,5,7,8,10,13,15],[1,3,4,6,9,11,12,14]]) {
    tiles.push(...await Promise.allSettled(batch.map(i => fetchTile(i, signal))));
  }
  const latest = new Map<number, Point>();
  for (const tile of tiles) if (tile.status === "fulfilled") {
    for (const p of tile.value) if ((latest.get(p.id)?.age ?? Infinity) > p.age) latest.set(p.id, p);
  }
  if (!latest.size) throw Error("No recent world positions");
  // Give dispersed traffic a place before filling dense harbours. Never cache identifiers.
  const cells = new Set<string>(), first: AisVessel[] = [], rest: AisVessel[] = [];
  for (const {v} of [...latest.values()].sort((a,b) => a.age - b.age)) {
    const cell = Math.floor(v.lat * 2) + "/" + Math.floor(v.lon * 2);
    (cells.has(cell) ? rest : first).push(v);
    cells.add(cell);
  }
  const vessels = first.concat(rest).slice(0, MAX_TOTAL);
  return {source: "openwaters.io", at: new Date().toISOString(), listenedMs: 0, vessels,
    partial: tiles.some(t => t.status === "rejected")};
}
