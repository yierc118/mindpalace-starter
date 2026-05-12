import { copyFile } from 'fs/promises'
import { join, basename } from 'path'
import { describeImageWithHaiku } from '../utils/haiku.ts'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.ts'
import { injectWikilinks } from '../crawl/wikilink.ts'
import { logIngestion } from '../utils/logger.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

const IMAGE_PROMPT = `You are analysing an architecture diagram for a technical knowledge base.
Describe what you see as JSON with no other text:
{
  "title": "concise descriptive title for this architecture",
  "summary": "2-3 sentences describing what this architecture does",
  "components": [{"name": "component name", "role": "what it does"}],
  "dataFlow": "describe how data moves through the system",
  "gcpServices": ["list", "of", "GCP", "services", "visible"],
  "tags": ["tag1", "tag2"],
  "category": "one of: AI and ML, Application development, Big data and analytics, Databases, Networking, Security and compliance, General"
}`

export async function ingestImage(imagePath: string, domain: string = 'gcp'): Promise<string> {
  const description = await describeImageWithHaiku(imagePath, IMAGE_PROMPT)

  interface ImageStructure {
    title: string
    summary: string
    components: Array<{ name: string; role: string }>
    dataFlow: string
    gcpServices: string[]
    tags: string[]
    category: string
  }

  const structured = JSON.parse(description) as ImageStructure

  const componentsList = structured.components
    .map(c => `- **${c.name}** — ${c.role}`)
    .join('\n')

  const body = `## Summary\n${structured.summary}\n\n## Data Flow\n${structured.dataFlow}\n\n## Components\n${componentsList}`
  const bodyWithLinks = injectWikilinks(body)

  const frontMatter = generateFrontMatter({
    title: structured.title,
    source: imagePath,
    source_type: 'image',
    domain,
    category: structured.category,
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
    tags: structured.tags,
    ingested_at: today(),
  })

  const markdown = `${frontMatter}\n\n# ${structured.title}\n\n${bodyWithLinks}\n\n## Source Image\n![](_sources/images/${basename(imagePath)})\n`
  const slug = slugify(structured.title)
  const outputPath = domain === 'gcp'
    ? join(vaultPath, domain, 'images', `${slug}.md`)
    : join(vaultPath, domain, `${slug}.md`)

  await writeMarkdownFile(outputPath, markdown)

  // Copy image to _sources/images/
  const sourcesDest = join(vaultPath, '_sources', 'images', basename(imagePath))
  await copyFile(imagePath, sourcesDest)

  await logIngestion({
    operation: 'image-ingest',
    source: imagePath,
    output: outputPath,
    itemsProcessed: 1,
  })

  return outputPath
}
