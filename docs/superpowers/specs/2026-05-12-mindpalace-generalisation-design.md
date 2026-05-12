# Mindpalace Starter Generalisation — Design Spec

**Date:** 2026-05-12
**Status:** Approved

---

## Goal

Remove all personal and GCP-specific hardcoding from the mindpalace-starter repo so any user can fork it, configure their own domains, and have a working AI-powered personal knowledge base without editing source code.

---

## 1. Configuration — `mindpalace.config.json`

A single `mindpalace.config.json` at the project root is the source of truth for all user customisation. Users copy `mindpalace.config.example.json` and edit it.

**Schema:**
```json
{
  "domains": ["ai", "work", "personal", "meetings"],
  "defaultDomain": "general",
  "synthesize": {
    "inputDomains": ["meetings", "ai", "work"],
    "windowDays": 30
  },
  "crawl": {
    "url": "https://example.com/docs",
    "domain": "ai",
    "limit": 500
  }
}
```

- `domains` — full list of valid domains; controls inbox routing, watcher validation, and vault structure
- `defaultDomain` — fallback when a file is dropped into inbox root (no subdomain folder)
- `synthesize.inputDomains` — subset of domains fed into the cross-domain synthesize pass
- `synthesize.windowDays` — lookback window for both absorb and synthesize passes
- `crawl` — optional block; if omitted, `npm run crawl` exits with a helpful message

**Shared loader:** `src/utils/config.ts` exports a single `loadConfig()` function. It reads and validates `mindpalace.config.json`, throws a clear error if required fields are missing. Every script that currently hardcodes domain names imports from here instead.

**Files to ship:**
- `mindpalace.config.example.json` — committed, shows a sample 4-domain setup
- `mindpalace.config.json` — added to `.gitignore`

---

## 2. Vault Structure

All ingested markdown lands flat at `domain/filename.md`. No type subfolders under any domain.

```
mindpalace/
  ai/
    some-article.md
    youtube-video-title.md
    extracted-pdf-notes.md
  work/
    meeting-2026-05-12.md
  meetings/
    2026-05-12-standup.md
  patterns/             ← synthesize/absorb output; never edit manually
  personal/
    session-log.md
  inbox/
    ai/                 ← drop any file type here → routed to ai/
    work/
    <domain>/           ← one subfolder per configured domain
  _sources/
    pdfs/               ← original binaries, not indexed
    images/
  _index.md             ← auto-generated catalog
  _backlinks.json       ← auto-generated link graph
  log.md                ← ingestion history
  AGENTS.md             ← agent guide (generic, no GCP refs)
  CLAUDE.md             ← Claude-specific MCP tool instructions
  GEMINI.md             ← Gemini-specific MCP tool instructions
```

The `domain === 'gcp'` special-case output path logic in `pdf.ts`, `image.ts`, `youtube.ts`, and `mcp/server.ts` collapses to: `join(vaultPath, domain, slug + '.md')`.

The `cloud_provider` frontmatter field defaults to `[]` for all domains. The `gcpServices` field in the image AI prompt becomes `technologies`.

---

## 3. Ingestion Changes

### `src/ingest/watcher.ts`
- `VALID_DOMAINS` sourced from `loadConfig().domains`
- Default fallback domain sourced from `loadConfig().defaultDomain`
- Startup console logs generated dynamically from config domains (no hardcoded paths)

### `src/ingest/pdf.ts`
- Output path: `join(vaultPath, domain, slug + '.md')` — flat, no subdirectory
- `cloud_provider` removed from frontmatter (not generic)
- Category list in AI prompt generalised (remove fintech/GCP-specific categories)

### `src/ingest/image.ts`
- Output path: flat `domain/filename.md`
- `gcpServices` field in AI prompt renamed to `technologies`
- `cloud_provider` removed from frontmatter

### `src/ingest/youtube.ts`
- Output path: flat `domain/filename.md`
- `cloud_provider` removed from frontmatter

### `src/ingest/granola.ts`
- `domain: 'meetings'` replaced with `loadConfig().domains.includes('meetings') ? 'meetings' : loadConfig().defaultDomain` — or simply reads the meetings domain from config

---

## 4. Crawl Generalisation

### `src/crawl/index.ts`
- Reads `crawl.url`, `crawl.domain`, `crawl.limit` from `loadConfig()`
- If `crawl` block absent in config, prints a setup message and exits cleanly
- Removed: `inferCategory()`, `extractTags()`, GCP service tag regex
- Removed: `injectWikilinks()` call (GCP-specific auto-linking no longer in the generic pipeline)
- `cloud_provider` removed from frontmatter
- `category` defaults to `'General'` for all crawled pages

### `src/crawl/wikilink.ts`
- File retained but no longer called by the crawl pipeline by default
- Can be reimported by users who want service-name auto-linking for their domain

### `src/scheduler/jobs/crawl.ts`
- Job name `gcp-crawl` → `web-crawl` throughout

---

## 5. Synthesize Generalisation

### `src/synthesize/index.ts`
- `INPUT_DOMAINS` sourced from `loadConfig().synthesize.inputDomains`
- `WINDOW_DAYS` sourced from `loadConfig().synthesize.windowDays`
- Prompt example `"fintech/banks.md"` → `"domain/filename.md"`

### `src/index/vault.ts`
- `SECTION_LABELS` map removed; section headers derived by title-casing the directory name for all domains equally

---

