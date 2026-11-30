/**
 * SEARCH: ask in your own words and get the best chunks from your notes and videos.
 *
 * - Hybrid (default) combines meaning and exact words; Vector and Keyword let you compare.
 * - Filters: notes or videos, and one repo.
 * - Everything is kept in the URL (/search?q=bloom+filter&mode=hybrid), so a search can be
 *   bookmarked, shared, or reopened with the back button.
 */
import {
  SearchKindSchema,
  SearchModeSchema,
  type SearchKind,
  type SearchMode,
} from '@preppilot/shared';
import { LoaderCircle, Search } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useRepos, useSearch } from '../api/queries';
import { SearchResultCard } from '../components/SearchResultCard';

/** The three search modes, with the hint shown when hovering each button. */
const MODES: { value: SearchMode; label: string; hint: string }[] = [
  { value: 'hybrid', label: 'Hybrid', hint: 'Meaning and exact words' },
  { value: 'vector', label: 'Vector', hint: 'Meaning only' },
  { value: 'keyword', label: 'Keyword', hint: 'Exact words only' },
];
/** What to search in: everything, only notes, or only videos. */
const KINDS: { value: SearchKind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'notes', label: 'Notes' },
  { value: 'videos', label: 'Videos' },
];

/** The Search page: reads the search from the URL and writes changes back to it. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const mode = SearchModeSchema.catch('hybrid').parse(params.get('mode'));
  const kind = SearchKindSchema.catch('all').parse(params.get('kind'));
  const repo = params.get('repo');
  const [draft, setDraft] = useState(q);

  const repos = useRepos();
  const search = useSearch({ q, mode, kind, repo });

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ q: draft.trim() });
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Search</h1>
        <p className="text-muted-foreground text-sm">
          Ask in your own words; results link to the exact lines.
        </p>
      </header>

      <form onSubmit={submit} className="flex gap-2" role="search">
        <Input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
          }}
          placeholder="e.g. how does a bloom filter avoid false negatives"
          aria-label="Search your notes"
          autoFocus
        />
        <Button type="submit">
          <Search /> Search
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <ToggleGroup
          type="single"
          variant="outline"
          value={mode}
          onValueChange={(value) => {
            if (value) update({ mode: value });
          }}
          aria-label="Search mode"
        >
          {MODES.map((m) => (
            <ToggleGroupItem key={m.value} value={m.value} title={m.hint}>
              {m.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ToggleGroup
          type="single"
          variant="outline"
          value={kind}
          onValueChange={(value) => {
            if (value) update({ kind: value });
          }}
          aria-label="Search in"
        >
          {KINDS.map((k) => (
            <ToggleGroupItem key={k.value} value={k.value}>
              {k.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <select
          aria-label="Repo"
          value={repo ?? ''}
          onChange={(e) => {
            update({ repo: e.target.value });
          }}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
        >
          <option value="">All repos</option>
          {(repos.data ?? []).map((r) => (
            <option key={r.name} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
        {search.isFetching && (
          <LoaderCircle aria-label="Searching" className="size-4 animate-spin" />
        )}
      </div>

      <Results q={q} search={search} />
    </div>
  );
}

/** Results area: a hint, an error, loading placeholders, "nothing found", or the result cards. */
function Results({ q, search }: { q: string; search: ReturnType<typeof useSearch> }) {
  if (q === '') {
    return (
      <p className="text-muted-foreground text-sm">
        Type a question above to search your notes and videos.
      </p>
    );
  }
  if (search.error) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {search.error.message}
      </p>
    );
  }
  if (!search.data) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }
  if (search.data.results.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">Nothing found for “{search.data.query}”.</p>
    );
  }
  return (
    <section aria-label="Results" className="space-y-3">
      <p className="text-muted-foreground text-xs">
        {search.data.results.length} results in {search.data.tookMs} ms
      </p>
      {search.data.results.map((result) => (
        <SearchResultCard key={result.chunkId} result={result} />
      ))}
    </section>
  );
}
