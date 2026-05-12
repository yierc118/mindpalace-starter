import chokidar from 'chokidar'
import { join, extname, relative, dirname } from 'path'
import { unlink as unlinkFile } from 'fs/promises'
import { ingestPdf } from './pdf.ts'
import { ingestImage } from './image.ts'
import { loadConfig } from '../utils/config.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'
const inboxPath = join(vaultPath, 'inbox')

const config = loadConfig()
const VALID_DOMAINS = new Set(config.domains)
const DEFAULT_DOMAIN = config.defaultDomain

const PDF_EXTENSIONS = new Set(['.pdf'])
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

function domainFromPath(filePath: string): string {
  const rel = relative(inboxPath, filePath)
  const subdir = dirname(rel)
  if (subdir !== '.' && VALID_DOMAINS.has(subdir)) return subdir
  return DEFAULT_DOMAIN
}

async function handleNewFile(filePath: string): Promise<void> {
  const ext = extname(filePath).toLowerCase()
  if (filePath.endsWith('.gitkeep')) return

  const domain = domainFromPath(filePath)

  try {
    if (PDF_EXTENSIONS.has(ext)) {
      console.log(`Processing PDF: ${filePath} → ${domain}/`)
      const outputPath = await ingestPdf(filePath, domain)
      await unlinkFile(filePath)
      console.log(`Saved to: ${outputPath}`)
    } else if (IMAGE_EXTENSIONS.has(ext)) {
      console.log(`Processing image: ${filePath} → ${domain}/`)
      const outputPath = await ingestImage(filePath, domain)
      await unlinkFile(filePath)
      console.log(`Saved to: ${outputPath}`)
    } else {
      console.log(`Skipping unsupported file type: ${filePath}`)
    }
  } catch (error) {
    console.error(`Failed to process ${filePath}: ${error}`)
  }
}

console.log(`Watching inbox/ for new files: ${inboxPath}`)
console.log('Drop files into a domain subfolder:')
for (const domain of config.domains) {
  console.log(`  inbox/${domain}/  → ${domain}/`)
}
console.log(`  inbox/           → ${DEFAULT_DOMAIN}/ (default fallback)\n`)

const watcher = chokidar.watch(inboxPath, {
  persistent: true,
  ignoreInitial: false,
  awaitWriteFinish: { stabilityThreshold: 1000, pollInterval: 200 },
})

watcher.on('add', handleNewFile)
watcher.on('error', err => console.error(`Watcher error: ${err}`))
