/**
 * Text helpers for search snippets (see components/Snippet.tsx).
 *
 * The API marks matched words with MATCH_START (\u0001) and MATCH_END (\u0002) instead of
 * HTML, so nothing from the database is ever rendered as HTML.
 */
export const MATCH_START = String.fromCharCode(1);
/** Marks the end of a matched word (see MATCH_START). */
export const MATCH_END = String.fromCharCode(2);

/**
 * Splits a snippet into plain and matched parts.
 * Example: "a <START>bloom<END> filter"
 *   -> [{ text: 'a ', match: false }, { text: 'bloom', match: true }, { text: ' filter', match: false }]
 */
export function snippetParts(text: string): { text: string; match: boolean }[] {
  const parts: { text: string; match: boolean }[] = [];
  for (const [i, segment] of text.split(MATCH_START).entries()) {
    if (i === 0) {
      if (segment) parts.push({ text: segment, match: false });
      continue;
    }
    const [matched = '', ...rest] = segment.split(MATCH_END);
    parts.push({ text: matched, match: true });
    const after = rest.join(MATCH_END);
    if (after) parts.push({ text: after, match: false });
  }
  return parts;
}

/**
 * Drops markdown emphasis, code ticks and heading hashes; keeps the words and the match marks.
 *   "- **No false negatives**: says _not present_" -> "- No false negatives: says not present"
 * snake_case words such as pg_try_advisory_lock are left alone.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n');
}
