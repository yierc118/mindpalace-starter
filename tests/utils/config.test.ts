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
