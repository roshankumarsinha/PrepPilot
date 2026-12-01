/**
 * The SQL behind the Mock Interviewer: picking topics from a round's notes, storing sessions,
 * questions and answers, spaced-repetition state, and the numbers for the Progress page.
 *
 * A TOPIC is "Section > Subsection" of a note, i.e. the first two levels of a chunk's heading
 * path, the same outline list_topics shows Claude. Example: "Design Patterns > Singleton".
 * A chunk with only one heading level has just "Section" as its topic.
 */
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, sql, type SQL } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import {
  attempts,
  interviewSessions,
  questions,
  topicStats,
  type InterviewSessionRow,
  type QuestionRow,
  type QuestionSourceSnapshot,
  type TopicStatsRow,
} from '../database/schema';
import type { RoundConfig } from '../repos-config/repos-config.schema';
import type { ReviewResult } from './spaced-repetition';

/** A topic's key in SQL: the first two heading levels, e.g. "Design Patterns > Singleton". */
const TOPIC = sql`c.heading_path[1] || coalesce(' > ' || c.heading_path[2], '')`;
/** Topics with less text than this are skipped: too little to build a question from. */
const MIN_TOPIC_CHARS = 200;

/** Where a round's questions may come from, and an optional narrower subject. */
export interface TopicFilter {
  sources: RoundConfig['sources'];
  /** Only topics whose name or file path contains this text (case-insensitive). */
  focus: string | null;
}

/** The topic next_question picked. */
export interface PickedTopic {
  repoId: number;
  repo: string;
  topic: string;
}

/** One chunk of a picked topic, with what is needed to cite and link it. */
export interface TopicChunk {
  id: number;
  contentHash: string;
  content: string;
  headingPath: string[];
  path: string;
  startLine: number;
  endLine: number;
  repoUrl: string;
  commit: string | null;
}

/** One interview in the list, with question counts and the running average score. */
export interface SessionSummaryRow extends InterviewSessionRow {
  questionCount: number;
  answered: number;
  avgScore: number | null;
}

/** One question with its answer (if any) and which of its source chunks are unchanged. */
export interface QuestionWithAttempt extends QuestionRow {
  repo: string;
  currentChunkIds: number[];
  attempt: { answer: string; score: number; feedback: string; createdAt: Date } | null;
}

/** A question with the state of its interview, for the tools that change it. */
export interface QuestionContext extends QuestionRow {
  sessionStatus: InterviewSessionRow['status'];
  answered: boolean;
}

/** A practised topic, for the Progress page. */
export interface TopicProgressRow {
  repo: string;
  topic: string;
  attempts: number;
  avgScore: number;
  lastScore: number;
  ease: number;
  intervalDays: number;
  dueAt: Date;
  lastReviewedAt: Date;
}

/**
 * The SQL for interviews (see the header).
 *
 * Note: subqueries inside Drizzle selects name columns in full (e.g. `interview_sessions.id`)
 * instead of interpolating Drizzle columns, which print as a bare "id" that Postgres would
 * match to the subquery's own table.
 */
@Injectable()
export class InterviewRepository {
  constructor(private readonly database: DatabaseService) {}

  /** Shortcut to the Drizzle client. */
  private get db() {
    return this.database.db;
  }

  /** How many topics a round can ask about (shown in the round list and by start_session). */
  async countTopics(filter: TopicFilter): Promise<number> {
    const result = await this.db.execute<{ count: number }>(sql`
      select count(*)::int as count from (${this.topicsQuery(filter)}) t`);
    return result.rows[0]?.count ?? 0;
  }

