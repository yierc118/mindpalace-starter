# Mindpalace

A personal second brain — a git-versioned markdown vault with AI-powered ingestion, semantic search, and weekly knowledge synthesis. Queryable by any AI agent via MCP.

Built around three ideas from Karpathy and Farzaa: a structured reference zone for GCP architecture docs, an emergent personal zone for meetings and research, and a synthesis pass that distills patterns across domains weekly.

---

## What It Does

- **Ingest anything** — web pages, PDFs, architecture diagrams, YouTube videos, meeting transcripts — into a structured markdown vault
- **Search semantically** — natural language queries return ranked results with vault paths and snippets
- **Synthesize weekly** — two-pass Claude Sonnet extracts behavioral patterns from meetings (Monday) and cross-domain insights from all research (Thursday)
- **Expose to any AI agent** — 7 MCP tools via stdio (Claude Code) or HTTP daemon (Antigravity, any agent)
- **Browse as a knowledge graph** — Obsidian with auto-generated wikilinks between related documents and GCP service hub pages

Current vault: **353 documents** across 7 domains, **16 synthesized pattern articles**, 40 meeting transcripts, 286 GCP architecture docs.

---

## Architecture

```
INGESTION                    VAULT                        SEARCH & AGENTS
─────────────────           ─────────────────────        ──────────────────────────
Web Crawler ─────────────▶  mindpalace/                ◀── Obsidian (human UI)
PDF Ingestor ────────────▶  (git-versioned markdown)
Image Ingestor ──────────▶                             ──▶ QMD SQLite (local)
YouTube Ingestor ────────▶                             ──▶ Supabase pgvector (cloud)
Granola Ingestor ────────▶                                          │
Manual (Obsidian) ───────▶                                          ▼
                                                          MCP Wrapper Server
                                                          ┌──────────────────────┐
SYNTHESIS                                                 │ stdio → Claude Code  │
──────────────────                                        │ HTTP  → Antigravity  │
Absorb (weekly Mon) ─────▶  patterns/                    │        any agent     │
Synthesize (weekly Thu) ─▶  patterns/                    └──────────────────────┘
```

**Core principle:** `mindpalace/` is the single source of truth. QMD and Supabase are both derived indexes — regenerable at any time. Never edit them directly; always edit vault files, then reindex.

---

## Knowledge Vault Structure

```
mindpalace/
  AGENTS.md           universal agent guide — structure, conventions, navigation
  CLAUDE.md           Claude-specific MCP tool mapping
  GEMINI.md           Antigravity/Gemini adapter (JSON-RPC examples)
  _index.md           master catalog of all pages by domain/category
  log.md              chronological ingestion history

  gcp/                Karpathy zone — structured GCP reference (NOT synthesized)
    web/              crawled from GCP Architecture Center (~258 pages)
    pdfs/             markdown extracted from official GCP PDFs
    services/         27 GCP service hub pages — Obsidian graph anchors
                      (VPC, BigQuery, Pub/Sub, Cloud Run, Dataflow, etc.)

  meetings/           40 meeting transcripts — Granola or any source
  fintech/            digital banking / fintech research
  ai/                 AI/ML research and strategy
  work/               personal GCP PA work artifacts (decks, video transcripts)
  patterns/           synthesized thematic articles — absorb + synthesize output
                      (never edit directly; regenerated weekly)
  personal/           manual annotations, decisions, notes

  _sources/           original binary files — NOT indexed
  inbox/              drop zone for PDFs and images being processed
```

### Two Knowledge Zones

| Zone | Domains | Philosophy | Synthesized? |
|------|---------|------------|-------------|
| **Structured reference** | `gcp/` | Karpathy: predefined categories, consistent templates, official docs | No — static reference |
| **Emergent personal** | `meetings/`, `fintech/`, `ai/`, `work/`, `patterns/` | Farzaa: writer's mindset, themes emerge from content | Yes — absorb weekly Mon, synthesize weekly Thu |

---

## Document Format

Every document uses consistent YAML frontmatter, ensuring uniform QMD indexing and Obsidian metadata:

```markdown
---
title: "Real-time analytics pipeline on GCP"
source: "https://cloud.google.com/architecture/..."
source_type: web | pdf | image | meeting | manual | video
domain: gcp
category: "Big data and analytics"
cloud_provider: [gcp]
tags: [bigquery, dataflow, pub-sub, streaming]
ingested_at: 2026-05-06
---

# Real-time analytics pipeline on GCP

[[Pub/Sub]] → [[Dataflow]] → [[BigQuery]]
```

Video documents add `channel`, `published_at`, `duration_seconds`. GCP service names are auto-linked as `[[wikilinks]]` during ingestion, forming the edges of the Obsidian knowledge graph.

---

## Ingestion Pipeline

### Web Crawler
- **Source:** GCP Architecture Center
- **Tool:** Firecrawl API (markdown extraction, JS-rendered pages)
- **Command:** `npm run crawl`
- **Schedule:** Monthly (1st of month, 00:00 HKT)
- **Output:** `mindpalace/gcp/web/[slug].md`

