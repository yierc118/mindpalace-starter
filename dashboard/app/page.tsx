import { createClient } from '@supabase/supabase-js'

// Force dynamic rendering so this page runs at request time, not build time.
// This is required because getRecentRuns reads env vars and hits Supabase — both
// unavailable during `next build` without real credentials.
export const dynamic = 'force-dynamic'

interface JobRun {
  id: string
  job_name: string
  started_at: string
  completed_at: string | null
  status: 'running' | 'success' | 'error'
  items_processed: number
  errors: string | null
}

async function getRecentRuns(): Promise<JobRun[]> {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY')
  }
  const supabase = createClient(supabaseUrl, serviceKey)
  const { data, error } = await supabase
    .from('job_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)
  return (data ?? []) as JobRun[]
}

function StatusBadge({ status }: { status: JobRun['status'] }) {
  const classes = {
    success: 'bg-green-900 text-green-300',
    error:   'bg-red-900 text-red-300',
    running: 'bg-yellow-900 text-yellow-300',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${classes[status]}`}>
      {status}
    </span>
  )
}

function duration(started: string, completed: string | null): string {
  if (!completed) return '–'
  const s = Math.round((new Date(completed).getTime() - new Date(started).getTime()) / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

function hkt(iso: string): string {
  return new Date(iso).toLocaleString('en-HK', { timeZone: 'Asia/Hong_Kong' })
}

export default async function Page() {
  const runs = await getRecentRuns()
  const jobNames = [...new Set(runs.map(r => r.job_name))]
  const lastByJob = Object.fromEntries(
    jobNames.map(name => [name, runs.find(r => r.job_name === name)])
  )

  return (
    <main className="max-w-5xl mx-auto p-8">
      <h1 className="text-2xl font-bold mb-1">Mindpalace</h1>
      <p className="text-gray-400 text-sm mb-8">Ingestion job status</p>

      <section className="mb-10">
        <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-3">Last Run Per Job</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(lastByJob).map(([name, run]) => (
            <div key={name} className="bg-gray-900 rounded-lg p-4 border border-gray-800">
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-sm">{name}</span>
                {run && <StatusBadge status={run.status} />}
              </div>
              {run ? (
                <>
                  <p className="text-xs text-gray-400">{hkt(run.started_at)}</p>
                  <p className="text-xs text-gray-400">{run.items_processed} items · {duration(run.started_at, run.completed_at)}</p>
                  {run.errors && <p className="text-xs text-red-400 mt-1 truncate" title={run.errors}>{run.errors}</p>}
                </>
              ) : (
                <p className="text-xs text-gray-500">No runs yet</p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-3">Recent Runs</h2>
        <div className="overflow-x-auto rounded border border-gray-800">
          <table className="w-full text-sm">
            <thead className="bg-gray-900">
              <tr className="text-left text-xs text-gray-500">
                <th className="px-3 py-2">Job</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Started (HKT)</th>
                <th className="px-3 py-2">Duration</th>
                <th className="px-3 py-2">Items</th>
                <th className="px-3 py-2">Errors</th>
              </tr>
            </thead>
            <tbody>
              {runs.map(run => (
                <tr key={run.id} className="border-t border-gray-800 hover:bg-gray-900">
                  <td className="px-3 py-2 text-gray-300">{run.job_name}</td>
                  <td className="px-3 py-2"><StatusBadge status={run.status} /></td>
                  <td className="px-3 py-2 text-gray-400 text-xs whitespace-nowrap">{hkt(run.started_at)}</td>
                  <td className="px-3 py-2 text-gray-400 text-xs">{duration(run.started_at, run.completed_at)}</td>
                  <td className="px-3 py-2 text-gray-400 text-xs">{run.items_processed}</td>
                  <td className="px-3 py-2 text-red-400 text-xs max-w-xs truncate">{run.errors ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
