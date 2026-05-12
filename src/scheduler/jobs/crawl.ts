import { createClient } from '@supabase/supabase-js'
import { execSync } from 'child_process'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function runCrawlJob(): Promise<void> {
  const startedAt = new Date().toISOString()
  const { data, error: insertError } = await supabase
    .from('job_runs')
    .insert({ job_name: 'web-crawl', started_at: startedAt, status: 'running' })
    .select('id')
    .single()
  if (insertError) throw new Error(`Failed to create job_runs row: ${insertError.message}`)
  const runId = data!.id as string

  try {
    console.log('[web-crawl] Starting crawl...')
    execSync('npm run crawl', { stdio: 'inherit', timeout: 30 * 60_000 })
    console.log('[web-crawl] Reindexing...')
    execSync('npm run index', { stdio: 'inherit', timeout: 30 * 60_000 })

    const { count } = await supabase
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('source_type', 'web')

    await supabase.from('job_runs').update({
      completed_at: new Date().toISOString(),
      status: 'success',
      items_processed: count ?? 0,
    }).eq('id', runId)

    console.log('[web-crawl] Complete.')
  } catch (error) {
    await supabase.from('job_runs').update({
      completed_at: new Date().toISOString(),
      status: 'error',
      errors: String(error),
    }).eq('id', runId)
    console.error('[web-crawl] Failed:', error)
  }
}
