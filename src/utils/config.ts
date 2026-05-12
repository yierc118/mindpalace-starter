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
