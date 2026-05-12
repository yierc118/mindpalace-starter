import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { spawn } from 'child_process'
import express from 'express'
import FirecrawlApp from '@mendable/firecrawl-js'
import { readWorkingMemory, writeWorkingMemory, addRecentQuery, addRecentPath } from './working-memory.js'
import { searchSupabase } from './supabase-search.js'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.js'
import { injectWikilinks } from '../crawl/wikilink.js'
import { ingestPdf } from '../ingest/pdf.js'
import { ingestYoutube } from '../ingest/youtube.js'
import { saveGranolaTranscript } from '../ingest/granola.js'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

function reindexInBackground(): void {
  const child = spawn('npm', ['run', 'index'], { stdio: 'ignore', detached: true, cwd: process.cwd() })
  child.unref()
}
const HTTP_PORT = parseInt(process.env.MCP_HTTP_PORT ?? '3721')
const isHttp = process.argv.includes('--http')

function createServer(): McpServer {
  const server = new McpServer({ name: 'mindpalace', version: '2.0.0' })

  server.tool(
    'search_knowledge',
    'Semantic search across the mindpalace vault. Returns ranked results with title, vault_path, and content snippet.',
    {
      query: z.string().describe('Natural language search query'),
      domain: z.string().optional().describe('Filter by domain, e.g. "gcp"'),
      // Zod v4: .default() must come before .optional() — default alone makes the field optional
      limit: z.number().int().min(1).max(20).default(5),
    },
    async ({ query, domain, limit }) => {
      addRecentQuery(query).catch(() => {})
      try {
        const results = await searchSupabase(query, domain, limit ?? 5)
        if (results.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No results found.' }] }
        }
        const text = results.map((r, i) =>
          `${i + 1}. **${r.title}**\n   vault_path: ${r.vault_path}\n   similarity: ${r.similarity.toFixed(3)}\n   ${r.snippet}`
        ).join('\n\n')
        return { content: [{ type: 'text' as const, text }] }
      } catch (err) {
        return { content: [{ type: 'text' as const, text: `Search error: ${err}` }], isError: true }
      }
    }
  )

  server.tool(
    'get_document',
    'Get the full markdown content of a vault document by its vault_path.',
    {
      vault_path: z.string().describe('Relative path within the vault, e.g. "gcp/web/bigquery.md"'),
    },
    async ({ vault_path }) => {
      addRecentPath(vault_path).catch(() => {})
      try {
        const content = await readFile(join(vaultPath, vault_path), 'utf-8')
        return { content: [{ type: 'text' as const, text: content }] }
      } catch {
        return { content: [{ type: 'text' as const, text: `Document not found: ${vault_path}` }], isError: true }
      }
    }
  )

  server.tool(
    'ingest_url',
    'Scrape a single URL, save it as a vault document, and reindex. WARNING: reindex re-syncs all vault documents to Supabase — expect 2–5 minutes. Returns the saved file path.',
    {
      url: z.string().url().describe('URL to scrape and ingest'),
      domain: z.string().default('gcp').describe('Vault domain to file it under, e.g. "gcp"'),
    },
    async ({ url, domain }) => {
      try {
        const app = new FirecrawlApp({ apiKey: process.env.FIRECRAWL_API_KEY! })
        const result = await app.scrapeUrl(url, { formats: ['markdown'], onlyMainContent: true })
        if (!result.success) throw new Error(`Scrape failed: ${(result as { error?: string }).error}`)
        const title = (result.metadata as { title?: string })?.title ?? 'Untitled'
        const resolvedDomain = domain ?? 'gcp'
        const outputPath = resolvedDomain === 'gcp'
          ? join(vaultPath, resolvedDomain, 'web', `${slugify(title)}.md`)
          : join(vaultPath, resolvedDomain, `${slugify(title)}.md`)
        const frontMatter = generateFrontMatter({
          title,
          source: url,
          source_type: 'web',
          domain: domain ?? 'gcp',
          category: 'Manual ingestion',
          cloud_provider: domain === 'gcp' ? ['gcp'] : [],
          tags: [],
          ingested_at: today(),
        })
        await writeMarkdownFile(outputPath, `${frontMatter}\n\n# ${title}\n\n${injectWikilinks(result.markdown ?? '')}`)
        reindexInBackground()
        return { content: [{ type: 'text' as const, text: `Saved to ${outputPath}. Reindex running in background.` }] }
      } catch (err) {
        return { content: [{ type: 'text' as const, text: `ingest_url failed: ${err}` }], isError: true }
      }
    }
  )

  server.tool(
    'ingest_pdf',
    'Process a PDF from the inbox/ folder, extract and structure content, and reindex. WARNING: reindex re-syncs all vault documents to Supabase — expect 2–5 minutes total. Returns the saved file path.',
    {
      inbox_path: z.string().describe('Filename within mindpalace/inbox/, e.g. "my-paper.pdf"'),
      domain: z.string().default('gcp').describe('Vault domain, e.g. "gcp"'),
    },
    async ({ inbox_path, domain }) => {
      try {
        const fullPath = join(vaultPath, 'inbox', inbox_path)
        const outputPath = await ingestPdf(fullPath, domain ?? 'gcp')
        reindexInBackground()
        return { content: [{ type: 'text' as const, text: `PDF processed and saved to ${outputPath}. Reindex running in background.` }] }
      } catch (err) {
        return { content: [{ type: 'text' as const, text: `ingest_pdf failed: ${err}` }], isError: true }
      }
    }
  )

  server.tool(
    'set_context',
    'Set the active project context for this session. Stored in working memory, expires after 30 minutes of inactivity.',
    {
      project_description: z.string().describe('Description of the current project or focus area'),
    },
    async ({ project_description }) => {
      const memory = await readWorkingMemory()
      await writeWorkingMemory({ ...memory, project_description, set_at: new Date().toISOString() })
      return { content: [{ type: 'text' as const, text: `Context set: "${project_description}"` }] }
    }
  )

  server.tool(
    'ingest_youtube',
    'Fetch a YouTube video transcript and metadata, save to vault, and reindex. Requires YOUTUBE_API_KEY. Returns the saved file path. WARNING: reindex re-syncs all vault documents to Supabase — expect 2–5 minutes.',
    {
      url: z.string().url().describe('YouTube video URL'),
      domain: z.string().default('general').describe('Vault domain, e.g. "gcp", "ai". Default: "general"'),
    },
    async ({ url, domain }) => {
      try {
        const outputPath = await ingestYoutube(url, domain ?? 'general')
        reindexInBackground()
        return { content: [{ type: 'text' as const, text: `Saved to ${outputPath}. Reindex running in background.` }] }
      } catch (err) {
        return { content: [{ type: 'text' as const, text: `ingest_youtube failed: ${err}` }], isError: true }
      }
    }
  )

  server.tool(
    'ingest_granola',
    'Save a meeting transcript to the vault and reindex. Accepts pre-fetched content — bring transcript from any source (Granola MCP, Fireflies, manual paste). Saves to mindpalace/meetings/. WARNING: reindex re-syncs all vault documents to Supabase — expect 2–5 minutes.',
    {
      title: z.string().describe('Meeting title'),
      date: z.string().describe('Meeting date as ISO string, e.g. "2026-05-08"'),
      transcript: z.string().describe('Full transcript text'),
      participants: z.array(z.string()).default([]).describe('List of participant names'),
      summary: z.string().optional().describe('Optional meeting summary'),
    },
    async ({ title, date, transcript, participants, summary }) => {
      try {
        const outputPath = await saveGranolaTranscript({
          title,
          date,
          rawTranscript: transcript,
          participants: participants ?? [],
          summary,
        })
        reindexInBackground()
        return { content: [{ type: 'text' as const, text: `Meeting saved to ${outputPath}. Reindex running in background.` }] }
      } catch (err) {
        return { content: [{ type: 'text' as const, text: `ingest_granola failed: ${err}` }], isError: true }
      }
    }
  )

  return server
}

async function startStdio(): Promise<void> {
  const server = createServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

async function startHttp(): Promise<void> {
  const app = express()
  app.use(express.json())

  app.post('/mcp', async (req: express.Request, res: express.Response) => {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    const server = createServer()
    res.on('close', () => transport.close())
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  })

  app.get('/health', (_req: express.Request, res: express.Response) => {
    res.json({ status: 'ok', server: 'mindpalace-mcp', port: HTTP_PORT })
  })

  app.listen(HTTP_PORT, () => {
    console.log(`Mindpalace MCP daemon running on http://localhost:${HTTP_PORT}`)
  })
}

if (isHttp) {
  startHttp().catch(err => { console.error(err); process.exit(1) })
} else {
  startStdio().catch(err => { console.error(err); process.exit(1) })
}
