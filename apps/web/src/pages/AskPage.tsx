/**
 * ASK: question in, answer out, citing your notes.
 *
 * With ANTHROPIC_API_KEY in .env, the in-app agent (Claude API) answers here using the same
 * four note tools Claude Code uses (search_notes, get_chunk, list_topics, get_changes_since);
 * its tool calls show up on the Activity page while it works.
 * Without a key, this page explains how to ask through Claude Code or Claude Desktop instead
 * (free with a Claude plan, through the PrepPilot MCP server).
 */
import { LoaderCircle, Sparkles } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAsk, useAskStatus } from '../api/queries';
import { MarkdownText } from '../components/MarkdownText';

/** The Ask page: the question form with a key, the MCP instructions without one. */
export function AskPage() {
  const status = useAskStatus();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Ask</h1>
        <p className="text-muted-foreground text-sm">
          Ask a question; the answer cites your notes.
        </p>
      </header>
      {status.error && <p className="text-destructive text-sm">{status.error.message}</p>}
      {!status.data && !status.error && <Skeleton className="h-32" />}
      {status.data?.available === true && <AskForm model={status.data.model} />}
      {status.data?.available === false && <UseClaudeCode reason={status.data.reason} />}
    </div>
  );
}

/** The question box and the answer, when the Claude API is configured. */
function AskForm({ model }: { model: string | null }) {
  const [question, setQuestion] = useState('');
  const ask = useAsk();
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (question.trim()) ask.mutate(question.trim());
  };

  return (
    <>
      <form onSubmit={submit} className="space-y-2">
        <textarea
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
          }}
          placeholder="e.g. What do my notes say about consistent hashing?"
          aria-label="Your question"
          rows={3}
          className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-xs">
            Answered by {model} through the Claude API.
          </p>
          <Button type="submit" disabled={ask.isPending || question.trim() === ''}>
            {ask.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
            {ask.isPending ? 'Thinking…' : 'Ask'}
          </Button>
        </div>
      </form>

      {ask.isPending && (
        <p className="text-muted-foreground text-sm">
          Looking through your notes… watch the tool calls on the{' '}
          <Link to="/activity" className="underline">
            Activity
          </Link>{' '}
          page.
        </p>
      )}
      {ask.error && (
        <p role="alert" className="text-destructive text-sm">
          {ask.error.message}
        </p>
      )}
      {ask.data && (
        <Card aria-label="Answer">
          <CardContent className="space-y-4">
            <MarkdownText text={ask.data.answer} />
            <p className="text-muted-foreground border-t pt-3 text-xs">
              {ask.data.toolCalls} tool {ask.data.toolCalls === 1 ? 'call' : 'calls'} ·{' '}
              {ask.data.usage.inputTokens.toLocaleString()} input /{' '}
              {ask.data.usage.outputTokens.toLocaleString()} output tokens · {ask.data.model}
            </p>
          </CardContent>
        </Card>
      )}
    </>
  );
}

/** Shown without an API key: how to ask through Claude Code or Claude Desktop (MCP). */
function UseClaudeCode({ reason }: { reason: string | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ask through Claude Code or Claude Desktop</CardTitle>
        <CardDescription>{reason}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1">
          <p className="font-medium">Claude Code</p>
          <p className="text-muted-foreground">
            Run <code className="bg-muted rounded px-1 font-mono text-xs">pnpm build</code>, then
            start <code className="bg-muted rounded px-1 font-mono text-xs">claude</code> in the
            PrepPilot folder and approve the &quot;preppilot&quot; MCP server from{' '}
            <code className="bg-muted rounded px-1 font-mono text-xs">.mcp.json</code>. Then ask,
            for example: &quot;What do my notes say about consistent hashing?&quot;
          </p>
        </div>
        <div className="space-y-1">
          <p className="font-medium">Claude Desktop</p>
          <p className="text-muted-foreground">
            Add PrepPilot to claude_desktop_config.json as described in the README.
          </p>
        </div>
        <p className="text-muted-foreground">
          Either way, the tool calls appear live on the{' '}
          <Link to="/activity" className="underline">
            Activity
          </Link>{' '}
          page. To answer here instead, add ANTHROPIC_API_KEY to .env and restart the API.
        </p>
      </CardContent>
    </Card>
  );
}
