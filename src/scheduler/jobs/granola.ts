import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function runGranolaJob(): Promise<void> {
  const startedAt = new Date().toISOString()
  const { data, error: insertError } = await supabase
    .from('job_runs')
    .insert({ job_name: 'granola-sync', started_at: startedAt, status: 'running' })
    .select('id')
    .single()
  if (insertError) throw new Error(`Failed to create job_runs row: ${insertError.message}`)
  const runId = data!.id as string

  // Granola data is accessible via MCP tools inside Claude Code sessions.
  // Standalone cron requires the Granola desktop app's local HTTP endpoint —
  // once that endpoint is confirmed, replace this stub with a direct API call.
  // Until then: run "npm run ingest-granola" from a Claude Code session manually.
  console.log('[granola-sync] Standalone API not yet wired. Run "npm run ingest-granola" in Claude Code.')

  await supabase.from('job_runs').update({
    completed_at: new Date().toISOString(),
    status: 'success',
    items_processed: 0,
    errors: 'Skipped: requires direct Granola API — use npm run ingest-granola in Claude Code',
  }).eq('id', runId)
}
