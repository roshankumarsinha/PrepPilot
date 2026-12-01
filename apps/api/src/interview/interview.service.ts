/**
 * The Mock Interviewer: what happens at each step of an interview, used by both the MCP tools
 * (Claude runs the interview) and the REST API (the web app shows it).
 *
 * One interview, step by step:
 *   start(lld)            -> a session; Claude gets the rubric
 *   nextQuestion(7)       -> picks a topic (due and weak first) and returns its notes
 *   askQuestion(31, "…")  -> saves the exact wording; the web app shows it at once
 *   recordAnswer(31, …)   -> saves answer, score and feedback; updates spaced repetition
 *   end(7)                -> closes the interview and sums it up
 * Every step announces `interview.updated`, so an open Interview page updates live.
 */
import { Inject, Injectable } from '@nestjs/common';
import type {
  AgentEvent,
  InterviewDetail,
  InterviewQuestion,
  InterviewSummary,
  ProgressResponse,
  Round,
} from '@preppilot/shared';
import type { CallContext } from '../agent-tools/agent-tool';
import { AgentEventsRepository } from '../agent-tools/agent-events.repository';
import { ToolInputError } from '../agent-tools/note-tools';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { InterviewSessionRow, QuestionSourceSnapshot } from '../database/schema';
import { EventPublisher } from '../events/event-publisher';
import { loadRoundsConfig } from '../repos-config/repos-config.loader';
import type { RoundConfig } from '../repos-config/repos-config.schema';
import { githubLineUrl } from '../search/github-link';
import {
  InterviewRepository,
  type QuestionContext,
  type QuestionWithAttempt,
  type SessionSummaryRow,
  type TopicChunk,
} from './interview.repository';
import { rubricFor } from './rubrics';
import { newTopicState, review, type ReviewResult } from './spaced-repetition';

/** Most source chunks returned for one question. */
const MAX_SOURCE_CHUNKS = 4;
/** Most characters of notes returned for one question, so the tool result stays short. */
const MAX_SOURCE_CHARS = 6000;
/** Tool calls up to this long after an interview ended still belong to it (e.g. end_session itself). */
const TIMELINE_GRACE_MS = 10_000;

/** A wrong interview id, question id or round name; shown to Claude, and a 404 over REST. */
export class InterviewNotFoundError extends ToolInputError {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'InterviewNotFoundError';
}

/** A step that does not fit the interview's state (e.g. answering twice); shown to Claude as-is. */
export class InterviewStateError extends ToolInputError {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'InterviewStateError';
}

/** What start() returns: the new interview, its round and the rubric to score with. */
export interface StartedInterview {
  session: InterviewSessionRow;
  round: RoundConfig;
  topics: number;
  rubric: string;
}

/** What nextQuestion() returns: the picked topic and the notes to build the question from. */
export interface NextQuestion {
  questionId: number;
  ordinal: number;
  repo: string;
  topic: string;
  chunks: (TopicChunk & { url: string | null })[];
  /** How the user did on this topic before; null if it is new. */
  previous: { avgScore: number; attempts: number; dueAt: Date } | null;
}

/** What recordAnswer() returns: the saved score and the topic's next review. */
export interface RecordedAnswer {
  ordinal: number;
  topic: string;
  score: number;
  review: ReviewResult;
}

/** What end() returns: the interview with all its questions. */
export type EndedInterview = InterviewDetail;

