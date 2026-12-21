/** Publication-date validation shared by ingestion and tests. Mirrors the database guard triggers. */
const DAY = 86400e3;

/** True when the date lies more than one day in the future (likely an expiry or effective date). */
export function isFutureDate(iso: string | null | undefined, now = Date.now()): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t > now + DAY;
}

/** First parseable candidate that is not in the future; null when none qualifies (never guesses). */
export function pickPublicationDate(candidates: (string | null | undefined)[], now = Date.now()): string | null {
  for (const c of candidates) {
    if (!c || !Number.isFinite(Date.parse(c))) continue;
    if (Date.parse(c) <= now) return c;
  }
  return null;
}

/** Same rule as the guard trigger: a future date is cleared and replaced by a validation note. */
export function validatePublicationDate(iso: string | null, now = Date.now()): { published_at: string | null; date_flag: string | null } {
  if (isFutureDate(iso, now)) return { published_at: null, date_flag: `Future publication date ${iso} rejected` };
  return { published_at: iso, date_flag: null };
}
