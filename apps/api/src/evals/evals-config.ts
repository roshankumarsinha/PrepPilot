/**
 * Reads evals.yaml: the questions whose correct answer in the notes is known.
 *
 * Example case in the file:
 *   - id: bloom-false-negative
 *     question: Can a bloom filter say an item is missing when it was actually added?
 *     expect:
 *       - repo: Some-Important-Concepts
 *         path: README.md
 *         section: Key Properties
 *
 * `casesHash` fingerprints the questions and answers, so the Evals page can tell when two runs
 * asked different questions (their numbers are then not directly comparable).
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

/** One place that answers a question: a file, optionally narrowed to a section and some text. */
const TargetSchema = z.object({
  repo: z.string().min(1),
  path: z.string().min(1),
  /** A heading in the file (exact text, any level); left out = the whole file. */
  section: z.string().trim().min(1).optional(),
  /** The matching chunk must also contain this text (case-insensitive). */
  text: z.string().trim().min(1).optional(),
});

/** One question and the places that answer it. */
const CaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lowercase letters, digits and dashes'),
  question: z.string().trim().min(3),
  expect: z.array(TargetSchema).min(1),
});

/** The whole file: at least one case, with unique ids. */
const EvalsFileSchema = z
  .object({ cases: z.array(CaseSchema).min(1) })
  .superRefine(({ cases }, ctx) => {
    const seen = new Set<string>();
    cases.forEach((c, index) => {
      if (seen.has(c.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['cases', index, 'id'],
          message: `Duplicate case id "${c.id}"`,
        });
      }
      seen.add(c.id);
    });
  });

/** One expected answer location, with absent fields as null. */
export interface EvalTargetConfig {
  repo: string;
  path: string;
  section: string | null;
  text: string | null;
}

/** One question from evals.yaml. */
export interface EvalCase {
  id: string;
  question: string;
  expect: EvalTargetConfig[];
}

/** The parsed file plus its fingerprint. */
export interface EvalsConfig {
  cases: EvalCase[];
  /** sha256 of the cases (short), e.g. "3f2a9c1b0d4e". */
  casesHash: string;
}

/** Thrown when evals.yaml is missing, is not valid YAML, or does not match the schema. */
export class EvalsConfigError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'EvalsConfigError';
}

/** Parses and validates evals.yaml text. Pure, so it is easy to test. */
export function parseEvalsConfig(yamlText: string, source = 'evals.yaml'): EvalsConfig {
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (error) {
    throw new EvalsConfigError(`${source} is not valid YAML: ${(error as Error).message}`);
  }
  const result = EvalsFileSchema.safeParse(raw);
  if (!result.success) {
    throw new EvalsConfigError(`${source} is invalid:\n${z.prettifyError(result.error)}`);
  }
  const cases = result.data.cases.map((c) => ({
    id: c.id,
    question: c.question,
    expect: c.expect.map((t) => ({
      repo: t.repo,
      path: t.path,
      section: t.section ?? null,
      text: t.text ?? null,
    })),
  }));
  return { cases, casesHash: hashCases(cases) };
}

/** Reads evals.yaml from disk and parses it (see parseEvalsConfig). */
export async function loadEvalsConfig(path: string): Promise<EvalsConfig> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new EvalsConfigError(`Cannot read ${path}: ${(error as Error).message}`);
  }
  return parseEvalsConfig(text, path);
}

/** Short fingerprint of the cases: changes when any question or expected answer changes. */
function hashCases(cases: EvalCase[]): string {
  return createHash('sha256').update(JSON.stringify(cases)).digest('hex').slice(0, 12);
}
