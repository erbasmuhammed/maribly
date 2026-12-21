import { describe, expect, it } from "vitest";
import { scheduledWork, isScheduleSlot, nextScheduleSlot, shouldRunNow } from "./schedule";

const at = (iso: string) => new Date(iso);
const H = 3600e3;

describe("schedule slots", () => {
  it("separates catch-up work, the shared cooldown and missed full runs", () => {
    const off = at("2026-12-09T14:00:00Z");
    const slot = at("2026-12-09T15:00:00Z");
    const last = off.getTime() - 2*H;
    expect(scheduledWork(off,last,off.getTime()-H)).toBe("queue");
    expect(scheduledWork(off,last,off.getTime()-10*60e3)).toBe("skip");
    expect(scheduledWork(slot,last,off.getTime())).toBe("full");
    expect(scheduledWork(off,last-3*H,off.getTime()-H)).toBe("full");
    expect(scheduledWork(slot,null,null)).toBe("full");
  });
  it("runs fully only every three hours", () => {
    expect(isScheduleSlot(at("2026-12-09T00:00:30Z"))).toBe(true);
    expect(isScheduleSlot(at("2026-12-09T03:01:00Z"))).toBe(true);
    expect(isScheduleSlot(at("2026-12-09T04:00:00Z"))).toBe(false);
    expect(isScheduleSlot(at("2026-12-09T14:00:00Z"))).toBe(false);
  });
  it("finds the next slot", () => {
    expect(nextScheduleSlot(at("2026-12-09T14:20:00Z")).toISOString()).toBe("2026-12-09T15:00:00.000Z");
    expect(nextScheduleSlot(at("2026-12-09T15:00:00Z")).toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(nextScheduleSlot(at("2026-12-09T22:10:00Z")).toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });
  it("skips off-slot hours unless the last run is overdue", () => {
    const now = at("2026-12-09T16:00:00Z");
    expect(shouldRunNow(now, now.getTime() - 1 * H)).toBe(false);
    expect(shouldRunNow(now, now.getTime() - 4 * H)).toBe(true);
    expect(shouldRunNow(now, null)).toBe(true);
    expect(shouldRunNow(at("2026-12-09T18:00:00Z"), now.getTime())).toBe(true);
  });
});
