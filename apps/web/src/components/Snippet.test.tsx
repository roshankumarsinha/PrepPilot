/** TEST: snippet highlighting and markdown clean-up. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { plainText } from '../lib/snippet-text';
import { Snippet } from './Snippet';

describe('Snippet', () => {
  it('bolds the matched words without rendering any HTML from the text', () => {
    const { container } = render(<Snippet text={'a \u0001bloom\u0002 <b>filter</b>'} />);
    expect(screen.getByText('bloom').tagName).toBe('MARK');
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toBe('a bloom <b>filter</b>');
  });
});

describe('plainText', () => {
  it('removes markdown symbols but keeps the words', () => {
    expect(
      plainText('### Key Properties\n- **No false negatives**: says _not present_, use `has()`'),
    ).toBe('Key Properties\n- No false negatives: says not present, use has()');
  });

  it('leaves snake_case words alone', () => {
    expect(plainText('call pg_try_advisory_lock now')).toBe('call pg_try_advisory_lock now');
  });
});
