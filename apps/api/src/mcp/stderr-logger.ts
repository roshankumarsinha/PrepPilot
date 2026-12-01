/**
 * NestJS's normal logger, but every line goes to stderr.
 *
 * Why: the MCP server talks to Claude over stdout. A single log line there ("Nest application
 * successfully started") would be read as a broken protocol message. Claude Code and Claude
 * Desktop show a server's stderr in their own MCP logs, so nothing is lost.
 */
import { ConsoleLogger, type LogLevel } from '@nestjs/common';

/** ConsoleLogger that writes to stderr (see the header). */
export class StderrLogger extends ConsoleLogger {
  /** Prints like the normal logger, but always to stderr. */
  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    _writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, unknown>,
  ): void {
    super.printMessages(messages, context, logLevel, 'stderr', errorStack, params);
  }
}
