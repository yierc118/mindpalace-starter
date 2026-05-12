import FirecrawlApp from '@mendable/firecrawl-js'
import { join } from 'path'
import { writeMarkdownFile, generateFrontMatter, slugify, today } from '../utils/markdown.ts'
import { injectWikilinks } from './wikilink.ts'
import { logIngestion } from '../utils/logger.ts'

const GCP_ARCH_URL = 'https://cloud.google.com/architecture'
const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

interface CrawledPage {
  url: string
  markdown: string
  metadata: {
    title?: string
    description?: string
    sourceURL?: string
  }
}

async function crawlGcpArchitectureCenter(): Promise<void> {
  const apiKey = process.env.FIRECRAWL_API_KEY
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY is not set in environment')

  const app = new FirecrawlApp({ apiKey })

  console.log('Starting crawl of GCP Architecture Center...')

  const crawlResult = await app.crawlUrl(GCP_ARCH_URL, {
    limit: 500,
    scrapeOptions: {
      formats: ['markdown'],
      onlyMainContent: true,
    }
  })

  if (!crawlResult.success) {
    throw new Error(`Crawl failed: ${crawlResult.error}`)
  }

  const pages = crawlResult.data as CrawledPage[]
  console.log(`Crawled ${pages.length} pages`)

  let saved = 0
  for (const page of pages) {
    try {
      const pageUrl = page.url ?? page.metadata?.sourceURL
      const pageMarkdown = page.markdown ?? ''
      if (!pageMarkdown.trim()) continue
      // skip non-English localized pages
      if (pageUrl && /[?&]hl=/.test(pageUrl) && !/[?&]hl=en(&|$)/.test(pageUrl)) continue

      const title = page.metadata?.title ?? 'Untitled'
      const slug = slugify(title)
      const outputPath = join(vaultPath, 'gcp', 'web', `${slug}.md`)

      const contentWithWikilinks = injectWikilinks(pageMarkdown)

      const frontMatter = generateFrontMatter({
        title,
        source: pageUrl,
        source_type: 'web',
        domain: 'gcp',
        category: inferCategory(pageUrl ?? ''),
        cloud_provider: ['gcp'],
        tags: extractTags(pageMarkdown),
        ingested_at: today(),
      })

      const fullContent = `${frontMatter}\n\n# ${title}\n\n${contentWithWikilinks}`
      await writeMarkdownFile(outputPath, fullContent)
      saved++
    } catch (error) {
      console.error(`Failed to save page ${page.url}: ${error}`)
    }
  }

  await logIngestion({
    operation: 'web-crawl',
    source: GCP_ARCH_URL,
    output: 'mindpalace/gcp/web/',
    itemsProcessed: saved,
  })

  console.log(`Saved ${saved} pages to mindpalace/gcp/web/`)
}

function inferCategory(url: string): string {
  const segments = url.replace('https://cloud.google.com/architecture/', '').split('/')
  const categoryMap: Record<string, string> = {
    'ai-ml': 'AI and ML',
    'application-development': 'Application development',
    'big-data-analytics': 'Big data and analytics',
    'databases': 'Databases',
    'hybrid-multicloud': 'Hybrid and multicloud',
    'migration': 'Migration',
    'monitoring': 'Monitoring and logging',
    'networking': 'Networking',
    'reliability': 'Reliability and DR',
    'security': 'Security and compliance',
  }
  return categoryMap[segments[0]] ?? 'General'
}

function extractTags(markdown: string): string[] {
  const serviceMatches = markdown.match(/\b(BigQuery|Pub\/Sub|Cloud Run|Cloud Storage|Dataflow|Vertex AI|GKE|Firestore|Cloud SQL|Spanner)\b/g)
  return [...new Set(serviceMatches?.map(s => s.toLowerCase().replace(/\//g, '-').replace(/\s+/g, '-')) ?? [])]
    .slice(0, 10)
}

crawlGcpArchitectureCenter().catch(err => {
  console.error(err)
  process.exit(1)
})
