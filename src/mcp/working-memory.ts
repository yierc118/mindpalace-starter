import { readFile, writeFile, mkdir, stat, appendFile } from 'fs/promises'
import { join, dirname } from 'path'

const CACHE_DIR = '.mcp-cache'
const MEMORY_FILE = join(CACHE_DIR, 'working-memory.json')
const EXPIRY_MS = 30 * 60 * 1000
export const SESSION_LOG_PATH = 'mindpalace/personal/session-log.md'

export interface WorkingMemory {
  project_description: string
  set_at: string
  recent_queries: string[]
  recent_paths: string[]
}

function freshDefault(): WorkingMemory {
  return { project_description: '', set_at: new Date().toISOString(), recent_queries: [], recent_paths: [] }
}

function hasContent(memory: WorkingMemory): boolean {
  return (
    memory.project_description !== '' ||
    memory.recent_queries.length > 0 ||
    memory.recent_paths.length > 0
  )
}

function formatSessionEntry(memory: WorkingMemory): string {
  const timestamp = new Date().toLocaleString('en-HK', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).replace(',', '') + ' +08:00'

  const lines: string[] = [`## ${timestamp}`]
  if (memory.project_description) lines.push(`**Context:** ${memory.project_description}`)
  if (memory.recent_queries.length > 0) lines.push(`**Queries:** ${memory.recent_queries.join(' · ')}`)
  if (memory.recent_paths.length > 0) lines.push(`**Paths:** ${memory.recent_paths.join(' · ')}`)
  lines.push('\n---\n')
  return lines.join('\n') + '\n'
}

export async function flushExpiredToSessionLog(logPath = SESSION_LOG_PATH): Promise<void> {
  let fileStat
  try {
    fileStat = await stat(MEMORY_FILE)
  } catch {
    return // cache file doesn't exist yet — nothing to flush
  }
  if (Date.now() - fileStat.mtimeMs <= EXPIRY_MS) return
  const raw = await readFile(MEMORY_FILE, 'utf-8')
  const memory = JSON.parse(raw) as WorkingMemory
  if (!hasContent(memory)) return
  await mkdir(dirname(logPath), { recursive: true })
  await appendFile(logPath, formatSessionEntry(memory), 'utf-8')
}

export async function readWorkingMemory(): Promise<WorkingMemory> {
  try {
    const fileStat = await stat(MEMORY_FILE)
    if (Date.now() - fileStat.mtimeMs > EXPIRY_MS) return freshDefault()
    const raw = await readFile(MEMORY_FILE, 'utf-8')
    return JSON.parse(raw) as WorkingMemory
  } catch {
    return freshDefault()
  }
}

export async function writeWorkingMemory(memory: WorkingMemory, sessionLogPath = SESSION_LOG_PATH): Promise<void> {
  await flushExpiredToSessionLog(sessionLogPath)
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(MEMORY_FILE, JSON.stringify(memory, null, 2), 'utf-8')
}

export async function addRecentQuery(query: string): Promise<void> {
  const memory = await readWorkingMemory()
  memory.recent_queries = [
    query,
    ...memory.recent_queries.filter(q => q !== query),
  ].slice(0, 10)
  await writeWorkingMemory(memory)
}

export async function addRecentPath(vaultPath: string): Promise<void> {
  const memory = await readWorkingMemory()
  memory.recent_paths = [
    vaultPath,
    ...memory.recent_paths.filter(p => p !== vaultPath),
  ].slice(0, 10)
  await writeWorkingMemory(memory)
}
