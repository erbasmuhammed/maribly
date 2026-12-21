import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RefObject } from "react";
import { ScenarioPanel } from "./ScenarioPanel";

const mocks = vi.hoisted(() => ({ scene: vi.fn(), role: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/users.functions", () => ({ myRole: mocks.role }));
vi.mock("@/lib/scenario.functions", () => ({ generateScenario: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/ship/ScenarioScene", () => ({ default: (props: { t: number; playhead: RefObject<number> }) => { mocks.scene(props); return <div data-testid="motion-scene">{props.t}</div>; } }));

let queued: Map<number, FrameRequestCallback>;
let sequence = 0;
beforeEach(() => {
  queued = new Map(); sequence = 0;
  mocks.scene.mockClear(); mocks.role.mockResolvedValue({ role: "viewer" });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { queued.set(++sequence, fn); return sequence; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queued.delete(id));
});
afterEach(() => vi.unstubAllGlobals());
function frame(at: number) {
  const batch = [...queued.values()]; queued.clear();
  act(() => { batch.forEach(fn => fn(at)); });
}
const head = () => (mocks.scene.mock.calls.at(-1)![0] as { playhead: RefObject<number> }).playhead.current;
async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><ScenarioPanel picks={[{ kind: "gnss_spoofing", reasons: [] }]} name={id=>id} dark webgl defaultOpen /></QueryClientProvider>);
  await screen.findByTestId("motion-scene");
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  return view;
}
describe("continuous scenario playback", () => {
  it("moves the canvas clock between React updates and never rewinds it when zooming", async () => {
    await mount();
    frame(1000);
    const renders = mocks.scene.mock.calls.length;
    frame(1016); frame(1032); frame(1048);
    expect(head()).toBeCloseTo(.048 * 840 / 45);
    expect(mocks.scene.mock.calls.length).toBe(renders);
    const at = head();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(head()).toBe(at);
    frame(1104);
    expect(head()).toBeCloseTo(.104 * 840 / 45);
    expect(Number(screen.getByTestId("motion-scene").textContent)).toBeCloseTo(head());
  });
  it("flushes the exact playhead when pausing and resumes without counting paused time", async () => {
    await mount(); frame(1000); frame(1048);
    const paused = head();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(Number(screen.getByTestId("motion-scene").textContent)).toBe(paused);
    frame(2000);
    expect(head()).toBe(paused);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    frame(10000); expect(head()).toBe(paused);
    frame(10016); expect(head()).toBeCloseTo(paused + .016 * 840 / 45);
  });
  it("seeks, restarts and changes speed without reusing an old animation timestamp", async () => {
    await mount(); frame(1000); frame(1048);
    fireEvent.change(screen.getByRole("slider", { name: "Scenario time" }), { target: { value: "300" } });
    expect(head()).toBe(300);
    fireEvent.click(screen.getByRole("button", { name: "2×" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    frame(5000); frame(5016);
    expect(head()).toBeCloseTo(300 + .016 * 840 / 45 * 2);
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(head()).toBe(0);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    frame(7000); expect(head()).toBe(0);
  });
  it("bounds a stalled frame and pauses when the document becomes hidden", async () => {
    await mount(); frame(1000); frame(2000);
    expect(head()).toBeCloseTo(.1 * 840 / 45);
    const at = head();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    frame(9000); expect(head()).toBe(at);
    hidden.mockRestore();
  });
  it("stops at the exact endpoint and cancels the animation on unmount", async () => {
    const view = await mount();
    fireEvent.change(screen.getByRole("slider", { name: "Scenario time" }), { target: { value: "839" } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    frame(1000); frame(1100);
    expect(head()).toBe(840);
    expect(screen.getByRole("button", { name: "Watch again" })).toBeInTheDocument();
    view.unmount(); expect(queued.size).toBe(0);
  });
});
