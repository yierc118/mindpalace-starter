/**
 * Update a single meeting's rawTranscript in the batch JSON file.
 * Reads transcript text from a temp file to avoid shell escaping issues.
 *
 * Usage:
 *   node --import tsx/esm src/scripts/add-transcript.ts <json-path> <meeting-id> <transcript-file>
 */
import { readFile, writeFile } from 'fs/promises'

const [,, jsonPath, meetingId, transcriptFile] = process.argv
if (!jsonPath || !meetingId || !transcriptFile) {
  console.error('Usage: add-transcript <json> <id> <transcript-file>')
  process.exit(1)
}

const data = JSON.parse(await readFile(jsonPath, 'utf-8'))
const entry = data.find((m: { id: string }) => m.id === meetingId)
if (!entry) { console.error(`Meeting ${meetingId} not found`); process.exit(1) }
entry.rawTranscript = await readFile(transcriptFile, 'utf-8')
await writeFile(jsonPath, JSON.stringify(data, null, 2))
console.log(`Updated transcript for: ${entry.title}`)
