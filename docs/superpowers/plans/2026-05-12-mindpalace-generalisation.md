# Mindpalace Starter Generalisation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove all personal and GCP-specific hardcoding so any user can fork, configure domains via `mindpalace.config.json`, and have a working knowledge base without editing source code.

**Architecture:** A new `src/utils/config.ts` module exports `loadConfig()` and `parseConfig()` — all scripts import from there instead of hardcoding domain names. Ingestion output paths collapse to a flat `domain/filename.md` pattern. The crawl command reads target URL and domain from config. Vault docs and README are fully rewritten to be generic.

**Tech Stack:** TypeScript (ESM), Node.js 20+, vitest, existing project dependencies unchanged.

---

## File Map

| Status | Path | Change |
|--------|------|--------|
| Create | `src/utils/config.ts` | `parseConfig()` + `loadConfig()` |
| Create | `mindpalace.config.example.json` | Example config committed to repo |
| Create | `mindpalace.config.json` | User's actual config (gitignored) |
| Modify | `.gitignore` | Add `mindpalace.config.json` |
| Create | `tests/utils/config.test.ts` | Tests for config parsing |
| Modify | `src/ingest/watcher.ts` | Domains + default from config |
| Modify | `src/ingest/pdf.ts` | Flat output path, remove GCP branch |
| Modify | `src/ingest/image.ts` | Flat output, `technologies` field |
| Modify | `src/ingest/youtube.ts` | Flat output path |
| Modify | `src/ingest/granola.ts` | Domain from config |
| Modify | `src/crawl/index.ts` | Generic crawl from config |
| Modify | `src/scheduler/jobs/crawl.ts` | Rename `gcp-crawl` → `web-crawl` |
| Modify | `src/scheduler/index.ts` | Update log string |
| Modify | `src/synthesize/index.ts` | Domains + window from config |
| Modify | `src/index/vault.ts` | Remove `SECTION_LABELS` |
| Modify | `src/mcp/server.ts` | Flat output paths, default domain from config |
| Rewrite | `mindpalace/AGENTS.md` | Generic structure, no GCP paths |
| Modify | `mindpalace/CLAUDE.md` | Remove GCP refs |
| Rewrite | `mindpalace/GEMINI.md` | Remove GCP refs + hardcoded vault path |
| Rewrite | `README.md` | Full setup guide |

---

## Task 1: Config utility — `src/utils/config.ts`

**Files:**
- Create: `src/utils/config.ts`
- Create: `tests/utils/config.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/utils/config.test.ts
import { describe, it, expect } from 'vitest'
import { parseConfig } from '../../src/utils/config.ts'

const validConfig = {
  domains: ['ai', 'work', 'meetings'],
  defaultDomain: 'general',
  synthesize: { inputDomains: ['meetings', 'ai'], windowDays: 30 },
}

describe('parseConfig', () => {
  it('returns a valid config from a well-formed JSON string', () => {
    const result = parseConfig(JSON.stringify(validConfig))
    expect(result.domains).toEqual(['ai', 'work', 'meetings'])
    expect(result.defaultDomain).toBe('general')
    expect(result.synthesize.inputDomains).toEqual(['meetings', 'ai'])
    expect(result.synthesize.windowDays).toBe(30)
    expect(result.crawl).toBeUndefined()
  })

  it('parses optional crawl block when present', () => {
    const withCrawl = { ...validConfig, crawl: { url: 'https://docs.example.com', domain: 'ai', limit: 200 } }
    const result = parseConfig(JSON.stringify(withCrawl))
    expect(result.crawl?.url).toBe('https://docs.example.com')
    expect(result.crawl?.domain).toBe('ai')
    expect(result.crawl?.limit).toBe(200)
  })

  it('throws if domains is missing', () => {
    const bad = { ...validConfig, domains: undefined }
    expect(() => parseConfig(JSON.stringify(bad))).toThrow('"domains"')
  })

  it('throws if domains is empty', () => {
    const bad = { ...validConfig, domains: [] }
    expect(() => parseConfig(JSON.stringify(bad))).toThrow('"domains"')
  })

  it('throws if defaultDomain is missing', () => {
    const bad = { ...validConfig, defaultDomain: undefined }
    expect(() => parseConfig(JSON.stringify(bad))).toThrow('"defaultDomain"')
  })

  it('throws if synthesize block is missing', () => {
    const bad = { domains: ['ai'], defaultDomain: 'general' }
    expect(() => parseConfig(JSON.stringify(bad))).toThrow('"synthesize"')
  })

  it('throws if synthesize.windowDays is not a number', () => {
    const bad = { ...validConfig, synthesize: { inputDomains: ['ai'], windowDays: 'thirty' } }
    expect(() => parseConfig(JSON.stringify(bad))).toThrow('"synthesize.windowDays"')
  })

  it('throws on invalid JSON', () => {
    expect(() => parseConfig('not json')).toThrow()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/utils/config.test.ts
```
Expected: all tests FAIL with "Cannot find module" or similar.

- [ ] **Step 3: Implement `src/utils/config.ts`**

