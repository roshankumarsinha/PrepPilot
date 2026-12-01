/** TEST: the dates get_changes_since accepts. */
import { parseSince } from './parse-since';

/** A fixed "now", so relative dates like "7 days" always give the same answer. */
const now = new Date('2026-11-30T12:00:00Z');

describe('parseSince', () => {
  it.each([
    ['2026-11-25', '2026-11-25T00:00:00.000Z'],
    ['2026-11-25T10:00:00Z', '2026-11-25T10:00:00.000Z'],
    ['7 days', '2026-11-23T12:00:00.000Z'],
    ['7d', '2026-11-23T12:00:00.000Z'],
    ['2 weeks ago', '2026-11-16T12:00:00.000Z'],
  ])('%s -> %s', (text, iso) => {
    expect(parseSince(text, now)?.toISOString()).toBe(iso);
  });

  it.each(['yesterday', '', '2026-13-45', 'soon'])('rejects %j', (text) => {
    expect(parseSince(text, now)).toBeNull();
  });
});
