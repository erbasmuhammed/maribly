import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ScenarioPanel } from "./ScenarioPanel";
import type { ScenarioPick } from "@/lib/scenario";

const mocks = vi.hoisted(() => ({ role: vi.fn(), generate: vi.fn(), stored: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/users.functions", () => ({ myRole: mocks.role }));
vi.mock("@/lib/scenario.functions", () => ({ generateScenario: mocks.generate }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: (_col: string, kind: string) => ({ maybeSingle: () => mocks.stored(kind) }) }) }) }) } }));
vi.mock("@/components/ship/ScenarioScene", () => ({ default: ({ kind, t }: { kind: string; t: number }) => <div data-testid="scenario-replay">{kind}:{t}</div> }));

const picks: ScenarioPick[] = [
  { kind: "gnss_spoofing", reasons: ["GPS spoofing is described"], components: ["1.3.4"] },
  { kind: "gnss_jamming", reasons: ["GNSS jamming is described"], components: ["1.3.4"] },
  { kind: "data_exfiltration", reasons: ["Data exfiltration is described"], components: ["2.6"] },
];
function mount(itemId = "item-1", webgl = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ScenarioPanel itemId={itemId} picks={picks} name={(id) => id} dark webgl={webgl} /></QueryClientProvider>);
}
beforeEach(() => {
  mocks.role.mockResolvedValue({ role: "owner" });
  mocks.generate.mockReset();
  mocks.stored.mockClear();
  mocks.stored.mockResolvedValue({ data: { kind: "gnss_spoofing", content: { headline: "Stored GNSS narration", grounding: "", steps: [], assumptions: [], mitigations: [] }, model: "test-model", created_at: "2026-10-12T12:00:00Z" }, error: null });
});
describe("scenario replay selection", () => {
  it("debriefs decisions without generating a narration or changing the report",async()=>{
    mount();
    fireEvent.click(await screen.findByRole("button",{name:"Start decision exercise"}));
    fireEvent.click(screen.getByRole("button",{name:"Cross-check the input against an independent source"}));
    fireEvent.click(screen.getByRole("button",{name:"Review decisions"}));
    expect(screen.getByText(/Exercise debrief/)).toHaveTextContent("1 / 1");
    fireEvent.click(screen.getByRole("button",{name:"Advanced"}));
    expect(screen.queryByText(/Exercise debrief/)).toBeNull();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("replays a library example without reading or writing news narration, including for an owner", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ScenarioPanel picks={[{ kind: "collision_avoidance_tampering", reasons: [] }]} name={(id) => id} dark webgl={false} /></QueryClientProvider>);
    await screen.findByText(/Library example selected for training/);
    fireEvent.click(screen.getByRole("button", { name: /Direct result:/ }));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("600");
    expect(screen.getByText("Affected function")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rewrite with AI|Tie it to this article with AI/ })).not.toBeInTheDocument();
    expect(mocks.stored).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("resets a changed library selection without closing the existing replay", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const panel = (kind: ScenarioPick["kind"]) => <QueryClientProvider client={client}><ScenarioPanel picks={[{ kind, reasons: [] }]} name={(id) => id} dark webgl /></QueryClientProvider>;
    const view = render(panel("collision_avoidance_tampering"));
    fireEvent.click(screen.getByRole("button", { name: /Direct result:/ }));
    await screen.findByTestId("scenario-instrument");
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("600");
    view.rerender(panel("model_extraction"));
    await waitFor(() => expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("0"));
    expect(screen.getByTestId("scenario-instrument")).toHaveAttribute("data-instrument", "privacy");
    expect(screen.getByText("Affected function")).toBeInTheDocument();
    expect(mocks.stored).not.toHaveBeenCalled();
  });
  it("resets the replay duration/time and never carries GNSS narration into another attack", async () => {
    mount();
    await screen.findByText("Stored GNSS narration");
    fireEvent.click(screen.getByRole("button", { name: /Worst case: collision/ }));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("840");
    fireEvent.click(screen.getByRole("radio", { name: "GNSS jamming" }));
    await waitFor(() => expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("0"));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveAttribute("max", "600");
    expect(screen.queryByText("Stored GNSS narration")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("scenario-replay")).toHaveTextContent("gnss_jamming:0"));
    fireEvent.click(screen.getByRole("radio", { name: "Data exfiltration" }));
    await screen.findByText("Affected function");
    expect(screen.queryByText("Real passing distance")).not.toBeInTheDocument();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("steps through the replay and clears exercise checks on scenario change", async () => {
    mount("training", false);
    await screen.findByText("Stored GNSS narration");
    const slider = screen.getByRole("slider", { name: "Scenario time" });
    fireEvent.click(screen.getByRole("button", { name: "Next stage" }));
    expect(Number(slider.getAttribute("value"))).toBeGreaterThan(0);
    expect(screen.getByTestId("scenario-instrument")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous stage" }));
    expect(slider).toHaveValue("0");
    const check = screen.getAllByRole("checkbox")[0]!;
    fireEvent.click(check);
    expect(check).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "GNSS jamming" }));
    expect(screen.getAllByRole("checkbox")[0]).not.toBeChecked();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("keeps timeline controls usable when WebGL is unavailable", async () => {
    mount("item-2", false);
    fireEvent.click(screen.getByRole("button", { name: /Reported position is dragged/ }));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("240");
    expect(screen.getByText(/The 3D replay needs WebGL/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("0");
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("requires an explicit branch for a Layer 3 accident and resets it when changing family", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const all: ScenarioPick[] = [{ kind: "collision_avoidance_tampering", reasons: [] }, { kind: "data_exfiltration", reasons: [] }];
    render(<QueryClientProvider client={client}><ScenarioPanel picks={all} name={(id) => id} dark webgl={false} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "If further safeguards fail" }));
    expect(screen.getByText("Additional assumptions:")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^09:00 Collision/ }));
    expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("540");
    expect(screen.getByText("Physical outcome")).toBeInTheDocument();
    expect(mocks.generate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "Data exfiltration" }));
    await waitFor(() => expect(screen.getByRole("slider", { name: "Scenario time" })).toHaveValue("0"));
    expect(screen.queryByRole("button", { name: "If further safeguards fail" })).not.toBeInTheDocument();
    expect(screen.getByTestId("scenario-instrument")).toHaveAttribute("data-instrument", "privacy");
  });
  it.each(["editor", "viewer"])("allows %s to read and replay without an AI-spending control", async (role) => {
    mocks.role.mockResolvedValue({ role });
    mount(`item-${role}`);
    await screen.findByText("Stored GNSS narration");
    expect(screen.queryByRole("button", { name: /Rewrite with AI|Tie it to this article with AI/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play the scenario" })).toBeInTheDocument();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
