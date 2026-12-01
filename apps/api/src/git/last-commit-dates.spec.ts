/** TEST: reading "when was each file last changed" from git log output. */
import { parseLastCommitDates } from './git.client';

describe('parseLastCommitDates', () => {
  it('keeps the newest date per file (git log lists newest commits first)', () => {
    const output = [
      '@@2026-11-30T10:00:00+05:30',
      '',
      'README.md',
      'Notes/Bloom Filter.md',
      '',
      '@@2026-11-01T09:00:00+05:30',
      '',
      'README.md',
      'old.md',
      '',
    ].join('\n');

    const dates = parseLastCommitDates(output);

    expect(dates.get('README.md')?.toISOString()).toBe('2026-11-30T04:30:00.000Z');
    expect(dates.get('Notes/Bloom Filter.md')?.toISOString()).toBe('2026-11-30T04:30:00.000Z');
    expect(dates.get('old.md')?.toISOString()).toBe('2026-11-01T03:30:00.000Z');
  });

  it('returns nothing for an empty log', () => {
    expect(parseLastCommitDates('').size).toBe(0);
  });
});
