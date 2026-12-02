# PrepPilot

AI co-pilot for interview prep: RAG + MCP agents over my own GitHub notes repos.

See [`docs/PLAN.md`](docs/PLAN.md) for the full build plan.

## Stack

- **`apps/api`**: NestJS + TypeScript (REST API, notes sync, MCP server)
- **`apps/web`**: React + Vite + TypeScript, TanStack Query, Tailwind CSS
- **`packages/shared`**: types and Zod schemas used by both apps
- **Postgres 16 + pgvector** in Docker; Drizzle ORM
- **Ollama** with `nomic-embed-text` (768 dimensions) for embeddings

Everything runs locally and costs nothing.

## Getting started

Prerequisites: Node 24 (see `.nvmrc`), pnpm 9 (`corepack enable`), Docker, and
[Ollama](https://ollama.com/download) with the embedding model pulled:

```sh
ollama pull nomic-embed-text
```

Then:

```sh
cp .env.example .env     # defaults match docker-compose.yml
docker compose up -d     # Postgres 16 + pgvector on :5432
pnpm install
pnpm db:migrate          # create the tables
pnpm sync                # clone the notes repos and index them (first run takes ~2 min)
pnpm dev                 # API on :3000, web on :5173
```

Open http://localhost:5173. The page calls `GET /health`, which reports whether the API
can reach the database and Ollama (HTTP 200 when both are up, 503 otherwise).

## How notes are indexed

The repos to index, and which files in each, are listed in [`repos.yaml`](repos.yaml).
Each repo is cloned into `data/repos/<name>` (git-ignored).

A sync, for each repo:

1. Fetches the latest commit and finds the changed files with
   `git diff --name-status <last indexed commit>..HEAD`. The first sync, or a sync after
   `repos.yaml` changes, checks every matching file instead.
2. Parses each changed file into chunks: markdown (including HTML-written notes) and `.txt`
   notes are split at headings and keep their heading path and line numbers; `.cpp`/`.js`
   solutions become one chunk per problem, with the C++ and JS versions linked.
3. Hashes every chunk and embeds only hashes that are new. Unchanged text keeps its
   embedding, and moved text reuses one already computed.
4. Records the run in `sync_runs`: files changed, chunks added/removed/embedded.

Syncs run every 15 minutes while the API is up (`SYNC_CRON`, `SYNC_SCHEDULE_ENABLED`), on
`pnpm sync`, or through the API. Only one sync runs at a time (a Postgres advisory lock).

| Endpoint           | What it does                                                       |
| ------------------ | ------------------------------------------------------------------ |
| `GET /health`      | Database and Ollama status                                         |
| `GET /repos`       | Each repo with its last indexed commit and document/chunk counts   |
| `GET /sync/runs`   | The sync log, newest first (`?limit=50&repo=DSA`)                  |
| `POST /sync`       | Start syncing every repo in the background (409 if one is running) |
| `POST /sync/:repo` | Start syncing one repo                                             |

## YouTube videos

Every YouTube link in your notes gets a row in `videos`. Its title and channel come from
YouTube's official oEmbed endpoint (no API key, no scraping) and are stored as one small
chunk, so asking about a topic also finds the videos you saved for it.

Each video ends up `fetched`, `gone` (deleted or private) or `failed` (retried up to 3
times). A fetched video is not looked up again. After each scheduled sync, up to 50 new
videos are looked up automatically; `pnpm videos` does it now.

| Endpoint                  | What it does                                                    |
| ------------------------- | --------------------------------------------------------------- |
| `GET /videos`             | Every video with its title and the notes that link it           |
| `GET /videos?status=gone` | Deleted or private videos, so you can fix those links           |
| `POST /videos/fetch`      | Look up new videos in the background (409 if a sync is running) |

## Search and the web app

Open http://localhost:5173 after `pnpm dev`:

| Page             | What it shows                                                                       |
| ---------------- | ----------------------------------------------------------------------------------- |
| **Dashboard**    | Repos, note chunks, videos, last sync, chunks per repo, recent syncs, health        |
| **Repos & Sync** | Each repo's indexed commit, a Sync button, live progress, and the sync log          |
| **Search**       | Results with heading path, highlighted snippet and a link to the exact GitHub lines |

Search combines two searches with reciprocal rank fusion (`apps/api/src/search`):

- **Vector**: the question is embedded and compared by meaning (pgvector HNSW index, cosine).
- **Keyword**: Postgres full-text search on a generated `tsv` column (heading words weigh
  more). Any word may match; chunks containing more of the question's words rank first.

The C++ and JavaScript versions of a problem are shown as one result. The Search page has
a Hybrid / Vector / Keyword toggle to compare them, plus notes/videos and repo filters.

Live updates: the sync publishes its progress with Postgres `NOTIFY`; the API `LISTEN`s and
forwards it to the browser over Server-Sent Events. A `pnpm sync` in a terminal shows up live
in the web app too.

| Endpoint                        | What it does                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /search?q=...&mode=hybrid` | Search (`mode`: hybrid, vector, keyword; `kind`: all, notes, videos; `repo`, `pathPrefix`, `limit`) |
| `GET /events`                   | Live events (Server-Sent Events)                                                                    |
| `GET /stats`                    | Dashboard numbers                                                                                   |

## Claude: MCP server and the Ask page

PrepPilot gives Claude four read-only tools over your notes (plus the interview tools, see
[Mock interviews](#mock-interviews)):

| Tool                | What Claude uses it for                                              |
| ------------------- | -------------------------------------------------------------------- |
| `search_notes`      | Find the chunks that answer a question (hybrid search, GitHub links) |
| `get_chunk`         | Read one chunk in full, then the next or previous one                |
| `list_topics`       | See which repos and sections exist before searching                  |
| `get_changes_since` | Notes edited since a date or span ("7 days"), from git commit dates  |

The same tool definitions are used in two ways:

- **Claude Code / Claude Desktop (no API key, no cost):** through the MCP server
  `apps/api/dist/mcp.main.js` (stdio). Build it first with `pnpm build`.
- **The web app's Ask page (optional):** set `ANTHROPIC_API_KEY` in `.env` and restart the
  API. The in-app agent runs the tool loop with the Claude API (`claude-opus-5-5` by default,
  see `ANTHROPIC_MODEL` / `ANTHROPIC_EFFORT`). Without a key, the Ask page explains MCP instead.

Every tool call, from either side, is stored in `agent_events` and shown live on the
**Activity** page (Postgres `NOTIFY` -> API -> Server-Sent Events).

### Connect Claude Code

The repo includes `.mcp.json`. After `pnpm build`, run `claude` in the PrepPilot folder and
approve the `preppilot` server when asked (`/mcp` shows its status). To use it from any folder:

```sh
claude mcp add --scope user preppilot -- node /absolute/path/to/PrepPilot/apps/api/dist/mcp.main.js
```

### Connect Claude Desktop

Add this to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), then
restart Claude Desktop. Use absolute paths: Claude Desktop does not see your shell's `PATH`,
so give the full path to `node` (`which node` prints it).

```json
{
  "mcpServers": {
    "preppilot": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/PrepPilot/apps/api/dist/mcp.main.js"]
    }
  }
}
```

The server finds the repo's `.env` by itself, wherever it is started from. Postgres and
Ollama must be running.

| Endpoint              | What it does                                                |
| --------------------- | ----------------------------------------------------------- |
| `GET /agent-events`   | Recent tool calls (the Activity page)                       |
| `GET /chunks/:id`     | One chunk in full, with its neighbours                      |
| `GET /topics?repo=`   | What the notes cover                                        |
| `GET /changes?since=` | Notes edited since a date (`2026-11-25`) or span (`7 days`) |
| `GET /ask/status`     | Whether the in-app agent is configured                      |
| `POST /ask`           | Ask the in-app agent (needs `ANTHROPIC_API_KEY`)            |

## Mock interviews

Claude interviews you on your own notes, one question at a time, scores each answer from 0 to
10 with feedback and GitHub links, and schedules each topic for review (spaced repetition,
simple SM-2). The web app follows along live.

**Start one in Claude Code** (from the PrepPilot folder, after `pnpm build`):

```
/mcp__preppilot__mock-interview lld
/mcp__preppilot__mock-interview hld caching
```

The first argument is the round; the second, optional, narrows it to topics whose name or file
contains that text. Without arguments Claude asks which round you want. Say "stop" at any time;
a round is about 5 questions (10 minutes).

**Rounds** are defined in `repos.yaml` under `rounds:`: each lists the repos (and, optionally,
folders) its questions come from. Edits apply to the next interview, no restart needed.

```yaml
rounds:
  - name: lld
    label: Low-level design
    sources:
      - repo: namaste-frontend-system-design
        paths: [Design Patterns/, LLD/]
