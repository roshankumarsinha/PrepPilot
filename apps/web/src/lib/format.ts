/** Small formatting helpers for the UI. */

/** Formats a duration in seconds as a short human string: `45s`, `2m 5s`, `1h 1m`. */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/**
 * "just now", "5 min ago", "3 h ago", "2 days ago" (or "never" for null).
 * Example: formatRelativeTime('2026-11-29T10:00:00Z', new Date('2026-11-29T10:05:00Z')) -> "5 min ago"
 */
export function formatRelativeTime(iso: string | null, now: Date = new Date()): string {
  if (iso === null) return 'never';
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/** The first 7 characters of a commit hash, like GitHub shows it: "09e9825". */
export function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 7) : '—';
}

/** `https://github.com/a/b.git` -> `https://github.com/a/b` (null if not a GitHub URL). */
export function githubRepoUrl(url: string): string | null {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(\.git)?\/?$/.exec(url);
  return match ? `https://github.com/${match[1] ?? ''}/${match[2] ?? ''}` : null;
}

/**
 * When a topic is due for review, in words: "now" (overdue or due today), "tomorrow",
 * "in 6 days". Counts calendar days in the browser's time zone.
 * Example: formatDue('2026-12-07T10:00:00Z', new Date('2026-12-01T09:00:00Z')) -> "in 6 days"
 */
export function formatDue(iso: string, now: Date = new Date()): string {
  const startOfDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86_400_000);
  if (days <= 0) return 'now';
  if (days === 1) return 'tomorrow';
  return `in ${String(days)} days`;
}
