import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReviewDesk } from "./ReviewDesk";
import { readSample } from "./sample";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("navigates the frozen reports, ship, timelines and historical map without backend requests", () => {
  const requests = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No network"));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const sample = readSample();
  render(<ReviewDesk sample={sample} />);
  const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  click(/lwIP TCP/);
  expect(screen.getByText(/T1190 · VALID/)).toBeInTheDocument();
  click(/^Ship$/);
  expect(
    screen.getByRole("heading", { name: sample.nodes.find((n) => n.id === "2.6")!.name }),
  ).toBeVisible();
  click(/^Scenarios$/);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "540" } });
  expect(screen.getByText(/09:00 \/ 14:00/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "ais_spoofing" } });
  expect(screen.getByRole("slider")).toHaveValue("0");
  click(/^Incident map$/);
  expect(screen.getByText(/approximate locations/)).toBeVisible();
  expect(requests).not.toHaveBeenCalled();
});
