import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import { setAccess } from "@/lib/accessMode";
import { rememberHome } from "@/lib/homePreview";
import { Route } from "./index";

const state = vi.hoisted(() => ({ loading: true, request: vi.fn(), id: "alice" }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    options, useRouteContext: () => ({ user: { id: state.id, email: "alice@example.org" } }),
  }),
  Link: ({children, search}: {children: ReactNode; search?: {s?: string}}) => <a data-kind={search?.s}>{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/Watch", () => ({DailyDesk: () => <div>Daily desk</div>}));
vi.mock("@/components/TrainingShelf", () => ({TrainingShelf: () => null}));
vi.mock("@/components/ship/VesselPlan", () => ({VesselPlan: () => null}));
vi.mock("@/lib/feedData", () => ({recentReaderRows: state.request}));
vi.mock("@/lib/useFeed", () => {
  const part = "1.3.4";
  const article = (title: string) => ({
    item: { id: "a1", title, summary: "", status: "done", screenedForReader: true, triage_criterion: "maritime" },
    date: new Date(Date.now() - 60000).toISOString(), source: {name: "News"}, direct: [],
    ext: { validated: { cves: [], ttps: [{ id: "T0830", framework: "ATT&CK ICS", name: "x", evidence_text: "x",
      evidence_type: "observed_activity", component_ids: [part], id_valid: true, evidence_verified: true, status: "VALID", mapping_type: "explicit" }],
      direct_components: [{component_id: part, component_known: true, confidence: 0.9, evidence_verified: true,
        evidence_text: "x", evidence_type: "observed_activity" }] } },
  });
  return {
    useFeed: () => ({
      cards: state.loading ? [] : [article("Verified ship headline")],
      findings: [], components: [{id:part,name:"GPS"}], sources: [{name:"News"}],
      loading: state.loading, readerLoading: state.loading, analysisLoading: state.loading, error: null,
    }),
    recentCards: () => [article("Recent ship headline")],
  };
});

const Home = Route.options.component as ComponentType;
function page(client: QueryClient) {
  return <QueryClientProvider client={client}><Home /></QueryClientProvider>;
}
beforeEach(() => {
  state.loading = true;
  state.id = "alice";
  setAccess("owner");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  state.request.mockResolvedValue({items:[],recent:[]});
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  setAccess("pending");
  vi.restoreAllMocks();
  state.request.mockReset();
});
it("renders a recent report before the archive, without partial totals", async () => {
  const client = new QueryClient();
  const view = render(page(client));
  expect((await screen.findAllByText("Recent ship headline")).length).toBeGreaterThan(0);
  expect(screen.queryByText("News this week")).toBeNull();
  expect(screen.getByText("Try scenario").closest("a")?.getAttribute("data-kind")).toBeTruthy();
  state.loading = false;
  view.rerender(page(client));
  expect(screen.getAllByText("Verified ship headline")).toHaveLength(2);
  expect(screen.queryByText("Recent ship headline")).toBeNull();
  expect(screen.getByText("News this week")).toBeTruthy();
});
it("renders a verified previous visit immediately and refreshes it", () => {
  rememberHome("owner:alice", { latest: [{id:"n1",source:"News",date:"2026-12-19",title:"Earlier report",scenario:"gnss_jamming",criterion:"maritime",parts:["GPS"]}], week:5,parts:3,gaps:89 });
  const client = new QueryClient();
  const view = render(page(client));
  expect(screen.getAllByText("Earlier report")).toHaveLength(2);
  expect(screen.getByText("Try scenario").closest("a")?.getAttribute("data-kind")).toBe("gnss_jamming");
  expect(state.request).not.toHaveBeenCalled();
  state.loading = false;
  view.rerender(page(client));
  expect(screen.queryByText("Earlier report")).toBeNull();
  expect(screen.getAllByText("Verified ship headline")).toHaveLength(2);
});
it("does not fetch an owner's recent reports in the reviewer view", () => {
  state.id = "reviewer";
  setAccess("member");
  render(page(new QueryClient()));
  expect(state.request).not.toHaveBeenCalled();
  expect(screen.queryByText("News this week")).toBeNull();
});
it("ignores an unknown scenario on a cached headline", () => {
  rememberHome("owner:alice", { latest: [{id:"n1",source:"News",date:"2026-12-19",title:"Earlier report",scenario:"invalid",criterion:"maritime",parts:["GPS"]}], week:5,parts:3,gaps:89 });
  render(page(new QueryClient()));
  expect(screen.queryByText("Try scenario")).toBeNull();
});