```typescript
import { readFileSync } from 'fs'
import { join } from 'path'

export interface CrawlConfig {
  url: string
  domain: string
  limit: number
}

export interface SynthesizeConfig {
  inputDomains: string[]
  windowDays: number
}

export interface MindpalaceConfig {
  domains: string[]
  defaultDomain: string
  synthesize: SynthesizeConfig
  crawl?: CrawlConfig
}

export function parseConfig(raw: string): MindpalaceConfig {
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(raw)
  } catch {
    throw new Error('mindpalace.config.json is not valid JSON')
  }

  if (!Array.isArray(obj.domains) || (obj.domains as unknown[]).length === 0) {
    throw new Error('mindpalace.config.json: "domains" must be a non-empty array of strings')
  }
  if (typeof obj.defaultDomain !== 'string') {
    throw new Error('mindpalace.config.json: "defaultDomain" must be a string')
  }
  if (!obj.synthesize || typeof obj.synthesize !== 'object') {
    throw new Error('mindpalace.config.json: "synthesize" block is required')
  }
  const synth = obj.synthesize as Record<string, unknown>
  if (!Array.isArray(synth.inputDomains)) {
    throw new Error('mindpalace.config.json: "synthesize.inputDomains" must be an array')
  }
  if (typeof synth.windowDays !== 'number') {
    throw new Error('mindpalace.config.json: "synthesize.windowDays" must be a number')
  }

  let crawl: CrawlConfig | undefined
  if (obj.crawl) {
    const c = obj.crawl as Record<string, unknown>
    if (typeof c.url !== 'string' || typeof c.domain !== 'string' || typeof c.limit !== 'number') {
      throw new Error('mindpalace.config.json: crawl block requires url (string), domain (string), limit (number)')
    }
    crawl = { url: c.url, domain: c.domain, limit: c.limit }
  }

  return {
    domains: obj.domains as string[],
    defaultDomain: obj.defaultDomain,
    synthesize: {
      inputDomains: synth.inputDomains as string[],
      windowDays: synth.windowDays,
    },
    crawl,
  }
}

let _cached: MindpalaceConfig | null = null

export function loadConfig(): MindpalaceConfig {
  if (_cached) return _cached
  const configPath = join(process.cwd(), 'mindpalace.config.json')
  let raw: string
  try {
    raw = readFileSync(configPath, 'utf-8')
  } catch {
    throw new Error(
      'Could not read mindpalace.config.json. Copy mindpalace.config.example.json → mindpalace.config.json and fill it in.'
    )
  }
  _cached = parseConfig(raw)
  return _cached
}

/** Reset the cached config. Only for use in tests. */
export function _resetConfigCache(): void {
  _cached = null
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/utils/config.test.ts
```
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/config.ts tests/utils/config.test.ts
git commit -m "feat: add config utility with parseConfig and loadConfig"
```

---

## Task 2: Config example files + gitignore

**Files:**
- Create: `mindpalace.config.example.json`
- Create: `mindpalace.config.json`
- Modify: `.gitignore`

- [ ] **Step 1: Create `mindpalace.config.example.json`**

```json
{
  "domains": ["ai", "work", "personal", "meetings"],
  "defaultDomain": "general",
  "synthesize": {
    "inputDomains": ["meetings", "ai", "work"],
    "windowDays": 30
  },
  "crawl": {
    "url": "https://docs.example.com",
    "domain": "ai",
    "limit": 500
  }
}
```

- [ ] **Step 2: Create `mindpalace.config.json`** (user's local copy — same content to start)

Copy `mindpalace.config.example.json` to `mindpalace.config.json` and customise as needed.

- [ ] **Step 3: Add to `.gitignore`**

Open `.gitignore` and append:
```
mindpalace.config.json
```

- [ ] **Step 4: Verify config is ignored**

```bash
git status
```
Expected: `mindpalace.config.json` does NOT appear in the untracked files list. `mindpalace.config.example.json` should appear as a new file.

- [ ] **Step 5: Commit**

```bash
git add mindpalace.config.example.json .gitignore
git commit -m "feat: add mindpalace.config.example.json and gitignore user config"
```

---

## Task 3: Generalise `src/ingest/watcher.ts`

**Files:**
- Modify: `src/ingest/watcher.ts`

- [ ] **Step 1: Replace hardcoded domains with config**

Replace the entire file content with:

```typescript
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
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
npx tsc --noEmit
```
Expected: no errors relating to `watcher.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/ingest/watcher.ts
git commit -m "feat: watcher reads domains and default from config"
```

---

## Task 4: Flat output paths in ingest scripts

**Files:**
- Modify: `src/ingest/pdf.ts`
- Modify: `src/ingest/image.ts`
- Modify: `src/ingest/youtube.ts`
- Modify: `src/ingest/granola.ts`

### pdf.ts

- [ ] **Step 1: Update `buildPdfMarkdown` — remove `cloud_provider` GCP branch**

In `src/ingest/pdf.ts`, find the `generateFrontMatter` call inside `buildPdfMarkdown` and replace:
```typescript
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
```
with:
```typescript
    cloud_provider: [],
```

Also generalise the category list in the extraction prompt — find:
```
  "category": "one of: AI and ML, Application development, Big data and analytics, Databases, Networking, Security and compliance, Fintech, General"
```
Replace with:
```
  "category": "one of: AI and ML, Strategy, Research, Business, Product, Engineering, General"
