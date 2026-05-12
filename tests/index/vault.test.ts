// tests/index/vault.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdir, writeFile, readFile, rm, mkdtemp } from 'fs/promises'
import { join } from 'path'
import os from 'os'
import { buildIndex, buildBacklinks } from '../../src/index/vault.ts'

let tmp: string

beforeEach(async () => {
  tmp = await mkdtemp(join(os.tmpdir(), 'mindpalace-'))
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('buildIndex', () => {
  it('lists files grouped by directory with correct counts', async () => {
    await mkdir(join(tmp, 'meetings'), { recursive: true })
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(
      join(tmp, 'meetings', '2026-05-01-foo.md'),
      '---\ntitle: "Foo Meeting"\n---\n# Foo'
    )
    await writeFile(
      join(tmp, 'patterns', 'bar-pattern.md'),
      '---\ntitle: "Bar Pattern"\n---\n# Bar'
    )

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).toContain('## Meetings (1 docs)')
    expect(content).toContain('[Foo Meeting](meetings/2026-05-01-foo.md)')
    expect(content).toContain('## Patterns (1 docs)')
    expect(content).toContain('[Bar Pattern](patterns/bar-pattern.md)')
  })

  it('summarises sections with more than 50 files instead of listing them', async () => {
    await mkdir(join(tmp, 'gcp', 'web'), { recursive: true })
    for (let i = 0; i < 51; i++) {
      await writeFile(join(tmp, 'gcp', 'web', `doc-${i}.md`), `# Doc ${i}`)
    }

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).toContain('(51 docs)')
    expect(content).toContain('search_knowledge')
    expect(content).not.toContain('[doc-0]')
  })

  it('falls back to filename stem when frontmatter title is absent', async () => {
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(join(tmp, 'patterns', 'my-pattern.md'), '# My Pattern\nNo frontmatter here.')

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).toContain('[my-pattern](patterns/my-pattern.md)')
  })

  it('excludes CLAUDE.md, AGENTS.md, GEMINI.md, log.md', async () => {
    await writeFile(join(tmp, 'CLAUDE.md'), '# Claude')
    await writeFile(join(tmp, 'AGENTS.md'), '# Agents')
    await writeFile(join(tmp, 'log.md'), '# Log')
    await writeFile(join(tmp, 'GEMINI.md'), '# Gemini')
    await mkdir(join(tmp, 'meetings'), { recursive: true })
    await writeFile(join(tmp, 'meetings', 'real.md'), '---\ntitle: Real\n---')

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).not.toContain('CLAUDE.md')
    expect(content).not.toContain('AGENTS.md')
    expect(content).not.toContain('log.md')
    expect(content).not.toContain('GEMINI.md')
    expect(content).toContain('Real')
  })

  it('excludes _sources and inbox directories', async () => {
    await mkdir(join(tmp, '_sources', 'pdfs'), { recursive: true })
    await mkdir(join(tmp, 'inbox'), { recursive: true })
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(join(tmp, '_sources', 'pdfs', 'archived.md'), '# Archived')
    await writeFile(join(tmp, 'inbox', 'pending.md'), '# Pending')
    await writeFile(join(tmp, 'patterns', 'real.md'), '---\ntitle: Real\n---')

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).not.toContain('archived.md')
    expect(content).not.toContain('pending.md')
    expect(content).toContain('Real')
  })

  it('applies title-case labels derived from directory names', async () => {
    await mkdir(join(tmp, 'gcp', 'services'), { recursive: true })
    await mkdir(join(tmp, 'ai', 'video'), { recursive: true })
    await writeFile(join(tmp, 'gcp', 'services', 'BigQuery.md'), '---\ntitle: BigQuery\n---')
    await writeFile(join(tmp, 'ai', 'video', 'keynote.md'), '---\ntitle: Keynote\n---')

    await buildIndex(tmp)

    const content = await readFile(join(tmp, '_index.md'), 'utf-8')
    expect(content).toContain('## Gcp / Services')
    expect(content).toContain('## Ai / Video')
  })
})

describe('buildBacklinks', () => {
  it('builds reverse link map from [[wikilinks]]', async () => {
    await mkdir(join(tmp, 'gcp', 'services'), { recursive: true })
    await mkdir(join(tmp, 'gcp', 'web'), { recursive: true })
    await writeFile(join(tmp, 'gcp', 'services', 'BigQuery.md'), '# BigQuery')
    await writeFile(
      join(tmp, 'gcp', 'web', 'article.md'),
      '# Article\nSee [[BigQuery]] for details.'
    )

    await buildBacklinks(tmp)

    const json = JSON.parse(await readFile(join(tmp, '_backlinks.json'), 'utf-8'))
    expect(json['gcp/services/BigQuery.md']).toContain('gcp/web/article.md')
  })

  it('handles [[Page|label]] wikilinks', async () => {
    await mkdir(join(tmp, 'gcp', 'services'), { recursive: true })
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(join(tmp, 'gcp', 'services', 'CloudRun.md'), '# Cloud Run')
    await writeFile(
      join(tmp, 'patterns', 'foo.md'),
      'Uses [[CloudRun|Cloud Run service]] in prod.'
    )

    await buildBacklinks(tmp)

    const json = JSON.parse(await readFile(join(tmp, '_backlinks.json'), 'utf-8'))
    expect(json['gcp/services/CloudRun.md']).toContain('patterns/foo.md')
  })

  it('does not record self-links', async () => {
    await mkdir(join(tmp, 'gcp', 'services'), { recursive: true })
    await writeFile(
      join(tmp, 'gcp', 'services', 'BigQuery.md'),
      '# BigQuery\nRelated: [[BigQuery]].'
    )

    await buildBacklinks(tmp)

    const json = JSON.parse(await readFile(join(tmp, '_backlinks.json'), 'utf-8'))
    expect(json['gcp/services/BigQuery.md']).toBeUndefined()
  })

  it('silently ignores unresolvable wikilinks', async () => {
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(
      join(tmp, 'patterns', 'foo.md'),
      'See [[NonExistentPage]] for info.'
    )

    await buildBacklinks(tmp)

    const json = JSON.parse(await readFile(join(tmp, '_backlinks.json'), 'utf-8'))
    expect(Object.keys(json)).toHaveLength(0)
  })

  it('produces sorted, deduplicated output', async () => {
    await mkdir(join(tmp, 'gcp', 'services'), { recursive: true })
    await mkdir(join(tmp, 'patterns'), { recursive: true })
    await writeFile(join(tmp, 'gcp', 'services', 'Pub.md'), '# Pub/Sub')
    await writeFile(
      join(tmp, 'patterns', 'foo.md'),
      '[[Pub]] and [[Pub]] again.'
    )

    await buildBacklinks(tmp)

    const json = JSON.parse(await readFile(join(tmp, '_backlinks.json'), 'utf-8'))
    expect(json['gcp/services/Pub.md']).toEqual(['patterns/foo.md'])
  })
})
