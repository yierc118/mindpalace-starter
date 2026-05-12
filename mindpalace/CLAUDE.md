# Claude-Specific Instructions for Mindpalace

Read AGENTS.md first for the knowledge base structure.

## MCP Tools

- `search_knowledge(query, domain?, limit?)` — semantic search across the vault
- `get_document(vault_path)` — fetch full content of a specific file
- `ingest_url(url, domain?)` — crawl any URL into the vault on demand
- `ingest_pdf(inbox_path, domain?)` — process a PDF from inbox/
- `set_context(project_description)` — set working memory for this session
- `ingest_youtube(url, domain?)` — fetch YouTube transcript + metadata into vault
- `ingest_granola(title, date, transcript, participants?, summary?)` — save a meeting transcript to vault

## Manual Commands

Run these in the terminal from the project root:

```bash
npm run crawl          # crawl the configured URL into its domain
npm run ingest         # watch inbox/ and process PDFs/images
npm run ingest-granola # sync Granola meeting transcripts
npm run index          # reindex vault + sync Supabase
npm run absorb         # synthesise meetings/ → patterns/ (weekly)
npm run synthesize     # cross-domain synthesis → patterns/ (monthly)
```

## Reading the Vault Directly

If MCP tools are unavailable, read markdown files directly using the Read tool.
The `_index.md` catalog lists all pages by domain.
