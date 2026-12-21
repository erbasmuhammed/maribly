import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import { Route } from "@/routes/review";
import { openReview } from "@/lib/reviewer.functions";

vi.mock("@/lib/reviewer.functions", () => ({ openReview: vi.fn(async () => null) }));
vi.mock("@/lib/reviewSession", () => ({ enterReview: vi.fn() }));
import { enterReview } from "@/lib/reviewSession";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  history.replaceState(null, "", "/");
});

it("checks links pasted into the same tab and clears each fragment", async () => {
  history.replaceState(null, "", "/review");
  const Page = Route.options.component as ComponentType;
  render(<Page />);
  expect(openReview).not.toHaveBeenCalled();
  for (const token of ["a".repeat(64), "b".repeat(64)]) {
    await act(async () => {
      history.replaceState(null, "", "/review#" + token);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(location.hash).toBe("");
    expect(openReview).toHaveBeenLastCalledWith({ data: token });
    expect(screen.getByText(/Open the original reviewer link/)).toBeVisible();
  }
});

it("enters the real workspace only after a successful review check", async () => {
  const token = "c".repeat(64);
  vi.mocked(openReview).mockResolvedValueOnce(true);
  history.replaceState(null, "", "/review#" + token);
  const Page = Route.options.component as ComponentType;
  await act(async () => {
    render(<Page />);
  });
  expect(enterReview).toHaveBeenCalledWith(token);
  expect(location.hash).toBe("");
});
