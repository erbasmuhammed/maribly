import { createContext, useContext, type RefObject } from "react";
import type { ReplayState } from "@/lib/scenario";

type Frame = { state: ReplayState; next: ReplayState };
export const Motion = createContext<RefObject<Frame> | null>(null);
export function useScenarioFrame() {
  const frame = useContext(Motion);
  if (!frame) throw new Error("Scenario motion requires its replay clock");
  return frame;
}
