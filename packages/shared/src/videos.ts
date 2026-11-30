/**
 * The shapes of the videos API answers (GET /videos, POST /videos/fetch).
 *
 * Example VideoSummary:
 *   { url: "https://www.youtube.com/watch?v=...", status: "fetched",
 *     title: "Node.js Tutorials - 44 - Timer Queue", channel: "Codevolution",
 *     linkedFrom: [{ repo: "NodeJs", path: "impQuestionOnNodejs.txt" }] }
 */
import { z } from 'zod';

/** pending: not asked yet · fetched: title stored · gone: deleted/private · failed: retried later */
export const VideoStatusSchema = z.enum(['pending', 'fetched', 'gone', 'failed']);
/** pending, fetched, gone or failed. */
export type VideoStatus = z.infer<typeof VideoStatusSchema>;

/** One video with its title, status and the notes that link it. */
export const VideoSummarySchema = z.object({
  url: z.string(),
  status: VideoStatusSchema,
  title: z.string().nullable(),
  channel: z.string().nullable(),
  detail: z.string().nullable(),
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
  /** The notes that contain this video link. */
  linkedFrom: z.array(z.object({ repo: z.string(), path: z.string() })),
});
/** One video (see the header example). */
export type VideoSummary = z.infer<typeof VideoSummarySchema>;
