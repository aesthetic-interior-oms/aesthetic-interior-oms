export const CONVEYANCE_PROJECT_CLIENTS_KEY = 'CONVEYANCE_PROJECT_CLIENTS'
export const CONVEYANCE_PROJECT_CLIENTS_ACTION = 'PROJECT_CLIENTS_CONFIG'

export type ConveyanceProjectClientItem = {
  id: string
  projectName: string
  clientName: string
  isActive: boolean
  linkedLeadId?: string | null
  linkedLeadName?: string | null
  linkedLeadLocation?: string | null
  linkedAt?: string | null
  linkedByName?: string | null
  createdAt: string
  updatedAt: string
}

export type PermanentSiteWorkProjectOption = {
  id: string
  name: string
  location: string
  stage: string
  phone: string | null
}

function cleanOptionalString(value: unknown, maxLen = 250): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLen) : null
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

    const linkedLeadId = cleanOptionalString(row.linkedLeadId, 80)
    const linkedLeadName = linkedLeadId ? cleanOptionalString(row.linkedLeadName, 250) : null
    const linkedLeadLocation = linkedLeadId ? cleanOptionalString(row.linkedLeadLocation, 500) : null
    const linkedAt = linkedLeadId ? cleanOptionalString(row.linkedAt, 60) : null
    const linkedByName = linkedLeadId ? cleanOptionalString(row.linkedByName, 120) : null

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
      linkedLeadId,
      linkedLeadName,
      linkedLeadLocation,
      linkedAt,
      linkedByName,
      createdAt,
      updatedAt,
    })
  }

  return result
}

export function coerceProjectClientsList(raw: unknown): ConveyanceProjectClientItem[] {
  return parseProjectClientsList(raw) ?? []
}

export function matchLinkedSiteWorkForConveyance(
  clientName: string,
  clientLocation: string,
  items: ConveyanceProjectClientItem[],
): {
  tempProjectId: string
  tempProjectName: string
  tempClientName: string
  leadId: string
  leadName: string
  leadLocation: string | null
} | null {
  const nameNorm = clientName.trim().toLowerCase()
  const locNorm = clientLocation.trim().toLowerCase()
  if (!nameNorm) return null

  for (const item of items) {
    if (!item.linkedLeadId || !item.linkedLeadName) continue
    const pNorm = item.projectName.trim().toLowerCase()
    const cNorm = item.clientName.trim().toLowerCase()
    if (nameNorm === pNorm || nameNorm === cNorm || (locNorm && locNorm === cNorm)) {
      return {
        tempProjectId: item.id,
        tempProjectName: item.projectName,
        tempClientName: item.clientName,
        leadId: item.linkedLeadId,
        leadName: item.linkedLeadName,
        leadLocation: item.linkedLeadLocation ?? null,
      }
    }
  }
  return null
}
