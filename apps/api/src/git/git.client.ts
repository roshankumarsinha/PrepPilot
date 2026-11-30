/**
 * Runs git commands for the copies of your notes in data/repos.
 *
 * Why: git already knows what changed between two commits, so we ask it instead of
 * comparing every file ourselves.
 *
 * Example (what a sync runs for one repo):
 *   first time:  git clone --branch master https://github.com/.../DSA.git data/repos/DSA
 *   later:       git fetch origin master  +  git checkout --force -B master origin/master
 *   changes:     git diff --name-status -z -M f3d80fb 09e9825   ->  "M README.md"
 *
 * data/repos is PrepPilot's own read-only copy: never edit notes there, they get
 * reset to GitHub's version on the next sync.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { Injectable } from '@nestjs/common';
import { parseNameStatus, type FileChange } from './name-status';

/** Runs a program and waits for it; `execFile` never goes through a shell, so paths cannot inject commands. */
const run = promisify(execFile);
/** Longest any git command may run (a first clone of a big repo can take a while). */
const GIT_TIMEOUT_MS = 5 * 60_000;

/** Thin wrapper around the git CLI for the read-only clones in `data/repos`. */
@Injectable()
export class GitClient {
  /**
   * Makes `dir` an exact copy of `branch` on `url`: clones it the first time, then fetches and
   * force-checks-out the remote branch. The folder is owned by PrepPilot, so local changes
   * there are discarded. Returns the commit now checked out.
   */
  async syncMirror(url: string, branch: string, dir: string): Promise<string> {
    if (!existsSync(join(dir, '.git'))) {
      await mkdir(dirname(dir), { recursive: true });
      await this.git(null, ['clone', '--no-tags', '--branch', branch, url, dir]);
    } else {
      await this.git(dir, ['remote', 'set-url', 'origin', url]);
      await this.git(dir, [
        'fetch',
        '--no-tags',
        '--prune',
        'origin',
        `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
      ]);
      await this.git(dir, ['checkout', '--force', '-B', branch, `origin/${branch}`]);
    }
    return this.headSha(dir);
  }

  /** The commit currently checked out, e.g. "09e9825...". */
  async headSha(dir: string): Promise<string> {
    return (await this.git(dir, ['rev-parse', 'HEAD'])).trim();
  }

  /** Whether `sha` is a commit in this clone (it may be gone after a force-push). */
  async hasCommit(dir: string, sha: string): Promise<boolean> {
    try {
      await this.git(dir, ['cat-file', '-e', `${sha}^{commit}`]);
      return true;
    } catch {
      return false;
    }
  }

  /** Every tracked file at HEAD, relative to the repo root. */
  async listFiles(dir: string): Promise<string[]> {
    const output = await this.git(dir, ['ls-files', '-z']);
    return output.split('\0').filter(Boolean);
  }

  /** Files added, modified and deleted between two commits (renames split into delete + add). */
  async diff(dir: string, from: string, to: string): Promise<FileChange[]> {
    const output = await this.git(dir, ['diff', '--name-status', '-z', '-M', from, to]);
    return parseNameStatus(output);
  }

  /** Runs one git command (in `dir` when given) and returns what it printed. */
  private async git(dir: string | null, args: string[]): Promise<string> {
    const fullArgs = dir === null ? args : ['-C', dir, ...args];
    try {
      const { stdout } = await run('git', fullArgs, {
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: 64 * 1024 * 1024,
        // Never block on a credential prompt; fail fast instead.
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
      });
      return stdout;
    } catch (error) {
      const stderr = (error as { stderr?: string }).stderr?.trim();
      const reason = stderr !== undefined && stderr !== '' ? stderr : (error as Error).message;
      throw new Error(`git ${args[0] ?? ''} failed: ${reason}`, { cause: error });
    }
  }
}
