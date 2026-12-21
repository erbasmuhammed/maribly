// Usage: npm i --prefix <dir> topojson-client world-atlas && node scripts/build-world-land.cjs <dir> <out.ts> [110m|50m] [EXPORT_NAME]
//   110m (default) -> src/components/story/worldLand.ts (WORLD_LAND_PATH); 50m -> src/components/story/worldLand50.ts (WORLD_LAND_PATH_50M),
//   the detailed coastline loaded only when the map is zoomed in. Points closer than 0.3 units are merged and the path uses relative steps.
// Builds one SVG path of the world's land (Natural Earth 1:110m via world-atlas, public domain) in an
// equirectangular projection: x = (lon + 180) / 360 * 1000, y = (90 - lat) / 180 * 500.
const path = require("path");
const dir = path.resolve(process.argv[2]);
const out = process.argv[3];
const { feature } = require(path.join(dir, "node_modules/topojson-client"));
const res = process.argv[4] || "110m";
const name = process.argv[5] || "WORLD_LAND_PATH";
const topo = require(path.join(dir, `node_modules/world-atlas/land-${res}.json`));
const land = feature(topo, topo.objects.land);
const r = (v) => Math.round(v * 10) / 10;
const thin = (pts) => { if (res === "110m") return pts; const out = []; let lx = null, ly = null; for (const p of pts) { const x = (p[0] + 180) / 360 * 1000, y = (90 - p[1]) / 180 * 500; if (lx === null || Math.hypot(x - lx, y - ly) >= 0.3) { out.push(p); lx = x; ly = y; } } return out.length >= 3 ? out : []; };
const rel = (pts) => { let px = 0, py = 0; return pts.map(([lon, lat], i) => { const x = Math.round((lon + 180) / 360 * 10000), y = Math.round((90 - lat) / 180 * 5000); const s = i ? `l${((x - px) / 10)} ${((y - py) / 10)}` : `M${x / 10} ${y / 10}`; px = x; py = y; return s; }).join("") + "Z"; };
const ring2 = (t) => res === "110m" ? "M" + t.map(pt).join("L") + "Z" : rel(t);
const pt = ([lon, lat]) => `${r((lon + 180) / 360 * 1000)} ${r((90 - lat) / 180 * 500)}`;
const rings = [];
for (const f of land.features ?? [land]) {
  const g = f.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const poly of polys) for (const ring of poly) {
    // A ring that crosses the 180th meridian (Fiji, Chukotka, Antarctica's edge) would draw a line across the whole
    // map. Unwrap its longitudes so they run continuously, then draw it twice, shifted by one world width; the map's
    // viewBox clips whatever falls outside.
    const crosses = ring.some(([lon], i) => i > 0 && Math.abs(lon - ring[i - 1][0]) > 180);
    if (!crosses) { const t = thin(ring); if (t.length) rings.push(ring2(t)); continue; }
    const un = [ring[0]];
    for (let i = 1; i < ring.length; i++) { let lon = ring[i][0]; const prev = un[i - 1][0]; while (lon - prev > 180) lon -= 360; while (prev - lon > 180) lon += 360; un.push([lon, ring[i][1]]); }
    const lo = Math.min(...un.map(([lon]) => lon)), hi = Math.max(...un.map(([lon]) => lon));
    for (const shift of [-360, 0, 360]) if (hi + shift > -180 && lo + shift < 180) { const t = thin(un.map(([lon, lat]) => [lon + shift, lat])); if (t.length) rings.push(ring2(t)); }
  }
}
const d = rings.join("");
const header = `// Generated from world-atlas land-${res}`; const header2 = " (Natural Earth, public domain) by scripts/build-world-land.cjs, equirectangular:\n// x = (lon + 180) / 360 * 1000, y = (90 - lat) / 180 * 500. Do not edit by hand.\n";
require("fs").writeFileSync(out, `${header}${header2}export const ${name} =\n  ${JSON.stringify(d)};\n`);
console.log("rings", rings.length, "chars", d.length);
