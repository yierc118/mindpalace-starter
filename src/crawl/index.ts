import FirecrawlApp from '@mendable/firecrawl-js'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { writeMarkdownFile, generateFrontMatter, slugify, today } from '../utils/markdown.ts'
import { logIngestion } from '../utils/logger.ts'
import { loadConfig } from '../utils/config.ts'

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

async function crawlSite(): Promise<void> {
  const config = loadConfig()

  if (!config.crawl) {
    console.log('No crawl config found in mindpalace.config.json.')
    console.log('Add a "crawl" block with url, domain, and limit to enable this command.')
    console.log('Example:')
    console.log('  "crawl": { "url": "https://docs.example.com", "domain": "ai", "limit": 500 }')
    return
  }

  const { url: crawlUrl, domain, limit } = config.crawl

  const apiKey = process.env.FIRECRAWL_API_KEY
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY is not set in environment')

  const app = new FirecrawlApp({ apiKey })

  console.log(`Starting crawl of ${crawlUrl} into domain "${domain}"...`)

  const crawlResult = await app.crawlUrl(crawlUrl, {
    limit,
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

  // Crawled content goes into domain/web/ to avoid flooding the domain root with hundreds of files
  const outputDir = join(vaultPath, domain, 'web')

  let saved = 0
  for (const page of pages) {
    try {
      const pageUrl = page.url ?? page.metadata?.sourceURL
      const pageMarkdown = page.markdown ?? ''
      if (!pageMarkdown.trim()) continue

      const title = page.metadata?.title ?? 'Untitled'
      const slug = slugify(title)
      const outputPath = join(outputDir, `${slug}.md`)

      const frontMatter = generateFrontMatter({
        title,
        source: pageUrl,
        source_type: 'web',
        domain,
        category: 'General',
        cloud_provider: [],
        tags: [],
        ingested_at: today(),
      })

      const fullContent = `${frontMatter}\n\n# ${title}\n\n${pageMarkdown}`
      await writeMarkdownFile(outputPath, fullContent)
      saved++
    } catch (error) {
      console.error(`Failed to save page ${page.url}: ${error}`)
    }
  }

  await logIngestion({
    operation: 'web-crawl',
    source: crawlUrl,
    output: `${domain}/web/`,
    itemsProcessed: saved,
  })

  console.log(`Saved ${saved} pages to ${domain}/web/`)
}

crawlSite().catch(err => {
  console.error(err)
  process.exit(1)
})
