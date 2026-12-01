/**
 * The RULES for what repos.yaml may contain.
 *
 * Why: a typo in repos.yaml (missing url, duplicate name, unsafe name like ../x)
 * should give a clear error, not a strange sync failure.
 *
 * Example entry this accepts:
 *   - name: NodeJs
 *     url: https://github.com/roshankumarsinha/NodeJs.git
 *     include: [impQuestionOnNodejs.txt]
 *
 * And under `rounds:` (Phase 4), which notes each mock-interview round asks from:
 *   - name: lld
 *     label: Low-level design
 *     sources:
 *       - repo: namaste-frontend-system-design
 *         paths: [Design Patterns/, LLD/]
 */
import { z } from 'zod';

/** Glob patterns, matched against paths relative to the repo root (case-insensitive). */
const GlobList = z.array(z.string().trim().min(1));

/** A repo name; it becomes a folder name in data/repos, so only safe characters are allowed. */
const RepoName = z
  .string()
  .regex(/^[A-Za-z0-9._-]+$/, 'use letters, digits, ".", "_" or "-" (it becomes a folder name)');

/** One entry under `repos:` in repos.yaml. */
export const RepoConfigSchema = z.object({
  name: RepoName,
  url: z.string().min(1),
  branch: z.string().min(1).optional(),
  description: z.string().optional(),
  topics: z.array(z.string().min(1)).default([]),
  include: GlobList.min(1).default(['**']),
  exclude: GlobList.default([]),
  /**
   * Folders holding the same problems in different languages (e.g. C++ and JS).
   * Files at the same relative path and number under these roots share a problem key.
   */
  codePairs: z.array(z.string().min(1)).default([]),
});

/**
 * One source of a round: a repo, optionally limited to some folders or files.
 * `paths` are prefixes of repo-relative paths (e.g. "Design Patterns/"); empty = the whole repo.
 */
const RoundSourceSchema = z.object({
  repo: z.string().min(1),
  paths: z.array(z.string().trim().min(1)).default([]),
});

/** One entry under `rounds:`: a mock-interview round type and the notes it asks from. */
export const RoundConfigSchema = z.object({
  /** Short id used by the tools and the slash command, e.g. "lld". */
  name: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'use lowercase letters, digits and "-" (e.g. "lld")'),
  /** Readable name shown in the web app, e.g. "Low-level design". */
  label: z.string().min(1),
  sources: z.array(RoundSourceSchema).min(1),
});

/** A round with its sources; what the interviewer works with. */
export type RoundConfig = z.infer<typeof RoundConfigSchema>;

/** The whole repos.yaml file: optional `defaults:`, the list of repos and the interview rounds. */
export const ReposFileSchema = z
  .object({
    defaults: z
      .object({
        branch: z.string().min(1).default('main'),
        exclude: GlobList.default([]),
      })
      .prefault({}),
    repos: z.array(RepoConfigSchema).min(1),
    rounds: z.array(RoundConfigSchema).default([]),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.repos.forEach((repo, index) => {
      const key = repo.name.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['repos', index, 'name'],
          message: `duplicate repo name "${repo.name}"`,
        });
      }
      seen.add(key);
    });

    // Every round needs a unique name and may only use repos listed above.
    const roundNames = new Set<string>();
    file.rounds.forEach((round, index) => {
      if (roundNames.has(round.name)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rounds', index, 'name'],
          message: `duplicate round name "${round.name}"`,
        });
      }
      roundNames.add(round.name);
      round.sources.forEach((source, sourceIndex) => {
        if (!seen.has(source.repo.toLowerCase())) {
          ctx.addIssue({
            code: 'custom',
            path: ['rounds', index, 'sources', sourceIndex, 'repo'],
            message: `round "${round.name}" uses repo "${source.repo}", which is not in repos:`,
          });
        }
      });
    });
  });

/** repos.yaml after validation, before defaults are applied. */
export type ReposFile = z.infer<typeof ReposFileSchema>;

/** A repo entry with defaults applied; what the sync works with. */
export interface RepoConfig {
  name: string;
  url: string;
  branch: string;
  description: string | null;
  topics: string[];
  include: string[];
  exclude: string[];
  codePairs: string[];
}
