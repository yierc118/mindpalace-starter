import cron from 'node-cron'
import { runCrawlJob } from './jobs/crawl.js'
import { runGranolaJob } from './jobs/granola.js'
import { runAbsorbJob } from './jobs/absorb.js'
import { runSynthesizeJob } from './jobs/synthesize.js'

console.log('Mindpalace scheduler starting (timezone: Asia/Hong_Kong)')

// 1st of each month at 00:00 HKT
cron.schedule('0 0 1 * *', async () => {
  console.log(`[scheduler] ${new Date().toISOString()} — triggering gcp-crawl`)
  await runCrawlJob()
}, { timezone: 'Asia/Hong_Kong' })

// Daily 07:00 HKT
cron.schedule('0 7 * * *', async () => {
  console.log(`[scheduler] ${new Date().toISOString()} — triggering granola-sync`)
  await runGranolaJob()
}, { timezone: 'Asia/Hong_Kong' })

// Weekly Monday 08:00 HKT
cron.schedule('0 8 * * 1', async () => {
  console.log(`[scheduler] ${new Date().toISOString()} — triggering absorb-pass`)
  await runAbsorbJob()
}, { timezone: 'Asia/Hong_Kong' })

// Weekly Thursday 08:00 HKT
cron.schedule('0 8 * * 4', async () => {
  console.log(`[scheduler] ${new Date().toISOString()} — triggering synthesize-pass`)
  await runSynthesizeJob()
}, { timezone: 'Asia/Hong_Kong' })

console.log('Jobs scheduled:')
console.log('  gcp-crawl       — 1st of each month 00:00 HKT')
console.log('  granola-sync    — daily 07:00 HKT')
console.log('  absorb-pass     — weekly Mon 08:00 HKT')
console.log('  synthesize-pass — weekly Thu 08:00 HKT')
console.log('Press Ctrl+C to stop.')
