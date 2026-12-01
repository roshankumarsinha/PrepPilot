/**
 * The five tools Claude uses to run a mock interview, built on InterviewService:
 *
 *   start_session   start an interview for a round (e.g. "lld"); returns the scoring rubric
 *   next_question   pick the next topic (weak and due first) and get the notes behind it
 *   ask_question    save the exact wording before asking the user (shown live in the web app)
 *   record_answer   save the user's answer, its 0-10 score and feedback
 *   end_session     close the interview and get the summary
 *
 * Unlike the note tools, these store data (questions, answers, scores), so they are marked as
 * writing tools. They never delete anything. Each result ends with what Claude should do next,
 * so the interview keeps its shape even without the mock-interview prompt.
 */
import { Injectable } from '@nestjs/common';
import { ScoreSchema } from '@preppilot/shared';
import { z } from 'zod';
import type { AgentTool } from '../agent-tools/agent-tool';
import { InterviewService } from './interview.service';

/** Arguments of start_session. Example: { roundType: "lld", focus: "design patterns" }. */
const StartInput = z.object({
  roundType: z.string().min(1).max(50).describe('The round name, e.g. "lld", "hld", "dsa"'),
  focus: z
    .string()
    .max(100)
    .optional()
    .describe('Optional narrower subject; only topics whose name or file contains it'),
});
/** Arguments of next_question and end_session's id. Example: { interviewId: 7 }. */
const InterviewIdInput = z.object({
  interviewId: z.number().int().positive().describe('The id returned by start_session'),
});
/** Arguments of ask_question. Example: { questionId: 31, question: "How would you…?" }. */
const AskInput = z.object({
  questionId: z.number().int().positive().describe('The id returned by next_question'),
  question: z.string().trim().min(1).max(2000).describe('The exact question you will ask'),
});
/** Arguments of record_answer. Example: { questionId: 31, answer: "…", score: 7, feedback: "…" }. */
const AnswerInput = z.object({
  questionId: z.number().int().positive().describe('The id returned by next_question'),
  answer: z.string().trim().min(1).max(20000).describe("The user's answer, word for word"),
  score: ScoreSchema.describe('0-10, using the rubric from start_session'),
  feedback: z
    .string()
    .trim()
    .min(1)
    .max(10000)
    .describe('Markdown: what was good, what was missing, key points with GitHub links'),
});
/** Arguments of end_session. Example: { interviewId: 7, summary: "Strong on patterns…" }. */
const EndInput = InterviewIdInput.extend({
  summary: z
    .string()
    .max(2000)
    .optional()
    .describe('2-3 sentences on how the user did, for the web app'),
});

/** Builds the five interview tools on top of InterviewService. */
@Injectable()
export class InterviewTools {
  constructor(private readonly interviews: InterviewService) {}

  /** All five tools, in the order an interview uses them. */
  all(): AgentTool[] {
    return [
      this.startSession(),
      this.nextQuestion(),
      this.askQuestion(),
      this.recordAnswer(),
      this.endSession(),
    ] as AgentTool[];
  }

  /** start_session: creates the interview and returns the rubric. */
  private startSession(): AgentTool<typeof StartInput> {
    return {
      name: 'start_session',
      title: 'Start a mock interview',
      description:
        "Start a mock interview on the user's own notes. roundType is a round from repos.yaml (e.g. lld, hld, " +
        'frontend, javascript-react, backend, dsa, ai); an unknown name returns the list. Returns the interview ' +
        'id and the 0-10 scoring rubric to use for every answer. Then call next_question.',
      inputSchema: StartInput,
      writes: true,
      run: async (input, context) => {
        const { session, round, topics, rubric } = await this.interviews.start(context, input);
        const focus = session.focus ? ` (focus: ${session.focus})` : '';
        return {
          text:
            `Interview ${String(session.id)} started: ${round.label}${focus}. ${plural(topics, 'topic')} available.\n\n` +
            `${rubric}\n\nNext: call next_question with interviewId ${String(session.id)}.`,
          summary: `Interview ${String(session.id)} · ${round.label}${focus} · ${plural(topics, 'topic')}`,
        };
      },
    };
  }

