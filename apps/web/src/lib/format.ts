/**
 * Small formatting helpers for the UI.
 * Example: formatDuration(125) -> "2m 5s"
 */
/** Formats a duration in seconds as a short human string: `45s`, `2m 5s`, `1h 1m`. */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
