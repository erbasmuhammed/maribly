import { describe, expect, it } from "vitest";
import { queueAllowance, runStatus, scheduledLane, scheduledWork, isScheduleSlot, nextScheduleSlot, shouldRunNow } from "./schedule";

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

it("reserves all queue slots and alternate full-scan slots for the oldest eligible items", () => {
  const turns = (queue: boolean) => Array.from({ length: 4 }, (_, i) => scheduledLane(0, i, queue));
  expect(turns(true)).toEqual(["oldest", "oldest", "oldest", "oldest"]);
  expect(turns(false)).toEqual(["maritime", "oldest", "priority", "oldest"]);
});

it("distinguishes partial work, interruptions, stale workers and queue failures", () => {
  const now = Date.now();
  const row = { trigger: "schedule_queue", started_at: new Date(now - 21 * 60_000).toISOString(), finished_at: new Date(now).toISOString(), summary: {} };
  expect(runStatus({ ...row, summary: { extracted: 2, extractionErrors: ["write failed"] } })).toBe("partial");
  expect(runStatus({ ...row, summary: { triageError: "timeout" } })).toBe("partial");
  expect(runStatus({ ...row, summary: { sources: [{ status: "error" }] } })).toBe("partial");
  expect(runStatus({ ...row, summary: { interrupted: true } })).toBe("interrupted");
  expect(runStatus({ ...row, finished_at: null }, now)).toBe("interrupted");
  expect(runStatus({ ...row, finished_at: null }, now - 120_000)).toBe("running");
  expect(runStatus({ ...row, trigger: "schedule_queue_failed" })).toBe("failed");
  expect(runStatus({ ...row, summary: { error: "db" } })).toBe("failed");
  expect(runStatus(row)).toBe("ok");
});

it("uses spare capacity late in the day without exhausting the next source scan's budget", () => {
  expect(queueAllowance(at("2026-12-21T01:00Z"), 80)).toBe(4);
  expect(queueAllowance(at("2026-12-21T20:00Z"), 1)).toBe(0);
  expect(queueAllowance(at("2026-12-21T20:00Z"), 25)).toBe(7);
  expect(queueAllowance(at("2026-12-21T23:00Z"), 2)).toBe(2);
  expect(queueAllowance(at("2026-12-21T23:00Z"), 0)).toBe(0);
});
