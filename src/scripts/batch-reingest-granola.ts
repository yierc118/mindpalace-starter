/**
 * Batch re-ingest Granola meetings from a JSON data file.
 * Calls saveGranolaTranscript directly — NO reindex triggered per file.
 * Run one `npm run sync-supabase` after this script completes.
 *
 * Usage:
 *   node --env-file=.env --import tsx/esm src/scripts/batch-reingest-granola.ts <data.json>
 */

import { readFile } from 'fs/promises'
import { saveGranolaTranscript } from '../ingest/granola.js'

interface MeetingRecord {
  title: string
  date: string
  participants: string[]
  rawTranscript: string
  summary?: string
}

async function main() {
  const dataPath = process.argv[2]
  if (!dataPath) {
    console.error('Usage: batch-reingest-granola.ts <data.json>')
    process.exit(1)
  }

  const meetings: MeetingRecord[] = JSON.parse(await readFile(dataPath, 'utf-8'))
  console.log(`Processing ${meetings.length} meetings...`)

  for (const [i, meeting] of meetings.entries()) {
    try {
      const outputPath = await saveGranolaTranscript(meeting)
      console.log(`[${i + 1}/${meetings.length}] ✓ ${meeting.title} → ${outputPath}`)
    } catch (err) {
      console.error(`[${i + 1}/${meetings.length}] ✗ ${meeting.title}: ${err}`)
    }
  }

  console.log('Done. Run `npm run sync-supabase` to reindex.')
}

main()
