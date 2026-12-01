/**
 * INTERVIEW: mock interviews run by Claude, shown live.
 *
 * Claude runs the interview in Claude Code (/mcp__preppilot__mock-interview lld); this page
 * follows along. Each step arrives over GET /events, so the question appears as Claude asks
 * it, and the score and feedback as soon as your answer is recorded.
 *
 * Layout: the list of interviews on the left; on the right the selected interview's
 * transcript (question -> your answer -> score and feedback), the notes the selected question
 * came from, and the timeline of every tool call Claude made during the interview.
 *
 * URL: /interview shows the newest interview; /interview/7 shows interview 7.
 */
import type { InterviewDetail, InterviewQuestion, InterviewSummary } from '@preppilot/shared';
import { ExternalLink, GraduationCap, Radio, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useInterview, useInterviews, useRounds } from '../api/queries';
import { MarkdownText } from '../components/MarkdownText';
import { ScoreBadge } from '../components/ScoreBadge';
import { ToolCallRow } from '../components/ToolCallRow';
import { clientName } from '../lib/clients';
import { formatRelativeTime } from '../lib/format';
import { useLiveEvents } from '../live/live-events-context';

/** The Interview page (see the header). */
export function InterviewPage() {
  const { id } = useParams();
  const interviews = useInterviews();
  const { connected } = useLiveEvents();
  const selectedId = id ? Number(id) : (interviews.data?.[0]?.id ?? null);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Interview</h1>
        <p className="text-muted-foreground text-sm">
          Mock interviews on your notes, run by Claude and shown here as they happen
          {connected ? '' : ' (live updates are off)'}.
        </p>
      </header>

      {interviews.error && <p className="text-destructive text-sm">{interviews.error.message}</p>}
      {interviews.isPending && <Skeleton className="h-40" />}
      {interviews.data?.length === 0 && <StartInterviewHelp />}

      {interviews.data && interviews.data.length > 0 && (
        <div className="grid items-start gap-6 lg:grid-cols-[17rem_1fr]">
          <InterviewList interviews={interviews.data} selectedId={selectedId} />
          {selectedId !== null && <InterviewView key={selectedId} id={selectedId} />}
        </div>
      )}
    </div>
  );
}

