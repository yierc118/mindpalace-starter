import { appendFile } from 'fs/promises'
import { join } from 'path'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'
const logPath = join(vaultPath, 'log.md')

export async function logIngestion(entry: {
  operation: string
  source: string
  output: string
  itemsProcessed: number
}): Promise<void> {
  const timestamp = new Date().toISOString()
  const line = `\n**${timestamp}** | ${entry.operation} | Source: \`${entry.source}\` | Output: \`${entry.output}\` | Items: ${entry.itemsProcessed}\n`
  try {
    await appendFile(logPath, line, 'utf-8')
  } catch (error) {
    console.error(`Warning: could not write to log.md: ${error}`)
  }
}
