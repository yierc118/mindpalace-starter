# Gemini Instructions for Mindpalace

Read AGENTS.md first for vault structure and search philosophy.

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
    "arguments": { "query": "your search query here", "domain": "ai", "limit": 5 }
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
    "arguments": { "vault_path": "ai/some-article.md" }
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
    "arguments": { "url": "https://example.com/article", "domain": "ai" }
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
    "arguments": { "inbox_path": "my-paper.pdf", "domain": "work" }
  }
}
```

### set_context
Set active project context (persists 30 min of inactivity).
```json
{
  "jsonrpc": "2.0", "id": 5, "method": "tools/call",
  "params": {
    "name": "set_context",
    "arguments": { "project_description": "describe what you are working on" }
  }
}
```

### ingest_youtube
Fetch a YouTube video transcript and save to vault (~2–5 min for reindex).
```json
{
  "jsonrpc": "2.0", "id": 6, "method": "tools/call",
  "params": {
    "name": "ingest_youtube",
    "arguments": { "url": "https://www.youtube.com/watch?v=VIDEO_ID", "domain": "ai" }
  }
}
```

### ingest_granola
Save a meeting transcript to the vault from any source.
```json
{
  "jsonrpc": "2.0", "id": 7, "method": "tools/call",
  "params": {
    "name": "ingest_granola",
    "arguments": {
      "title": "Weekly team sync",
      "date": "2026-05-12",
      "transcript": "Alice: Let's review last week...",
      "participants": ["Alice", "Bob"],
      "summary": "Reviewed priorities for the week."
    }
  }
}
```
Returns: saved file path in `mindpalace/meetings/`.

## Recommended Workflow

1. `set_context` — tell the vault what you are working on
2. `search_knowledge` — find relevant documents
3. `get_document` — read a full document before referencing it

## Vault Path

Set `MINDPALACE_PATH` in your `.env` to the absolute path of the `mindpalace/` folder.

If the HTTP daemon is not running, read vault files directly using file access tools.
