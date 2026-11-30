/**
 * One search result: where it is, why it matched, a highlighted snippet, and a link to the
 * exact lines on GitHub (or to the YouTube video).
 *
 * Example:
 *   Some Important Concepts › Bloom Filter › Key Properties          [vector] [keyword] 79%
 *   Some-Important-Concepts · README.md · lines 18–25
 *   ...No **false negatives**: if the **filter** says an element is not present...
 *   Open on GitHub ↗
 */
import type { SearchResult } from '@preppilot/shared';
import { ExternalLink, FileText, Video } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Snippet } from './Snippet';

/** Renders one result (see the header for the layout). */
export function SearchResultCard({ result }: { result: SearchResult }) {
  const { source } = result;
  const heading = result.headingPath;
  return (
    <Card>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-sm leading-snug">
            {heading.slice(0, -1).map((part, i) => (
              <span key={i} className="text-muted-foreground">
                {part} ›{' '}
              </span>
            ))}
            <span className="font-semibold">{heading.at(-1)}</span>
          </h3>
          <div className="flex shrink-0 items-center gap-1">
            {result.matchedBy.map((m) => (
              <Badge key={m} variant="secondary">
                {m}
              </Badge>
            ))}
            {result.similarity !== null && (
              <Badge variant="outline" title="Similarity in meaning to your question">
                {Math.round(result.similarity * 100)}%
              </Badge>
            )}
          </div>
        </div>

        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          {source.type === 'video' ? (
            <>
              <Video aria-hidden className="size-3.5" /> YouTube
              {source.channel ? ` · ${source.channel}` : ''}
            </>
          ) : (
            <>
              <FileText aria-hidden className="size-3.5" />
              {source.repo} · {source.path} · lines {result.lines.start}–{result.lines.end}
            </>
          )}
        </p>

        <Snippet text={result.snippet} />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {source.url && (
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium hover:underline"
            >
              {source.type === 'video' ? 'Watch on YouTube' : 'Open on GitHub'}
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
          {result.alsoIn.map((other) =>
            other.url ? (
              <a
                key={other.url}
                href={other.url}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:underline"
              >
                also in {other.label}
              </a>
            ) : (
              <span key={other.label} className="text-muted-foreground">
                also in {other.label}
              </span>
            ),
          )}
        </div>
      </CardContent>
    </Card>
  );
}
