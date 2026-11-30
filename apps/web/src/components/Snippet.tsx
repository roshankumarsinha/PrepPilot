/**
 * Shows a search snippet with the matched words in bold.
 *
 * The API marks matches with the control characters \u0001 (start) and \u0002 (end) instead
 * of HTML, so nothing from the database is ever rendered as HTML (no injection risk).
 *
 * Example: "A \u0001bloom\u0002 filter is a set" -> A <mark>bloom</mark> filter is a set
 *
 * Markdown symbols are removed so the excerpt reads like plain text:
 *   "- **No false negatives**: if it says _not present_" -> "- No false negatives: if it says not present"
 */
import { plainText, snippetParts } from '../lib/snippet-text';

/** Renders the snippet as plain text with <mark> around each matched word. */
export function Snippet({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground line-clamp-4 text-sm leading-relaxed whitespace-pre-line">
      {snippetParts(plainText(text)).map((part, i) =>
        part.match ? (
          <mark
            key={i}
            className="text-foreground rounded-sm bg-yellow-200/70 px-0.5 dark:bg-yellow-500/30"
          >
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}
