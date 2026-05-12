import { YoutubeTranscript } from 'youtube-transcript'
import { google } from 'googleapis'
import { join } from 'path'
import { structureWithHaiku, structureWithSonnet } from '../utils/haiku.js'

interface VideoStructure {
  overview: string
  keyArguments: string[]
  evidence: string[]
  implications: string[]
}
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.js'
import { injectWikilinks } from '../crawl/wikilink.js'
import { logIngestion } from '../utils/logger.js'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

export function extractVideoId(url: string): string {
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ]
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }
  throw new Error(`Could not extract YouTube video ID from URL: ${url}`)
}

export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

function parseIsoDuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!match) return 0
  return (parseInt(match[1] ?? '0') * 3600) +
         (parseInt(match[2] ?? '0') * 60) +
         parseInt(match[3] ?? '0')
}

export interface YoutubeVideo {
  videoId: string
  title: string
  channel: string
  publishedAt: string
  durationSeconds: number
  description: string
  transcriptText: string
}

export async function fetchYoutubeVideo(url: string): Promise<YoutubeVideo> {
  const videoId = extractVideoId(url)
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) throw new Error('Missing required env var: YOUTUBE_API_KEY')

  const youtube = google.youtube({ version: 'v3', auth: apiKey })
  const response = await youtube.videos.list({
    id: [videoId],
    part: ['snippet', 'contentDetails'],
  })

  const item = response.data.items?.[0]
  if (!item) throw new Error(`YouTube video not found: ${videoId}`)
  if (!item.snippet) throw new Error(`YouTube video metadata unavailable for: ${videoId}`)

  const snippet = item.snippet
  const durationIso = item.contentDetails?.duration ?? 'PT0S'

  const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId)
  if (!transcriptItems || transcriptItems.length === 0) {
    throw new Error(`No transcript available for video: ${videoId}. The video may be a live stream or have captions disabled.`)
  }
  const transcriptText = transcriptItems.map(t => t.text).join(' ')

  return {
    videoId,
    title: snippet.title ?? 'Untitled',
    channel: snippet.channelTitle ?? 'Unknown',
    publishedAt: (snippet.publishedAt ?? '').split('T')[0],
    durationSeconds: parseIsoDuration(durationIso),
    description: snippet.description ?? '',
    transcriptText,
  }
}

async function generateTags(title: string, transcript: string): Promise<string[]> {
  const prompt = `Return ONLY a JSON array of 5-8 lowercase kebab-case tags for this video.
Cover: main topics, key technologies, speaker/company if notable, domain (e.g. ai, fintech, product).
Example: ["claude-code","agentic-ai","developer-tools","anthropic","software-engineering"]`
  try {
    const raw = await structureWithHaiku(prompt, `${title}\n\n${transcript.slice(0, 3000)}`)
    const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    return JSON.parse(cleaned) as string[]
  } catch {
    return []
  }
}

export async function ingestYoutube(url: string, domain = 'general'): Promise<string> {
  const video = await fetchYoutubeVideo(url)
  const [tags, structured] = await Promise.all([
    generateTags(video.title, video.transcriptText),
    (async (): Promise<VideoStructure> => {
      const prompt = `Analyse this YouTube video transcript and extract structured knowledge.
Return ONLY valid JSON:
{
  "overview": "2-3 sentences: what this video covers and why it matters",
  "keyArguments": ["central claims or insights presented"],
  "evidence": ["concrete examples, demos, or data points shown"],
  "implications": ["what this means in practice"]
}`
      try {
        const raw = await structureWithSonnet(prompt, video.transcriptText.slice(0, 12000))
        const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
        return JSON.parse(cleaned) as VideoStructure
      } catch {
        return { overview: '', keyArguments: [], evidence: [], implications: [] }
      }
    })(),
  ])

  const frontMatter = generateFrontMatter({
    title: video.title,
    source: url,
    source_type: 'video',
    domain,
    category: 'YouTube video',
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
    tags,
    ingested_at: today(),
    channel: video.channel,
    published_at: video.publishedAt,
    duration_seconds: video.durationSeconds,
  })

  const body = [
    `# ${video.title}`,
    `**Channel:** ${video.channel}  **Published:** ${video.publishedAt}  **Duration:** ${formatDuration(video.durationSeconds)}`,
    structured.overview ? `## Overview\n${structured.overview}` : '',
    structured.keyArguments?.length ? `## Key Arguments\n${structured.keyArguments.map(a => `- ${a}`).join('\n')}` : '',
    structured.evidence?.length ? `## Evidence & Examples\n${structured.evidence.map(e => `- ${e}`).join('\n')}` : '',
    structured.implications?.length ? `## Implications\n${structured.implications.map(i => `- ${i}`).join('\n')}` : '',
    `## My Notes\n`,
    `## Related\n`,
    `## Full Transcript\n${injectWikilinks(video.transcriptText)}`,
  ].filter(Boolean).join('\n\n')

  const outputPath = domain === 'gcp'
    ? join(vaultPath, domain, 'video', `${slugify(video.title)}.md`)
    : join(vaultPath, domain, `${slugify(video.title)}.md`)
  await writeMarkdownFile(outputPath, `${frontMatter}\n\n${body}\n`)

  await logIngestion({
    operation: 'youtube-ingest',
    source: url,
    output: outputPath,
    itemsProcessed: 1,
  })

  return outputPath
}
