/**
 * Finds the repo's root folder (the one with pnpm-workspace.yaml).
 *
 * Why: commands run from different folders. `pnpm dev` runs inside apps/api, but
 * repos.yaml and data/repos live at the root. Paths are resolved from the root so
 * they always point to the same place.
 *
 * Example: started in /Users/you/PrepPilot/apps/api -> returns /Users/you/PrepPilot
 * Example: Claude Desktop starts the MCP server in "/" -> the search starts again from
 *          this file's own folder (apps/api/dist/common) and still finds the repo.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Finds the monorepo root (the folder holding `pnpm-workspace.yaml`) by walking up from
 * `start`, then from this file's own location. Returns `start` if neither finds it.
 */
export function findProjectRoot(start: string = process.cwd()): string {
  return walkUp(start) ?? walkUp(__dirname) ?? start;
}

/** The nearest folder at or above `start` that holds pnpm-workspace.yaml, or null. */
function walkUp(start: string): string | null {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