## 6. Vault Docs (AGENTS.md, CLAUDE.md, GEMINI.md)

### `mindpalace/AGENTS.md`
Full rewrite. Generic structure, no GCP paths. Directory table uses `your-domain/` placeholder rows. Two-zone philosophy updated to reflect user-defined domains rather than named fintech/ai/work zones.

### `mindpalace/GEMINI.md`
- Remove hardcoded vault path (`/Users/yiercao/...`)
- Remove GCP-specific examples in tool call JSON blocks (use generic domain/path examples)
- Update `ingest_granola` example to remove GCP meeting title

### `mindpalace/CLAUDE.md`
- Already fairly generic; review for any remaining GCP/personal references

---

## 7. README Rewrite

Full replacement of the existing 334-line README. Structure:

### What is Mindpalace?
One paragraph. An AI-powered personal knowledge base: ingest anything (URLs, PDFs, videos, meetings), search it semantically, synthesise patterns across domains. No personal context.

### Architecture

Three layers:

**Ingestion pipeline:**
- Drop files → `inbox/<domain>/` → watcher → AI extraction → `domain/filename.md`
- MCP tools on demand: `ingest_url`, `ingest_youtube`, `ingest_pdf`, `ingest_granola`
- Scheduled bulk crawl: `npm run crawl` → configured URL → domain
- Absorb pass (weekly): `meetings/` → `patterns/`
- Synthesize pass (monthly): configured `inputDomains` → `patterns/`

**Storage / vault layer (two stores, always in sync):**
- Local markdown vault (`mindpalace/`) — source of truth; plain `.md` + YAML frontmatter; git-versionable
- Supabase — cloud mirror; pgvector embeddings for semantic search + job run history; rebuilt via `npm run index`

**Interface layer (two consumers):**
- Human → Obsidian: opens `mindpalace/` as vault; graph view, backlinks, wikilinks, manual editing
- Agent → MCP server: exposes `search_knowledge`, `get_document`, `ingest_*`, `set_context`; any MCP-compatible client connects

### Memory Layer
Explains `set_context` working memory: persisted in `.mcp-cache/working-memory.json`, TTL 30 min of inactivity, scoped to the running MCP session. Session queries and paths also tracked for context continuity.

### Prerequisites
Node.js 20+, Anthropic API key, Supabase project, Firecrawl API key, optionally YouTube Data API v3.

### Installation
```bash
git clone https://github.com/yierc118/mindpalace-starter
cd mindpalace-starter
npm install
cp .env.example .env
cp mindpalace.config.example.json mindpalace.config.json
```

### Configure Your Domains
Explain `mindpalace.config.json`. Show a 4-domain example. Note that `inputDomains` for synthesize should be a subset of `domains`.

### Supabase Setup
Run `supabase/schema.sql` in the Supabase SQL editor. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `MINDPALACE_PATH` (absolute path to the `mindpalace/` folder).

### MCP Server Setup
Agent-agnostic section. Explains that the MCP server is started via `npm run mcp` (stdio mode for most clients) or `npm run mcp:daemon` (HTTP mode for Gemini/HTTP clients). Shows the generic MCP config block:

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

Per-client guidance:
- Claude Code: add to `.claude/settings.json`
- Cursor / Windsurf: add to their MCP config file
- Gemini: use `npm run mcp:daemon`, configure HTTP endpoint in `GEMINI.md`

### First Run
```bash
npm run index       # build vault index + sync Supabase
npm run ingest      # start inbox watcher
```

### Available Commands
Table: command → description for all `npm run` scripts.

### Ingestion Methods
Drop files in inbox, `ingest_url` via agent, `ingest_youtube` via agent, Granola meeting sync, `npm run crawl`.

### How Synthesis Works — Patterns
Explains `patterns/` as the AI-generated output domain. Two passes:
- **Absorb** (weekly, `npm run absorb`): reads `meetings/`, extracts recurring themes → writes/merges pattern files in `patterns/`
- **Synthesize** (monthly, `npm run synthesize`): reads all `inputDomains`, finds cross-domain connections → writes/merges pattern files in `patterns/`

Patterns merge incrementally — new insights are woven into existing files, not duplicated. Never edit `patterns/` manually; changes will be overwritten on the next pass.

---

## Files Changed Summary

| File | Change |
|------|--------|
| `mindpalace.config.example.json` | New file |
| `mindpalace.config.json` | New file (gitignored) |
| `.gitignore` | Add `mindpalace.config.json` |
| `src/utils/config.ts` | New — `loadConfig()` |
| `src/ingest/watcher.ts` | Domains from config |
| `src/ingest/pdf.ts` | Flat output, no cloud_provider |
| `src/ingest/image.ts` | Flat output, generic prompt |
| `src/ingest/youtube.ts` | Flat output, no cloud_provider |
| `src/ingest/granola.ts` | Domain from config |
| `src/crawl/index.ts` | Generic crawl from config |
| `src/scheduler/jobs/crawl.ts` | Rename gcp-crawl → web-crawl |
| `src/synthesize/index.ts` | Domains + window from config |
| `src/index/vault.ts` | Remove SECTION_LABELS |
| `src/mcp/server.ts` | Flat output paths, domain from config |
| `mindpalace/AGENTS.md` | Full rewrite, generic |
| `mindpalace/CLAUDE.md` | Remove GCP refs |
| `mindpalace/GEMINI.md` | Remove GCP refs + hardcoded path |
| `README.md` | Full rewrite |
