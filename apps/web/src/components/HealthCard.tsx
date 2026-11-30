/**
 * The "System health" card on the home page.
 *
 * Shows one of four states:
 *   Checking...                -> request in flight
 *   All systems operational    -> API, database and Ollama are up
 *   Degraded + reason          -> e.g. "Database: Down - connect ECONNREFUSED"
 *   API Unreachable            -> pnpm dev is not running
 * The "Check again" button asks immediately instead of waiting 10 seconds.
 */
import type { DependencyHealth, HealthResponse } from '@preppilot/shared';
import { useHealth } from '../api/useHealth';
import { formatDuration } from '../lib/format';

/** Colour of a status dot: good (green), bad (red), neutral (grey, pulsing). */
type Tone = 'good' | 'bad' | 'neutral';

/** Tailwind classes for each dot colour. */
const TONE_DOT: Record<Tone, string> = {
  good: 'bg-emerald-500',
  bad: 'bg-rose-500',
  neutral: 'bg-slate-400 animate-pulse',
};

/** The "System health" card: loading, healthy, degraded or unreachable, plus "Check again". */
export function HealthCard() {
  const { data, error, isPending, isFetching, refetch } = useHealth();

  return (
    <section
      aria-labelledby="health-heading"
      className="bg-card text-card-foreground rounded-xl border p-6 shadow-sm"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="health-heading" className="text-base font-semibold">
            System health
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Live result of <code className="font-mono text-xs">GET /health</code>, refreshed every
            10 seconds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="hover:bg-muted rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {isFetching ? 'Checking…' : 'Check again'}
        </button>
      </div>

      <div className="mt-6" aria-live="polite">
        {isPending ? (
          <StatusRow label="API" tone="neutral" value="Checking…" />
        ) : error ? (
          <StatusRow label="API" tone="bad" value="Unreachable" detail={error.message} />
        ) : (
          <HealthDetails health={data} />
        )}
      </div>
    </section>
  );
}

/** The rows shown once /health has answered. */
function HealthDetails({ health }: { health: HealthResponse }) {
  return (
    <>
      <p className="mb-4 text-lg font-semibold" data-testid="overall-status">
        {health.status === 'ok' ? 'All systems operational' : 'Degraded'}
      </p>
      <dl className="divide-y">
        <StatusRow label="API" tone="good" value="Up" />
        <DependencyRow label="Database" health={health.db} />
        <DependencyRow label="Embeddings (Ollama)" health={health.ollama} />
        <StatusRow label="API uptime" value={formatDuration(health.uptimeSeconds)} />
        <StatusRow label="Checked at" value={new Date(health.timestamp).toLocaleTimeString()} />
      </dl>
    </>
  );
}

/** One dependency (Database, Ollama) as "Up - 3 ms" or "Down" with the reason. */
function DependencyRow({ label, health }: { label: string; health: DependencyHealth }) {
  const up = health.status === 'up';
  return (
    <StatusRow
      label={label}
      tone={up ? 'good' : 'bad'}
      value={up ? `Up · ${health.latencyMs} ms` : 'Down'}
      detail={health.error}
    />
  );
}

/** One row: label, value, optional dot colour and error text. */
interface StatusRowProps {
  label: string;
  value: string;
  tone?: Tone;
  detail?: string;
}

/** Renders one label/value row of the card. */
function StatusRow({ label, value, tone, detail }: StatusRowProps) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex items-center gap-2 font-medium">
        {tone && <span aria-hidden className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} />}
        {value}
      </dd>
      {detail && (
        <dd className="w-full font-mono text-xs break-words text-rose-600 dark:text-rose-400">
          {detail}
        </dd>
      )}
    </div>
  );
}