/** The interview steps and the read-only views of them (see the header). */
@Injectable()
export class InterviewService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly interviews: InterviewRepository,
    private readonly agentEvents: AgentEventsRepository,
    private readonly events: EventPublisher,
  ) {}

  /** The rounds in repos.yaml (read fresh each time, so edits apply without a restart). */
  async rounds(): Promise<RoundConfig[]> {
    return loadRoundsConfig(this.env.REPOS_CONFIG);
  }

  /** Every round with how many topics it can ask about (GET /interviews/rounds). */
  async listRounds(): Promise<Round[]> {
    const rounds = await this.rounds();
    return Promise.all(
      rounds.map(async (round) => ({
        name: round.name,
        label: round.label,
        sources: round.sources,
        topics: await this.interviews.countTopics({ sources: round.sources, focus: null }),
      })),
    );
  }

  /** Starts an interview for `roundType`, optionally narrowed to `focus`. */
  async start(
    context: CallContext,
    input: { roundType: string; focus?: string | null },
  ): Promise<StartedInterview> {
    const round = await this.findRound(input.roundType);
    const focus = blankToNull(input.focus);
    const topics = await this.interviews.countTopics({ sources: round.sources, focus });
    if (topics === 0) {
      throw new InterviewStateError(
        focus
          ? `No notes in the ${round.label} round match "${focus}". Try another focus or none.`
          : `The ${round.label} round has no indexed notes yet. Run a sync, or check its sources in repos.yaml.`,
      );
    }
    const session = await this.interviews.createSession({
      roundType: round.name,
      roundLabel: round.label,
      focus,
      source: context.source,
      client: context.client,
      agentSessionId: context.sessionId,
    });
    await this.announce(session.id, 'started');
    return { session, round, topics, rubric: rubricFor(round.name) };
  }

  /** Picks the next topic and stores it as a new question; null when every topic was asked. */
  async nextQuestion(interviewId: number): Promise<NextQuestion | null> {
    const session = await this.activeSession(interviewId);
    const round = await this.findRound(session.roundType);
    const filter = { sources: round.sources, focus: session.focus };

    const picked = await this.interviews.pickTopic(session.id, filter);
    if (!picked) return null;
    const chunks = selectSourceChunks(
      await this.interviews.topicChunks(picked.repoId, picked.topic, filter),
    ).map((chunk) => ({ ...chunk, url: chunkUrl(chunk) }));

    const question = await this.interviews.insertQuestion({
      sessionId: session.id,
      repoId: picked.repoId,
      topic: picked.topic,
      chunkIds: chunks.map((c) => c.id),
      chunkHashes: chunks.map((c) => c.contentHash),
      sources: chunks.map((c): QuestionSourceSnapshot => ({
        chunkId: c.id,
        headingPath: c.headingPath,
        repo: picked.repo,
        path: c.path,
        startLine: c.startLine,
        endLine: c.endLine,
        url: c.url,
      })),
    });
    const state = await this.interviews.topicState(picked.repoId, picked.topic);
    await this.announce(session.id, 'question');
    return {
      questionId: question.id,
      ordinal: question.ordinal,
      repo: picked.repo,
      topic: picked.topic,
      chunks,
      previous: state
        ? { avgScore: state.avgScore, attempts: state.attempts, dueAt: state.dueAt }
        : null,
    };
  }

  /** Saves the exact wording of a question, before the user answers it. */
  async askQuestion(questionId: number, text: string): Promise<{ ordinal: number }> {
    const question = await this.openQuestion(questionId);
    await this.interviews.setQuestionText(question.id, text.trim());
    await this.announce(question.sessionId, 'asked');
    return { ordinal: question.ordinal };
  }

  /** Saves the user's answer with its score and feedback, and updates the topic's next review. */
  async recordAnswer(
    questionId: number,
    input: { answer: string; score: number; feedback: string },
  ): Promise<RecordedAnswer> {
    const question = await this.openQuestion(questionId);
    if (question.text === null) {
      throw new InterviewStateError(
        `Question ${String(questionId)} has no wording yet. Call ask_question with the exact question first.`,
      );
    }
    await this.interviews.insertAttempt({ questionId, ...input });

    const now = new Date();
    const stored = await this.interviews.topicState(question.repoId, question.topic);
    const result = review(stored ?? newTopicState(), input.score, now);
    await this.interviews.saveTopicState(question.repoId, question.topic, result, now);
    await this.announce(question.sessionId, 'answered');
    return { ordinal: question.ordinal, topic: question.topic, score: input.score, review: result };
  }

  /** Ends an interview (calling it again is harmless) and returns the whole interview. */
  async end(interviewId: number, summary?: string | null): Promise<EndedInterview> {
    const session = await this.findSession(interviewId);
    if (session.status === 'active') {
      await this.interviews.endSession(session.id, blankToNull(summary));
      await this.announce(session.id, 'ended');
    }
    return this.detail(session.id);
  }

  /** The latest interviews, newest first (GET /interviews). */
  async list(limit: number): Promise<InterviewSummary[]> {
    const rows = await this.interviews.sessionSummaries(limit);
    return rows.map(toSummary);
  }

  /** One whole interview: transcript, sources and tool calls (GET /interviews/:id). */
  async detail(interviewId: number): Promise<InterviewDetail> {
    const [row] = await this.interviews.sessionSummaries(1, interviewId);
    if (!row) throw new InterviewNotFoundError(`There is no interview ${String(interviewId)}`);
    const [questionRows, timeline] = await Promise.all([
      this.interviews.sessionQuestions(row.id),
      this.timeline(row),
    ]);
    return {
      ...toSummary(row),
      summary: row.summary,
      questions: questionRows.map(toQuestion),
      timeline,
    };
  }

  /**
   * The tool calls of an interview: calls on its Claude connection from its start until shortly
   * after it ended (so end_session itself is included), but never past the start of the next
   * interview on that connection.
   */
  private async timeline(session: InterviewSessionRow): Promise<AgentEvent[]> {
    const nextStart = await this.interviews.nextSessionStart(session.agentSessionId, session.id);
    const afterEnd = session.endedAt
      ? new Date(session.endedAt.getTime() + TIMELINE_GRACE_MS)
      : null;
    const candidates = [afterEnd, nextStart].filter((d): d is Date => d !== null);
    const until = candidates.length
      ? new Date(Math.min(...candidates.map((d) => d.getTime())))
      : null;
    return this.agentEvents.forSession(session.agentSessionId, session.startedAt, until);
  }

  /** Spaced-repetition state, heatmap and score trend (GET /progress). */
  async progress(): Promise<ProgressResponse> {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const [topics, trend, totals] = await Promise.all([
      this.interviews.topicProgress(),
      this.interviews.scoreTrend(timeZone),
      this.interviews.totals(),
    ]);
    const now = Date.now();
    return {
      totals: {
        ...totals,
        topicsPracticed: topics.length,
        dueNow: topics.filter((t) => t.dueAt.getTime() <= now).length,
      },
      topics: topics.map((t) => ({
        repo: t.repo,
        topic: t.topic,
        section: sectionOf(t.topic),
        attempts: t.attempts,
        avgScore: t.avgScore,
        lastScore: t.lastScore,
        ease: t.ease,
        intervalDays: t.intervalDays,
        dueAt: t.dueAt.toISOString(),
        lastReviewedAt: t.lastReviewedAt.toISOString(),
      })),
      heatmap: heatmapOf(topics),
      trend,
    };
  }

  /** The round called `name` (case-insensitive), or an error listing the rounds there are. */
  private async findRound(name: string): Promise<RoundConfig> {
    const rounds = await this.rounds();
    const round = rounds.find((r) => r.name === name.trim().toLowerCase());
    if (!round) {
      const names = rounds.map((r) => `${r.name} (${r.label})`).join(', ');
      throw new InterviewNotFoundError(
        `There is no round called "${name}". Rounds: ${names || 'none; add a rounds: section to repos.yaml'}.`,
      );
    }
    return round;
  }

  /** An interview by id, or an InterviewNotFoundError. */
  private async findSession(id: number): Promise<InterviewSessionRow> {
    const session = await this.interviews.session(id);
    if (!session) throw new InterviewNotFoundError(`There is no interview ${String(id)}`);
    return session;
  }

  /** An interview that is still running (ended ones cannot get new questions). */
  private async activeSession(id: number): Promise<InterviewSessionRow> {
    const session = await this.findSession(id);
    if (session.status === 'ended') {
      throw new InterviewStateError(
        `Interview ${String(id)} has ended. Start a new one with start_session.`,
      );
    }
    return session;
  }

  /** A question of a running interview that has not been answered yet. */
  private async openQuestion(id: number): Promise<QuestionContext> {
    const question = await this.interviews.questionContext(id);
    if (!question) throw new InterviewNotFoundError(`There is no question ${String(id)}`);
    if (question.sessionStatus === 'ended') {
      throw new InterviewStateError(`The interview of question ${String(id)} has ended.`);
    }
    if (question.answered) {
      throw new InterviewStateError(
        `Question ${String(id)} is already answered. Call next_question for a new one.`,
      );
    }
    return question;
  }

  /** Tells the web app that an interview changed. */
  private async announce(
    interviewId: number,
    change: 'started' | 'question' | 'asked' | 'answered' | 'ended',
  ): Promise<void> {
    await this.events.publish({ type: 'interview.updated', interviewId, change });
  }
}