  /**
   * The next topic for an interview, skipping topics it already asked:
   *   1. topics due for review (weakest average score first)
   *   2. topics never practised (in random order, so interviews differ)
   *   3. the rest, soonest due first
   */
  async pickTopic(sessionId: number, filter: TopicFilter): Promise<PickedTopic | undefined> {
    const result = await this.db.execute<{ repo_id: number; repo: string; topic: string }>(sql`
      select t.repo_id, t.repo, t.topic
      from (${this.topicsQuery(filter)}) t
      left join topic_stats s on s.repo_id = t.repo_id and s.topic = t.topic
      where not exists (
        select 1 from questions q
        where q.session_id = ${sessionId} and q.repo_id = t.repo_id and q.topic = t.topic)
      order by
        case when s.due_at <= now() then 0 when s.id is null then 1 else 2 end,
        case when s.due_at <= now() then s.avg_score end asc nulls last,
        case when s.id is null then random() end,
        s.due_at asc
      limit 1`);
    const row = result.rows[0];
    return row ? { repoId: row.repo_id, repo: row.repo, topic: row.topic } : undefined;
  }

  /** The chunks of one topic in reading order (only from the round's sources). */
  async topicChunks(repoId: number, topic: string, filter: TopicFilter): Promise<TopicChunk[]> {
    const result = await this.db.execute<{
      id: number;
      content_hash: string;
      content: string;
      heading_path: string[];
      path: string;
      start_line: number;
      end_line: number;
      repo_url: string;
      commit: string | null;
    }>(sql`
      select c.id, c.content_hash, c.content, c.heading_path, d.path, c.start_line, c.end_line,
        r.url as repo_url, r.last_indexed_sha as commit
      from chunks c
      join documents d on d.id = c.document_id
      join repos r on r.id = d.repo_id
      where r.id = ${repoId} and ${TOPIC} = ${topic} and ${sourcesCondition(filter.sources)}
      order by d.path, c.ordinal`);
    return result.rows.map((row) => ({
      id: row.id,
      contentHash: row.content_hash,
      content: row.content,
      headingPath: row.heading_path,
      path: row.path,
      startLine: row.start_line,
      endLine: row.end_line,
      repoUrl: row.repo_url,
      commit: row.commit,
    }));
  }

  /** Stores a new interview. */
  async createSession(
    values: Pick<
      InterviewSessionRow,
      'roundType' | 'roundLabel' | 'focus' | 'source' | 'client' | 'agentSessionId'
    >,
  ): Promise<InterviewSessionRow> {
    const [row] = await this.db.insert(interviewSessions).values(values).returning();
    if (!row) throw new Error('Could not create the interview');
    return row;
  }

