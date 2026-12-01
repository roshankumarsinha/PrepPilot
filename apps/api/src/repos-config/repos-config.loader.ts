/**
 * Reads repos.yaml, checks it, and fills in defaults.
 *
 * Why: the sync wants a clean list of repos, with branch and exclude rules already
 * filled in from `defaults:`.
 *
 * Example: `defaults: { branch: master }` + an entry without `branch`
 *   -> that repo gets branch "master".
 *
 * `repoConfigHash` is a fingerprint of a repo's include/exclude rules. If you edit
 * the rules, the fingerprint changes and the next sync re-checks every file
 * (otherwise a newly included file would be missed, because git says it did not change).
 *
 * The same file also lists the mock-interview rounds (`rounds:`, Phase 4); `loadRoundsConfig`
 * reads those for the interviewer.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { PARSER_VERSION } from '../ingestion/parser-version';
import {
  ReposFileSchema,
  type RepoConfig,
  type ReposFile,
  type RoundConfig,
} from './repos-config.schema';

/** Thrown when repos.yaml is missing, is not valid YAML, or does not match the schema. */
export class ReposConfigError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'ReposConfigError';
}

/** Parses and validates repos.yaml text (YAML errors and schema errors become ReposConfigError). */
function parseReposFile(yamlText: string, source: string): ReposFile {
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (error) {
    throw new ReposConfigError(`${source} is not valid YAML: ${(error as Error).message}`);
  }

  const result = ReposFileSchema.safeParse(raw);
  if (!result.success) {
    throw new ReposConfigError(`${source} is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Parses repos.yaml text and applies defaults. Pure, so it is easy to test. */
export function parseReposConfig(yamlText: string, source = 'repos.yaml'): RepoConfig[] {
  const { defaults, repos } = parseReposFile(yamlText, source);
  return repos.map((repo) => ({
    name: repo.name,
    url: repo.url,
    branch: repo.branch ?? defaults.branch,
    description: repo.description ?? null,
    topics: repo.topics,
    include: repo.include,
    exclude: [...defaults.exclude, ...repo.exclude],
    codePairs: repo.codePairs,
  }));
}

/** The interview rounds in repos.yaml text (empty when there is no `rounds:` section). */
export function parseRoundsConfig(yamlText: string, source = 'repos.yaml'): RoundConfig[] {
  return parseReposFile(yamlText, source).rounds;
}

/** Reads repos.yaml from disk and parses it (see parseReposConfig). */
export async function loadReposConfig(path: string): Promise<RepoConfig[]> {
  return parseReposConfig(await readConfigFile(path), path);
}

/** Reads the interview rounds from repos.yaml on disk (see parseRoundsConfig). */
export async function loadRoundsConfig(path: string): Promise<RoundConfig[]> {
  return parseRoundsConfig(await readConfigFile(path), path);
}

/** The text of repos.yaml, or a ReposConfigError if it cannot be read. */
async function readConfigFile(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    throw new ReposConfigError(`Cannot read repos config at ${path}`);
  }
}

/**
 * Fingerprint of everything that decides which files are indexed and how they are chunked.
 * When it changes, the next sync re-checks every file instead of trusting `git diff`.
 */
export function repoConfigHash(repo: RepoConfig): string {
  const relevant = {
    parserVersion: PARSER_VERSION,
    include: repo.include,
    exclude: repo.exclude,
    codePairs: repo.codePairs,
  };
  return createHash('sha256').update(JSON.stringify(relevant)).digest('hex');
}
