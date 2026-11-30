/**
 * Answers "should this file be indexed?" using a repo's include/exclude rules.
 *
 * Why: some repos should only be partly indexed (e.g. only READMEs in
 * namaste-frontend-system-design).
 *
 * Example with include ["Networking/README.md"] and exclude ["Networking/GraphQl/**"]:
 *   "Networking/Readme.md"         -> true  (letter case is ignored)
 *   "Networking/GraphQl/README.md" -> false (exclude wins)
 */
import picomatch from 'picomatch';

/** Answers "is this repo-relative path indexed?". */
export type FileMatcher = (path: string) => boolean;

/**
 * Builds a predicate for repo-relative paths: a file is indexed when it matches at least one
 * `include` pattern and no `exclude` pattern. Matching ignores case so `README.md` also
 * matches `Readme.md`, and dotfiles are matched like any other file.
 */
export function createFileMatcher(include: string[], exclude: string[]): FileMatcher {
  const options = { dot: true, nocase: true };
  const isIncluded = picomatch(include, options);
  const isExcluded = exclude.length > 0 ? picomatch(exclude, options) : () => false;
  return (path) => isIncluded(path) && !isExcluded(path);
}
