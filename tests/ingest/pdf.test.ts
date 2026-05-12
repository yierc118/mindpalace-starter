// tests/ingest/pdf.test.ts
import { describe, it, expect } from 'vitest'
import { buildPdfMarkdown } from '../../src/ingest/pdf.ts'

describe('buildPdfMarkdown', () => {
  it('produces markdown with correct frontmatter from structured content', () => {
    const structured = {
      title: 'GCP Data Pipeline Guide',
      overview: 'A guide to building data pipelines on GCP.',
      keyArguments: ['Use Dataflow for streaming', 'Use BigQuery for storage'],
      evidence: ['Reference architecture from Google Cloud docs'],
      implications: ['Teams can reduce ETL costs by 40%'],
      tags: ['dataflow', 'bigquery'],
      category: 'Big data and analytics',
    }

    const result = buildPdfMarkdown({
      structured,
      sourcePath: '/path/to/guide.pdf',
      domain: 'gcp',
    })

    expect(result).toContain('title: "GCP Data Pipeline Guide"')
    expect(result).toContain('source_type: pdf')
    expect(result).toContain('domain: gcp')
    expect(result).toContain('Use [[Dataflow]] for streaming')
    expect(result).toContain('Use [[BigQuery]] for storage')
    expect(result).toContain('## My Notes')
    expect(result).toContain('## Related')
  })
})
