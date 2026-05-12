import { describe, it, expect } from 'vitest'
import { extractVideoId, formatDuration } from '../../src/ingest/youtube.ts'

describe('extractVideoId', () => {
  it('extracts from standard watch URL', () => {
    expect(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })

  it('extracts from short URL', () => {
    expect(extractVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })

  it('extracts from URL with extra params', () => {
    expect(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ')
  })

  it('extracts from shorts URL', () => {
    expect(extractVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })

  it('throws on non-YouTube URL', () => {
    expect(() => extractVideoId('https://vimeo.com/123456')).toThrow('Could not extract YouTube video ID')
  })
})

describe('formatDuration', () => {
  it('formats hours minutes seconds', () => {
    expect(formatDuration(3723)).toBe('1h 2m 3s')
  })

  it('formats minutes and seconds only', () => {
    expect(formatDuration(125)).toBe('2m 5s')
  })

  it('formats seconds only', () => {
    expect(formatDuration(45)).toBe('45s')
  })

  it('formats zero', () => {
    expect(formatDuration(0)).toBe('0s')
  })
})
