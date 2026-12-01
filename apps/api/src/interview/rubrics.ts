/**
 * How Claude scores answers: one 0-10 scale shared by every round, plus what to look for in
 * each round type.
 *
 * Why written down: scores are only comparable over time (and the Progress page only means
 * something) if every interview uses the same scale. start_session returns the rubric to
 * Claude, and the mock-interview prompt tells Claude to follow it.
 *
 * Round names come from repos.yaml. A round without its own entry here (e.g. one you add
 * later) still gets the shared scale and the general checklist.
 */

/** The 0-10 scale, the same for every round. */
export const SCORE_SCALE = [
  '0-2: no answer, or mostly wrong.',
  '3-4: some right ideas or terms, but major gaps or mistakes.',
  '5-6: the core idea is right, but important details or trade-offs are missing.',
  '7-8: correct and fairly complete, explains trade-offs; only small gaps.',
  '9-10: interview-ready: precise, complete, with trade-offs, examples and edge cases.',
];

/** What a strong answer covers, per round name. */
export const ROUND_CHECKLISTS: Record<string, string[]> = {
  lld: [
    'Clear entities/classes and what each one is responsible for',
    'Sensible relationships and interfaces (composition over inheritance where it fits)',
    'The right design pattern for the problem, and why it fits',
    'SOLID principles, extensibility and testability',
  ],
  hld: [
    'Requirements and rough scale (users, requests per second, data size)',
    'Main components and how data flows between them',
    'Storage choice, and caching, sharding or replication where needed',
    'Trade-offs: consistency vs availability, latency vs cost; failure handling',
  ],
  frontend: [
    'How the browser actually behaves (rendering, network, storage, security model)',
    'Performance impact and how to measure it',
    'Security and accessibility considerations',
    'Trade-offs between the approaches, with a concrete example',
  ],
  'javascript-react': [
    'Correct language semantics (closures, this, the event loop, promises)',
    "React's rendering model and the rules of hooks",
    'A small, correct code example where it helps',
    'Common pitfalls and how to avoid them',
  ],
  backend: [
    'How Node.js works underneath (event loop, libuv, streams, worker threads)',
    'NestJS concepts used correctly (modules, providers, DI, lifecycle, guards/pipes)',
    'Error handling, performance and scaling',
    'A concrete example from a real service',
  ],
  dsa: [
    'A correct approach, explained before any code',
    'Time and space complexity',
    'Edge cases (empty input, duplicates, overflow, very large input)',
    'Why this approach beats the obvious brute force',
  ],
  ai: [
    'Precise definitions (embeddings, RAG, agents, tool use, context windows)',
    'How the pieces fit together in a real system',
    'Trade-offs: quality, latency, cost, safety',
    'A practical example or failure mode',
  ],
};

/** Used for rounds that have no checklist of their own. */
const GENERAL_CHECKLIST = [
  'Correct and precise definitions',
  'How it works underneath, not just what it is',
  'Trade-offs and when to use it',
  'A concrete example',
];

/** The full rubric for a round as Markdown, e.g. for "lld": the scale plus the LLD checklist. */
export function rubricFor(roundName: string): string {
  const checklist = ROUND_CHECKLISTS[roundName] ?? GENERAL_CHECKLIST;
  return [
    'Score each answer from 0 to 10:',
    ...SCORE_SCALE.map((line) => `- ${line}`),
    '',
    'A strong answer covers:',
    ...checklist.map((line) => `- ${line}`),
  ].join('\n');
}
