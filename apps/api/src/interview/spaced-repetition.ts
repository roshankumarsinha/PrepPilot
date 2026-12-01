/**
 * Spaced repetition for interview topics: a simple version of SM-2 (the SuperMemo 2 algorithm).
 *
 * Why: topics you answer badly should come back soon, and topics you know well should come back
 * less and less often. Every scored answer updates the topic's state with `review()`.
 *
 * How it works:
 *   1. The 0-10 score becomes an SM-2 "quality" from 0 to 5 (score / 2, rounded).
 *   2. Quality below 3 (a score of 0-4) is a miss: start over, review again tomorrow.
 *   3. Otherwise the interval grows: 1 day, then 6 days, then the last interval x ease.
 *   4. Ease (how fast intervals grow) goes up after great answers and down after weak ones,
 *      but never below 1.3.
 *
 * Example for a new topic (ease 2.5):
 *   score 8 -> quality 4 -> interval 1 day,  ease 2.5
 *   score 9 -> quality 5 -> interval 6 days, ease 2.6
 *   score 6 -> quality 3 -> interval 16 days (6 x 2.6), ease 2.46
 *   score 2 -> quality 1 -> interval 1 day, repetitions 0, ease 1.92
 */

/** Ease of a topic that was never reviewed (SM-2's starting value). */
export const INITIAL_EASE = 2.5;
/** Ease never goes below this, or a hard topic would come back every day forever. */
export const MIN_EASE = 1.3;
/** One day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** What spaced repetition remembers about one topic. */
export interface ReviewState {
  ease: number;
  intervalDays: number;
  /** Good answers in a row. */
  repetitions: number;
  attempts: number;
  avgScore: number;
}

/** A topic's state after a review, plus when it is due next. */
export interface ReviewResult extends ReviewState {
  lastScore: number;
  dueAt: Date;
}

/** The state of a topic that has never been reviewed. */
export function newTopicState(): ReviewState {
  return { ease: INITIAL_EASE, intervalDays: 0, repetitions: 0, attempts: 0, avgScore: 0 };
}

/** SM-2 quality (0-5) for a 0-10 score. Example: 7 -> 4 (rounded half up), 4 -> 2. */
export function qualityFromScore(score: number): number {
  return Math.round(Math.min(Math.max(score, 0), 10) / 2);
}

/** Updates a topic's state after one answer scored `score` (0-10) at `now`. */
export function review(state: ReviewState, score: number, now: Date): ReviewResult {
  const quality = qualityFromScore(score);
  const attempts = state.attempts + 1;
  const avgScore = (state.avgScore * state.attempts + score) / attempts;

  let repetitions: number;
  let intervalDays: number;
  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions = state.repetitions + 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 6;
    else intervalDays = Math.round(state.intervalDays * state.ease);
  }

  const miss = 5 - quality;
  const ease = Math.max(MIN_EASE, state.ease + 0.1 - miss * (0.08 + miss * 0.02));

  return {
    ease: round2(ease),
    intervalDays,
    repetitions,
    attempts,
    avgScore: round2(avgScore),
    lastScore: score,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}

/** Rounds to 2 decimals, so stored numbers stay readable (2.36, not 2.3600000000000003). */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
