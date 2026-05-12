import { describe, it, expect, vi } from 'vitest'
import { extractThemesFromInsights } from '../../src/absorb/index.ts'
import type { MeetingExtract } from '../../src/absorb/index.ts'

vi.mock('../../src/utils/haiku.ts', () => ({
  structureWithSonnet: vi.fn().mockResolvedValue(JSON.stringify([
    {
      theme: 'Build vs buy decisions',
      slug: 'build-vs-buy',
      summary: 'Recurring discussion about managed services vs in-house builds.',
      keyInsights: ['Managed reduces ops', 'Custom adds control', 'Cost scales differently'],
      meetings: ['2026-05-01-infra.md', '2026-05-03-platform.md'],
    }
  ]))
}))

describe('extractThemesFromInsights', () => {
  it('returns theme objects with required fields', async () => {
    const extracts: MeetingExtract[] = [
      {
        filename: '2026-05-01-infra.md',
        keyPoints: ['Cloud Run vs custom containers'],
        topics: ['infrastructure'],
        decisions: ['Use Cloud Run for stateless services'],
      },
      {
        filename: '2026-05-03-platform.md',
        keyPoints: ['Managed Kafka vs self-hosted'],
        topics: ['data platform'],
        decisions: ['Evaluate Confluent Cloud pricing'],
      },
    ]
    const themes = await extractThemesFromInsights(extracts)
    expect(Array.isArray(themes)).toBe(true)
    expect(themes.length).toBeGreaterThan(0)
    const t = themes[0]
    expect(t).toHaveProperty('theme')
    expect(t).toHaveProperty('slug')
    expect(t).toHaveProperty('summary')
    expect(t).toHaveProperty('keyInsights')
    expect(t).toHaveProperty('meetings')
    expect(Array.isArray(t.keyInsights)).toBe(true)
  })
})
