/** TEST: the mock-interview prompt and the scoring rubrics Claude is given. */
import type { RoundConfig } from '../repos-config/repos-config.schema';
import { DEFAULT_QUESTIONS, mockInterviewPrompt } from './mock-interview-prompt';
import { rubricFor } from './rubrics';

/** Two rounds, as repos.yaml would define them. */
const rounds: RoundConfig[] = [
  { name: 'lld', label: 'Low-level design', sources: [{ repo: 'Notes', paths: [] }] },
  { name: 'dsa', label: 'DSA', sources: [{ repo: 'DSA', paths: [] }] },
];

describe('mockInterviewPrompt', () => {
  it('starts the chosen round, with its focus', () => {
    const text = mockInterviewPrompt({ roundType: ' LLD ', focus: 'patterns' }, rounds);
    expect(text).toContain(
      'Run a mock Low-level design interview. Call start_session with roundType "lld" and focus "patterns".',
    );
    expect(text).toContain('- lld: Low-level design\n- dsa: DSA');
    expect(text).toContain(`After ${String(DEFAULT_QUESTIONS)} questions`);
    expect(text).toContain('Call ask_question with the exact wording');
  });

  it('asks the user to pick a round when none or an unknown one is given', () => {
    expect(mockInterviewPrompt({}, rounds)).toContain(
      'No round type was given. Ask the user which round they want',
    );
    expect(mockInterviewPrompt({ roundType: 'sql' }, rounds)).toContain(
      'There is no round called "sql". Ask the user which round they want',
    );
  });
});

describe('rubricFor', () => {
  it('uses the round checklist with the shared 0-10 scale', () => {
    const rubric = rubricFor('lld');
    expect(rubric).toContain('- 9-10: interview-ready');
    expect(rubric).toContain('The right design pattern for the problem');
  });

  it('falls back to a general checklist for rounds without one', () => {
    expect(rubricFor('my-new-round')).toContain('- How it works underneath, not just what it is');
  });
});
