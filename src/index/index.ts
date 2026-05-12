import { buildIndex, buildBacklinks } from './vault.ts'

const vaultPath = process.env.MINDPALACE_PATH ?? './mindpalace'

async function main(): Promise<void> {
  console.log('Building vault index...')
  await buildIndex(vaultPath)

  console.log('Building backlinks...')
  await buildBacklinks(vaultPath)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
