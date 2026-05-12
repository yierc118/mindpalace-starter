import { createClient } from '@supabase/supabase-js'
import { GoogleGenerativeAI, type EmbedContentRequest } from '@google/generative-ai'
import { readFile, readdir } from 'fs/promises'
import { join } from 'path'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY!)
const embeddingModel = genAI.getGenerativeModel({ model: 'gemini-embedding-001' })

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

// Directories to exclude from syncing
const EXCLUDED_DIRS = new Set(['_sources', 'inbox', 'patterns'])

async function generateEmbedding(text: string, retries = 5): Promise<number[]> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await embeddingModel.embedContent({
        content: { role: 'user', parts: [{ text: text.slice(0, 8000) }] },
        outputDimensionality: 768,
      } as EmbedContentRequest & { outputDimensionality: number })
      return result.embedding.values
    } catch (err: unknown) {
      const isRateLimit = err instanceof Error && err.message.includes('429')
      if (isRateLimit && attempt < retries) {
        const delay = Math.min(1000 * 2 ** attempt, 30000)
        await new Promise(r => setTimeout(r, delay))
        continue
      }
      throw err
    }
  }
  throw new Error('generateEmbedding: exhausted retries')
}

function parseFrontMatter(content: string): {
  title: string
  domain: string
  category: string
  cloud_provider: string[]
  tags: string[]
  source: string
  source_type: string
  body: string
} {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/m)
  if (!match) return {
    title: 'Untitled', domain: '', category: '', cloud_provider: [],
    tags: [], source: '', source_type: 'manual', body: content
  }

  const yaml = match[1]
  const body = match[2]

  const extract = (key: string): string => {
    const val = yaml.match(new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, 'm'))?.[1] ?? ''
    return val.replace(/\\"/g, '"')
  }

  const extractArray = (key: string): string[] => {
    const arrayMatch = yaml.match(new RegExp(`^${key}:\\n((?:\\s+- .+\\n?)*)`, 'm'))
    if (!arrayMatch) return []
    return arrayMatch[1]
      .split('\n')
      .filter(l => l.trim().startsWith('- '))
      .map(l => l.trim().replace(/^- /, ''))
  }

  return {
    title: extract('title'),
    domain: extract('domain'),
    category: extract('category'),
    cloud_provider: extractArray('cloud_provider'),
    tags: extractArray('tags'),
    source: extract('source'),
    source_type: extract('source_type'),
    body,
  }
}

async function getAllMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue
      const nested = await getAllMarkdownFiles(join(dir, entry.name))
      files.push(...nested)
    } else if (entry.name.endsWith('.md') && !entry.name.startsWith('_')) {
      files.push(join(dir, entry.name))
    }
  }

  return files
}

async function syncToSupabase(): Promise<void> {
  const startedAt = new Date().toISOString()

  const { data: runData } = await supabase
    .from('job_runs')
    .insert({ job_name: 'sync-supabase', started_at: startedAt, status: 'running' })
    .select('id')
    .single()

  const runId = runData?.id as string | undefined

  try {
    const files = await getAllMarkdownFiles(vaultPath)
    console.log(`Syncing ${files.length} files to Supabase...`)

    let processed = 0
    for (const filePath of files) {
      const content = await readFile(filePath, 'utf-8')
      const vaultRelativePath = filePath.replace(vaultPath + '/', '')
      const parsed = parseFrontMatter(content)

      const embedding = await generateEmbedding(`${parsed.title}\n\n${parsed.body}`)
      await new Promise(r => setTimeout(r, 200))

      const { error } = await supabase.from('documents').upsert({
        vault_path: vaultRelativePath,
        title: parsed.title,
        content: parsed.body.slice(0, 10000),
        embedding,
        domain: parsed.domain,
        category: parsed.category,
        cloud_provider: parsed.cloud_provider,
        tags: parsed.tags,
        source_url: parsed.source,
        source_type: parsed.source_type,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'vault_path' })

      if (error) {
        console.error(`Failed to upsert ${vaultRelativePath}: ${error.message}`)
      } else {
        processed++
        if (processed % 10 === 0) console.log(`  ${processed}/${files.length}`)
      }
    }

    await supabase.from('job_runs').update({
      completed_at: new Date().toISOString(),
      status: 'success',
      items_processed: processed,
    }).eq('id', runId)

    console.log(`Synced ${processed} documents to Supabase`)

  } catch (error) {
    await supabase.from('job_runs').update({
      completed_at: new Date().toISOString(),
      status: 'error',
      errors: String(error),
    }).eq('id', runId)
    throw error
  }
}

syncToSupabase().catch(err => {
  console.error(err)
  process.exit(1)
})
