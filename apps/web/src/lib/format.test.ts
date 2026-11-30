/** TEST: the formatting helpers used across the pages. */
import { describe, expect, it } from 'vitest';
import { formatDuration, formatRelativeTime, githubRepoUrl, shortSha } from './format';

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [59, '59s'],
    [125, '2m 5s'],
    [3_660, '1h 1m'],
  ])('formats %i seconds as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  it.each([
    [null, 'never'],
    ['2026-11-29T11:59:50Z', 'just now'],
    ['2026-11-29T11:55:00Z', '5 min ago'],
    ['2026-11-29T09:00:00Z', '3 h ago'],
    ['2026-11-28T12:00:00Z', '1 day ago'],
    ['2026-11-25T12:00:00Z', '4 days ago'],
  ])('%s -> %s', (iso, expected) => {
    expect(formatRelativeTime(iso, now)).toBe(expected);
  });
});

describe('shortSha and githubRepoUrl', () => {
  it('shortens commits and links repos', () => {
    expect(shortSha('09e982560653deab')).toBe('09e9825');
    expect(shortSha(null)).toBe('—');
    expect(githubRepoUrl('https://github.com/roshan/DSA.git')).toBe(
      'https://github.com/roshan/DSA',
    );
    expect(githubRepoUrl('/tmp/local')).toBeNull();
  });
});