/** How to start an interview from Claude Code, with the rounds from repos.yaml. */
function StartInterviewHelp() {
  const rounds = useRounds();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <GraduationCap aria-hidden className="size-4" />
          Start a mock interview from Claude Code
        </CardTitle>
        <CardDescription>
          Open Claude Code in the PrepPilot folder and run the command for a round. Claude asks one
          question at a time; each question, your answer and its score show up here live.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">
          /mcp__preppilot__mock-interview lld
        </pre>
        <p className="text-muted-foreground">Rounds (from repos.yaml):</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {(rounds.data ?? []).map((round) => (
            <li key={round.name} className="flex items-baseline gap-2">
              <code className="bg-muted rounded px-1 font-mono text-xs">{round.name}</code>
              <span>{round.label}</span>
              <span className="text-muted-foreground text-xs">{round.topics} topics</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** The interviews, newest first; the selected one is highlighted. */
function InterviewList({
  interviews,
  selectedId,
}: {
  interviews: InterviewSummary[];
  selectedId: number | null;
}) {
  return (
    <nav aria-label="Interviews" className="space-y-2">
      {interviews.map((interview) => (
        <NavLink
          key={interview.id}
          to={`/interview/${String(interview.id)}`}
          className={cn(
            'block rounded-lg border p-3 text-sm transition-colors',
            interview.id === selectedId ? 'border-primary bg-muted' : 'hover:bg-muted/60',
          )}
        >
          <span className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">{interview.roundLabel}</span>
            {interview.avgScore !== null && <ScoreBadge score={interview.avgScore} />}
          </span>
          <span className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
            {interview.status === 'active' && <LiveBadge />}
            {interview.answered}/{interview.questionCount} answered ·{' '}
            {formatRelativeTime(interview.startedAt)}
          </span>
        </NavLink>
      ))}
    </nav>
  );
}

/** "Live" marker for an interview that has not ended. */
function LiveBadge() {
  return (
    <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-300">
      <Radio aria-hidden className="size-3" />
      Live
    </Badge>
  );
}

/** One interview: header, transcript, the selected question's sources and the timeline. */
function InterviewView({ id }: { id: number }) {
  const interview = useInterview(id);
  const [pickedQuestionId, setPickedQuestionId] = useState<number | null>(null);

  if (interview.error) return <p className="text-destructive text-sm">{interview.error.message}</p>;
  if (!interview.data) return <Skeleton className="h-64" />;
  const data = interview.data;
  // The question whose sources are shown: the one clicked, or else the latest.
  const selected =
    data.questions.find((q) => q.id === pickedQuestionId) ?? data.questions.at(-1) ?? null;

  return (
    <div className="min-w-0 space-y-6">
      <InterviewHeader interview={data} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
        <section aria-label="Transcript" className="space-y-3">
          {data.questions.length === 0 && (
            <p className="text-muted-foreground text-sm">Claude is picking the first question…</p>
          )}
          <ol className="space-y-3">
            {data.questions.map((question) => (
              <QuestionCard
                key={question.id}
                question={question}
                selected={question.id === selected?.id}
                onSelect={() => {
                  setPickedQuestionId(question.id);
                }}
              />
            ))}
          </ol>
        </section>
        <SourcesPanel question={selected} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agent activity</CardTitle>
          <CardDescription>Every tool call Claude made during this interview.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="divide-y" aria-label="Agent activity">
            {data.timeline.map((call) => (
              <ToolCallRow key={call.id} call={call} />
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

/** Round, status, who ran it, the average score and (when ended) Claude's summary. */
function InterviewHeader({ interview }: { interview: InterviewDetail }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {interview.roundLabel}
          {interview.focus && <Badge variant="outline">focus: {interview.focus}</Badge>}
          {interview.status === 'active' ? <LiveBadge /> : <Badge variant="outline">Ended</Badge>}
        </CardTitle>
        <CardDescription>
          {clientName(interview.client)} · started {formatRelativeTime(interview.startedAt)} ·{' '}
          {interview.answered} of {interview.questionCount} answered
          {interview.avgScore !== null && (
            <>
              {' '}
              · average <ScoreBadge score={interview.avgScore} />
            </>
          )}
        </CardDescription>
      </CardHeader>
      {interview.summary && (
        <CardContent>
          <p className="text-sm">{interview.summary}</p>
        </CardContent>
      )}
    </Card>
  );
}

/** One question: topic, wording, your answer, and Claude's score and feedback. */
function QuestionCard({
  question,
  selected,
  onSelect,
}: {
  question: InterviewQuestion;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li
      aria-label={`Question ${String(question.ordinal)}`}
      className={cn('rounded-lg border p-4', selected && 'border-primary')}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="text-muted-foreground flex w-full flex-wrap items-center gap-2 text-left text-xs"
      >
        <span className="font-semibold">Q{question.ordinal}</span>
        <span className="truncate">{question.topic}</span>
        {question.isStale && <StaleBadge />}
        <span className="ml-auto">
          {question.sources.length} {question.sources.length === 1 ? 'note' : 'notes'}
        </span>
      </button>

      <p className="mt-2 font-medium">
        {question.text ?? (
          <span className="text-muted-foreground font-normal italic">
            Claude is writing the question…
          </span>
        )}
      </p>

      {question.attempt ? (
        <div className="mt-3 space-y-3">
          <div className="bg-muted rounded-md p-3 text-sm">
            <p className="text-muted-foreground mb-1 text-xs">Your answer</p>
            <p className="whitespace-pre-line">{question.attempt.answer}</p>
          </div>
          <div className="flex items-start gap-3">
            <ScoreBadge score={question.attempt.score} />
            <div className="min-w-0 flex-1">
              <MarkdownText text={question.attempt.feedback} />
            </div>
          </div>
        </div>
      ) : (
        question.text && (
          <p className="text-muted-foreground mt-2 text-sm">Waiting for your answer…</p>
        )
      )}
    </li>
  );
}

/** Marks a question whose notes changed after it was asked. */
function StaleBadge() {
  return (
    <Badge
      variant="outline"
      className="gap-1 text-amber-700 dark:text-amber-300"
      title="The notes this question came from changed after it was asked"
    >
      <TriangleAlert aria-hidden className="size-3" />
      Out of date
    </Badge>
  );
}

/** The notes a question was built from, with links to the exact lines on GitHub. */
function SourcesPanel({ question }: { question: InterviewQuestion | null }) {
  return (
    <Card aria-label="Sources">
      <CardHeader>
        <CardTitle className="text-base">Sources</CardTitle>
        <CardDescription>
          {question
            ? `The notes question ${String(question.ordinal)} came from.`
            : 'The notes each question comes from appear here.'}
        </CardDescription>
      </CardHeader>
      {question && (
        <CardContent>
          <ul className="space-y-3 text-sm">
            {question.sources.map((source) => (
              <li key={source.chunkId} className="space-y-1">
                <p className="font-medium">{source.headingPath.join(' › ')}</p>
                <p className="text-muted-foreground text-xs">
                  {source.repo}/{source.path} · lines {source.lines.start}-{source.lines.end}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  {source.url && (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    >
                      Open on GitHub
                      <ExternalLink aria-hidden className="size-3" />
                    </a>
                  )}
                  {!source.stillCurrent && (
                    <span className="text-amber-700 dark:text-amber-300">changed since</span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
