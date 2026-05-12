import { copyFile } from 'fs/promises'
import { join, basename } from 'path'
import { describeImageWithHaiku } from '../utils/haiku.ts'
import { generateFrontMatter, slugify, today, writeMarkdownFile } from '../utils/markdown.ts'
import { logIngestion } from '../utils/logger.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

const IMAGE_PROMPT = `You are analysing an architecture diagram or technical image for a knowledge base.
Describe what you see as JSON with no other text:
{
  "title": "concise descriptive title for this image",
  "summary": "2-3 sentences describing what this shows",
  "components": [{"name": "component name", "role": "what it does"}],
  "dataFlow": "describe how data or control moves through the system",
  "technologies": ["list", "of", "technologies", "or", "services", "visible"],
  "tags": ["tag1", "tag2"],
  "category": "one of: AI and ML, Strategy, Research, Business, Product, Engineering, General"
}`

export async function ingestImage(imagePath: string, domain: string): Promise<string> {
  const description = await describeImageWithHaiku(imagePath, IMAGE_PROMPT)

  interface ImageStructure {
    title: string
    summary: string
    components: Array<{ name: string; role: string }>
    dataFlow: string
    technologies: string[]
    tags: string[]
    category: string
  }

  const structured = JSON.parse(description) as ImageStructure

  const componentsList = structured.components
    .map(c => `- **${c.name}** — ${c.role}`)
    .join('\n')

  const body = `## Summary\n${structured.summary}\n\n## Data Flow\n${structured.dataFlow}\n\n## Components\n${componentsList}`

  const frontMatter = generateFrontMatter({
    title: structured.title,
    source: imagePath,
    source_type: 'image',
    domain,
    category: structured.category,
    cloud_provider: [],
    tags: structured.tags,
    ingested_at: today(),
  })

  const markdown = `${frontMatter}\n\n# ${structured.title}\n\n${body}\n\n## Source Image\n![](_sources/images/${basename(imagePath)})\n`
  const slug = slugify(structured.title)
  const outputPath = join(vaultPath, domain, `${slug}.md`)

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
