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

/** Catch-up calls drain the oldest eligible reports. Full scans still rotate priority and maritime coverage. */
export function scheduledLane(start: number, position: number, queueOnly: boolean) {
  return queueOnly || position % 2 === 1 ? "oldest" : analysisLane(start, position / 2);
}

/** Spread catch-up work across the remaining UTC hours. Keep one slot per remaining
 * source scan so a backlog cannot consume the entire day before fresh reports arrive. */
export function queueAllowance(now: Date, remaining: number) {
  const hours = 24 - now.getUTCHours();
  const scans = Math.floor((hours - 1) / SCHEDULE_EVERY_H);
  return Math.max(0, Math.min(remaining - scans, Math.ceil(remaining / hours)));
}

type RunSummary = {
  error?: string; interrupted?: boolean; triageError?: string; extracted?: number;
  extractionErrors?: string[]; sources?: { status?: string; source?: string }[];
};
type RunRow = { started_at: string; finished_at: string | null; trigger: string; summary: unknown };

export function runStatus(row: RunRow, now = Date.now()) {
  const sm = (row.summary ?? {}) as RunSummary;
  if (row.trigger === "schedule_skipped") return "refused";
  if (row.trigger.endsWith("_failed")) return "failed";
  if (!row.finished_at) return now - Date.parse(row.started_at) >= 20 * 60_000 ? "interrupted" : "running";
  // Older recovered runs have only the message. A recovery timestamp is not success.
  if (sm.interrupted || sm.error?.startsWith("Stopped before it finished")) return "interrupted";
  if (sm.error) return "failed";
  if (sm.triageError || sm.extractionErrors?.length || sm.sources?.some(s => s.status === "error")) return "partial";
  return "ok";
}

export function describeRun(row: RunRow) {
  const status = runStatus(row);
  const sm = (row.summary ?? {}) as RunSummary;
  const sources = (sm.sources ?? []).filter(s => s.status === "error").map(s => s.source);
  const detail = [
    sm.error, sm.triageError ? "Triage interrupted" : "",
    sources.length ? "Source errors: " + sources.join(", ") : "",
    row.finished_at && !sm.error ? (sm.extracted ?? 0) + " analysed · " + (sm.extractionErrors?.length ?? 0) + " analysis errors" : "",
  ].filter(Boolean).join(" · ");
  return { at: row.started_at, status, queue: row.trigger.startsWith("schedule_queue"), error: detail };
}
