import { describe, it, expect } from 'vitest'
import { isWithinWindow } from '../../src/absorb/index.ts'

describe('isWithinWindow', () => {
  it('returns true when ingested_at is within the window', () => {
    const today = new Date()
    const recentDate = new Date(today)
    recentDate.setDate(today.getDate() - 3)
    const content = `---\ntitle: "test"\ningested_at: ${recentDate.toISOString().split('T')[0]}\n---\n`
    expect(isWithinWindow(content, 7)).toBe(true)
  })

  it('returns false when ingested_at is outside the window', () => {
    const oldDate = new Date()
    oldDate.setDate(oldDate.getDate() - 30)
    const content = `---\ntitle: "test"\ningested_at: ${oldDate.toISOString().split('T')[0]}\n---\n`
    expect(isWithinWindow(content, 7)).toBe(false)
  })

  it('returns true when no ingested_at field found', () => {
    const content = `---\ntitle: "test"\n---\n`
    expect(isWithinWindow(content, 7)).toBe(true)
  })
})
