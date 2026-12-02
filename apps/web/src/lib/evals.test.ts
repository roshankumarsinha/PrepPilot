/** TEST: the Evals page helpers: best mode, the one-sentence result, rank colours, chart data. */
import type { EvalModeScore, EvalRunSummary } from '@preppilot/shared';
import { describe, expect, it } from 'vitest';
import { evalRun, olderEvalRun } from '../test/fixtures';
import { bestMode, formatPercent, headline, questionsChanged, rankTone, trendData } from './evals';

/** A score with only what these tests care about. */
const score = (mode: EvalModeScore['mode'], hitAt5: number, mrr: number): EvalModeScore => ({
  mode,
  hitAt5,
  mrr,
  hits: 0,
  cases: 10,
});

describe('evals helpers', () => {
  it('formats a ratio as a percentage with one decimal', () => {
    expect(formatPercent(0.9688)).toBe('96.9%');
    expect(formatPercent(1)).toBe('100.0%');
  });

  it('picks the best mode by hit@5, then by MRR on a tie', () => {
    expect(bestMode([score('vector', 0.9, 0.7), score('hybrid', 0.95, 0.6)])?.mode).toBe('hybrid');
    expect(bestMode([score('keyword', 0.9, 0.5), score('vector', 0.9, 0.7)])?.mode).toBe('vector');
    expect(bestMode([])).toBeNull();
  });

  it('states the best mode and its lead over the others', () => {
    expect(
      headline([
        score('hybrid', 0.9688, 0.78),
        score('vector', 0.9063, 0.71),
        score('keyword', 0.8125, 0.74),
      ]),
    ).toBe(
      'Hybrid search finds the right note in the top 5 for 96.9% of questions: +6.3 points over vector-only, +15.6 points over keyword-only.',
    );
    expect(headline([score('keyword', 0.5, 0.4)])).toBe(
      'Keyword-only search finds the right note in the top 5 for 50.0% of questions.',
    );
    expect(headline([])).toBeNull();
  });

  it('colours ranks: top 5, 6 to 10, not found', () => {
    expect(rankTone(1)).toBe('hit');
    expect(rankTone(5)).toBe('hit');
    expect(rankTone(6)).toBe('low');
    expect(rankTone(null)).toBe('miss');
  });

  it('turns finished runs into chart points, oldest first, in percent', () => {
    const failed: EvalRunSummary = { ...evalRun, id: 3, status: 'failed', scores: [] };
    expect(trendData([failed, evalRun, olderEvalRun])).toEqual([
      { run: '#1', startedAt: olderEvalRun.startedAt, hybrid: 50, vector: 50, keyword: 0 },
      { run: '#2', startedAt: evalRun.startedAt, hybrid: 100, vector: 50, keyword: 50 },
    ]);
  });

  it('notices when a run asked different questions from the run before it', () => {
    const runs = [evalRun, olderEvalRun, { ...olderEvalRun, id: 0 }];
    expect(questionsChanged(runs, 0)).toBe(true);
    expect(questionsChanged(runs, 1)).toBe(false);
    expect(questionsChanged(runs, 2)).toBe(false); // the oldest run has nothing to compare with
  });
});