  /** next_question: picks a topic and returns its notes, for Claude to write a question from. */
  private nextQuestion(): AgentTool<typeof InterviewIdInput> {
    return {
      name: 'next_question',
      title: 'Next interview question',
      description:
        'Pick the next topic of an interview (topics due for review and weak topics first, never one already ' +
        'asked in this interview) and return the notes it comes from, with GitHub links. Write ONE question ' +
        'those notes can answer, then call ask_question with the returned questionId.',
      inputSchema: InterviewIdInput,
      writes: true,
      run: async ({ interviewId }) => {
        const next = await this.interviews.nextQuestion(interviewId);
        if (!next) {
          return {
            text: 'Every topic in this round has been asked in this interview. Call end_session.',
            summary: 'no topics left',
          };
        }
        const before = next.previous
          ? `Practised before: average ${String(next.previous.avgScore)}/10 over ${plural(next.previous.attempts, 'answer')}.`
          : 'A new topic for the user.';
        const notes = next.chunks
          .map(
            (c) =>
              `### ${c.headingPath.join(' > ')} (chunk ${String(c.id)})\nSource: ${c.url ?? `${next.repo}/${c.path}`}\n\n${c.content}`,
          )
          .join('\n\n');
        return {
          text:
            `Question ${String(next.ordinal)} (questionId ${String(next.questionId)}) · topic: ${next.topic} (${next.repo})\n` +
            `${before}\n\nNotes to build the question from (do not show them to the user):\n\n${notes}\n\n` +
            `Next: write one question these notes answer, call ask_question with questionId ${String(next.questionId)} ` +
            'and the exact wording, then ask the user and wait for their answer.',
          summary: `Q${String(next.ordinal)}: ${next.topic} (${String(next.chunks.length)} notes)`,
        };
      },
    };
  }

  /** ask_question: stores the wording so the web app shows the question before it is answered. */
  private askQuestion(): AgentTool<typeof AskInput> {
    return {
      name: 'ask_question',
      title: 'Save the question',
      description:
        'Save the exact wording of a question before you ask it, so it appears live in the PrepPilot web app. ' +
        'Then ask the user that question and wait for their answer.',
      inputSchema: AskInput,
      writes: true,
      run: async ({ questionId, question }) => {
        const { ordinal } = await this.interviews.askQuestion(questionId, question);
        return {
          text: `Question ${String(ordinal)} saved. Now ask the user exactly this question and wait for their answer.`,
          summary: `Q${String(ordinal)} asked: "${truncate(question, 80)}"`,
        };
      },
    };
  }

  /** record_answer: stores answer, score and feedback; updates spaced repetition. */
  private recordAnswer(): AgentTool<typeof AnswerInput> {
    return {
      name: 'record_answer',
      title: 'Record the answer',
      description:
        "Save the user's answer to a question, your 0-10 score (use the rubric from start_session) and your " +
        'feedback in Markdown with the key points and GitHub links from the notes. Call it once per question, ' +
        'only after the user has answered. Updates when the topic comes back for review.',
      inputSchema: AnswerInput,
      writes: true,
      run: async ({ questionId, ...answer }) => {
        const saved = await this.interviews.recordAnswer(questionId, answer);
        const due = saved.review.dueAt.toISOString().slice(0, 10);
        const days = saved.review.intervalDays;
        return {
          text:
            `Saved: question ${String(saved.ordinal)} scored ${String(saved.score)}/10. Topic "${saved.topic}" ` +
            `comes back for review in ${plural(days, 'day')} (${due}).\n` +
            'Show the user the score and your feedback, then call next_question (or end_session when the round is done).',
          summary: `Q${String(saved.ordinal)}: ${String(saved.score)}/10 · next review in ${plural(days, 'day')}`,
        };
      },
    };
  }

  /** end_session: closes the interview and returns its scores and the topics to review. */
  private endSession(): AgentTool<typeof EndInput> {
    return {
      name: 'end_session',
      title: 'End the interview',
      description:
        'End a mock interview and get its result: each question with its score, the average, and the topics ' +
        'to review. Pass a 2-3 sentence summary of how the user did; it is shown in the web app.',
      inputSchema: EndInput,
      writes: true,
      run: async ({ interviewId, summary }) => {
        const result = await this.interviews.end(interviewId, summary);
        const answered = result.questions.filter((q) => q.attempt);
        const lines = result.questions.map(
          (q) =>
            `- Q${String(q.ordinal)} ${q.topic}: ${q.attempt ? `${String(q.attempt.score)}/10` : 'not answered'}`,
        );
        const weak = answered.filter((q) => (q.attempt?.score ?? 0) <= 5).map((q) => q.topic);
        const average =
          result.avgScore === null ? 'no answers' : `average ${String(result.avgScore)}/10`;
        return {
          text:
            `Interview ${String(result.id)} ended: ${plural(result.questions.length, 'question')}, ` +
            `${String(answered.length)} answered, ${average}.\n\nScores:\n${lines.join('\n') || '- none'}\n\n` +
            (weak.length
              ? `Review soon (scored 5 or less): ${weak.join('; ')}.\n`
              : 'No weak topics in this interview.\n') +
            'Show this result to the user.',
          summary: `Ended · ${String(answered.length)} answered · ${average}`,
        };
      },
    };
  }
}

/** "1 day", "6 days". */
function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? '' : 's'}`;
}

/** Shortens text to `max` characters with an ellipsis, for one-line summaries. */
function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}
