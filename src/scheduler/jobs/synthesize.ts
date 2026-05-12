import { runSynthesizePass } from '../../synthesize/index.js'
import { createClient } from '@supabase/supabase-js'

export async function runSynthesizeJob(): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) throw new Error('Missing Supabase env vars')
  const supabase = createClient(supabaseUrl, serviceKey)

  const startedAt = new Date().toISOString()
  console.log(`[synthesize-job] Starting at ${startedAt}`)

  try {
    await runSynthesizePass()
    const completedAt = new Date().toISOString()
    const { error: insertError } = await supabase.from('job_runs').insert({
      job_name: 'synthesize-pass',
      started_at: startedAt,
      completed_at: completedAt,
      status: 'success',
      items_processed: null,
      errors: null,
    })
    if (insertError) throw new Error(`job_runs insert failed: ${insertError.message}`)
    console.log(`[synthesize-job] Completed at ${completedAt}`)
  } catch (err) {
    const completedAt = new Date().toISOString()
    await supabase.from('job_runs').insert({
      job_name: 'synthesize-pass',
      started_at: startedAt,
      completed_at: completedAt,
      status: 'error',
      items_processed: null,
      errors: String(err),
    })
    console.error(`[synthesize-job] Failed: ${err}`)
  }
}
