// Canonical GCP service names — exact strings to detect and link
export const GCP_SERVICES: string[] = [
  'AlloyDB', 'Apigee', 'Artifact Registry', 'BigQuery', 'Bigtable',
  'Cloud Armor', 'Cloud Bigtable', 'Cloud Build', 'Cloud CDN',
  'Cloud Deploy', 'Cloud DNS', 'Cloud Endpoints', 'Cloud Functions',
  'Cloud IAM', 'Cloud KMS', 'Cloud Load Balancing', 'Cloud Logging',
  'Cloud Monitoring', 'Cloud Run', 'Cloud SQL', 'Cloud Spanner',
  'Cloud Storage', 'Cloud Trace', 'Compute Engine', 'Dataflow',
  'Dataproc', 'Firestore', 'GKE', 'Google Kubernetes Engine',
  'IAM', 'Looker', 'Memorystore', 'Pub/Sub', 'Secret Manager',
  'Spanner', 'Vertex AI', 'VPC',
]

// Sorted longest-first to prevent partial matches (e.g. "Cloud SQL" before "SQL")
const SORTED_SERVICES = [...GCP_SERVICES].sort((a, b) => b.length - a.length)

export function extractGcpServices(text: string): string[] {
  const found: string[] = []
  for (const service of SORTED_SERVICES) {
    if (text.includes(service)) {
      found.push(service)
    }
  }
  return found
}

export function injectWikilinks(text: string): string {
  let result = text
  for (const service of SORTED_SERVICES) {
    // Skip if already wrapped in [[...]]
    const alreadyLinked = new RegExp(`\\[\\[${escapeRegex(service)}\\]\\]`)
    if (alreadyLinked.test(result)) continue

    const pattern = new RegExp(`(?<!\\[\\[)${escapeRegex(service)}(?!\\]\\])`, 'g')
    result = result.replace(pattern, `[[${service}]]`)
  }
  return result
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