/**
 * The chunks a question is built from: the topic's first chunks in reading order, at most
 * MAX_SOURCE_CHUNKS and MAX_SOURCE_CHARS (but always at least one).
 */
export function selectSourceChunks(chunks: TopicChunk[]): TopicChunk[] {
  const selected: TopicChunk[] = [];
  let chars = 0;
  for (const chunk of chunks) {
    if (selected.length >= MAX_SOURCE_CHUNKS) break;
    if (selected.length > 0 && chars + chunk.content.length > MAX_SOURCE_CHARS) break;
    selected.push(chunk);
    chars += chunk.content.length;
  }
  return selected;
}

/** Trimmed text, or null for missing or blank text (e.g. focus "  " means no focus). */
function blankToNull(text: string | null | undefined): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** "Design Patterns > Singleton" -> "Design Patterns". */
export function sectionOf(topic: string): string {
  return topic.split(' > ')[0] ?? topic;
}

/** A GitHub link to a chunk's lines, pinned to the indexed commit (null if unknown). */
function chunkUrl(chunk: TopicChunk): string | null {
  if (!chunk.commit) return null;
  return githubLineUrl({
    repoUrl: chunk.repoUrl,
    commit: chunk.commit,
    path: chunk.path,
    startLine: chunk.startLine,
    endLine: chunk.endLine,
  });
}