  /** One interview by id, or undefined. */
  async session(id: number): Promise<InterviewSessionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(interviewSessions)
      .where(eq(interviewSessions.id, id));
    return row;
  }

  /**
   * When the next interview on the same Claude connection started, or null. An interview's
   * timeline stops there, so it never shows the next interview's calls.
   */
  async nextSessionStart(agentSessionId: string, afterId: number): Promise<Date | null> {
    // Compared by id, not time: JS dates have milliseconds, Postgres microseconds.
    const [row] = await this.db
      .select({ startedAt: interviewSessions.startedAt })
      .from(interviewSessions)
      .where(
        and(
          eq(interviewSessions.agentSessionId, agentSessionId),
          gt(interviewSessions.id, afterId),
        ),
      )
      .orderBy(asc(interviewSessions.id))
      .limit(1);
    return row?.startedAt ?? null;
  }

  /** Stores a picked question; its ordinal is the next number in the interview. */
  async insertQuestion(values: {
    sessionId: number;
    repoId: number;
    topic: string;
    chunkIds: number[];
    chunkHashes: string[];
    sources: QuestionSourceSnapshot[];
  }): Promise<QuestionRow> {
    const [row] = await this.db
      .insert(questions)
      .values({
        ...values,
        ordinal: sql`(select coalesce(max(ordinal), 0) + 1 from questions where session_id = ${values.sessionId})`,
      })
      .returning();
    if (!row) throw new Error('Could not store the question');
    return row;
  }

  /** A question with its interview's status and whether it was answered, or undefined. */
  async questionContext(id: number): Promise<QuestionContext | undefined> {
    const [row] = await this.db
      .select({
        question: questions,
        sessionStatus: interviewSessions.status,
        answered: sql<boolean>`exists (select 1 from attempts a where a.question_id = questions.id)`,
      })
      .from(questions)
      .innerJoin(interviewSessions, eq(interviewSessions.id, questions.sessionId))
      .where(eq(questions.id, id));
    return row
      ? { ...row.question, sessionStatus: row.sessionStatus, answered: row.answered }
      : undefined;
  }

  /** Saves the exact wording Claude asked. */
  async setQuestionText(id: number, text: string): Promise<void> {
    await this.db.update(questions).set({ text, askedAt: new Date() }).where(eq(questions.id, id));
  }

  /** Stores the user's answer and its score. */
  async insertAttempt(values: {
    questionId: number;
    answer: string;
    score: number;
    feedback: string;
  }): Promise<void> {
    await this.db.insert(attempts).values(values);
  }

  /** The spaced-repetition state of one topic, or undefined if never practised. */
  async topicState(repoId: number, topic: string): Promise<TopicStatsRow | undefined> {
    const [row] = await this.db
      .select()
      .from(topicStats)
      .where(and(eq(topicStats.repoId, repoId), eq(topicStats.topic, topic)));
    return row;
  }

  /** Creates or replaces a topic's spaced-repetition state after a review. */
  async saveTopicState(
    repoId: number,
    topic: string,
    state: ReviewResult,
    reviewedAt: Date,
  ): Promise<void> {
    const values = {
      ease: state.ease,
      intervalDays: state.intervalDays,
      repetitions: state.repetitions,
      attempts: state.attempts,
      avgScore: state.avgScore,
      lastScore: state.lastScore,
      dueAt: state.dueAt,
      lastReviewedAt: reviewedAt,
    };
    await this.db
      .insert(topicStats)
      .values({ repoId, topic, ...values })
      .onConflictDoUpdate({ target: [topicStats.repoId, topicStats.topic], set: values });
  }

  /** Marks an interview as ended, with Claude's summary (if any). */
  async endSession(id: number, summary: string | null): Promise<void> {
    await this.db
      .update(interviewSessions)
      .set({ status: 'ended', endedAt: new Date(), summary })
      .where(eq(interviewSessions.id, id));
  }

  /** The latest interviews (one, when `id` is given), newest first, with their counts. */
  async sessionSummaries(limit: number, id?: number): Promise<SessionSummaryRow[]> {
    const rows = await this.db
      .select({
        session: interviewSessions,
        questionCount: sql<number>`(select count(*)::int from questions q where q.session_id = interview_sessions.id)`,
        answered: sql<number>`(select count(*)::int from attempts a join questions q on q.id = a.question_id where q.session_id = interview_sessions.id)`,
        avgScore: sql<
          number | null
        >`(select avg(a.score)::float from attempts a join questions q on q.id = a.question_id where q.session_id = interview_sessions.id)`,
      })
      .from(interviewSessions)
      .where(id === undefined ? undefined : eq(interviewSessions.id, id))
      .orderBy(desc(interviewSessions.startedAt), desc(interviewSessions.id))
      .limit(limit);
    return rows.map((row) => ({
      ...row.session,
      questionCount: row.questionCount,
      answered: row.answered,
      avgScore: row.avgScore,
    }));
  }

  /** Every question of an interview in order, with its answer and which sources are unchanged. */
  async sessionQuestions(sessionId: number): Promise<QuestionWithAttempt[]> {
    const rows = await this.db
      .select({
        question: questions,
        repo: sql<string>`(select r.name from repos r where r.id = questions.repo_id)`,
        currentChunkIds: sql<number[]>`array(
          select s.id from unnest(questions.chunk_ids, questions.chunk_hashes) as s(id, hash)
          join chunks c on c.id = s.id and c.content_hash = s.hash)`,
        attempt: attempts,
      })
      .from(questions)
      .leftJoin(attempts, eq(attempts.questionId, questions.id))
      .where(eq(questions.sessionId, sessionId))
      .orderBy(questions.ordinal);
    return rows.map((row) => ({
      ...row.question,
      repo: row.repo,
      currentChunkIds: row.currentChunkIds,
      attempt: row.attempt
        ? {
            answer: row.attempt.answer,
            score: row.attempt.score,
            feedback: row.attempt.feedback,
            createdAt: row.attempt.createdAt,
          }
        : null,
    }));
  }

  /** Every practised topic, weakest first. */
  async topicProgress(): Promise<TopicProgressRow[]> {
    const rows = await this.db.execute<{
      repo: string;
      topic: string;
      attempts: number;
      avg_score: number;
      last_score: number;
      ease: number;
      interval_days: number;
      due_at: Date | string;
      last_reviewed_at: Date | string;
    }>(sql`
      select r.name as repo, s.topic, s.attempts, s.avg_score, s.last_score, s.ease,
        s.interval_days, s.due_at, s.last_reviewed_at
      from topic_stats s join repos r on r.id = s.repo_id
      order by s.avg_score asc, s.due_at asc`);
    return rows.rows.map((row) => ({
      repo: row.repo,
      topic: row.topic,
      attempts: row.attempts,
      avgScore: row.avg_score,
      lastScore: row.last_score,
      ease: row.ease,
      intervalDays: row.interval_days,
      dueAt: new Date(row.due_at),
      lastReviewedAt: new Date(row.last_reviewed_at),
    }));
  }

  /** Average score and number of answers per day, oldest first, days in `timeZone`. */
  async scoreTrend(
    timeZone: string,
  ): Promise<{ day: string; avgScore: number; answers: number }[]> {
    const rows = await this.db.execute<{ day: string; avg_score: number; answers: number }>(sql`
      select to_char((created_at at time zone ${timeZone})::date, 'YYYY-MM-DD') as day,
        round(avg(score)::numeric, 2)::float as avg_score, count(*)::int as answers
      from attempts group by 1 order by 1`);
    return rows.rows.map((row) => ({
      day: row.day,
      avgScore: row.avg_score,
      answers: row.answers,
    }));
  }

  /** How many interviews and answers there are, and the overall average score. */
  async totals(): Promise<{ interviews: number; answers: number; avgScore: number | null }> {
    const rows = await this.db.execute<{
      interviews: number;
      answers: number;
      avg_score: number | null;
    }>(sql`
      select (select count(*)::int from interview_sessions) as interviews,
        count(*)::int as answers, round(avg(score)::numeric, 2)::float as avg_score
      from attempts`);
    const row = rows.rows[0];
    return {
      interviews: row?.interviews ?? 0,
      answers: row?.answers ?? 0,
      avgScore: row?.avg_score ?? null,
    };
  }

  /** Every topic a round's notes contain, with its repo (the base of countTopics and pickTopic). */
  private topicsQuery(filter: TopicFilter): SQL {
    const focus = filter.focus?.toLowerCase() ?? null;
    return sql`
      select r.id as repo_id, r.name as repo, ${TOPIC} as topic
      from chunks c
      join documents d on d.id = c.document_id
      join repos r on r.id = d.repo_id
      where ${sourcesCondition(filter.sources)}
        ${focus ? sql`and (position(${focus} in lower(${TOPIC})) > 0 or position(${focus} in lower(d.path)) > 0)` : sql``}
      group by r.id, r.name, ${TOPIC}
      having sum(length(c.content)) >= ${MIN_TOPIC_CHARS}`;
  }
}

/**
 * SQL that keeps only chunks from a round's sources. Example for
 *   [{ repo: "DSA", paths: [] }, { repo: "notes", paths: ["LLD/"] }]
 * -> (lower(r.name) = 'dsa') or (lower(r.name) = 'notes' and (starts_with(d.path, 'LLD/')))
 */
export function sourcesCondition(sources: RoundConfig['sources']): SQL {
  if (sources.length === 0) return sql`false`;
  const parts = sources.map((source) => {
    const repo = sql`lower(r.name) = ${source.repo.toLowerCase()}`;
    if (source.paths.length === 0) return sql`(${repo})`;
    const paths = sql.join(
      source.paths.map((path) => sql`starts_with(d.path, ${path})`),
      sql` or `,
    );
    return sql`(${repo} and (${paths}))`;
  });
  return sql`(${sql.join(parts, sql` or `)})`;
}
