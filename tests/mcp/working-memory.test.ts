import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { rm, utimes, readFile } from 'fs/promises'
import {
  readWorkingMemory,
  writeWorkingMemory,
  addRecentQuery,
  addRecentPath,
} from '../../src/mcp/working-memory.ts'

afterEach(async () => {
  await rm('.mcp-cache', { recursive: true, force: true }).catch(() => {})
})

beforeEach(async () => {
  await rm('.mcp-cache', { recursive: true, force: true }).catch(() => {})
})

describe('readWorkingMemory', () => {
  it('returns default memory when no file exists', async () => {
    const mem = await readWorkingMemory()
    expect(mem.project_description).toBe('')
    expect(mem.recent_queries).toHaveLength(0)
    expect(mem.recent_paths).toHaveLength(0)
  })
})

describe('writeWorkingMemory + readWorkingMemory', () => {
  it('persists and reads back memory', async () => {
    await writeWorkingMemory({
      project_description: 'test project',
      set_at: new Date().toISOString(),
      recent_queries: ['streaming pipelines'],
      recent_paths: ['gcp/web/bigquery.md'],
    })
    const mem = await readWorkingMemory()
    expect(mem.project_description).toBe('test project')
    expect(mem.recent_queries).toContain('streaming pipelines')
    expect(mem.recent_paths).toContain('gcp/web/bigquery.md')
  })
})

describe('addRecentQuery', () => {
  it('prepends and deduplicates', async () => {
    await addRecentQuery('first query')
    await addRecentQuery('second query')
    await addRecentQuery('first query')
    const mem = await readWorkingMemory()
    expect(mem.recent_queries[0]).toBe('first query')
    expect(mem.recent_queries).toHaveLength(2)
  })
})

describe('addRecentPath', () => {
  it('prepends and deduplicates', async () => {
    await addRecentPath('gcp/web/a.md')
    await addRecentPath('gcp/web/b.md')
    await addRecentPath('gcp/web/a.md')
    const mem = await readWorkingMemory()
    expect(mem.recent_paths[0]).toBe('gcp/web/a.md')
    expect(mem.recent_paths).toHaveLength(2)
  })
})

describe('flushExpiredToSessionLog', () => {
  const TEST_LOG = '.mcp-cache/test-session-log.md'

  afterEach(async () => {
    await rm(TEST_LOG, { force: true }).catch(() => {})
  })

  it('does not flush when working memory is not expired', async () => {
    await writeWorkingMemory(
      {
        project_description: 'active session',
        set_at: new Date().toISOString(),
        recent_queries: ['some query'],
        recent_paths: ['gcp/a.md'],
      },
      TEST_LOG
    )
    // write again immediately — not expired
    await writeWorkingMemory(
      { project_description: 'new session', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] },
      TEST_LOG
    )
    const log = await readFile(TEST_LOG, 'utf-8').catch(() => '')
    expect(log).toBe('')
  })

  it('does not flush when existing memory has no content', async () => {
    await writeWorkingMemory(
      { project_description: '', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] },
      TEST_LOG
    )
    const expiredTime = new Date(Date.now() - 31 * 60 * 1000)
    await utimes('.mcp-cache/working-memory.json', expiredTime, expiredTime)

    await writeWorkingMemory(
      { project_description: 'new session', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] },
      TEST_LOG
    )
    const log = await readFile(TEST_LOG, 'utf-8').catch(() => '')
    expect(log).toBe('')
  })

  it('flushes expired memory with content to session log', async () => {
    await writeWorkingMemory(
      {
        project_description: 'BigQuery platform',
        set_at: new Date().toISOString(),
        recent_queries: ['partitioning', 'VPC controls'],
        recent_paths: ['gcp/bigquery.md'],
      },
      TEST_LOG
    )
    const expiredTime = new Date(Date.now() - 31 * 60 * 1000)
    await utimes('.mcp-cache/working-memory.json', expiredTime, expiredTime)

    await writeWorkingMemory(
      { project_description: 'new session', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] },
      TEST_LOG
    )
    const log = await readFile(TEST_LOG, 'utf-8')
    expect(log).toContain('**Context:** BigQuery platform')
    expect(log).toContain('partitioning · VPC controls')
    expect(log).toContain('gcp/bigquery.md')
    expect(log).toContain('---')
  })

  it('appends to existing session log without overwriting', async () => {
    await writeWorkingMemory(
      {
        project_description: 'session one',
        set_at: new Date().toISOString(),
        recent_queries: ['query one'],
        recent_paths: [],
      },
      TEST_LOG
    )
    let expiredTime = new Date(Date.now() - 31 * 60 * 1000)
    await utimes('.mcp-cache/working-memory.json', expiredTime, expiredTime)

    await writeWorkingMemory(
      {
        project_description: 'session two',
        set_at: new Date().toISOString(),
        recent_queries: ['query two'],
        recent_paths: [],
      },
      TEST_LOG
    )
    expiredTime = new Date(Date.now() - 31 * 60 * 1000)
    await utimes('.mcp-cache/working-memory.json', expiredTime, expiredTime)

    await writeWorkingMemory(
      { project_description: 'session three', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] },
      TEST_LOG
    )

    const log = await readFile(TEST_LOG, 'utf-8')
    expect(log).toContain('session one')
    expect(log).toContain('session two')
  })
})
