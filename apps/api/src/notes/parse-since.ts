/**
 * Reads the `since` of get_changes_since, accepting what people (and Claude) naturally write.
 *
 * Examples (with now = 2026-11-30):
 *   "2026-11-25"            -> 25 Nov 2026, 00:00 UTC
 *   "2026-11-25T10:00:00Z"  -> exactly that moment
 *   "7 days" / "7d"         -> 23 Nov 2026 (same time as now)
 *   "2 weeks"               -> 16 Nov 2026
 *   "yesterday"             -> nonsense words give null
 */
const RELATIVE = /^\s*(\d+)\s*(d|day|days|w|week|weeks)\s*(ago)?\s*$/i;
/** Milliseconds in one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Turns "2026-11-25", an ISO date-time, "7 days", "7d" or "2 weeks" into a date; null otherwise. */
export function parseSince(text: string, now: Date = new Date()): Date | null {
  const relative = RELATIVE.exec(text);
  if (relative?.[1] && relative[2]) {
    const days = Number(relative[1]) * (relative[2].toLowerCase().startsWith('w') ? 7 : 1);
    return new Date(now.getTime() - days * DAY_MS);
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(text.trim())) return null;
  const date = new Date(text.trim());
  return Number.isNaN(date.getTime()) ? null : date;
}
