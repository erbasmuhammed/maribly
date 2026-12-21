import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetHome, readHome, rememberHome } from "./homePreview";

const view = { week: 5, parts: 3, gaps: 89, latest: [
  { id: "n1", title: "Test", source: "Source", date: "2026-12-19", criterion: "maritime", parts: ["AIS"] },
] };
function setup() {
  let data: string | null = null;
  vi.stubGlobal("localStorage", {
    setItem: (_: string, value: string) => { data = value; },
    getItem: () => data, removeItem: () => { data = null; },
  });
}
afterEach(() => { vi.unstubAllGlobals(); });
describe("Home preview", () => {
  it("isolates accounts and preview roles and clears on logout", () => {
    setup();
    rememberHome("owner:a", view, 1000);
    expect(readHome("owner:a", 2000)).toEqual(view);
    for (const other of ["owner:b", "preview:a", "member:a", ""]) expect(readHome(other, 2000)).toBeNull();
    forgetHome();
    expect(readHome("owner:a", 2000)).toBeNull();
  });
  it("rejects expired, future and malformed snapshots", () => {
    setup();
    rememberHome("owner:a", view, 1000);
    expect(readHome("owner:a", 301000)).toBeNull();
    expect(readHome("owner:a", 999)).toBeNull();
    rememberHome("owner:a", { ...view, gaps: -1 }, 1000);
    expect(readHome("owner:a", 1001)).toBeNull();
    rememberHome("owner:a", { ...view, latest: Array(4).fill(view.latest[0]) }, 1000);
    expect(readHome("owner:a", 1001)).toBeNull();
  });
  it("works when storage is disabled and never saves the anonymous view", () => {
    vi.stubGlobal("localStorage", undefined);
    rememberHome("owner:a", view);
    expect(readHome("owner:a")).toBeNull();
    setup();
    rememberHome("", view);
    expect(localStorage.getItem("maribly:home:v1")).toBeNull();
  });
});
