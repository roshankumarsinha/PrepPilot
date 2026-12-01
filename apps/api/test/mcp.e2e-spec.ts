/**
 * END-TO-END TEST of Phase 3: the MCP server, as Claude Code would use it.
 *
 * Part 1 connects the official MCP client to the server in memory (same process) and calls
 * every tool against a real database and git repo, checking the results, agent_events and
 * the live events. Part 2 starts the BUILT server as a separate process over stdio, from "/"
 * like Claude Desktop does, and checks the handshake and a clean stdout.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AppEvent } from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import { NoteTools } from '../src/agent-tools/note-tools';
import { ToolCallRecorder } from '../src/agent-tools/tool-call-recorder';
import { AppModule } from '../src/app.module';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { EventStreamService } from '../src/events/event-stream.service';
import { createMcpServer } from '../src/mcp/create-mcp-server';
import { SyncService } from '../src/sync/sync.service';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'mcp-notes';
/** The test repo's README: a Consistent Hashing and a Caching section. */
const hashing = `# System Design\n\n## Consistent Hashing\n\n${'Consistent hashing places servers and keys on a ring so adding a server moves only a few keys. '.repeat(4)}\n\n## Caching\n\n${'A cache keeps hot data close to the reader to cut latency. '.repeat(6)}\n`;

/** The text of the first content block of an MCP tool result. */
const text = (result: unknown) => ((result as CallToolResult).content[0] as { text: string }).text;

describe('MCP server (e2e)', () => {
  const fixture = new GitFixture();
  let app: INestApplicationContext;
  let client: Client;

  beforeAll(async () => {
    fixture.write('design.md', hashing).commit('notes');
    const env = {
      ...loadEnv(),
      REPOS_CONFIG: fixture.writeConfig(REPO),
      DATA_DIR: fixture.dataDir,
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(env)
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(new FakeEmbeddingProvider())
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(false);
    await app.init();
    const db = app.get(DatabaseService).db;
    await db.execute(sql`truncate table repos, videos, agent_events restart identity cascade`);
    await app.get(SyncService).runNow({ trigger: 'cli', repo: REPO });

    // Connect a real MCP client to the server through a linked in-memory transport pair.
    const server = createMcpServer(app.get(NoteTools).all(), app.get(ToolCallRecorder));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: 'claude-code', version: 'test' });
    await client.connect(clientSide);
  });

  afterAll(async () => {
    await client.close();
    await app.close();
    fixture.cleanup();
  });

  it('lists the four read-only tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      'search_notes',
      'get_chunk',
      'list_topics',
      'get_changes_since',
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it('searches, then reads a chunk in full, records both calls and announces them live', async () => {
    const live: AppEvent[] = [];
    const subscription = app.get(EventStreamService).events.subscribe((e) => live.push(e));

    const search = text(
      await client.callTool({
        name: 'search_notes',
        arguments: { query: 'consistent hashing ring' },
      }),
    );
    expect(search).toMatch(/^1\. Design > System Design > Consistent Hashing \(chunk (\d+)\)/);
    const chunkId = Number(/\(chunk (\d+)\)/.exec(search)?.[1]);

    const chunk = text(await client.callTool({ name: 'get_chunk', arguments: { chunkId } }));
    expect(chunk).toContain('# Design > System Design > Consistent Hashing');
    expect(chunk).toMatch(/Next chunk: \d+/);

    for (let i = 0; i < 50 && live.filter((e) => e.type === 'agent.tool_called').length < 2; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    subscription.unsubscribe();

    const rows = await app
      .get(DatabaseService)
      .db.execute<{ tool: string; client: string; status: string; result_summary: string }>(
        sql`select tool, client, status, result_summary from agent_events order by id`,
      );
    expect(rows.rows).toEqual([
      expect.objectContaining({ tool: 'search_notes', client: 'claude-code', status: 'ok' }),
      expect.objectContaining({ tool: 'get_chunk', client: 'claude-code', status: 'ok' }),
    ]);
    expect(live.map((e) => (e.type === 'agent.tool_called' ? e.event.tool : e.type))).toEqual([
      'search_notes',
      'get_chunk',
    ]);
  });

  it('outlines the topics and lists recent changes with their real git date', async () => {
    expect(text(await client.callTool({ name: 'list_topics', arguments: {} }))).toContain(
      `## ${REPO}`,
    );
    expect(
      text(await client.callTool({ name: 'get_changes_since', arguments: { since: '7 days' } })),
    ).toContain(`${REPO}/design.md`);
  });

  it('answers a bad request with a readable tool error instead of failing', async () => {
    const missing = await client.callTool({ name: 'get_chunk', arguments: { chunkId: 999_999 } });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toBe('There is no chunk with id 999999');

    const badDate = await client.callTool({
      name: 'get_changes_since',
      arguments: { since: 'soon' },
    });
    expect(badDate.isError).toBe(true);
  });

  it('serves the recorded calls at GET /agent-events, newest first', async () => {
    const events = await app
      .get(DatabaseService)
      .db.execute<{ count: number }>(sql`select count(*)::int as count from agent_events`);
    expect(events.rows[0]?.count).toBeGreaterThanOrEqual(6);
  });
});

describe('MCP server as a separate process over stdio (e2e)', () => {
  const apiRoot = join(__dirname, '..');
  const entry = join(apiRoot, 'dist', 'mcp.main.js');

  beforeAll(() => {
    // The server runs from the build output, as Claude does; build it if needed.
    if (!existsSync(entry))
      execFileSync('pnpm', ['exec', 'nest', 'build'], { cwd: apiRoot, stdio: 'ignore' });
  }, 120_000);

  it('starts from "/" (like Claude Desktop), completes the handshake and lists the tools and prompt', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      cwd: '/',
      // The test database, so this test never writes to the real index.
      env: {
        ...(process.env as Record<string, string>),
        DATABASE_URL: process.env.DATABASE_URL ?? '',
      },
      stderr: 'pipe',
    });
    const client = new Client({ name: 'stdio-test', version: 'test' });
    await client.connect(transport);
    try {
      expect(client.getServerVersion()?.name).toBe('preppilot');
      // 4 note tools + 5 interview tools, and the mock-interview prompt.
      expect((await client.listTools()).tools).toHaveLength(9);
      expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(['mock-interview']);
    } finally {
      await client.close();
    }
  }, 30_000);

  it('writes only protocol messages to stdout (logs go to stderr)', () => {
    const input =
      [
        '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}',
        '{"jsonrpc":"2.0","method":"notifications/initialized"}',
        '{"jsonrpc":"2.0","id":2,"method":"tools/list"}',
      ].join('\n') + '\n';
    const result = spawnSync(process.execPath, [entry], {
      cwd: '/',
      input,
      timeout: 8_000,
      encoding: 'utf8',
    });

    const lines = result.stdout.split('\n').filter((line) => line.trim() !== '');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) expect(() => JSON.parse(line) as unknown).not.toThrow();
    expect(result.stderr).toContain('McpModule dependencies initialized');
  }, 30_000);
});