### PDF Ingestor
- **Tool:** pdf-parse + Claude Haiku (structuring)
- **Command:** `npm run ingest` (watches `inbox/` via chokidar)
- **Output:** `mindpalace/{domain}/pdfs/[title].md`

### Image Ingestor
- **Tool:** Claude Haiku vision API
- **Command:** same `npm run ingest` watcher
- **Output:** `mindpalace/{domain}/[slug].md`

### YouTube Ingestor (`ingest_youtube` MCP tool)
- **Tool:** YouTube Data API v3 (metadata) + `youtube-transcript` npm package (captions)
- **No AI model** — pure data pipeline; fetches transcript and formats to markdown
- **Supported URL formats:** `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, `youtube.com/live/`
- **Output:** `mindpalace/{domain}/video/[slug].md`
- **Requires:** `YOUTUBE_API_KEY` in `.env`

### Meeting Ingestor (`ingest_granola` MCP tool)
- **Source:** Granola MCP tools (or any transcript source — Fireflies, manual paste)
- **Platform-portable:** accepts pre-fetched transcript content; no Mac dependency
- **No AI model** — formats transcript to vault markdown directly
- **Output:** `mindpalace/meetings/YYYY-MM-DD-[slug].md`

### On-Demand URL Ingestion (`ingest_url` MCP tool)
- Crawl any URL → structured markdown → save to vault → reindex
- Reindex runs as a detached background process; tool returns immediately

### Post-Ingestion Indexing
```bash
npm run index   # runs: qmd update && sync-supabase
```

---

## Knowledge Synthesis

Two automated passes write to `mindpalace/patterns/`. Both use Claude Sonnet (`claude-sonnet-4-6`) and follow the same two-pass + merge architecture.

### Absorb Pass (`npm run absorb`)
- **Input:** `meetings/` — last 7 days only (rolling window, filtered by `ingested_at`)
- **Pass 1:** Sonnet extracts decisions, topics, recurring concerns from each meeting
- **Pass 2:** Sonnet synthesizes behavioral and decision patterns across all extracts
- **Substance gate:** only writes pattern articles with ≥3 distinct insights
- **Merge:** if `patterns/{slug}.md` exists, Sonnet merges new insights into the existing article (Karpathy compounding wiki principle). Never resets.
- **Schedule:** Weekly Monday 08:00 HKT

### Synthesize Pass (`npm run synthesize`)
- **Input:** `meetings/` + `fintech/` + `ai/` + `work/` — last 30 days
- **Pass 1:** Sonnet extracts core argument + cross-domain insights per document
- **Pass 2:** Sonnet identifies patterns spanning ≥2 different domains
- **Substance gate:** ≥3 insights required; cross-domain themes prioritized
- **Merge:** same merge-into-existing logic as absorb
- **Schedule:** Weekly Thursday 08:00 HKT (after Monday's absorb has indexed)

`gcp/` is intentionally excluded from both synthesis passes — it is static reference, not personal knowledge.

---

## MCP Server (7 Tools)

Runs in two transport modes from the same process:

| Transport | Command | Use case |
|-----------|---------|----------|
| stdio | auto-spawned by Claude Code | Claude Code sessions |
| HTTP daemon | `npm run mcp:daemon` (port 3721) | Antigravity, any HTTP agent |

### Tools

| Tool | Description |
|------|-------------|
| `search_knowledge(query, domain?, limit?)` | Semantic search via Supabase pgvector. Returns ranked results with title, vault_path, similarity score, snippet. |
| `get_document(vault_path)` | Full markdown content of a specific vault file. |
| `ingest_url(url, domain?)` | Crawl any URL → vault → reindex (background). |
| `ingest_pdf(inbox_path, domain?)` | Process a PDF from `inbox/` → vault → reindex (background). |
| `set_context(project_description)` | Write active project context to working memory. Persists 30 min. |
| `ingest_youtube(url, domain?)` | Fetch YouTube transcript + metadata → vault → reindex (background). |
| `ingest_granola(title, date, transcript, participants?, summary?)` | Save pre-fetched meeting transcript → vault → reindex (background). |

All four ingest tools return immediately after saving — reindex runs as a detached OS process.

---

## Memory Layers

Three memory layers active in every Claude Code session:

| Layer | Duration | Implementation |
|-------|----------|----------------|
| **Sensory** | Seconds | Claude's context window — raw query and search results in the current turn |
| **Working** | ~30 min idle | Disk-backed JSON at `.mcp-cache/working-memory.json`. Tracks active project context, recent queries, recent vault paths. Disk-backed because Claude Code spawns MCP servers as short-lived subprocesses; in-memory state would be wiped on every invocation. |
| **Long-term** | Permanent | QMD (local SQLite) + Supabase pgvector (cloud). All indexed knowledge. Persists across sessions, machines, and agents. |

---

## Storage Layer

### QMD (Local Search)
- SQLite at `~/.cache/qmd/index.sqlite`
- BM25 + semantic + LLM reranking + query expansion
- Local only — not accessible from cloud agents
- Used by: Claude Code (stdio transport)

### Supabase pgvector (Cloud Search)
- PostgreSQL with pgvector extension
- `documents` table: `id`, `vault_path`, `title`, `content`, `embedding`, `domain`, `tags`, `ingested_at`
- Embeddings: `gemini-embedding-001` (768-dim) via Google AI SDK
- Search: cosine similarity via `match_documents()` RPC
- Used by: all agents (both stdio and HTTP transports)

---

## Scheduled Jobs

All jobs use `timezone: 'Asia/Hong_Kong'`. Every run writes to Supabase `job_runs` table.

| Job | Schedule | What runs |
|-----|----------|-----------|
| GCP crawl | Monthly, 1st 00:00 HKT | `npm run crawl && npm run index` |
| Granola sync | Daily 07:00 HKT | `npm run ingest-granola && npm run index` |
| Absorb pass | Weekly Mon 08:00 HKT | `npm run absorb && npm run index` |
| Synthesize pass | Weekly Thu 08:00 HKT | `npm run synthesize && npm run index` |

Start the scheduler: `npm run scheduler`

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | TypeScript (strict, NodeNext ESM) |
| Runtime | Node.js 20+ |
| AI — synthesis | Claude Sonnet `claude-sonnet-4-6` via `@anthropic-ai/sdk` |
| AI — PDF/image structuring | Claude Haiku `claude-haiku-4-5-20251001` |
| AI — vision | Claude Haiku vision API |
| Embeddings | `gemini-embedding-001` (768-dim) via `@google/generative-ai` |
| Web crawling | Firecrawl via `@mendable/firecrawl-js` |
| YouTube | `googleapis` (Data API v3) + `youtube-transcript` |
| Local search | QMD (`@tobilu/qmd`) — SQLite, BM25 + semantic |
| Cloud search | Supabase pgvector (`@supabase/supabase-js`) |
| MCP server | `@modelcontextprotocol/sdk` + `zod` |
| HTTP transport | Express v5 |
| Scheduler | `node-cron` |
| PDF parsing | `pdf-parse` |
| File watching | `chokidar` |
| Admin dashboard | Next.js 14 + Tailwind CSS (port 3720) |
| Tests | Vitest (40 tests across 9 files) |
| Human UI | Obsidian (markdown vault browser + knowledge graph) |

---

## Required Environment Variables

```bash
# AI
ANTHROPIC_API_KEY=           # Claude Sonnet + Haiku for synthesis and structuring
GOOGLE_API_KEY=              # Gemini embeddings (gemini-embedding-001)
YOUTUBE_API_KEY=             # YouTube Data API v3