```

Also remove the import of `injectWikilinks` from wikilink.ts (it was GCP-specific auto-linking). In `pdf.ts`, find:
```typescript
import { injectWikilinks } from '../crawl/wikilink.ts'
```
Delete that line. Then remove the three `injectWikilinks(...)` calls in `buildPdfMarkdown`:
- `const summaryWithLinks = injectWikilinks(structured.overview)` → `const summaryWithLinks = structured.overview`
- `injectWikilinks(p)` in keyArgumentsList → `p`
- `injectWikilinks(e)` in evidenceList → `e`
- `injectWikilinks(i)` in implicationsList → `i`

- [ ] **Step 2: Update `ingestPdf` — flat output path**

In `ingestPdf`, replace:
```typescript
  const outputPath = domain === 'gcp'
    ? join(vaultPath, domain, 'pdfs', `${slug}.md`)
    : join(vaultPath, domain, `${slug}.md`)
```
with:
```typescript
  const outputPath = join(vaultPath, domain, `${slug}.md`)
```

Also change the default parameter:
```typescript
export async function ingestPdf(pdfPath: string, domain: string = 'gcp'): Promise<string> {
```
to:
```typescript
export async function ingestPdf(pdfPath: string, domain: string): Promise<string> {
```

### image.ts

- [ ] **Step 3: Update image extraction prompt + output path**

In `src/ingest/image.ts`, replace the `IMAGE_PROMPT` constant:
```typescript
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
```

Update the `ImageStructure` interface — rename `gcpServices` to `technologies`:
```typescript
  interface ImageStructure {
    title: string
    summary: string
    components: Array<{ name: string; role: string }>
    dataFlow: string
    technologies: string[]
    tags: string[]
    category: string
  }
```

Update the `generateFrontMatter` call — replace:
```typescript
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
```
with:
```typescript
    cloud_provider: [],
```

Replace the output path logic:
```typescript
  const outputPath = domain === 'gcp'
    ? join(vaultPath, domain, 'images', `${slug}.md`)
    : join(vaultPath, domain, `${slug}.md`)
```
with:
```typescript
  const outputPath = join(vaultPath, domain, `${slug}.md`)
```

Change the default parameter:
```typescript
export async function ingestImage(imagePath: string, domain: string = 'gcp'): Promise<string> {
```
to:
```typescript
export async function ingestImage(imagePath: string, domain: string): Promise<string> {
```

Also remove the `injectWikilinks` import and usage in image.ts:
```typescript
// Remove this import:
import { injectWikilinks } from '../crawl/wikilink.ts'
// Remove bodyWithLinks, replace with body directly in writeMarkdownFile call
```
Replace `const bodyWithLinks = injectWikilinks(body)` + usage of `bodyWithLinks` with just `body`.

### youtube.ts

- [ ] **Step 4: Update youtube output path**

In `src/ingest/youtube.ts`, find and replace `cloud_provider`:
```typescript
    cloud_provider: domain === 'gcp' ? ['gcp'] : [],
```
→
```typescript
    cloud_provider: [],
```

Replace the output path logic (search for the `domain === 'gcp'` ternary in `ingestYoutube`) with:
```typescript
  const outputPath = join(vaultPath, domain, `${slug}.md`)
```

Remove the `injectWikilinks` import and usages from `youtube.ts`.

### granola.ts

- [ ] **Step 5: Update granola domain to read from config**

In `src/ingest/granola.ts`, add import at the top:
```typescript
import { loadConfig } from '../utils/config.ts'
```

Find the hardcoded `domain: 'meetings'` in the frontmatter and replace:
```typescript
  const config = loadConfig()
  const meetingsDomain = config.domains.includes('meetings') ? 'meetings' : config.defaultDomain
```

Update the `generateFrontMatter` call to use `meetingsDomain` instead of `'meetings'`, and update the output path:
```typescript
  const outputPath = join(vaultPath, meetingsDomain, `${slug}.md`)
```

- [ ] **Step 6: Verify no TypeScript errors**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 7: Run existing ingest tests**

```bash
npx vitest run tests/ingest/
```
Expected: PASS (tests mock external calls and don't depend on domain logic).

- [ ] **Step 8: Commit**

```bash
git add src/ingest/pdf.ts src/ingest/image.ts src/ingest/youtube.ts src/ingest/granola.ts
git commit -m "feat: flat output paths in all ingest scripts, remove GCP-specific branches"
```

---

## Task 5: Generalise crawl

**Files:**
- Modify: `src/crawl/index.ts`
- Modify: `src/scheduler/jobs/crawl.ts`
- Modify: `src/scheduler/index.ts`

- [ ] **Step 1: Rewrite `src/crawl/index.ts`**

Replace the entire file:

```typescript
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
```

- [ ] **Step 2: Update `src/scheduler/jobs/crawl.ts` — rename job**

In `src/scheduler/jobs/crawl.ts`, replace all occurrences of `gcp-crawl` with `web-crawl`:
```bash
# Search for:  gcp-crawl
# Replace with: web-crawl
```
There are typically 4 occurrences (insert, log lines, error line).

- [ ] **Step 3: Update `src/scheduler/index.ts` — update log string**

Find:
```typescript
console.log('  gcp-crawl       — 1st of each month 00:00 HKT')
```
Replace with:
```typescript
console.log('  web-crawl       — 1st of each month 00:00 HKT')
```

Also update the trigger log:
```typescript
console.log(`[scheduler] ${new Date().toISOString()} — triggering gcp-crawl`)
```
→
```typescript
console.log(`[scheduler] ${new Date().toISOString()} — triggering web-crawl`)
```

- [ ] **Step 4: Verify no TypeScript errors**

```bash
npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add src/crawl/index.ts src/scheduler/jobs/crawl.ts src/scheduler/index.ts
git commit -m "feat: generic configurable crawl command, rename gcp-crawl to web-crawl"
```

---

## Task 6: Generalise synthesize + update its tests

**Files:**
- Modify: `src/synthesize/index.ts`
- Modify: `tests/synthesize/synthesize.test.ts`

- [ ] **Step 1: Update `src/synthesize/index.ts`**

Add import at the top:
```typescript
import { loadConfig } from '../utils/config.ts'
```

Remove the hardcoded constants:
```typescript
// DELETE these two lines:
const WINDOW_DAYS = 30
const INPUT_DOMAINS = ['meetings', 'fintech', 'ai', 'work']
```

In `runSynthesizePass`, replace uses of both constants:
```typescript
export async function runSynthesizePass(): Promise<void> {
  const config = loadConfig()
  const INPUT_DOMAINS = config.synthesize.inputDomains
  const WINDOW_DAYS = config.synthesize.windowDays

  console.log(`Loading documents from last ${WINDOW_DAYS} days across ${INPUT_DOMAINS.join(', ')}...`)
  // ... rest of function unchanged
```

In `extractCrossdomainThemes`, remove the `INPUT_DOMAINS` reference from the `buildSynthesizePrompt` call. The function already receives `extracts` which includes domain info. Pass the domains from the caller instead:

Change the `extractCrossdomainThemes` call in `runSynthesizePass`:
```typescript
  // Pass domains from config into the prompt builder
  const themes = await extractCrossdomainThemes(withInsights, INPUT_DOMAINS)
```

Update the `extractCrossdomainThemes` signature:
```typescript
async function extractCrossdomainThemes(extracts: DocExtract[], inputDomains: string[]): Promise<Theme[]> {
  // ...
  const raw = await structureWithSonnet(buildSynthesizePrompt(inputDomains), condensed)
```

Update the example in `buildSynthesizePrompt` prompt string — find `"fintech/banks.md"` and replace with `"domain/filename.md"`.

- [ ] **Step 2: Update `tests/synthesize/synthesize.test.ts`**

The test calls `buildSynthesizePrompt` with a hardcoded array — it still works because the function signature is unchanged. But update the domain array in the test to use generic names:

```typescript
// tests/synthesize/synthesize.test.ts
import { describe, it, expect } from 'vitest'
import { buildSynthesizePrompt, isWithinWindow } from '../../src/synthesize/index.ts'

describe('buildSynthesizePrompt', () => {
  it('contains cross-domain instruction', () => {
    const prompt = buildSynthesizePrompt(['meetings', 'ai', 'work'])
    expect(prompt).toContain('cross-domain')
  })

  it('includes all input domains', () => {
    const domains = ['meetings', 'ai', 'work']
    const prompt = buildSynthesizePrompt(domains)
    domains.forEach(d => expect(prompt).toContain(d))
  })
})

describe('isWithinWindow (re-exported from absorb)', () => {
  it('returns true for recent docs', () => {
    const recent = new Date()
    recent.setDate(recent.getDate() - 10)
    const content = `---\ningested_at: ${recent.toISOString().split('T')[0]}\n---`
    expect(isWithinWindow(content, 30)).toBe(true)
  })

  it('returns false for old docs', () => {
    const old = new Date()
    old.setDate(old.getDate() - 60)
    const content = `---\ningested_at: ${old.toISOString().split('T')[0]}\n---`
    expect(isWithinWindow(content, 30)).toBe(false)
  })
})
```

- [ ] **Step 3: Run tests**

```bash
npx vitest run tests/synthesize/
```
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/synthesize/index.ts tests/synthesize/synthesize.test.ts
git commit -m "feat: synthesize reads inputDomains and windowDays from config"
```

---

## Task 7: Remove SECTION_LABELS from vault indexer

**Files:**
- Modify: `src/index/vault.ts`
- Modify: `tests/index/vault.test.ts`

- [ ] **Step 1: Remove `SECTION_LABELS` and update `sectionLabel`**

In `src/index/vault.ts`, find and remove:
```typescript
const SECTION_LABELS: Record<string, string> = {
  gcp: 'GCP',
  ai: 'AI',
}
```

Replace the `sectionLabel` function with:
```typescript
function sectionLabel(dirKey: string): string {
  return dirKey
    .split('/')
    .map(p => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' / ')
}
```

- [ ] **Step 2: Run vault tests**

```bash
npx vitest run tests/index/vault.test.ts
```
Expected: PASS. (Tests use generic domain names like `meetings` and `patterns` which already title-case correctly.)

- [ ] **Step 3: Commit**

```bash
git add src/index/vault.ts
git commit -m "feat: vault index section labels derived from directory name, remove hardcoded map"
```

---

## Task 8: Generalise MCP server

**Files:**
- Modify: `src/mcp/server.ts`

- [ ] **Step 1: Add config import and load default domain**

At the top of `src/mcp/server.ts`, add:
```typescript
import { loadConfig } from '../utils/config.ts'
```

Inside `createServer()`, at the very start of the function, add:
```typescript
  const config = loadConfig()
  const defaultDomain = config.defaultDomain
```

- [ ] **Step 2: Update `ingest_url` tool**

Find the `ingest_url` tool definition. Change the `domain` parameter default and output path:

Replace:
```typescript
      domain: z.string().default('gcp').describe('Vault domain to file it under, e.g. "gcp"'),
```
with:
```typescript
      domain: z.string().optional().describe('Vault domain to file it under. Defaults to your configured defaultDomain.'),
```

In the handler, replace:
```typescript
        const resolvedDomain = domain ?? 'gcp'
        const outputPath = resolvedDomain === 'gcp'
          ? join(vaultPath, resolvedDomain, 'web', `${slugify(title)}.md`)
          : join(vaultPath, resolvedDomain, `${slugify(title)}.md`)
```
with:
```typescript
        const resolvedDomain = domain ?? defaultDomain
        const outputPath = join(vaultPath, resolvedDomain, `${slugify(title)}.md`)
```

Replace the `generateFrontMatter` call inside `ingest_url`:
```typescript
          cloud_provider: domain === 'gcp' ? ['gcp'] : [],
```
→
```typescript
          cloud_provider: [],
```

Also remove the `injectWikilinks` import and usage in `ingest_url` (replace `injectWikilinks(result.markdown ?? '')` with `result.markdown ?? ''`).

- [ ] **Step 3: Update `ingest_pdf` tool**

Find the `ingest_pdf` tool. Change default domain:
```typescript
      domain: z.string().default('gcp').describe('Vault domain, e.g. "gcp"'),
```
→
```typescript
      domain: z.string().optional().describe('Vault domain. Defaults to your configured defaultDomain.'),
```

In the handler:
```typescript
        const outputPath = await ingestPdf(fullPath, domain ?? 'gcp')
```
→
```typescript
        const outputPath = await ingestPdf(fullPath, domain ?? defaultDomain)
```

- [ ] **Step 4: Update `ingest_youtube` tool**

Find the `ingest_youtube` tool. Change:
```typescript
      domain: z.string().default('general').describe('Vault domain, e.g. "gcp", "ai". Default: "general"'),
```
→
```typescript
      domain: z.string().optional().describe('Vault domain. Defaults to your configured defaultDomain.'),
```

In the handler, replace any `domain ?? 'general'` or `domain ?? 'gcp'` with `domain ?? defaultDomain`.

- [ ] **Step 5: Verify no TypeScript errors**

```bash
npx tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add src/mcp/server.ts
git commit -m "feat: mcp server default domain from config, flat output paths"
```

---

## Task 9: Rewrite vault docs

**Files:**
- Rewrite: `mindpalace/AGENTS.md`
- Modify: `mindpalace/CLAUDE.md`
- Rewrite: `mindpalace/GEMINI.md`

- [ ] **Step 1: Rewrite `mindpalace/AGENTS.md`**

Replace the entire file with:

```markdown
# Mindpalace: Agent Guide

A personal knowledge base. This file explains how any agent can read, search, and navigate it.

## Directory Structure

| Path | Content |
|------|---------|
| `<domain>/` | Documents in that domain — markdown files, flat structure |
| `<domain>/web/` | Web-crawled pages (bulk crawl output only) |
| `meetings/` | Meeting transcripts from any source |
| `patterns/` | Synthesised thematic articles — AI-generated, never edit manually |
| `personal/` | Manual notes and annotations |
| `_sources/` | Original binary files (PDFs, images) — not indexed, not searchable |
| `inbox/` | Temporary drop zone — files here are being processed |

Domains are user-defined in `mindpalace.config.json`. Ask the user which domains they have configured.

## Two Knowledge Zones

**Structured reference** (any crawled domain): Karpathy-style. Consistent frontmatter, official documentation. Browse by category or search by keyword. Not synthesised.

**Emergent personal** (`meetings/`, user domains, `patterns/`): Farzaa-style. Raw transcripts, notes, and research. Themes synthesised into `patterns/` by absorb (weekly, from meetings) and synthesize (monthly, cross-domain).

## Frontmatter Fields

Every document has:
- `title` — document title
- `source` — original URL, file path, or ingestion source
- `source_type` — `web` | `pdf` | `image` | `meeting` | `manual` | `video`
- `domain` — primary domain (user-defined)
- `category` — subcategory within domain
- `tags` — searchable keywords
- `ingested_at` — ISO date of ingestion

Video documents additionally have:
- `channel` — YouTube channel name
- `published_at` — video publish date (ISO)
- `duration_seconds` — video length in seconds

## Search Priority

**Always search mindpalace first before going to the web.**

1. Use `search_knowledge` with a natural language query.
2. If results are insufficient, use `get_document` on a likely vault path.
3. If mindpalace returns no relevant results, **stop and tell the user** what you searched for and what came back — ask for permission before going to the web.
4. If the user approves a web fetch, use `ingest_url` to save the result into the vault so it's available next time.

Never silently fall back to web search. Always surface the gap to the user first.

## Navigation

1. Start with `_index.md` for a catalog of all pages by domain.
2. Use your search tool with natural language queries.
3. Check `log.md` for ingestion history.

## Editing

Only edit files in domain directories and `personal/`. Never edit `patterns/` directly — patterns are generated by the absorb/synthesize passes and will be overwritten. After editing, trigger reindexing via your agent's available tool.
```

- [ ] **Step 2: Update `mindpalace/CLAUDE.md`**

Remove the GCP-specific example commands. Replace the Phase 1 commands list with the current npm scripts. Remove any mention of GCP-specific domains. The file should read:

```markdown
# Claude-Specific Instructions for Mindpalace

Read AGENTS.md first for the knowledge base structure.

## MCP Tools

- `search_knowledge(query, domain?, limit?)` — semantic search across the vault
- `get_document(vault_path)` — fetch full content of a specific file
- `ingest_url(url, domain?)` — crawl any URL into the vault on demand
- `ingest_pdf(inbox_path, domain?)` — process a PDF from inbox/
- `set_context(project_description)` — set working memory for this session
- `ingest_youtube(url, domain?)` — fetch YouTube transcript + metadata into vault
- `ingest_granola(title, date, transcript, participants?, summary?)` — save a meeting transcript to vault

## Manual Commands

Run these in the terminal from the project root:

```bash
npm run crawl          # crawl the configured URL into its domain
npm run ingest         # watch inbox/ and process PDFs/images
npm run ingest-granola # sync Granola meeting transcripts
npm run index          # reindex vault + sync Supabase
npm run absorb         # synthesise meetings/ → patterns/ (weekly)
npm run synthesize     # cross-domain synthesis → patterns/ (monthly)
```

## Reading the Vault Directly

If MCP tools are unavailable, read markdown files directly using the Read tool.
The `_index.md` catalog lists all pages by domain.
```

- [ ] **Step 3: Rewrite `mindpalace/GEMINI.md`**

Replace the entire file with:

```markdown
# Gemini Instructions for Mindpalace

Read AGENTS.md first for vault structure and search philosophy.

## MCP Server

The mindpalace MCP server runs as an HTTP daemon. Start it with:
```bash
npm run mcp:daemon   # starts on http://localhost:3721
```

All tool calls: `POST http://localhost:3721/mcp` with JSON-RPC 2.0 body.

## Available Tools

### search_knowledge
Find relevant documents in the vault by natural language query.
```json
{
  "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": {
    "name": "search_knowledge",
    "arguments": { "query": "your search query here", "domain": "ai", "limit": 5 }
  }
}
```
Returns: ranked list with `title`, `vault_path`, `similarity`, content snippet.

### get_document
Fetch full content of a document found via search.
```json
{
  "jsonrpc": "2.0", "id": 2, "method": "tools/call",
  "params": {
    "name": "get_document",
    "arguments": { "vault_path": "ai/some-article.md" }
  }
}
```

### ingest_url
Add a web page to the vault on demand (takes ~30s).
```json
{
  "jsonrpc": "2.0", "id": 3, "method": "tools/call",
  "params": {
    "name": "ingest_url",
    "arguments": { "url": "https://example.com/article", "domain": "ai" }
  }
}
```

### ingest_pdf
Process a PDF already in `mindpalace/inbox/` (takes ~60s).
```json
{
  "jsonrpc": "2.0", "id": 4, "method": "tools/call",
  "params": {
    "name": "ingest_pdf",
    "arguments": { "inbox_path": "my-paper.pdf", "domain": "work" }
  }
}
```

### set_context
Set active project context (persists 30 min of inactivity).
```json
{
  "jsonrpc": "2.0", "id": 5, "method": "tools/call",
  "params": {
    "name": "set_context",
    "arguments": { "project_description": "describe what you are working on" }
  }
}
```

### ingest_youtube
Fetch a YouTube video transcript and save to vault (~2–5 min for reindex).
```json
{
  "jsonrpc": "2.0", "id": 6, "method": "tools/call",
  "params": {
    "name": "ingest_youtube",
    "arguments": { "url": "https://www.youtube.com/watch?v=VIDEO_ID", "domain": "ai" }
  }
}
```

### ingest_granola
Save a meeting transcript to the vault from any source.
```json
{
  "jsonrpc": "2.0", "id": 7, "method": "tools/call",
  "params": {
    "name": "ingest_granola",
    "arguments": {
      "title": "Weekly team sync",
      "date": "2026-05-12",
      "transcript": "Alice: Let's review last week...",
      "participants": ["Alice", "Bob"],
      "summary": "Reviewed priorities for the week."
    }
  }
}
```
Returns: saved file path in `mindpalace/meetings/`.

## Recommended Workflow

1. `set_context` — tell the vault what you are working on
2. `search_knowledge` — find relevant documents
3. `get_document` — read a full document before referencing it

## Vault Path

Set `MINDPALACE_PATH` in your `.env` to the absolute path of the `mindpalace/` folder.

If the HTTP daemon is not running, read vault files directly using file access tools.
```

- [ ] **Step 4: Commit**

```bash
git add mindpalace/AGENTS.md mindpalace/CLAUDE.md mindpalace/GEMINI.md
git commit -m "docs: rewrite vault agent docs — generic structure, remove GCP refs and hardcoded paths"
```

---

## Task 10: Rewrite README.md

**Files:**
- Rewrite: `README.md`

- [ ] **Step 1: Replace README.md with the following content**

```markdown
# Mindpalace Starter

An AI-powered personal knowledge base. Ingest anything — URLs, PDFs, YouTube videos, meeting transcripts — search it semantically, and synthesise patterns across domains. Designed to work with any AI agent via MCP.

---

## Architecture

Mindpalace has three layers:

### Ingestion Pipeline

Content enters the vault through multiple paths:

- **Inbox watcher** (`npm run ingest`) — drop any PDF or image into `inbox/<domain>/`; the watcher picks it up, extracts content with AI, and saves a markdown file to `domain/`
- **MCP tools on demand** — agents call `ingest_url`, `ingest_youtube`, `ingest_pdf`, or `ingest_granola` to add content without leaving their session
- **Bulk crawl** (`npm run crawl`) — crawls the URL configured in `mindpalace.config.json` and saves all pages into `domain/web/`
- **Synthesis passes** — `npm run absorb` (weekly) reads `meetings/` and synthesises recurring themes into `patterns/`; `npm run synthesize` (monthly) reads across all configured `inputDomains` and writes cross-domain pattern files

### Storage / Vault Layer

Two stores, always in sync:

| Store | Role |
|-------|------|
| **Local markdown vault** (`mindpalace/`) | Source of truth. Plain `.md` files with YAML frontmatter. Human-readable, git-versionable. |
| **Supabase** | Cloud mirror. Stores pgvector embeddings for semantic search and job run history. Rebuilt any time via `npm run index`. |

### Interface Layer

Two consumers of the vault:

| Consumer | How |
|----------|-----|
| **Human** | Open `mindpalace/` as an Obsidian vault — graph view, backlinks, wikilinks, full-text search, manual editing |
| **Agent** | Connect any MCP-compatible client to the MCP server — exposes `search_knowledge`, `get_document`, `ingest_*`, and `set_context` tools |

---

## Memory Layer

The `set_context` tool writes a project description to working memory (`.mcp-cache/working-memory.json`). This context is injected into subsequent tool responses so the agent knows what you are working on without you restating it. Working memory expires after 30 minutes of inactivity. Recent queries and accessed paths are also tracked to maintain continuity within a session.

---

## Prerequisites

- Node.js 20+
- [Anthropic API key](https://console.anthropic.com) — for AI extraction and synthesis
- [Supabase project](https://supabase.com/dashboard) — for vector search and job history
- [Firecrawl API key](https://firecrawl.dev) — for URL ingestion and bulk crawl
- YouTube Data API v3 key *(optional)* — for YouTube metadata; transcripts work without it

---

## Installation

```bash
git clone https://github.com/yierc118/mindpalace-starter
cd mindpalace-starter
npm install
cp .env.example .env
cp mindpalace.config.example.json mindpalace.config.json
```

Fill in `.env` with your API keys, then configure your domains (see below).

---

## Configure Your Domains

Edit `mindpalace.config.json` to define your knowledge domains:

```json
{
  "domains": ["ai", "work", "personal", "meetings"],
  "defaultDomain": "general",
  "synthesize": {
    "inputDomains": ["meetings", "ai", "work"],
    "windowDays": 30
  },
  "crawl": {
    "url": "https://docs.example.com",
    "domain": "ai",
    "limit": 500
  }
}
```

| Field | Description |
|-------|-------------|
| `domains` | All valid domains. Controls inbox routing and vault structure. Add as many as you need. |
| `defaultDomain` | Fallback when a file is dropped into inbox root with no subdomain. |
| `synthesize.inputDomains` | Subset of domains fed into the cross-domain synthesize pass. |
| `synthesize.windowDays` | How many days back to look when running absorb and synthesize passes. |
| `crawl` | Optional. If omitted, `npm run crawl` exits with setup instructions. |

The `meetings` domain is conventional for meeting transcripts — absorb and granola ingestion target it by default. If you name it something else, update `synthesize.inputDomains` accordingly.

---

## Supabase Setup

1. Create a new Supabase project
2. Open the SQL Editor and run `supabase/schema.sql`
3. Copy your project URL and service role key into `.env`:
   ```
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```
4. Set the absolute path to your vault in `.env`:
   ```
   MINDPALACE_PATH=/absolute/path/to/mindpalace-starter/mindpalace
   ```

---

## MCP Server Setup

The MCP server exposes vault tools to any MCP-compatible AI agent.

**Start the server:**
```bash
npm run mcp:stdio    # stdio mode — for most MCP clients (Claude Code, Cursor, Windsurf)
npm run mcp:daemon   # HTTP mode — for HTTP-based clients (Gemini, custom integrations)
```

**Configure your agent client:**

For Claude Code — add to `.claude/settings.json`:
```json
{
  "mcpServers": {
    "mindpalace": {
      "command": "node",
      "args": ["--env-file=.env", "--import", "tsx/esm", "src/mcp/server.ts"],
      "cwd": "/absolute/path/to/mindpalace-starter"
    }
  }
}
```

For Cursor or Windsurf — add the same block to their respective MCP config file (check their docs for the exact location).

For Gemini or other HTTP clients — start `npm run mcp:daemon` and point the client at `http://localhost:3721/mcp`. See `mindpalace/GEMINI.md` for JSON-RPC examples.

**Verify the server is working:**
In Claude Code, run: `/mcp` — you should see `mindpalace` listed with its tools.

---

## First Run

```bash
npm run index      # build vault _index.md + sync documents to Supabase
npm run ingest     # start inbox watcher (keep running in a terminal)
```

After `npm run index` completes, open `mindpalace/` in Obsidian to verify the vault looks correct.

---

## Available Commands

| Command | Description |
|---------|-------------|
| `npm run index` | Build `_index.md` + `_backlinks.json` + sync all docs to Supabase |
| `npm run ingest` | Watch `inbox/` and process PDFs and images as they arrive |
| `npm run ingest-granola` | Sync meeting transcripts from Granola |
| `npm run crawl` | Bulk-crawl the URL configured in `mindpalace.config.json` |
| `npm run absorb` | Synthesise `meetings/` → `patterns/` (run weekly) |
| `npm run synthesize` | Cross-domain synthesis → `patterns/` (run monthly) |
| `npm run mcp:stdio` | Start MCP server in stdio mode |
| `npm run mcp:daemon` | Start MCP server in HTTP mode on port 3721 |
| `npm run scheduler` | Start the cron scheduler (runs crawl, absorb, synthesize automatically) |
| `npm test` | Run the test suite |

---

## Ingestion Methods

**Drop files into inbox:**
```
mindpalace/inbox/ai/        → any PDF or image → ai/filename.md
mindpalace/inbox/work/      → any PDF or image → work/filename.md
mindpalace/inbox/           → any PDF or image → <defaultDomain>/filename.md
```

**Via agent tools (while MCP server is running):**
- `ingest_url("https://...", "ai")` — scrape a URL and save it
- `ingest_youtube("https://youtube.com/watch?v=...", "ai")` — extract transcript
- `ingest_pdf("inbox/my-paper.pdf", "work")` — process a PDF already in inbox
- `ingest_granola(title, date, transcript, ...)` — save a meeting transcript

**Bulk crawl:**
Configure `crawl.url` and `crawl.domain` in `mindpalace.config.json`, then run `npm run crawl`.

---

## How Synthesis Works — Patterns

`patterns/` is the AI-generated output domain. It is built by two automated passes and should **never be edited manually** — changes will be overwritten on the next run.

**Absorb pass** (`npm run absorb` — run weekly):
Reads all documents in `meetings/` within the configured `windowDays`. Extracts key points, topics, and decisions from each transcript. Identifies recurring behavioural and decision patterns across meetings. Writes or merges these into pattern files in `patterns/`.

**Synthesize pass** (`npm run synthesize` — run monthly):
Reads all documents across the configured `synthesize.inputDomains` within `windowDays`. Extracts core arguments and insights from each document. Finds cross-domain connections — themes that span at least two different domains. Writes or merges these into pattern files in `patterns/`.

**Incremental merging:** Both passes merge new insights into existing pattern files rather than creating duplicates. If a pattern already exists, the new insights are woven into the existing article. The scheduler (`npm run scheduler`) runs both passes automatically on a cron schedule.
```

- [ ] **Step 2: Verify the README renders cleanly**

```bash
# Check for broken markdown (unmatched backticks etc)
grep -c '```' README.md
```
Expected: an even number (every code fence is closed).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: full README rewrite — setup guide, architecture, MCP setup, synthesis explainer"
```

---

## Task 11: Final check + push

- [ ] **Step 1: Run the full test suite**

```bash
npm test
```
Expected: all tests PASS.

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 3: Grep for remaining hardcoded personal references**

```bash
grep -rn "fintech\|yiercao\|Personal_Wiki\|gcp-crawl\|GCP_ARCH_URL\|cloud.google.com/architecture" \
  src/ mindpalace/ README.md \
  --include="*.ts" --include="*.md" --include="*.json" \
  | grep -v "node_modules" | grep -v ".test."
```
Expected: zero matches (or only in `wikilink.ts` which is kept as a reference but no longer called).

- [ ] **Step 4: Push to remote**

```bash
git push origin main
```

---

## Self-Review Against Spec

| Spec Requirement | Task |
|-----------------|------|
| `mindpalace.config.json` with domains, defaultDomain, synthesize, crawl | Tasks 1–2 |
| Shared `loadConfig()` imported by all scripts | Tasks 1, 3–8 |
| `mindpalace.config.example.json` committed, actual config gitignored | Task 2 |
| Watcher reads VALID_DOMAINS + default from config | Task 3 |
| Flat output `domain/filename.md` for pdf, image, youtube, granola | Task 4 |
| `cloud_provider` defaults to `[]`, `gcpServices` → `technologies` | Task 4 |
| Crawl reads url/domain/limit from config; no-crawl-config exits cleanly | Task 5 |
| `gcp-crawl` → `web-crawl` throughout scheduler | Task 5 |
| Synthesize reads inputDomains + windowDays from config | Task 6 |
| SECTION_LABELS removed from vault indexer | Task 7 |
| MCP server flat output paths, default domain from config | Task 8 |
| AGENTS.md rewritten (generic) | Task 9 |
| CLAUDE.md cleaned of GCP refs | Task 9 |
| GEMINI.md rewritten (no hardcoded path, generic examples) | Task 9 |
| README: architecture, memory layer, agent-agnostic MCP setup, patterns | Task 10 |
