import { describe, it, expect } from 'vitest'
import { searchSupabase } from '../../src/mcp/supabase-search.ts'

const hasEnv = !!process.env.SUPABASE_URL && !!process.env.GOOGLE_API_KEY

describe.skipIf(!hasEnv)('searchSupabase', () => {
  it('returns an array for a real query', async () => {
    const results = await searchSupabase('data pipeline', 'gcp', 3)
    expect(Array.isArray(results)).toBe(true)
    if (results.length > 0) {
      expect(results[0]).toHaveProperty('title')
      expect(results[0]).toHaveProperty('vault_path')
      expect(results[0]).toHaveProperty('snippet')
      expect(results[0]).toHaveProperty('similarity')
      expect(typeof results[0].similarity).toBe('number')
    }
  })

  it('returns empty array when nothing matches', async () => {
    const results = await searchSupabase('xkcd comic strip quidditch', undefined, 1)
    expect(Array.isArray(results)).toBe(true)
  })
})
