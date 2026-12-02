/**
 * TEST: hit@5 and MRR@10, including the worked example from metrics.ts and the edge cases
 * (nothing found, a hit just outside the top 5, an empty run).
 */
import { firstRelevantRank, scoreMode } from './metrics';

describe('firstRelevantRank', () => {
  it('returns the 1-based position of the first correct result', () => {
    expect(firstRelevantRank([false, false, true, true])).toBe(3);
    expect(firstRelevantRank([true])).toBe(1);
  });

  it('returns null when no correct result is in the top 10', () => {
    expect(firstRelevantRank([false, false])).toBeNull();
    expect(firstRelevantRank([...Array<boolean>(10).fill(false), true])).toBeNull();
  });
});

describe('scoreMode', () => {
  it('matches the worked example: ranks 1, 3, none, 6', () => {
    expect(scoreMode('hybrid', [1, 3, null, 6])).toEqual({
      mode: 'hybrid',
      hits: 2,
      cases: 4,
      hitAt5: 0.5,
      mrr: 0.375,
    });
  });

  it('counts rank 5 as a hit and rank 6 only towards MRR', () => {
    const score = scoreMode('vector', [5, 6]);
    expect(score.hits).toBe(1);
    expect(score.hitAt5).toBe(0.5);
    expect(score.mrr).toBe(0.1833); // (1/5 + 1/6) / 2, rounded to 4 decimals
  });

  it('gives a perfect score when every answer comes first', () => {
    expect(scoreMode('keyword', [1, 1, 1])).toMatchObject({ hitAt5: 1, mrr: 1, hits: 3 });
  });

  it('scores an empty run as zero instead of dividing by zero', () => {
    expect(scoreMode('hybrid', [])).toEqual({
      mode: 'hybrid',
      hits: 0,
      cases: 0,
      hitAt5: 0,
      mrr: 0,
    });
  });
});
