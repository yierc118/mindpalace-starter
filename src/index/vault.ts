import { readdir, readFile, writeFile } from 'fs/promises'
import { join, relative, dirname, basename, extname } from 'path'

const SKIP_FILES = new Set(['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', 'log.md', 'README.md'])
const SKIP_DIRS = new Set(['.obsidian', '_sources', 'inbox'])
const LARGE_THRESHOLD = 50

const SECTION_LABELS: Record<string, string> = {
  gcp: 'GCP',
  ai: 'AI',
}

function sectionLabel(dirKey: string): string {
  return dirKey
    .split('/')
    .map(p => SECTION_LABELS[p] ?? (p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' / ')
}

function stemOf(filePath: string): string {
  return basename(filePath, extname(filePath))
}

function extractTitle(content: string, fallback: string): string {
  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/m)
  if (!frontmatterMatch) return fallback
  const titleMatch = frontmatterMatch[1].match(/^title:\s*["']?(.+?)["']?\s*$/m)
  return titleMatch?.[1]?.trim() ?? fallback
}

export async function walkVault(
  vaultPath: string,
  opts: { includeUnderscoreFiles?: boolean } = {}
): Promise<Array<{ absPath: string; relPath: string }>> {
  const results: Array<{ absPath: string; relPath: string }> = []

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        await walk(join(dir, entry.name))
      } else if (entry.name.endsWith('.md')) {
        if (!opts.includeUnderscoreFiles && entry.name.startsWith('_')) continue
        if (SKIP_FILES.has(entry.name)) continue
        const absPath = join(dir, entry.name)
        results.push({ absPath, relPath: relative(vaultPath, absPath) })
      }
    }
  }

  await walk(vaultPath)
  return results
}

export async function buildIndex(vaultPath: string): Promise<void> {
  const files = await walkVault(vaultPath)
  const sections = new Map<string, Array<{ title: string; path: string }>>()

  for (const { absPath, relPath } of files) {
    const content = await readFile(absPath, 'utf-8')
    const title = extractTitle(content, stemOf(absPath))
    const dirKey = dirname(relPath) === '.' ? '' : dirname(relPath)

    if (!sections.has(dirKey)) sections.set(dirKey, [])
    sections.get(dirKey)!.push({ title, path: relPath })
  }

  const lines: string[] = [
    '# Mindpalace Index',
    '',
    `*Auto-updated by indexing scripts. Last updated: ${new Date().toISOString()}*`,
    '',
  ]

  for (const dirKey of [...sections.keys()].sort()) {
    const entries = sections.get(dirKey)!.sort((a, b) => a.title.localeCompare(b.title))
    const label = dirKey ? sectionLabel(dirKey) : 'Root'

    lines.push(`## ${label} (${entries.length} docs)`)

    if (entries.length > LARGE_THRESHOLD) {
      lines.push(`*${entries.length} files. Use \`search_knowledge\` to navigate.*`)
    } else {
      for (const { title, path } of entries) {
        lines.push(`- [${title}](${path})`)
      }
    }
    lines.push('')
  }

  await writeFile(join(vaultPath, '_index.md'), lines.join('\n'), 'utf-8')
  console.log(`✓ _index.md updated (${files.length} docs across ${sections.size} sections)`)
}

export async function buildBacklinks(vaultPath: string): Promise<void> {
  const files = await walkVault(vaultPath, { includeUnderscoreFiles: true })

  // Build stem → relPath map for wikilink resolution (Obsidian-style: match by filename stem)
  const stemMap = new Map<string, string>()
  for (const { absPath, relPath } of files) {
    stemMap.set(stemOf(absPath), relPath)
    // Also index by path-without-extension for [[path/to/Page]] style links
    stemMap.set(relPath.replace(/\.md$/, ''), relPath)
  }

  // target relPath → Set of source relPaths
  const backlinks = new Map<string, Set<string>>()
  const wikilinkRe = /\[\[([^\]|#]+)(?:[|#][^\]]+)?\]\]/g

  for (const { absPath, relPath } of files) {
    const content = await readFile(absPath, 'utf-8')
    let match: RegExpExecArray | null

    while ((match = wikilinkRe.exec(content)) !== null) {
      const linkTarget = match[1].trim()
      const resolved = stemMap.get(linkTarget) ?? null

      if (resolved !== null && resolved !== relPath) {
        if (!backlinks.has(resolved)) backlinks.set(resolved, new Set())
        backlinks.get(resolved)!.add(relPath)
      }
    }
  }

  const output: Record<string, string[]> = {}
  for (const [target, sources] of [...backlinks.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    output[target] = [...sources].sort()
  }

  await writeFile(join(vaultPath, '_backlinks.json'), JSON.stringify(output, null, 2), 'utf-8')
  console.log(`✓ _backlinks.json updated (${Object.keys(output).length} pages have inbound links)`)
}
