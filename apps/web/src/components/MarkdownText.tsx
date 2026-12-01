/**
 * Renders the small amount of markdown Claude's answers use, as React elements (never as
 * HTML, so nothing in an answer can inject markup).
 *
 * Supported: headings (#), bullet and numbered lists, **bold**, `code`, and [links](https://...)
 * (opened in a new tab). Anything else is shown as plain text.
 *
 * Example: "See [Bloom Filter](https://github.com/x) - **no false negatives**"
 *   -> See <a href="https://github.com/x">Bloom Filter</a> - <strong>no false negatives</strong>
 */
import type { ReactNode } from 'react';

/** Matches one inline element: a [link](https://...), **bold** or `code`. */
const INLINE = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;

/** Renders the answer: paragraphs, headings and lists, with inline formatting. */
export function MarkdownText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </div>
  );
}

/** One paragraph, heading or list. */
function Block({ block }: { block: string }) {
  const lines = block.split('\n').filter((line) => line.trim() !== '');
  const heading = /^(#{1,4})\s+(.*)$/.exec(lines[0] ?? '');
  if (heading && lines.length === 1)
    return <p className="font-semibold">{inline(heading[2] ?? '')}</p>;
  if (lines.length > 0 && lines.every((line) => /^\s*([-*]|\d+\.)\s+/.test(line))) {
    const ordered = /^\s*\d+\./.test(lines[0] ?? '');
    const items = lines.map((line, i) => (
      <li key={i}>{inline(line.replace(/^\s*([-*]|\d+\.)\s+/, ''))}</li>
    ));
    return ordered ? (
      <ol className="list-decimal space-y-1 pl-5">{items}</ol>
    ) : (
      <ul className="list-disc space-y-1 pl-5">{items}</ul>
    );
  }
  return <p className="whitespace-pre-line">{inline(lines.join('\n'))}</p>;
}

/** Bold, code and links inside a line. */
function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      return (
        <a
          key={i}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-2"
        >
          {link[1]}
        </a>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) {
      return (
        <code key={i} className="bg-muted rounded px-1 font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}
