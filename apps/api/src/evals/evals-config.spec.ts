/**
 * TEST: checks evals.yaml validation (defaults, duplicate ids, bad YAML), that the fingerprint
 * changes with the questions, and that the real evals.yaml in the repo is valid.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findProjectRoot } from '../common/project-root';
import { EvalsConfigError, parseEvalsConfig } from './evals-config';

/** A valid file with one case that uses every field. */
const VALID = `cases:
  - id: bloom
    question: Can a bloom filter say an item is missing when it was added?
    expect:
      - repo: Some-Important-Concepts
        path: README.md
        section: Key Properties
        text: false negatives
      - repo: DSA
        path: notes.md
`;

describe('parseEvalsConfig', () => {
  it('reads cases and fills absent section and text with null', () => {
    const { cases } = parseEvalsConfig(VALID);
    expect(cases).toEqual([
      {
        id: 'bloom',
        question: 'Can a bloom filter say an item is missing when it was added?',
        expect: [
          {
            repo: 'Some-Important-Concepts',
            path: 'README.md',
            section: 'Key Properties',
            text: 'false negatives',
          },
          { repo: 'DSA', path: 'notes.md', section: null, text: null },
        ],
      },
    ]);
  });

  it('gives the same fingerprint for the same cases and a new one when a question changes', () => {
    const { casesHash } = parseEvalsConfig(VALID);
    expect(casesHash).toMatch(/^[0-9a-f]{12}$/);
    expect(parseEvalsConfig(VALID).casesHash).toBe(casesHash);
    expect(parseEvalsConfig(VALID.replace('was added', 'was inserted')).casesHash).not.toBe(
      casesHash,
    );
  });

  it('rejects duplicate case ids', () => {
    const twice = VALID + VALID.replace('cases:\n', '');
    expect(() => parseEvalsConfig(twice)).toThrow('Duplicate case id "bloom"');
  });

  it('rejects a case without an expected answer, and unsafe ids', () => {
    expect(() =>
      parseEvalsConfig('cases:\n  - id: a\n    question: What is X?\n    expect: []\n'),
    ).toThrow(EvalsConfigError);
    expect(() => parseEvalsConfig(VALID.replace('id: bloom', 'id: Bloom Filter'))).toThrow(
      'use lowercase letters, digits and dashes',
    );
  });

  it('rejects text that is not YAML, naming the file', () => {
    expect(() => parseEvalsConfig('cases: [', 'my-evals.yaml')).toThrow(
      /my-evals\.yaml is not valid YAML/,
    );
  });

  it('accepts the real evals.yaml, with about 30 questions and unique ids', () => {
    const text = readFileSync(join(findProjectRoot(), 'evals.yaml'), 'utf8');
    const { cases } = parseEvalsConfig(text);
    expect(cases.length).toBeGreaterThanOrEqual(30);
    // Every repo in repos.yaml has at least one question.
    const repos = new Set(cases.flatMap((c) => c.expect.map((t) => t.repo)));
    expect([...repos].sort()).toEqual([
      'AI-Notes',
      'DSA',
      'Javascript',
      'NestJS',
      'NodeJs',
      'Some-Important-Concepts',
      'namaste-frontend-system-design',
      'namaste-react',
    ]);
  });
});
