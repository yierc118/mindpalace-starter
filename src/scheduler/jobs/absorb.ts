import { runAbsorbPass } from '../../absorb/index.js'
import { createClient } from '@supabase/supabase-js'

export async function runAbsorbJob(): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) throw new Error('Missing Supabase env vars')
  const supabase = createClient(supabaseUrl, serviceKey)

  const startedAt = new Date().toISOString()
  console.log(`[absorb-job] Starting at ${startedAt}`)

  try {
    await runAbsorbPass()
    const completedAt = new Date().toISOString()
    const { error: insertError } = await supabase.from('job_runs').insert({
      job_name: 'absorb-pass',
      started_at: startedAt,
      completed_at: completedAt,
      status: 'success',
      items_processed: null,
      errors: null,
    })
    if (insertError) throw new Error(`job_runs insert failed: ${insertError.message}`)
    console.log(`[absorb-job] Completed at ${completedAt}`)
  } catch (err) {
    const completedAt = new Date().toISOString()
    await supabase.from('job_runs').insert({
      job_name: 'absorb-pass',
      started_at: startedAt,
      completed_at: completedAt,
      status: 'error',
      items_processed: null,
      errors: String(err),
    })
    console.error(`[absorb-job] Failed: ${err}`)
  }
}
