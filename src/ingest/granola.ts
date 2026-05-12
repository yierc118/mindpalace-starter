import { join } from 'path'
import { structureWithHaiku } from '../utils/haiku.js'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.js'
import { logIngestion } from '../utils/logger.js'
import { loadConfig } from '../utils/config.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

export interface GranolaTranscript {
  title: string
  date: string       // ISO date string e.g. "2026-05-06"
  participants: string[]
  rawTranscript: string
  summary?: string
}

async function structureSummary(title: string, summary: string, rawTranscript: string): Promise<string> {
  const prompt = `Convert this meeting summary into structured markdown with 2-4 ### sections (named after the key topics), each with bullet points. Output ONLY the markdown, no intro text, no code fences.`
  const context = `Title: ${title}\n\nSummary: ${summary}\n\nTranscript excerpt: ${rawTranscript.slice(0, 1500)}`
  try {
    const raw = await structureWithHaiku(prompt, context)
    return raw.replace(/```markdown\n?/g, '').replace(/```\n?/g, '').trim()
  } catch {
    return summary
  }
}

async function generateMeetingTags(transcript: GranolaTranscript): Promise<string[]> {
  const prompt = `Return ONLY a JSON array of 3-5 lowercase kebab-case tags for this meeting.
Cover: main topics, key decisions, technologies or products discussed. Do NOT include "meeting" or "transcript".
Example: ["product-strategy","ai-tooling","quarterly-planning"]`
  const context = [
    transcript.title,
    transcript.summary ?? '',
    transcript.rawTranscript.slice(0, 2000),
  ].join('\n\n')
  try {
    const raw = await structureWithHaiku(prompt, context)
    const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    return JSON.parse(cleaned) as string[]
  } catch {
    return []
  }
}

export async function formatGranolaTranscript(transcript: GranolaTranscript): Promise<string> {
  const participantList = transcript.participants.map(p => `- ${p}`).join('\n')
  const [contentTags, structuredSummary] = await Promise.all([
    generateMeetingTags(transcript),
    transcript.summary ? structureSummary(transcript.title, transcript.summary, transcript.rawTranscript) : Promise.resolve(''),
  ])

  const config = loadConfig()
  const meetingsDomain = config.domains.includes('meetings') ? 'meetings' : config.defaultDomain

  const frontMatter = generateFrontMatter({
    title: transcript.title,
    source: 'granola',
    source_type: 'meeting',
    domain: meetingsDomain,
    category: 'Meeting transcript',
    cloud_provider: [],
    tags: ['meeting', 'transcript', ...contentTags],
    ingested_at: today(),
  })

  return `${frontMatter}\n\n# ${transcript.title}\n\n**Date:** ${transcript.date}  \n**Participants:**\n${participantList}\n\n${structuredSummary ? `## Summary\n\n${structuredSummary}\n\n` : ''}## Transcript\n${transcript.rawTranscript}\n`
}

export async function saveGranolaTranscript(transcript: GranolaTranscript): Promise<string> {
  const markdown = await formatGranolaTranscript(transcript)
  const slug = `${transcript.date}-${slugify(transcript.title)}`
  const config = loadConfig()
  const meetingsDomain = config.domains.includes('meetings') ? 'meetings' : config.defaultDomain
  const outputPath = join(vaultPath, meetingsDomain, `${slug}.md`)

  await writeMarkdownFile(outputPath, markdown)
  await logIngestion({
    operation: 'granola-ingest',
    source: `granola:${transcript.title}`,
    output: outputPath,
    itemsProcessed: 1,
  })

  return outputPath
}

