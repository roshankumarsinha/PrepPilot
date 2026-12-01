/** TEST: finding the repo root from wherever a process was started. */
import { findProjectRoot } from './project-root';

describe('findProjectRoot', () => {
  it('walks up from a folder inside the repo', () => {
    const root = findProjectRoot(__dirname);
    expect(findProjectRoot(`${root}/apps/api/src`)).toBe(root);
  });

  it('falls back to its own location when started outside the repo (Claude Desktop starts in "/")', () => {
    expect(findProjectRoot('/')).toBe(findProjectRoot(__dirname));
  });
});
