export const CONVEYANCE_PROJECT_CLIENTS_KEY = 'CONVEYANCE_PROJECT_CLIENTS'
export const CONVEYANCE_PROJECT_CLIENTS_ACTION = 'PROJECT_CLIENTS_CONFIG'

export type ConveyanceProjectClientItem = {
  id: string
  projectName: string
  clientName: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export function parseProjectClientsList(raw: unknown): ConveyanceProjectClientItem[] | null {
  if (!Array.isArray(raw)) return null
  if (raw.length > 500) return null

  const seenIds = new Set<string>()
  const result: ConveyanceProjectClientItem[] = []
  const nowIso = new Date().toISOString()

  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const projectName = typeof row.projectName === 'string' ? row.projectName.trim() : ''
    const clientName = typeof row.clientName === 'string' ? row.clientName.trim() : ''
    const isActive = typeof row.isActive === 'boolean' ? row.isActive : true
    const createdAt =
      typeof row.createdAt === 'string' && row.createdAt.trim() ? row.createdAt.trim() : nowIso
    const updatedAt =
      typeof row.updatedAt === 'string' && row.updatedAt.trim() ? row.updatedAt.trim() : nowIso

    if (
      !id ||
      id.length > 80 ||
      seenIds.has(id) ||
      !projectName ||
      projectName.length > 250 ||
      !clientName ||
      clientName.length > 250
    ) {
      return null
    }

    seenIds.add(id)
    result.push({
      id,
      projectName,
      clientName,
      isActive,
      createdAt,
      updatedAt,
    })
  }

  return result
}

export function coerceProjectClientsList(raw: unknown): ConveyanceProjectClientItem[] {
  return parseProjectClientsList(raw) ?? []
}
