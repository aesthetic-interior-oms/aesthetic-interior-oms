export const CONVEYANCE_COLUMN_KEYS = [
  'status',
  'voucher',
  'dates',
  'employee',
  'project',
  'companions',
  'narration',
  'image',
  'slips',
  'prepared',
  'approved',
  'reviewerNote',
  'action',
] as const

export type ConveyanceColumnKey = (typeof CONVEYANCE_COLUMN_KEYS)[number]

export type ConveyanceColumnDefinition = {
  key: ConveyanceColumnKey
  label: string
}

export const CONVEYANCE_COLUMNS: ConveyanceColumnDefinition[] = [
  { key: 'status', label: 'Status' },
  { key: 'voucher', label: 'Voucher / Submit' },
  { key: 'dates', label: 'Date' },
  { key: 'employee', label: 'Employee' },
  { key: 'project', label: 'Project / Client' },
  { key: 'companions', label: 'Accompanied By' },
  { key: 'narration', label: 'Narration / Note' },
  { key: 'image', label: 'Image' },
  { key: 'slips', label: 'Slips' },
  { key: 'prepared', label: 'Prepared (৳)' },
  { key: 'approved', label: 'Approved (৳)' },
  { key: 'reviewerNote', label: 'Reviewer Note' },
  { key: 'action', label: 'Action' },
]

export const ACCOUNTS_DEFAULT_COLUMNS: ConveyanceColumnKey[] = [
  'status',
  'dates',
  'employee',
  'project',
  'prepared',
  'approved',
  'action',
]

export const ALL_CONVEYANCE_COLUMNS: ConveyanceColumnKey[] = [...CONVEYANCE_COLUMN_KEYS]

export type SavedColumnLayout = {
  id: string
  name: string
  columns: ConveyanceColumnKey[]
}

export type ConveyanceColumnLayoutConfig = {
  defaultLayoutId: string | null
  defaultColumns: ConveyanceColumnKey[] | null
  savedLayouts: SavedColumnLayout[]
}

export const EMPTY_COLUMN_LAYOUT_CONFIG: ConveyanceColumnLayoutConfig = {
  defaultLayoutId: null,
  defaultColumns: null,
  savedLayouts: [],
}

const VALID_COLUMN_SET = new Set<string>(CONVEYANCE_COLUMN_KEYS)

export function sanitizeColumns(raw: unknown): ConveyanceColumnKey[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<ConveyanceColumnKey>()
  const result: ConveyanceColumnKey[] = []
  for (const item of raw) {
    if (typeof item === 'string' && VALID_COLUMN_SET.has(item)) {
      const key = item as ConveyanceColumnKey
      if (!seen.has(key)) {
        seen.add(key)
        result.push(key)
      }
    }
  }
  return result.length > 0 ? result : null
}

export function parseColumnLayoutConfig(raw: unknown): ConveyanceColumnLayoutConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  const defaultLayoutId =
    typeof obj.defaultLayoutId === 'string' && obj.defaultLayoutId.trim()
      ? obj.defaultLayoutId.trim().slice(0, 80)
      : null

  const defaultColumns = obj.defaultColumns === null || obj.defaultColumns === undefined
    ? null
    : sanitizeColumns(obj.defaultColumns)

  if (obj.defaultColumns !== null && obj.defaultColumns !== undefined && !defaultColumns) {
    return null
  }

  const rawLayouts = Array.isArray(obj.savedLayouts) ? obj.savedLayouts : []
  const savedLayouts: SavedColumnLayout[] = []
  for (const item of rawLayouts) {
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    const columns = sanitizeColumns(row.columns)
    if (!id || !name || name.length > 60 || !columns) return null
    savedLayouts.push({ id, name, columns })
  }

  if (savedLayouts.length > 30) return null

  return {
    defaultLayoutId,
    defaultColumns,
    savedLayouts,
  }
}

export function coerceColumnLayoutConfig(raw: unknown): ConveyanceColumnLayoutConfig {
  return parseColumnLayoutConfig(raw) ?? EMPTY_COLUMN_LAYOUT_CONFIG
}
