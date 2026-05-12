# Claude-Specific Instructions for Mindpalace

Read AGENTS.md first for the knowledge base structure.

## MCP Tools (Phase 2 — available after MCP server is built)

- `search_knowledge(query, domain?, limit?)` — semantic search across the vault
- `get_document(vault_path)` — fetch full content of a specific file
- `ingest_url(url, domain?)` — crawl any URL into the vault on demand
- `ingest_pdf(inbox_path, domain?)` — process a PDF from inbox/
- `set_context(project_description)` — set working memory for this session
- `ingest_youtube(url, domain?)` — fetch YouTube transcript + metadata into vault; fetches & saves in one call
- `ingest_granola(title, date, transcript, participants?, summary?)` — save pre-fetched meeting transcript to vault; fetch from Granola MCP first, then call this tool

## Phase 1 (before MCP server): Manual Commands

Run these in the terminal from the project root:

```bash
npm run crawl              # crawl GCP Architecture Center
npm run ingest             # watch inbox/ and process PDFs/images
npm run ingest-granola     # sync Granola meeting transcripts
npm run index              # reindex QMD + Supabase after changes
npm run absorb             # synthesise meetings/ → patterns/ (weekly, also manual)
npm run synthesize         # cross-domain synthesis meetings/fintech/ai/work → patterns/ (monthly)
```

## Reading the Vault Directly

If MCP tools are unavailable, read markdown files directly using the Read tool.
The _index.md catalog lists all pages by category.
