/**
 * Builds a link to the exact lines of a note on GitHub.
 *
 * The link is pinned to a commit (not the branch), so it keeps pointing at the text that
 * was indexed even after the file changes.
 *
 * Example:
 *   repo url: https://github.com/roshankumarsinha/Some-Important-Concepts.git
 *   commit:   09e9825...   path: README.md   lines 18-25
 *   -> https://github.com/roshankumarsinha/Some-Important-Concepts/blob/09e9825.../README.md#L18-L25
 *
 * Paths with spaces or symbols are encoded: "Binary Search Tree/12_merge2BST.cpp"
 *   -> "Binary%20Search%20Tree/12_merge2BST.cpp"
 */
export function githubLineUrl(input: {
  repoUrl: string;
  commit: string;
  path: string;
  startLine: number;
  endLine: number;
}): string | null {
  const base = githubBase(input.repoUrl);
  if (!base) return null;
  const path = input.path.split('/').map(encodeURIComponent).join('/');
  const lines =
    input.startLine === input.endLine
      ? `#L${input.startLine}`
      : `#L${input.startLine}-L${input.endLine}`;
  return `${base}/blob/${input.commit}/${path}${lines}`;
}

/** `https://github.com/a/b.git` or `git@github.com:a/b.git` -> `https://github.com/a/b`. */
function githubBase(repoUrl: string): string | null {
  const ssh = /^git@github\.com:([^/]+)\/(.+?)(\.git)?$/.exec(repoUrl);
  if (ssh?.[1] && ssh[2]) return `https://github.com/${ssh[1]}/${ssh[2]}`;
  const https = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(\.git)?\/?$/.exec(repoUrl);
  if (https?.[1] && https[2]) return `https://github.com/${https[1]}/${https[2]}`;
  return null;
}
