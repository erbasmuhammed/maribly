import { describe, it, expect } from "vitest";
import { frameRegions, normalizePlace, reserveLabel } from "./atlas";
import { project } from "./gnssMap";
describe("local incident atlas", () => {
  it("frames named areas and leaves the empty view alone", () => {
    expect(frameRegions([],320,386)).toBeNull();
    const points = [{lat:60,lon:24},{lat:17,lon:40},{lat:26,lon:55}];
    for (const w of [320,920]) {
      const view = frameRegions(points,w,386)!;
      for (const pt of points) {
        const p = project(pt.lat,pt.lon);
        expect((p.x-view.x)*view.k).toBeGreaterThan(0);
        expect((p.x-view.x)*view.k).toBeLessThan(w);
        expect((p.y-view.y)*view.k).toBeGreaterThan(0);
        expect((p.y-view.y)*view.k).toBeLessThan(386);
      }
    }
  });
  it("leaves space for map controls on phone screens",()=>{
    for (const css of [280,320,358,414]) {
      const w=Math.round(css*386/428);
      const points=[{lat:58,lon:19},{lat:26,lon:56}];
      const v=frameRegions(points,w,386,css)!;
      const right=(project(26,56).x-v.x)*v.k*css/w;
      expect(css-right).toBeGreaterThanOrEqual(80);
    }
  });
  it("matches port names without accents",()=>{
    expect(normalizePlace(" Gdańsk ")).toBe("gdansk");
    expect(normalizePlace("Klaipėda")).toBe("klaipeda");
  });
  it("keeps labels off controls and inside the chart",()=>{
    const occupied=[{x:10,y:15,w:100,h:35}];
    expect(reserveLabel(occupied,{x:20,y:20,w:40,h:15},300,200)).toBe(false);
    expect(reserveLabel(occupied,{x:280,y:70,w:50,h:15},300,200)).toBe(false);
    expect(reserveLabel(occupied,{x:45,y:85,w:50,h:15},300,200)).toBe(true);
  });
});