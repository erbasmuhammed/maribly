import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Route as Actors } from "@/routes/_authenticated/actors";
import { Route as Vulnerabilities } from "@/routes/_authenticated/vulnerabilities";

const state = vi.hoisted(() => ({ loading: true, error: null as Error | null }));
vi.mock("@/lib/useFeed", () => ({ useFeed: () => ({ cards: [], components: [], ...state }) }));
vi.mock("@/lib/useRole", () => ({ useRole: () => ({ canEdit: false }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({}), useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/epss.functions", () => ({ epssScores: vi.fn() }));
vi.mock("@/lib/hiddenEntities", () => ({ fetchHiddenEntities: vi.fn() }));
vi.mock("@/lib/vessel", () => ({ fetchVessel: vi.fn() }));
vi.mock("@/lib/i18n", () => ({
  useT: () => (s: string) => s,
  useI18n: () => ({ lang: "en", t: (s: string, opts?: { n: number }) => s.replace("{n}", String(opts?.n)) })
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: "a",
}));
vi.mock("@/components/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/components/WorkspaceDesign", () => ({ SummaryStrip: () => null }));
vi.mock("@/components/intel/ItemList", () => ({ ItemList: () => null }));

it("distinguishes a real zero from a pending or failed research query", () => {
  const ActorsPage = Actors.options.component!;
  const VulnPage = Vulnerabilities.options.component!;
  const pages = () => <><ActorsPage /><VulnPage /></>;
  const view = render(pages());
  const counts = () => view.container.querySelectorAll(".seg-count");
  expect(counts()).toHaveLength(0);
  expect(view.queryByText("0 CVEs")).toBeNull();
  state.loading = false;
  state.error = new Error("offline");
  view.rerender(pages());
  expect(counts()).toHaveLength(0);
  expect(view.queryByText("0 CVEs")).toBeNull();
  state.error = null;
  view.rerender(pages());
  expect(counts()).toHaveLength(3);
  expect(view.getByText("0 CVEs")).toBeTruthy();
});
