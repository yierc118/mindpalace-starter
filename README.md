# Mindpalace Starter

An AI-powered personal knowledge base. Ingest anything — URLs, PDFs, YouTube videos, meeting transcripts — search it semantically, and synthesise patterns across domains. Designed to work with any AI agent via MCP.

---

## Architecture

Mindpalace has three layers:

```mermaid
flowchart TD
    subgraph ING["① Ingestion Pipeline"]
        direction LR
        inbox["📄 Inbox Watcher<br/>PDFs · Images"]
        url["🌐 ingest_url<br/>Firecrawl"]
        yt["▶ ingest_youtube<br/>Transcript + meta"]
        mtg["🎙 ingest_granola<br/>Meeting transcripts"]
        crawl["🕸 Bulk Crawl<br/>domain/web/"]
        absorb["♻ Absorb weekly · Synthesize monthly<br/>→ patterns/"]
        inbox & url & yt & mtg & crawl --> absorb
    end

    subgraph VAULT["② Vault / Storage Layer"]
        md["📁 Local Markdown<br/>Source of truth · git-versionable"]
        supa["☁ Supabase pgvector<br/>Cloud semantic search"]
        qmd["🔍 QMD (optional)<br/>Local hybrid BM25 + LLM rerank"]
    end

    subgraph IFACE["③ Interface Layer"]
        obsidian["🔮 Obsidian<br/>Human · Graph · Backlinks · Wiki"]
        mcp["⚡ MCP Server<br/>Agent · search_knowledge · ingest_* · set_context"]
    end

    ING --> VAULT
    VAULT --> IFACE
```

### Ingestion Pipeline

Content enters the vault through multiple paths:

- **Inbox watcher** (`npm run ingest`) — drop any PDF or image into `inbox/<domain>/`; the watcher picks it up, extracts content with AI, and saves a markdown file to `domain/`
- **MCP tools on demand** — agents call `ingest_url`, `ingest_youtube`, `ingest_pdf`, or `ingest_granola` to add content without leaving their session
- **Bulk crawl** (`npm run crawl`) — crawls the URL configured in `mindpalace.config.json` and saves all pages into `domain/web/`
- **Synthesis passes** — `npm run absorb` (weekly) reads `meetings/` and synthesises recurring themes into `patterns/`; `npm run synthesize` (monthly) reads across all configured `inputDomains` and writes cross-domain pattern files

### Storage / Vault Layer

Two stores, always in sync:

| Store | Role |
|-------|------|
| **Local markdown vault** (`mindpalace/`) | Source of truth. Plain `.md` files with YAML frontmatter. Human-readable, git-versionable. |
| **Supabase** | Cloud mirror. Stores pgvector embeddings for semantic search and job run history. Rebuilt any time via `npm run index`. |

> **Want better search?** Supabase pgvector (pure semantic search) is the default and works well for most use cases. For higher accuracy, you can add **QMD** alongside Supabase — it provides hybrid BM25 + semantic + LLM rerank search, which is especially useful for keyword-heavy queries like finding a specific meeting or document by name. QMD runs locally with SQLite and has a built-in MCP interface. It's an optional upgrade for users who work primarily on one machine and want the best possible search quality.

### Interface Layer

Two consumers of the vault:

| Consumer | How |
|----------|-----|
| **Human** | Open `mindpalace/` as an Obsidian vault — graph view, backlinks, wikilinks, full-text search, manual editing |
| **Agent** | Connect any MCP-compatible client to the MCP server — exposes `search_knowledge`, `get_document`, `ingest_*`, and `set_context` tools |

---

## Memory Layer

The `set_context` tool writes a project description to working memory (`.mcp-cache/working-memory.json`). This context is injected into subsequent tool responses so the agent knows what you are working on without you restating it. Working memory expires after 30 minutes of inactivity. Recent queries and accessed paths are also tracked to maintain continuity within a session.

---

## Prerequisites

