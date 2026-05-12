# Gemini / Antigravity Instructions for Mindpalace

Read AGENTS.md first for vault structure, two-zone philosophy, and wikilink conventions.

## MCP Server

The mindpalace MCP server runs as an HTTP daemon. Start it with:
```bash
npm run mcp:daemon   # starts on http://localhost:3721
```

All tool calls: `POST http://localhost:3721/mcp` with JSON-RPC 2.0 body.

## Available Tools

### search_knowledge
Find relevant documents in the vault by natural language query.
```json
{
  "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": {
    "name": "search_knowledge",
    "arguments": { "query": "real-time GCP pipeline", "domain": "gcp", "limit": 5 }
  }
}
```
Returns: ranked list with `title`, `vault_path`, `similarity`, content snippet.

### get_document
Fetch full content of a document found via search.
```json
{
  "jsonrpc": "2.0", "id": 2, "method": "tools/call",
  "params": {
    "name": "get_document",
    "arguments": { "vault_path": "gcp/web/real-time-analytics.md" }
  }
}
```

### ingest_url
Add a web page to the vault on demand (takes ~30s).
```json
{
  "jsonrpc": "2.0", "id": 3, "method": "tools/call",
  "params": {
    "name": "ingest_url",
    "arguments": { "url": "https://cloud.google.com/architecture/...", "domain": "gcp" }
  }
}
```

### ingest_pdf
Process a PDF already in `mindpalace/inbox/` (takes ~60s).
```json
{
  "jsonrpc": "2.0", "id": 4, "method": "tools/call",
  "params": {
    "name": "ingest_pdf",
    "arguments": { "inbox_path": "my-paper.pdf", "domain": "gcp" }
  }
}
```

### set_context
Set active project context (persists 30 min).
```json
{
  "jsonrpc": "2.0", "id": 5, "method": "tools/call",
  "params": {
    "name": "set_context",
    "arguments": { "project_description": "building a real-time analytics platform on GCP" }
  }
}
```

### ingest_youtube
Fetch a YouTube video transcript and metadata, save to vault, and reindex (~2–5 min for reindex).
```json
{
  "jsonrpc": "2.0", "id": 6, "method": "tools/call",
  "params": {
    "name": "ingest_youtube",
    "arguments": { "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "domain": "ai" }
  }
}
```
Returns: saved file path. `domain` defaults to `"general"` if omitted.

### ingest_granola
Save a meeting transcript to the vault. Bring transcript content from any source — Granola, Fireflies, or manual paste.
```json
{
  "jsonrpc": "2.0", "id": 7, "method": "tools/call",
  "params": {
    "name": "ingest_granola",
    "arguments": {
      "title": "Weekly GCP architecture review",
      "date": "2026-05-08",
      "transcript": "Alice: Let's discuss the BigQuery setup...",
      "participants": ["Alice", "Bob"],
      "summary": "Reviewed BigQuery partitioning strategy."
    }
  }
}
```
Returns: saved file path in `mindpalace/meetings/`.

## Recommended Workflow

1. `set_context` — tell the vault what you are working on
2. `search_knowledge` — find relevant architectures or notes
3. `get_document` — read a full document before referencing it
4. Follow `[[wikilinks]]` to related pages via further `get_document` calls

## Vault Path

`/Users/yiercao/Vibe_Coding/Personal_Wiki/mindpalace/`

If the HTTP daemon is not running, read vault files directly using file access tools.
