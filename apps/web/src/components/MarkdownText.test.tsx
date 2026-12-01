/** TEST: the small markdown renderer used for answers (links, lists, bold, no HTML). */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownText } from './MarkdownText';

describe('MarkdownText', () => {
  it('renders links, bold, code, headings and lists', () => {
    render(
      <MarkdownText
        text={
          '## Summary\n\nUse **ring** hashing, see [notes](https://github.com/x) and `hash()`.\n\n1. first\n2. second'
        }
      />,
    );

    expect(screen.getByText('Summary').tagName).toBe('P');
    expect(screen.getByText('ring').tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'notes' })).toHaveAttribute(
      'href',
      'https://github.com/x',
    );
    expect(screen.getByText('hash()').tagName).toBe('CODE');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'first',
      'second',
    ]);
  });

  it('never renders HTML or unsafe links from the text', () => {
    const { container } = render(
      <MarkdownText text={'<img src=x onerror=alert(1)> [click](javascript:alert(1))'} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
