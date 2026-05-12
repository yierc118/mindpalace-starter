import { createClient } from '@supabase/supabase-js'
import { GoogleGenerativeAI } from '@google/generative-ai'

export interface SearchResult {
  title: string
  vault_path: string
  snippet: string
  source_url: string
  domain: string
  tags: string[]
  similarity: number
}

interface MatchRow {
  title: string
  vault_path: string
  content: string
  source_url: string
  domain: string
  tags: string[]
  similarity: number
}

export async function searchSupabase(
  query: string,
  domain?: string,
  limit = 5
): Promise<SearchResult[]> {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const googleKey = process.env.GOOGLE_API_KEY
  if (!supabaseUrl || !serviceKey || !googleKey) {
    throw new Error('Missing required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_API_KEY')
  }

  const supabase = createClient(supabaseUrl, serviceKey)
  const genAI = new GoogleGenerativeAI(googleKey)
  const model = genAI.getGenerativeModel({ model: 'gemini-embedding-001' })

  const embedResult = await model.embedContent({
    content: { role: 'user', parts: [{ text: query }] },
    outputDimensionality: 768,
  })
  const embedding = embedResult.embedding.values

  const { data, error } = await supabase.rpc('match_documents', {
    query_embedding: embedding,
    match_count: limit,
    filter_domain: domain ?? null,
  })

  if (error) throw new Error(`Supabase search failed: ${error.message}`)

  return ((data ?? []) as MatchRow[]).map(row => ({
    title: row.title,
    vault_path: row.vault_path,
    snippet: row.content.slice(0, 400),
    source_url: row.source_url ?? '',
    domain: row.domain ?? '',
    tags: row.tags ?? [],
    similarity: row.similarity,
  }))
}