```

**How it works:**

| Tool            | What Claude uses it for                                                  |
| --------------- | ------------------------------------------------------------------------ |
| `start_session` | Start a round; returns the 0-10 rubric for that round type               |
| `next_question` | Pick a topic (due and weak topics first) and get the notes behind it     |
| `ask_question`  | Save the exact question before asking it (it appears in the web app now) |
| `record_answer` | Save your answer, the score and the feedback; schedule the next review   |
| `end_session`   | Close the interview and sum it up                                        |

- A **topic** is a section of a note (its first two heading levels), e.g.
  _Design Patterns > Singleton_. A score of 4 or less brings it back tomorrow; good scores push
  it out to 6 days, then further each time.
- Each question remembers the exact chunks (and their hashes) it was built from. When a sync
  changes those notes, the question is marked **out of date** on the Interview page.
- **Interview** page: the transcript, the notes each question came from, and every tool call.
  **Progress** page: a weak-topic heatmap, the score trend, and what is due for review.

| Endpoint                 | What it does                                               |
| ------------------------ | ---------------------------------------------------------- |
| `GET /interviews`        | Latest interviews with their scores                        |
| `GET /interviews/:id`    | One interview: questions, answers, sources, tool calls     |
| `GET /interviews/rounds` | The rounds in `repos.yaml` and how many topics each has    |
| `GET /progress`          | Spaced-repetition state per topic, heatmap and score trend |

## Evals: measuring search

`evals.yaml` lists about 30 questions worded like an interviewer would ask them, each with the
place in the notes that answers it (repo, file, and optionally a heading). `pnpm evals` (or the
**Run evals** button on the **Evals** page) asks every question with each search mode, through
the same search the Search page uses, and records where the answer came back:

- **hit@5**: the share of questions whose answer is in the top 5 results
- **MRR@10**: 1 / rank of the first correct result, averaged (1 = always first, 0 = never in the top 10)

```text
$ pnpm evals
Eval run 1: 32 questions, 2063 chunks indexed
mode      hit@5   MRR@10  found
hybrid    96.9%   0.785   31/32
vector    90.6%   0.714   29/32
keyword   81.3%   0.738   26/32
```

On these notes, hybrid search finds the right note in the top 5 for 96.9% of the questions:
6.3 points more than vector-only search and 15.6 more than keyword-only.

- A result counts as correct when it comes from the expected file and has the expected heading
  anywhere in its heading path (`text:` narrows a very long section further). Either language
  of a C++/JS twin can be listed.
- If an expected file or heading no longer exists, the run stops before searching and lists
  every broken case, so a renamed note can't quietly lower the score.
- The **Evals** page shows the latest result in one sentence, hit@5 per mode across runs, every
  run (live while it runs), and per question the rank in each mode and what came back instead.
  Runs that asked a different set of questions are marked, since their numbers can't be compared
  directly.

| Endpoint              | What it does                                                     |
| --------------------- | ---------------------------------------------------------------- |
| `POST /evals/run`     | Start a run in the background (`{"modes": ["hybrid"]}` optional) |
| `GET /evals/runs`     | Latest runs with their score per mode                            |
| `GET /evals/runs/:id` | One run: every question's rank and top 10 results                |

## Scripts

| Command             | What it does                                                          |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm dev`          | Run API, web and `shared` in watch mode                               |
| `pnpm build`        | Build every package                                                   |
| `pnpm db:migrate`   | Apply database migrations (`apps/api/drizzle`)                        |
| `pnpm sync [repo]`  | Sync every repo (or one) now and print a summary                      |
| `pnpm evals [mode]` | Measure search with the questions in `evals.yaml` (hit@5, MRR)        |
| `pnpm lint`         | ESLint (type-aware) across the monorepo                               |
| `pnpm format`       | Format with Prettier (`format:check` to verify only)                  |
| `pnpm typecheck`    | `tsc --noEmit` in every package                                       |
| `pnpm test`         | Vitest (`web`, `shared`) and Jest (`api`, incl. e2e against Postgres) |

The API e2e tests need Postgres running (`docker compose up -d`). They use a separate
`preppilot_test` database, created and migrated automatically, so they never touch your index.
To change the schema, edit `apps/api/src/database/schema.ts` and run
`pnpm --filter @preppilot/api db:generate --name <change>`.
