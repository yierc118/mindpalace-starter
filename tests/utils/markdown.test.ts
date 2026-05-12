// tests/utils/markdown.test.ts
import { describe, it, expect } from 'vitest'
import { generateFrontMatter, slugify, today } from '../../src/utils/markdown.ts'

describe('generateFrontMatter', () => {
  it('produces valid YAML frontmatter with all required fields', () => {
    const result = generateFrontMatter({
      title: 'Real-time analytics on GCP',
      source: 'https://example.com',
      source_type: 'web',
      domain: 'gcp',
      category: 'Big data and analytics',
      cloud_provider: ['gcp'],
      tags: ['bigquery', 'dataflow'],
      ingested_at: '2026-05-06'
    })

    expect(result).toContain('title: "Real-time analytics on GCP"')
    expect(result).toContain('source_type: web')
    expect(result).toContain('domain: gcp')
    expect(result).toContain('  - gcp')
    expect(result).toContain('  - bigquery')
    expect(result).toContain('ingested_at: 2026-05-06')
    expect(result.startsWith('---')).toBe(true)
  })

  it('escapes double quotes in title', () => {
    const result = generateFrontMatter({
      title: 'Using "BigQuery" for analytics',
      source: 'manual',
      source_type: 'manual',
      domain: 'gcp',
      category: 'Analytics',
      cloud_provider: ['gcp'],
      tags: [],
      ingested_at: '2026-05-06'
    })
    expect(result).toContain('\\"BigQuery\\"')
  })

  it('includes youtube fields when provided', () => {
    const result = generateFrontMatter({
      title: 'My Video',
      source: 'https://youtube.com/watch?v=abc',
      source_type: 'video',
      domain: 'general',
      category: 'YouTube video',
      cloud_provider: [],
      tags: [],
      ingested_at: '2026-05-08',
      channel: 'Test Channel',
      published_at: '2026-01-01',
      duration_seconds: 3600,
    })
    expect(result).toContain('source_type: video')
    expect(result).toContain('channel: "Test Channel"')
    expect(result).toContain('published_at: "2026-01-01"')
    expect(result).toContain('duration_seconds: 3600')
  })

  it('omits youtube fields when not provided', () => {
    const result = generateFrontMatter({
      title: 'My Video',
      source: 'https://youtube.com/watch?v=abc',
      source_type: 'video',
      domain: 'general',
      category: 'YouTube video',
      cloud_provider: [],
      tags: [],
      ingested_at: '2026-05-08',
    })
    expect(result).toContain('source_type: video')
    expect(result).not.toContain('channel:')
    expect(result).not.toContain('published_at:')
    expect(result).not.toContain('duration_seconds:')
  })
})

describe('slugify', () => {
  it('converts title to url-safe slug', () => {
    expect(slugify('Real-time Analytics on GCP!')).toBe('real-time-analytics-on-gcp')
    expect(slugify('Cloud Run & Pub/Sub')).toBe('cloud-run--pubsub')
  })

  it('collapses multiple hyphens', () => {
    expect(slugify('hello   world')).toBe('hello-world')
  })
})

describe('today', () => {
  it('returns ISO date string', () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
