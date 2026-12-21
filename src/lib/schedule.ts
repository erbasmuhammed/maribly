/** The scheduler calls the ingest hook every hour; a full run happens only on these UTC slots (00, 03, 06 …).
 * Fewer full runs keep the hosting plan's CPU allowance. */
export const SCHEDULE_EVERY_H = 3;
const H = 3600e3;

/** True when `at` falls in an hour that starts a full scheduled run. */
export function isScheduleSlot(at: Date): boolean {
  return at.getUTCHours() % SCHEDULE_EVERY_H === 0;
}

/** Start of the next full-run slot after `now`. */
export function nextScheduleSlot(now: Date = new Date()): Date {
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  while (!isScheduleSlot(next)) next.setUTCHours(next.getUTCHours() + 1);
  return next;
}

/** Whether an hourly call should do a full run: on a slot, or off-slot when the last run is overdue
 * (a missed or failed slot catches up at the next hourly call instead of waiting three hours). */
export function shouldRunNow(now: Date, lastScheduledStart: number | null): boolean {
  if (isScheduleSlot(now)) return true;
  return lastScheduledStart === null || now.getTime() - lastScheduledStart > (SCHEDULE_EVERY_H + 0.5) * H;
}

/** The existing hourly hook can work through older reports between full scans.
 * No extra source requests or triage calls in a catch-up slot. */
export function scheduledWork(now: Date, lastFull: number | null, lastAny: number | null) {
  if (lastAny !== null && now.getTime() - lastAny < 30 * 60e3) return "skip";
  return shouldRunNow(now, lastFull) ? "full" : "queue";
}

/** Rotate the first slot as even a single slow extraction can consume a whole run. */
export function analysisLane(start: number, position: number) {
  const turn = Math.floor(start / (SCHEDULE_EVERY_H * H)) + position;
  return (["maritime", "priority", "oldest", "priority"] as const)[turn % 4]!;
}
