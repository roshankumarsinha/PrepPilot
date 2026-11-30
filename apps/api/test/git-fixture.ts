/**
 * TEST HELPER: a throwaway git repo that pretends to be one of your notes repos.
 *
 * Why: the sync tests need real commits (edit, rename, delete) without touching
 * GitHub. Everything lives in a temp folder that is deleted afterwards.
 *
 * Example:
 *   fixture.write('README.md', '# Notes ...').commit('initial notes')
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** A throwaway git repository that plays the role of a notes repo on GitHub. */
export class GitFixture {
  /** Temporary folder holding everything; deleted by cleanup(). */
  readonly root = mkdtempSync(join(tmpdir(), 'preppilot-e2e-'));
  /** The fake "GitHub" repo the sync clones from. */
  readonly origin = join(this.root, 'origin');
  /** Where the sync puts its clones (DATA_DIR in tests). */
  readonly dataDir = join(this.root, 'data');

  constructor() {
    mkdirSync(this.origin);
    this.git('init', '--initial-branch=main');
    this.git('config', 'user.email', 'test@example.com');
    this.git('config', 'user.name', 'Test');
    this.git('config', 'commit.gpgsign', 'false');
  }

  /** Creates or overwrites a file in the repo (folders created as needed). */
  write(path: string, content: string): this {
    const full = join(this.origin, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    return this;
  }

  /** Commits every change and returns the new commit hash. */
  commit(message: string): string {
    this.git('add', '-A');
    this.git('commit', '-m', message);
    return this.git('rev-parse', 'HEAD').trim();
  }

  /** Runs a git command inside the fake repo and returns its output. */
  git(...args: string[]): string {
    return execFileSync('git', ['-C', this.origin, ...args], { encoding: 'utf8' });
  }

  /** Writes a repos.yaml pointing at this fixture and returns its path. */
  writeConfig(name: string, extra = ''): string {
    const path = join(this.root, 'repos.yaml');
    writeFileSync(
      path,
      `repos:\n  - name: ${name}\n    url: ${this.origin}\n    branch: main\n    codePairs: [cpp, js]\n${extra}`,
    );
    return path;
  }

  /** Deletes the temporary folder. */
  cleanup(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