# Storage
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Ingestion
FIRECRAWL_API_KEY=           # Web crawling
MINDPALACE_PATH=./mindpalace # Vault root (defaults to ./mindpalace)
```

Copy `.env.example` to `.env` and fill in values.

---

## Setup

```bash
# Install dependencies
npm install

# Set up Supabase schema
# Apply supabase/schema.sql in Supabase SQL Editor

# Initial GCP crawl
npm run crawl
npm run index

# Start MCP server (Claude Code picks this up via .mcp.json)
npm run mcp:stdio   # or let Claude Code auto-spawn it

# Start scheduler (runs all 4 jobs on their schedules)
npm run scheduler
```

For Obsidian: open `mindpalace/` as a vault. Wikilinks and graph view work out of the box.

For the admin dashboard:
```bash
cd dashboard
cp .env.local.example .env.local   # add Supabase credentials
npm install && npm run dev          # http://localhost:3720
```

---

## Design References

- **Karpathy LLM Wiki** — compounding wiki principle: each synthesis pass adds to existing knowledge, never resets. Periodic lint passes for orphan pages and stale claims.
- **Farzaa Personal Wiki** — writer's mindset: "what does this mean, how does it connect?" Anti-cramming rule. Minimum 3 insights to justify a new article.
- **Zettelkasten** — weekly review cadence, living documents that evolve, connections over volume.

---

## Phase Roadmap

| Phase | Status | What |
|-------|--------|------|
| 1 | ✓ Complete | Vault, GCP crawler, PDF/image ingestors, Supabase, QMD, MCP server (5 tools), scheduler, admin dashboard |
| 2 | ✓ Complete | 37 meetings ingested, 3 new domains (fintech/ai/work), 27 GCP service hubs, Obsidian graph groups, absorb pass |
| 2.5 | ✓ Complete | ingest_youtube + ingest_granola MCP tools (7 total), absorb rewrite (two-pass Sonnet), synthesize pass, weekly scheduler jobs |
| 3 | Planned | Podcast ingestion (Whisper/AssemblyAI), synthesize as MCP tool, QMD hybrid search upgrade (BM25 + reranker at vault >500 docs), Cognee knowledge graph layer |
