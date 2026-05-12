import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { structureWithSonnet } from '../utils/haiku.js'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.js'
import { logIngestion } from '../utils/logger.js'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'
const WINDOW_DAYS = 7

export interface Transcript {
  filename: string
  content: string
}

export interface MeetingExtract {
  filename: string
  keyPoints: string[]
  topics: string[]
  decisions: string[]
}

export interface Theme {
  theme: string
  slug: string
  summary: string
  keyInsights: string[]
  meetings: string[]
}

export function isWithinWindow(content: string, days: number): boolean {
  const match = content.match(/^ingested_at:\s*(\d{4}-\d{2}-\d{2})/m)
  if (!match) return true
  const ingested = new Date(match[1])
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return ingested >= cutoff
}

export async function loadRecentMeetings(windowDays = WINDOW_DAYS): Promise<Transcript[]> {
  const dir = join(vaultPath, 'meetings')
  const entries = await readdir(dir, { withFileTypes: true })
  const all = await Promise.all(
    entries
      .filter(e => e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md')
      .map(async e => ({
        filename: e.name,
        content: await readFile(join(dir, e.name), 'utf-8'),
      }))
  )
  return all.filter(t => isWithinWindow(t.content, windowDays))
}

export async function extractMeetingInsights(transcript: Transcript): Promise<MeetingExtract> {
  const prompt = `You are building a personal knowledge wiki from meeting transcripts. Read this meeting and extract what is worth synthesising.

Return ONLY valid JSON with this structure:
{
  "keyPoints": ["3-5 most significant points discussed"],
  "topics": ["main subjects covered"],
  "decisions": ["concrete decisions or conclusions reached"]
}

Focus on substance — decisions made, strategic directions, recurring concerns, technologies discussed. Skip small talk and logistics.`

  const raw = await structureWithSonnet(prompt, transcript.content)
  const cleaned = raw.replace(/\`\`\`json\n?/g, '').replace(/\`\`\`\n?/g, '').trim()
  const parsed = JSON.parse(cleaned)
  return {
    filename: transcript.filename,
    keyPoints: parsed.keyPoints ?? [],
    topics: parsed.topics ?? [],
    decisions: parsed.decisions ?? [],
  }
}

export async function extractThemesFromInsights(extracts: MeetingExtract[]): Promise<Theme[]> {
  const condensed = extracts
    .map(e => `--- ${e.filename} ---\nKey points: ${e.keyPoints.join('; ')}\nTopics: ${e.topics.join(', ')}\nDecisions: ${e.decisions.join('; ')}`)
    .join('\n\n')

  const prompt = `Analyse these extracted meeting insights and identify recurring behavioral and decision patterns across meetings.

Return ONLY a JSON array. Each element must have:
- "theme": short title (5-8 words)
- "slug": kebab-case identifier
- "summary": 2-3 sentences describing the pattern
- "keyInsights": array of exactly 3-5 concrete, specific insights (not generic statements)
- "meetings": array of filenames where this pattern appeared

Identify 2-5 patterns that appear in at least 2 meetings. Only include themes with 3 or more distinct insights. Return [] if fewer than 2 meetings.`

  const raw = await structureWithSonnet(prompt, condensed)
  const cleaned = raw.replace(/\`\`\`json\n?/g, '').replace(/\`\`\`\n?/g, '').trim()
  return JSON.parse(cleaned) as Theme[]
}

export function buildPatternMarkdown(theme: Theme, operation: string): string {
  const insights = theme.keyInsights.map(i => `- ${i}`).join('\n')
  const sources = theme.meetings.map(m => `- [[${m.replace('.md', '')}]]`).join('\n')
  const frontMatter = generateFrontMatter({
    title: theme.theme,
    source: operation,
    source_type: 'manual',
    domain: 'patterns',
    category: 'Synthesised pattern',
    cloud_provider: [],
    tags: ['pattern', operation === 'absorb-pass' ? 'meeting-synthesis' : 'cross-domain-synthesis'],
    ingested_at: today(),
    pattern_type: 'agent',
  })
  return `${frontMatter}\n\n# ${theme.theme}\n\n## Summary\n${theme.summary}\n\n## Key Insights\n${insights}\n\n## Source Meetings\n${sources}\n\n## My Notes\n\n`
}

export async function updateSourceRelated(sourceFilename: string, patternSlug: string): Promise<void> {
  const candidatePaths = [
    join(vaultPath, 'meetings', sourceFilename),
    join(vaultPath, sourceFilename),
  ]
  let filePath: string | null = null
  let content: string | null = null
  for (const p of candidatePaths) {
    try {
      content = await readFile(p, 'utf-8')
      filePath = p
      break
    } catch { /* not found at this path */ }
  }
  if (!filePath || !content) return

  const wikilink = `- [[${patternSlug.replace('.md', '')}]]`
  if (content.includes(wikilink)) return

  if (content.includes('## Related')) {
    await writeMarkdownFile(filePath, content.replace('## Related', `## Related\n${wikilink}`))
  }
}

export async function mergeOrCreatePattern(theme: Theme, outputPath: string, operation: string): Promise<void> {
  let existingContent: string | null = null
  try {
    existingContent = await readFile(outputPath, 'utf-8')
  } catch {
    // new pattern — create fresh
  }

  if (existingContent) {
    const mergePrompt = `You are maintaining a personal knowledge wiki. Merge new insights into this existing pattern article.

Rules:
- Preserve existing insights that remain valid
- Add new insights where they genuinely deepen understanding
- Update the summary only if the overall picture has changed
- Never repeat the same insight twice
- Keep the same YAML frontmatter structure but update ingested_at to today's date: ${today()}
- Maximum 120 lines total

Return the complete updated markdown article, nothing else.`

    const merged = await structureWithSonnet(
      mergePrompt,
      `EXISTING ARTICLE:\n${existingContent}\n\nNEW INSIGHTS THIS WEEK:\n${buildPatternMarkdown(theme, operation)}`
    )
    await writeMarkdownFile(outputPath, merged)
  } else {
    await writeMarkdownFile(outputPath, buildPatternMarkdown(theme, operation))
  }
}

export async function runAbsorbPass(): Promise<void> {
  console.log(`Loading meetings from last ${WINDOW_DAYS} days...`)
  const transcripts = await loadRecentMeetings()

  if (transcripts.length < 2) {
    console.log(`Found ${transcripts.length} recent meeting(s) — need at least 2. Skipping.`)
    return
  }

  console.log(`Pass 1: Extracting insights from ${transcripts.length} meetings...`)
  const extracts: MeetingExtract[] = []
  for (const t of transcripts) {
    try {
      extracts.push(await extractMeetingInsights(t))
    } catch (err) {
      console.warn(`  Skipping ${t.filename}: ${err}`)
    }
  }

  console.log('Pass 2: Synthesising behavioral patterns...')
  const themes = await extractThemesFromInsights(extracts)
  const substantial = themes.filter(t => t.keyInsights.length >= 3)

  if (substantial.length === 0) {
    console.log('No substantial patterns found.')
    return
  }

  console.log(`Found ${substantial.length} pattern(s). Writing...`)
  let saved = 0
  for (const theme of substantial) {
    const filename = `${slugify(theme.slug)}.md`
    const outputPath = join(vaultPath, 'patterns', filename)
    await mergeOrCreatePattern(theme, outputPath, 'absorb-pass')
    for (const sourceFile of theme.meetings) {
      await updateSourceRelated(sourceFile, filename)
    }
    console.log(`  Saved: ${filename}`)
    saved++
  }

  await logIngestion({
    operation: 'absorb-pass',
    source: 'meetings/',
    output: 'patterns/',
    itemsProcessed: saved,
  })

  console.log(`\nDone. ${saved} pattern(s) written. Run "npm run index" to reindex.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runAbsorbPass().catch(err => { console.error(err); process.exit(1) })
}