/** Average score per repo and section, weighted by how many answers each topic has. */
function heatmapOf(
  topics: { repo: string; topic: string; attempts: number; avgScore: number }[],
): ProgressResponse['heatmap'] {
  const cells = new Map<
    string,
    { repo: string; section: string; total: number; attempts: number; topics: number }
  >();
  for (const t of topics) {
    const section = sectionOf(t.topic);
    const key = `${t.repo}\u0000${section}`;
    const cell = cells.get(key) ?? { repo: t.repo, section, total: 0, attempts: 0, topics: 0 };
    cell.total += t.avgScore * t.attempts;
    cell.attempts += t.attempts;
    cell.topics += 1;
    cells.set(key, cell);
  }
  return [...cells.values()]
    .map((c) => ({
      repo: c.repo,
      section: c.section,
      avgScore: Math.round((c.total / Math.max(c.attempts, 1)) * 100) / 100,
      attempts: c.attempts,
      topics: c.topics,
    }))
    .sort((a, b) => a.repo.localeCompare(b.repo) || a.section.localeCompare(b.section));
}

/** A database row in the shape GET /interviews returns. */
function toSummary(row: SessionSummaryRow): InterviewSummary {
  return {
    id: row.id,
    roundType: row.roundType,
    roundLabel: row.roundLabel,
    focus: row.focus,
    status: row.status,
    client: row.client,
    source: row.source,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    questionCount: row.questionCount,
    answered: row.answered,
    avgScore: row.avgScore === null ? null : Math.round(row.avgScore * 100) / 100,
  };
}

/** A question row in the shape the Interview page shows. */
function toQuestion(row: QuestionWithAttempt): InterviewQuestion {
  const current = new Set(row.currentChunkIds);
  return {
    id: row.id,
    ordinal: row.ordinal,
    repo: row.repo,
    topic: row.topic,
    text: row.text,
    isStale: row.isStale,
    askedAt: row.askedAt?.toISOString() ?? null,
    sources: row.sources.map((s) => ({
      chunkId: s.chunkId,
      headingPath: s.headingPath,
      repo: s.repo,
      path: s.path,
      lines: { start: s.startLine, end: s.endLine },
      url: s.url,
      stillCurrent: current.has(s.chunkId),
    })),
    attempt: row.attempt
      ? {
          answer: row.attempt.answer,
          score: row.attempt.score,
          feedback: row.attempt.feedback,
          createdAt: row.attempt.createdAt.toISOString(),
        }
      : null,
  };
}
