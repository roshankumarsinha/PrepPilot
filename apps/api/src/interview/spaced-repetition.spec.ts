/** TEST: SM-2 spaced repetition: intervals grow after good answers and reset after weak ones. */
import { MIN_EASE, newTopicState, qualityFromScore, review } from './spaced-repetition';

/** A fixed "now", so due dates are predictable. */
const now = new Date('2026-12-01T10:00:00Z');

describe('qualityFromScore', () => {
  it.each([
    [0, 0],
    [4, 2],
    [5, 3],
    [7, 4],
    [9, 5],
    [10, 5],
    [-3, 0],
    [15, 5],
  ])('score %i -> quality %i', (score, quality) => {
    expect(qualityFromScore(score)).toBe(quality);
  });
});

describe('review', () => {
  it('follows the example in the header: 8, 9, 6, then a miss', () => {
    const first = review(newTopicState(), 8, now);
    expect(first).toMatchObject({ intervalDays: 1, ease: 2.5, repetitions: 1, attempts: 1 });
    expect(first.dueAt.toISOString()).toBe('2026-12-02T10:00:00.000Z');

    const second = review(first, 9, now);
    expect(second).toMatchObject({ intervalDays: 6, ease: 2.6, repetitions: 2 });

    const third = review(second, 6, now);
    expect(third).toMatchObject({ intervalDays: 16, ease: 2.46, repetitions: 3 });

    const missed = review(third, 2, now);
    expect(missed).toMatchObject({ intervalDays: 1, ease: 1.92, repetitions: 0, lastScore: 2 });
    expect(missed.attempts).toBe(4);
    expect(missed.avgScore).toBe(6.25);
  });

  it('never lets ease fall below the minimum', () => {
    let state = review(newTopicState(), 0, now);
    for (let i = 0; i < 10; i++) state = review(state, 0, now);
    expect(state.ease).toBe(MIN_EASE);
    expect(state.intervalDays).toBe(1);
  });
});
