import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { structureWithSonnet } from '../utils/haiku.js'
import { logIngestion } from '../utils/logger.js'
import { isWithinWindow, mergeOrCreatePattern, updateSourceRelated, type Theme } from '../absorb/index.js'
import { slugify } from '../utils/markdown.js'
import { loadConfig } from '../utils/config.js'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

interface SourceDoc {
  filename: string
  domain: string
  content: string
}

interface DocExtract {
  filename: string
  domain: string
  coreArgument: string
  keyInsights: string[]
}

export { isWithinWindow }

export async function loadDocumentsFromDomains(domains: string[], windowDays = 30): Promise<SourceDoc[]> {
  const results: SourceDoc[] = []
  for (const domain of domains) {
    const dir = join(vaultPath, domain)
    try {
      const entries = await readdir(dir, { withFileTypes: true, recursive: true })
      const mdFiles = entries.filter(
        e => e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md'
      )
      const docs = await Promise.all(
        mdFiles.map(async e => {
          // Node.js v20+ sets parentPath on recursive readdir entries; fall back to dir
          const filePath = join((e as any).parentPath ?? dir, e.name)
          const content = await readFile(filePath, 'utf-8')
          return { filename: `${domain}/${e.name}`, domain, content }
        })
      )
      results.push(...docs.filter(d => isWithinWindow(d.content, windowDays)))
    } catch {
      // domain directory doesn't exist yet — skip silently
    }
  }
  return results
}

async function extractDocumentKnowledge(doc: SourceDoc): Promise<DocExtract> {
  const prompt = `You are building a personal knowledge wiki. Read this ${doc.domain} document and extract what is conceptually significant for cross-domain synthesis.

Return ONLY valid JSON with this structure:
{
  "coreArgument": "one sentence: the central claim or thesis of this document",
  "keyInsights": ["3-5 specific, substantive insights worth carrying forward into cross-domain synthesis"]
}

Focus on ideas that could connect to other domains. Extract genuine intellectual substance, not structural summaries.`

  const raw = await structureWithSonnet(prompt, doc.content.slice(0, 3000))
  const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
  const parsed = JSON.parse(cleaned)
  return {
    filename: doc.filename,
    domain: doc.domain,
    coreArgument: parsed.coreArgument ?? '',
    keyInsights: parsed.keyInsights ?? [],
  }
}

export function buildSynthesizePrompt(domains: string[]): string {
  return `Analyse these extracted knowledge insights from multiple domains (${domains.join(', ')}) and identify patterns that connect across domains.

Return ONLY a JSON array. Each element must have:
- "theme": short title (5-8 words)
- "slug": kebab-case identifier
- "summary": 2-3 sentences describing the cross-domain connection
- "keyInsights": exactly 3-5 specific insights, each noting which domain it comes from
- "meetings": array of source filenames (with domain prefix, e.g. "domain/filename.md")

Prioritise themes that span at least 2 different domains. Only include themes with 3 or more distinct insights. Return [] if insufficient cross-domain material.`
}

async function extractCrossdomainThemes(extracts: DocExtract[], inputDomains: string[]): Promise<Theme[]> {
  const condensed = extracts
    .map(e => `--- ${e.filename} [${e.domain}] ---\n${e.coreArgument}\n${e.keyInsights.join('\n')}`)
    .join('\n\n')
    // Cap input to ~20k chars to avoid overrunning Sonnet's output token budget
    .slice(0, 20000)

  const raw = await structureWithSonnet(buildSynthesizePrompt(inputDomains), condensed)
  const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
  return JSON.parse(cleaned) as Theme[]
}

export async function runSynthesizePass(): Promise<void> {
  const config = loadConfig()
  const INPUT_DOMAINS = config.synthesize.inputDomains
  const WINDOW_DAYS = config.synthesize.windowDays
  console.log(`Loading documents from last ${WINDOW_DAYS} days across ${INPUT_DOMAINS.join(', ')}...`)
  const documents = await loadDocumentsFromDomains(INPUT_DOMAINS, WINDOW_DAYS)

  if (documents.length < 2) {
    console.log(`Found ${documents.length} document(s) in window — need at least 2. Skipping.`)
    return
  }

  console.log(`Pass 1: Extracting knowledge from ${documents.length} documents...`)
  const extracts: DocExtract[] = []
  for (const doc of documents) {
    try {
      extracts.push(await extractDocumentKnowledge(doc))
    } catch (err) {
      console.warn(`  Skipping ${doc.filename}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const withInsights = extracts.filter(e => e.keyInsights.length >= 1)
  console.log(`Pass 2: Synthesising cross-domain patterns from ${withInsights.length} extracts...`)
  const themes = await extractCrossdomainThemes(withInsights, INPUT_DOMAINS)
  const substantial = themes.filter(t => t.keyInsights.length >= 3)

  if (substantial.length === 0) {
    console.log('No substantial cross-domain patterns found.')
    return
  }

  console.log(`Found ${substantial.length} pattern(s). Writing...`)
  let saved = 0
  for (const theme of substantial) {
    const filename = `${slugify(theme.slug)}.md`
    const outputPath = join(vaultPath, 'patterns', filename)
    await mergeOrCreatePattern(theme, outputPath, 'synthesize-pass')
    for (const sourceFile of theme.meetings) {
      await updateSourceRelated(sourceFile, filename)
    }
    console.log(`  Saved: ${filename}`)
    saved++
  }

  await logIngestion({
    operation: 'synthesize-pass',
    source: INPUT_DOMAINS.join(', '),
    output: 'patterns/',
    itemsProcessed: saved,
  })

  console.log(`\nDone. ${saved} pattern(s) written. Run "npm run index" to reindex.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runSynthesizePass().catch(err => { console.error(err); process.exit(1) })
}
