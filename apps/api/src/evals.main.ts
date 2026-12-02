/**
 * ENTRY POINT 5: the `pnpm evals` command line tool.
 *
 * Asks every question in evals.yaml with each search mode and prints hit@5 and MRR@10 per
 * mode. It uses the same EvalsService as the web app's Run evals button, so the run also
 * shows up live on the Evals page. Needs Ollama for the hybrid and vector modes.
 *
 * Example:
 *   pnpm evals                 -> compares hybrid, vector and keyword
 *   pnpm evals hybrid vector   -> only those two
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SearchModeSchema, type EvalRunDetail } from '@preppilot/shared';
import { z } from 'zod';
import { CliModule } from './cli.module';
import { EvalsService } from './evals/evals.service';

/** `pnpm evals [mode...]`: runs the evals and prints the scores. Exits with 1 on failure. */
async function main(): Promise<void> {
  const modes = z.array(SearchModeSchema).safeParse(process.argv.slice(2));
  if (!modes.success) {
    console.error(`Modes must be any of: ${SearchModeSchema.options.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  // Only warnings and errors, from the very start: the score table is the output.
  Logger.overrideLogger(['warn', 'error']);
  const app = await NestFactory.createApplicationContext(CliModule);
  app.enableShutdownHooks();
  try {
    const run = await app.get(EvalsService).runNow({
      trigger: 'cli',
      modes: modes.data.length > 0 ? modes.data : undefined,
    });
    printRun(run);
    if (run.status !== 'success') process.exitCode = 1;
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

/** Prints the score table and the questions no mode found in the top 5. */
function printRun(run: EvalRunDetail): void {
  if (run.status !== 'success') {
    console.error(`Eval run ${String(run.id)} failed: ${run.error ?? 'unknown error'}`);
    return;
  }
  console.log(
    `Eval run ${String(run.id)}: ${String(run.caseCount)} questions, ${String(run.chunkCount)} chunks indexed`,
  );
  console.table(
    run.scores.map((s) => ({
      mode: s.mode,
      'hit@5': `${(s.hitAt5 * 100).toFixed(1)}%`,
      'MRR@10': s.mrr.toFixed(3),
      found: `${String(s.hits)}/${String(s.cases)}`,
    })),
  );
  const missedByAll = [...new Set(run.results.map((r) => r.caseId))].filter((id) =>
    run.results.filter((r) => r.caseId === id).every((r) => r.rank === null || r.rank > 5),
  );
  if (missedByAll.length > 0) console.log(`Not in any top 5: ${missedByAll.join(', ')}`);
}

void main();
