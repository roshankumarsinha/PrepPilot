/**
 * Asks YouTube for a video's (or playlist's) title and channel, using YouTube's official
 * oEmbed endpoint. No page scraping and no API key.
 *
 * Example:
 *   GET https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=...
 *   -> { "title": "Node.js Tutorials - 44 - Timer Queue", "author_name": "Codevolution" }
 *
 * Results:
 *   found         -> { status: 'fetched', title, channel }
 *   400/401/403/404 -> { status: 'gone' }  (deleted, private, or not a video)
 *   network error, 429, 5xx -> { status: 'failed' }  (temporary; retried later)
 */
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';

/** Injection token for `fetch`, so tests can answer requests without a network. */
export const HTTP_FETCH = Symbol('HTTP_FETCH');
/** The `fetch` function type, so a fake can be injected in tests. */
export type HttpFetch = typeof fetch;

/** Honest name sent to YouTube. */
export const USER_AGENT = 'Mozilla/5.0 (compatible; PrepPilot/0.1; personal notes indexer)';
/** Longest one oEmbed request may take. */
const TIMEOUT_MS = 10_000;
/** The parts of YouTube's oEmbed answer we use. */
const OEmbedSchema = z.object({ title: z.string(), author_name: z.string().optional() });

/** The outcome of asking YouTube about one URL. */
export type VideoLookup =
  | { status: 'fetched'; title: string; channel: string | null }
  | { status: 'gone' | 'failed'; detail: string };

/** Talks to the oEmbed endpoint (see the header). */
@Injectable()
export class YouTubeClient {
  constructor(@Inject(HTTP_FETCH) private readonly http: HttpFetch) {}

  /** Asks YouTube about one URL. Never throws; problems come back as gone or failed. */
  async lookup(url: string): Promise<VideoLookup> {
    const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
    let response: Response;
    try {
      response = await this.http(endpoint, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      return { status: 'failed', detail: `Could not reach YouTube: ${(error as Error).message}` };
    }

    if ([400, 401, 403, 404].includes(response.status)) {
      return {
        status: 'gone',
        detail: `YouTube has no public video or playlist here (HTTP ${response.status})`,
      };
    }
    if (!response.ok) {
      return { status: 'failed', detail: `YouTube returned HTTP ${response.status}; will retry` };
    }

    const parsed = OEmbedSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return { status: 'failed', detail: 'Unexpected answer from YouTube' };
    return {
      status: 'fetched',
      title: parsed.data.title,
      channel: parsed.data.author_name ?? null,
    };
  }
}
