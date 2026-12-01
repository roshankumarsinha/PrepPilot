/** TEST: score bands and how scores are written. */
import { describe, expect, it } from 'vitest';
import { formatScore, scoreTone } from './score';

describe('scoreTone', () => {
  it.each([
    [0, 'weak'],
    [4.9, 'weak'],
    [5, 'okay'],
    [6.9, 'okay'],
    [7, 'strong'],
    [10, 'strong'],
  ])('%d is %s', (score, tone) => {
    expect(scoreTone(score)).toBe(tone);
  });
});

describe('formatScore', () => {
  it('keeps whole numbers and rounds averages to one decimal', () => {
    expect(formatScore(6)).toBe('6/10');
    expect(formatScore(6.25)).toBe('6.3/10');
  });
});
