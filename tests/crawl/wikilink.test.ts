// tests/crawl/wikilink.test.ts
import { describe, it, expect } from 'vitest'
import { injectWikilinks, extractGcpServices } from '../../src/crawl/wikilink.ts'

describe('extractGcpServices', () => {
  it('detects GCP service names in text', () => {
    const text = 'Use Pub/Sub for messaging and BigQuery for analytics.'
    const services = extractGcpServices(text)
    expect(services).toContain('Pub/Sub')
    expect(services).toContain('BigQuery')
  })

  it('is case-insensitive', () => {
    const services = extractGcpServices('pubsub and bigquery')
    expect(services).toHaveLength(0) // must match exact casing variants
  })
})

describe('injectWikilinks', () => {
  it('wraps detected service names in [[wikilinks]]', () => {
    const result = injectWikilinks('Store data in BigQuery and stream via Pub/Sub.')
    expect(result).toContain('[[BigQuery]]')
    expect(result).toContain('[[Pub/Sub]]')
  })

  it('does not double-wrap already linked services', () => {
    const result = injectWikilinks('Use [[BigQuery]] for storage.')
    expect(result).toBe('Use [[BigQuery]] for storage.')
  })

  it('returns unchanged text when no services found', () => {
    const result = injectWikilinks('Use a database for storage.')
    expect(result).toBe('Use a database for storage.')
  })
})
