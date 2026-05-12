import { describe, it, expect } from 'vitest'
import { buildSynthesizePrompt, isWithinWindow } from '../../src/synthesize/index.ts'

describe('buildSynthesizePrompt', () => {
  it('contains cross-domain instruction', () => {
    const prompt = buildSynthesizePrompt(['meetings', 'fintech', 'ai', 'work'])
    expect(prompt).toContain('cross-domain')
  })

  it('includes all input domains', () => {
    const domains = ['meetings', 'fintech', 'ai', 'work']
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
