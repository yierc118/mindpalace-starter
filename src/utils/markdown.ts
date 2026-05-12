import { writeFile, mkdir } from 'fs/promises'
import { dirname } from 'path'

export interface FrontMatter {
  title: string
  source: string
  source_type: 'web' | 'pdf' | 'image' | 'meeting' | 'manual' | 'video'
  domain: string
  category: string
  cloud_provider: string[]
  tags: string[]
  ingested_at: string
  // YouTube-specific optional fields
  channel?: string
  published_at?: string
  duration_seconds?: number
  // Pattern type: agent-synthesized vs manually authored concept page
  pattern_type?: 'agent' | 'concept'
}

export function generateFrontMatter(meta: FrontMatter): string {
  const tagList = meta.tags.map(t => `  - ${t}`).join('\n')
  const cloudList = meta.cloud_provider.map(c => `  - ${c}`).join('\n')
  const extra = [
    meta.channel        ? `channel: "${meta.channel.replace(/"/g, '\\"')}"` : '',
    meta.published_at   ? `published_at: "${meta.published_at}"` : '',
    (meta.duration_seconds !== undefined && Number.isInteger(meta.duration_seconds) && meta.duration_seconds >= 0)
      ? `duration_seconds: ${meta.duration_seconds}`
      : '',
    meta.pattern_type   ? `pattern_type: ${meta.pattern_type}` : '',
  ].filter(Boolean).join('\n')

  return `---
title: "${meta.title.replace(/"/g, '\\"')}"
source: "${meta.source}"
source_type: ${meta.source_type}
domain: ${meta.domain}
category: "${meta.category}"
cloud_provider:
${cloudList}
tags:
${tagList}
ingested_at: ${meta.ingested_at}${extra ? '\n' + extra : ''}
---`
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s/g, '-')
    .replace(/-{3,}/g, '-')
    .trim()
}

export async function writeMarkdownFile(filePath: string, content: string): Promise<void> {
  try {
    await mkdir(dirname(filePath), { recursive: true })
    await writeFile(filePath, content, 'utf-8')
  } catch (error) {
    throw new Error(`Failed to write markdown file at ${filePath}: ${error}`)
  }
}

export function today(): string {
  return new Date().toISOString().split('T')[0]
}
