/** Readable names for the programs that call PrepPilot's tools (from the MCP handshake). */

/** Client id -> name shown in the web app. */
const CLIENT_NAMES: Record<string, string> = {
  'claude-code': 'Claude Code',
  'claude-ai': 'Claude Desktop',
  'preppilot-web': 'Ask page (Claude API)',
};

/** "claude-code" -> "Claude Code"; unknown ids are shown as they are. */
export function clientName(client: string | null): string {
  return CLIENT_NAMES[client ?? ''] ?? client ?? 'Unknown client';
}
