# PrepPilot

**An AI co-pilot for interview prep, built on my own GitHub notes.**

PrepPilot indexes 8 of my notes repos (system design, LLD, DSA, AI, Node.js, NestJS, React,
JavaScript), lets me search them by meaning, and lets Claude use them through an MCP server:
answering questions with links to the exact lines, and running scored mock interviews that
schedule weak topics for review. Everything runs on my laptop and costs nothing.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-API%20%2B%20MCP-e0234e?logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-16%20%2B%20pgvector-336791?logo=postgresql&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-nomic--embed--text-000000?logo=ollama&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Claude%20Code%20%7C%20Desktop-d97757)
![Cost](https://img.shields.io/badge/cost-%240%2C%20fully%20local-2ea44f)

https://github.com/user-attachments/assets/8a121104-4347-4b44-bd5d-3403bd9dbdf3

<sub>The 2-minute demo above is a real recording: Claude Code (left) answering from the notes and
running a mock interview through PrepPilot's MCP server, with the web app (right) updating live.
In the interview, a second Claude plays the candidate. Can't see the player?
[Download the MP4](docs/media/demo.mp4).</sub>

## Contents

- [Why I built it](#why-i-built-it)
- [Feature tour](#feature-tour)
- [How it works](#how-it-works)
- [Measured results](#measured-results)
- [Quickstart](#quickstart)
- [Tech stack and project layout](#tech-stack-and-project-layout)
- [Reference](#reference): sync, search, MCP tools, interviews, evals, endpoints, scripts

## Why I built it

My interview notes live in 8 GitHub repos: markdown, HTML-written READMEs, C++ and JS
solutions, and hundreds of saved YouTube links. Finding "what did I write about Bloom filters?"
meant grepping folders, and practising meant re-reading everything. PrepPilot turns those repos
into something I can **search**, **ask**, and **be interviewed on**, while the notes stay the
single source of truth: edit a note on GitHub, and within 15 minutes search, Claude and the
interview questions all use the new text.

## Feature tour

### Dashboard: the whole index at a glance

Repos, note chunks, saved YouTube videos, the last sync, chunks per repo, recent syncs, and the
weakest topics from mock interviews.

![Dashboard](docs/media/dashboard.png)

### Repos & Sync: incremental, live

Each repo with the commit it was last indexed at and a Sync button. The sync log shows how many
files changed and how many chunks were really re-embedded; progress streams in live, even for a
`pnpm sync` started in a terminal.

![Repos and sync log](docs/media/repos.png)

### Search: hybrid, with links to the exact lines

Ask in your own words. Results show the note's heading path, a highlighted snippet, which
search found it (vector, keyword or both), and a link to the exact lines on GitHub. Switch
between Hybrid, Vector and Keyword to compare them.

![Search](docs/media/search.png)

### Claude Code answers from your notes (MCP)

Claude Code (or Claude Desktop) connects to PrepPilot's MCP server and searches and reads the
notes itself, citing the GitHub links. No API key and no extra cost: it runs on your Claude
plan.

![Claude Code answering from the notes](docs/media/claude-code-ask.jpg)

### Activity: every tool call, live

Each tool call Claude makes (which tool, the arguments, a one-line result, how long it took)
appears here the moment it happens, grouped by Claude session.

![Activity](docs/media/activity.png)

### Mock interviews, run by Claude and shown live

`/mcp__preppilot__mock-interview hld` in Claude Code starts a round. Claude picks topics from
your notes (weak and due ones first), asks one question at a time, scores each answer 0–10 with
feedback and GitHub links, and the Interview page shows the question, the answer, the score,
the source notes, and the tool-call timeline as it happens.

![Mock interview in Claude Code](docs/media/claude-code-interview.jpg)

![Interview page](docs/media/interview.png)

### Progress: spaced repetition and weak topics

A heatmap of average scores per section of the notes, the score trend, and the topics due for
review. A weak answer brings a topic back tomorrow. A good answer schedules it 1 day later the
first time, then 6 days, then longer each time (standard SM-2), so even a 9/10 on a new topic
comes back the next day once.

![Progress](docs/media/progress.png)

### Evals: search quality, measured

32 interview-style questions with known answers, asked in every search mode. The page shows
hit@5 and MRR@10 per mode, a chart across runs, and for each question where the right note
ranked and what came back instead.

![Evals](docs/media/evals.png)

### Ask in the web app (optional)

With an `ANTHROPIC_API_KEY` in `.env`, the Ask page runs the same tools through the Claude
API, inside the web app. Without a key, it points you to Claude Code instead; nothing else
needs the key.

## How it works

```mermaid
flowchart LR
  subgraph GitHub
    R[(8 notes repos)]
  end
  subgraph Local["Your laptop (all local, $0)"]
    direction LR
    subgraph API["apps/api · NestJS"]
      S[Sync worker<br/>git diff → parse → chunk → hash]
      SE[Search service<br/>vector + keyword → RRF]
      IV[Interview service<br/>SM-2 spaced repetition]
      EV[Evals runner<br/>hit@5 · MRR@10]
      REST[REST + SSE]
    end
    MCP["MCP server<br/>apps/api/src/mcp.main.ts (stdio)"]
    O[Ollama<br/>nomic-embed-text]
    PG[(Postgres 16 + pgvector<br/>chunks · embeddings · interviews · agent_events)]
    WEB["apps/web · React + Vite<br/>Dashboard · Search · Interview · Progress · Evals · Activity"]
  end
  CC["Claude Code / Claude Desktop"]

  R -- git fetch --> S
  S -- new chunks only --> O
  O -- 768-d vectors --> PG
  S --> PG
  SE --> PG
  IV --> PG
  EV --> SE
  CC -- tools over stdio --> MCP
  MCP --> SE
  MCP --> IV
  MCP -- every tool call + NOTIFY --> PG
  PG -- LISTEN --> REST
  REST -- Server-Sent Events --> WEB
  WEB -- HTTP --> REST
```

**1. Sync: only what changed is re-embedded.** Each repo is cloned locally. A sync runs
`git diff --name-status <last indexed commit>..HEAD`, parses only the changed files into chunks
(markdown and HTML split at headings with their heading path and line numbers, C++/JS solutions
one chunk per problem), and hashes every chunk. Only hashes that are new are sent to Ollama;
unchanged and moved text keeps its embedding. Syncs run every 15 minutes, from the CLI, or from
a button, and one Postgres advisory lock keeps them from overlapping.

**2. Hybrid search.** A question is searched two ways at once: by meaning (pgvector HNSW,
cosine distance on the question's embedding) and by words (Postgres full-text search, heading
words weighted higher). The two ranked lists are merged with **Reciprocal Rank Fusion**
(`score = Σ 1 / (60 + rank)`), so a chunk that both searches like rises to the top.

**3. Claude through MCP, with no API key.** The MCP server is a second entry point of the same
NestJS app. It gives Claude Code and Claude Desktop four read-only note tools (`search_notes`,
`get_chunk`, `list_topics`, `get_changes_since`) and five interview tools. The tools are thin:
they call the same services the REST API uses.

**4. Live updates across processes.** The MCP server and the API are separate processes that
never share memory. Every tool call, sync step and eval step is written to Postgres and
announced with `NOTIFY`; the API `LISTEN`s and forwards events to the browser over
Server-Sent Events. That is why the web app updates the moment Claude does something in a
terminal.

**5. Mock interviews with spaced repetition.** `next_question` picks a topic (a note's
"Section > Subsection") from the round's repos, weak and due topics first, and hands Claude the
notes behind it. Claude asks, scores the answer 0–10 with a per-round rubric, and records
feedback with GitHub links. A simple SM-2 schedule brings a weak topic back tomorrow and a
strong one after 6 days, then longer each time. Each question remembers the hashes of the
chunks it came from, so editing a note marks old questions **out of date**.

**6. Evals keep search honest.** `evals.yaml` holds 32 interviewer-style questions, each with
the place in the notes that answers it. The runner asks each one through the real search in
every mode and stores hit@5 and MRR@10 per run.

Want the code explained line by line? [`docs/learn/`](docs/learn/) walks through it, one
lesson per part, with real inputs and outputs.

## Measured results

On my notes (32 questions, 2,063 chunks at the time of the run):

| Search mode  | hit@5     | MRR@10    | Found in top 5 |
| ------------ | --------- | --------- | -------------- |
| **Hybrid**   | **96.9%** | **0.785** | 31 / 32        |
| Vector only  | 90.6%     | 0.714     | 29 / 32        |
| Keyword only | 81.3%     | 0.738     | 26 / 32        |

Hybrid search finds the right note in the top 5 for 6.3 points more questions than vector-only
search, and 15.6 more than keyword-only.

## Quickstart

You need Node 24 (`.nvmrc`), pnpm 9 (`corepack enable`), Docker, and
[Ollama](https://ollama.com/download).

```sh
ollama pull nomic-embed-text
cp .env.example .env     # defaults match docker-compose.yml
docker compose up -d     # Postgres 16 + pgvector on :5432
pnpm install
pnpm db:migrate          # create the tables
pnpm sync                # clone the notes repos in repos.yaml and index them (~2 min the first time)
pnpm build               # also builds the MCP server for Claude
pnpm dev                 # API on :3000, web app on http://localhost:5173
```

Then, in Claude Code from this folder, approve the `preppilot` MCP server and try:

```text
What do my notes say about Bloom filters?
/mcp__preppilot__mock-interview hld
```

To use your own notes, edit [`repos.yaml`](repos.yaml): the repos, which files to index, and
the interview rounds.

## Tech stack and project layout

| Part            | Tech                                                                         |
| --------------- | ---------------------------------------------------------------------------- |
| API and workers | NestJS 12, TypeScript (strict), Zod for every input, `@nestjs/schedule`      |
| Database        | Postgres 16 + pgvector (HNSW), Drizzle ORM and migrations                    |
| Embeddings      | Ollama `nomic-embed-text` (768 dimensions), local                            |
| Claude          | MCP server (`@modelcontextprotocol/sdk`, stdio); optional Claude API for Ask |
| Web             | React 19, Vite, TanStack Query, React Router, Tailwind, shadcn/ui, Recharts  |
| Tests           | Jest (API unit + e2e against real Postgres and git), Vitest (web, shared)    |

```text
apps/
  api/            NestJS: REST API, sync worker, MCP server (mcp.main.ts), CLIs
    src/ingestion   parsers and the chunker
    src/sync        git diff → chunk plan → embed → save
    src/search      vector, keyword and RRF
    src/mcp         MCP server: tools and the mock-interview prompt
    src/interview   interview service, rubrics, SM-2
    src/evals       eval runner and metrics
  web/            React app (pages, live events over SSE)
packages/
  shared/         types and Zod schemas shared by API and web
docs/
  PLAN.md         the build plan, phase by phase
  learn/          the code explained, lesson by lesson
repos.yaml        which repos and files to index, and the interview rounds
evals.yaml        the eval questions and their expected answers
```

Design rules the code follows: all state lives in Postgres; business logic lives in services
that both REST controllers and MCP tools call; every external input is validated with Zod;
every feature ships with tests.

# Reference

The sections below document each part in detail.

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
