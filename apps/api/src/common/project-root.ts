/**
 * Finds the repo's root folder (the one with pnpm-workspace.yaml).
 *
 * Why: commands run from different folders. `pnpm dev` runs inside apps/api, but
 * repos.yaml and data/repos live at the root. Paths are resolved from the root so
 * they always point to the same place.
 *
 * Example: started in /Users/you/PrepPilot/apps/api -> returns /Users/you/PrepPilot
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Finds the monorepo root (the folder holding `pnpm-workspace.yaml`) by walking up from
 * `start`. Paths such as `repos.yaml` and `data/repos` are resolved against it, so they work
 * whether the API is started from the repo root or from `apps/api`.
 */
export function findProjectRoot(start: string = process.cwd()): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}
