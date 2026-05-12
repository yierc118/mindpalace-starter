import { readFile, copyFile } from 'fs/promises'
import { join, basename } from 'path'
import { structureWithSonnet } from '../utils/haiku.ts'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.ts'
import { injectWikilinks } from '../crawl/wikilink.ts'
import { logIngestion } from '../utils/logger.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

interface StructuredPdf {
  title: string
  overview: string
  keyArguments: string[]
  evidence: string[]
  implications: string[]
  tags: string[]
  category: string
}

export function buildPdfMarkdown(params: {
  structured: StructuredPdf
  sourcePath: string
  domain: string
}): string {
  const { structured, sourcePath, domain } = params

  const summaryWithLinks = injectWikilinks(structured.overview)
  const keyArgumentsList = structured.keyArguments.map(p => `- ${injectWikilinks(p)}`).join('\n')
  const evidenceList = (structured.evidence ?? []).map(e => `- ${injectWikilinks(e)}`).join('\n')
  const implicationsList = (structured.implications ?? []).map(i => `- ${injectWikilinks(i)}`).join('\n')

  const body = [
    `## Overview\n${summaryWithLinks}`,
    `## Key Arguments\n${keyArgumentsList}`,
    structured.evidence?.length ? `## Evidence & Examples\n${evidenceList}` : '',
    `## Implications\n${implicationsList}`,
    `## My Notes\n`,
    `## Related\n`,
  ].filter(Boolean).join('\n\n')

  const frontMatter = generateFrontMatter({
    title: structured.title,
    source: sourcePath,
    source_type: 'pdf',
    domain,
    category: structured.category,
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
    tags: structured.tags,
    ingested_at: today(),
  })

  return `${frontMatter}\n\n# ${structured.title}\n\n${body}\n`
}

export async function ingestPdf(pdfPath: string, domain: string = 'gcp'): Promise<string> {
  // pdf-parse exports a default function: pdfParse(buffer) => Promise<{text, numpages, ...}>
  const { default: pdfParse } = await import('pdf-parse')
  const buffer = await readFile(pdfPath)
  const result = await pdfParse(buffer)
  const rawText = result.text.slice(0, 12000) // Sonnet handles more tokens than Haiku

  const structurePrompt = `You are structuring a technical document for a knowledge base.
Extract the following as JSON with no other text:
{
  "title": "document title",
  "overview": "2-3 sentences: what this is and why it matters",
  "keyArguments": ["the central claims or findings, specifically stated"],
  "evidence": ["concrete examples, data points, or case studies cited"],
  "implications": ["what this means in practice or what it changes"],
  "tags": ["tag1", "tag2"],
  "category": "one of: AI and ML, Application development, Big data and analytics, Databases, Networking, Security and compliance, Fintech, General"
}`

  const raw = await structureWithSonnet(structurePrompt, rawText)
  const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
  const structured = JSON.parse(cleaned) as StructuredPdf

  const markdown = buildPdfMarkdown({ structured, sourcePath: pdfPath, domain })
  const slug = slugify(structured.title)
  // gcp keeps domain/pdfs/ subfolder; all other domains go flat to domain/
  const outputPath = domain === 'gcp'
    ? join(vaultPath, domain, 'pdfs', `${slug}.md`)
    : join(vaultPath, domain, `${slug}.md`)

  await writeMarkdownFile(outputPath, markdown)

  // Move original PDF to _sources/pdfs/
  const sourcesDest = join(vaultPath, '_sources', 'pdfs', basename(pdfPath))
  await copyFile(pdfPath, sourcesDest)

  await logIngestion({
    operation: 'pdf-ingest',
    source: pdfPath,
    output: outputPath,
    itemsProcessed: 1,
  })

  return outputPath
}
