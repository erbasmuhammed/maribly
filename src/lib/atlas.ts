import { project } from "./gnssMap";

type Point = { lat: number; lon: number };
export function frameRegions(points: Point[], width: number, height: number, cssWidth = width) {
  if (!points.length) return null;
  const xy = points.map(p => project(p.lat,p.lon));
  const xs = xy.map(p=>p.x), ys = xy.map(p=>p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const dx = Math.max(...xs) - x, dy = Math.max(...ys) - y;
  // Keep the rightmost marker clear of the zoom rail on narrow displays.
  const right = Math.max(.16, Math.min(.34, 82 / cssWidth));
  const left = Math.max(.10, .32 - right);
  const k = Math.min(3.5, width * (1 - left - right) / Math.max(1,dx), height * .64 / Math.max(1,dy));
  return { k, x: x + dx / 2 - width * (1 + left - right) / (2*k), y: y + dy / 2 - height * .54 / k };
}

export const normalizePlace = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i").replace(/ł/g,"l").trim();
type Rect = { x:number; y:number; w:number; h:number };
export function reserveLabel(occupied: Rect[], rect: Rect, width:number, height:number) {
  if (rect.x < 4 || rect.y < 3 || rect.x+rect.w > width-4 || rect.y+rect.h > height-3) return false;
  if (occupied.some(b=>rect.x < b.x+b.w && b.x < rect.x+rect.w && rect.y < b.y+b.h && b.y < rect.y+rect.h)) return false;
  occupied.push(rect);
  return true;
}