- Node.js 20+
- [Anthropic API key](https://console.anthropic.com) — for AI extraction and synthesis
- [Supabase project](https://supabase.com/dashboard) — for vector search and job history
- [Firecrawl API key](https://firecrawl.dev) — for URL ingestion and bulk crawl
- YouTube Data API v3 key *(optional)* — for YouTube metadata; transcripts work without it

---

## Installation

```bash
git clone https://github.com/yierc118/mindpalace-starter
cd mindpalace-starter
npm install
cp .env.example .env
cp mindpalace.config.example.json mindpalace.config.json
```

Fill in `.env` with your API keys, then configure your domains (see below).

---

## Configure Your Domains

Edit `mindpalace.config.json` to define your knowledge domains:

```json
{
  "domains": ["ai", "work", "personal", "meetings"],
  "defaultDomain": "general",
  "synthesize": {
    "inputDomains": ["meetings", "ai", "work"],
    "windowDays": 30
  },
  "crawl": {
    "url": "https://docs.example.com",
    "domain": "ai",
    "limit": 500
  }
}
```

| Field | Description |
|-------|-------------|
| `domains` | All valid domains. Controls inbox routing and vault structure. Add as many as you need. |
| `defaultDomain` | Fallback when a file is dropped into inbox root with no subdomain folder. |
| `synthesize.inputDomains` | Subset of domains fed into the cross-domain synthesize pass. |
| `synthesize.windowDays` | How many days back to look when running absorb and synthesize passes. |
| `crawl` | Optional. If omitted, `npm run crawl` exits with setup instructions. |

The `meetings` domain is conventional for meeting transcripts — absorb and granola ingestion target it by default. If you name it something else, update `synthesize.inputDomains` accordingly.

---

## Supabase Setup

1. Create a new Supabase project
2. Open the SQL Editor and run `supabase/schema.sql`
3. Copy your project URL and service role key into `.env`:
   ```
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```
4. Set the absolute path to your vault in `.env`:
   ```
   MINDPALACE_PATH=/absolute/path/to/mindpalace-starter/mindpalace
   ```

---

## MCP Server Setup

The MCP server exposes vault tools to any MCP-compatible AI agent.

**Start the server:**
```bash
npm run mcp:stdio    # stdio mode — for most MCP clients (Claude Code, Cursor, Windsurf)
npm run mcp:daemon   # HTTP mode — for HTTP-based clients (Gemini, custom integrations)
```

**Configure your agent client:**

For Claude Code — add to `.claude/settings.json`:
```json
{
  "mcpServers": {
    "mindpalace": {
      "command": "node",
      "args": ["--env-file=.env", "--import", "tsx/esm", "src/mcp/server.ts"],
      "cwd": "/absolute/path/to/mindpalace-starter"
    }
  }
}
```

For Cursor or Windsurf — add the same block to their respective MCP config file (check their docs for the exact location).

For Gemini or other HTTP clients — start `npm run mcp:daemon` and point the client at `http://localhost:3721/mcp`. See `mindpalace/GEMINI.md` for JSON-RPC examples.

**Verify the server is working:**
In Claude Code, run `/mcp` — you should see `mindpalace` listed with its tools.

---

## First Run

```bash
npm run index      # build vault _index.md + sync documents to Supabase
npm run ingest     # start inbox watcher (keep running in a terminal)
```

After `npm run index` completes, open `mindpalace/` in Obsidian to verify the vault looks correct.

---

## Available Commands

| Command | Description |
|---------|-------------|
| `npm run index` | Build `_index.md` + `_backlinks.json` + sync all docs to Supabase |
| `npm run ingest` | Watch `inbox/` and process PDFs and images as they arrive |
| `npm run ingest-granola` | Sync meeting transcripts from Granola |
| `npm run crawl` | Bulk-crawl the URL configured in `mindpalace.config.json` |
| `npm run absorb` | Synthesise `meetings/` → `patterns/` (run weekly) |
| `npm run synthesize` | Cross-domain synthesis → `patterns/` (run monthly) |
| `npm run mcp:stdio` | Start MCP server in stdio mode |
| `npm run mcp:daemon` | Start MCP server in HTTP mode on port 3721 |
| `npm run scheduler` | Start the cron scheduler (runs crawl, absorb, synthesize automatically) |
| `npm test` | Run the test suite |

---

## Ingestion Methods

**Drop files into inbox:**
```
mindpalace/inbox/ai/        → any PDF or image → ai/filename.md
mindpalace/inbox/work/      → any PDF or image → work/filename.md
mindpalace/inbox/           → any PDF or image → <defaultDomain>/filename.md
```

**Via agent tools (while MCP server is running):**
- `ingest_url("https://...", "ai")` — scrape a URL and save it
- `ingest_youtube("https://youtube.com/watch?v=...", "ai")` — extract transcript
- `ingest_pdf("inbox/my-paper.pdf", "work")` — process a PDF already in inbox
- `ingest_granola(title, date, transcript, ...)` — save a meeting transcript

**Bulk crawl:**
Configure `crawl.url` and `crawl.domain` in `mindpalace.config.json`, then run `npm run crawl`.

---

## How Synthesis Works — Patterns

`patterns/` is the AI-generated output domain. It is built by two automated passes and should **never be edited manually** — changes will be overwritten on the next run.

**Absorb pass** (`npm run absorb` — run weekly):
Reads all documents in `meetings/` within the configured `windowDays`. Extracts key points, topics, and decisions from each transcript. Identifies recurring behavioural and decision patterns across meetings. Writes or merges these into pattern files in `patterns/`.

**Synthesize pass** (`npm run synthesize` — run monthly):
Reads all documents across the configured `synthesize.inputDomains` within `windowDays`. Extracts core arguments and insights from each document. Finds cross-domain connections — themes that span at least two different domains. Writes or merges these into pattern files in `patterns/`.

**Incremental merging:** Both passes merge new insights into existing pattern files rather than creating duplicates. If a pattern already exists, the new insights are woven into the existing article. The scheduler (`npm run scheduler`) runs both passes automatically on a cron schedule.
