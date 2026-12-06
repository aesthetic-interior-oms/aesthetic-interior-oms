import * as XLSX from 'xlsx'
import type {
  ShortQuotationFloor,
  ShortQuotationLine,
  ShortQuotationPackage,
  ShortQuotationRoom,
} from '@/lib/short-quotation-types'

export type ParsedShortQuotationResult = {
  packageTier?: ShortQuotationPackage
  quotationDate?: string
  clientName?: string
  clientAddress?: string
  subject?: string
  introLetter?: string
  floors: ShortQuotationFloor[]
  rooms: ShortQuotationRoom[]
  footerNotes: string[]
  stats: {
    floorCount: number
    roomCount: number
    itemCount: number
    computedTotal: number
    fileGrandTotal: number | null
  }
}

function cleanCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\u00A0/g, ' ').trim()
}

function parseNumber(value: unknown): number | null {
  const raw = cleanCell(value)
  if (!raw) return null
  const normalized = raw.replace(/,/g, '').replace(/[^\d.-]/g, '')
  if (!normalized || normalized === '-' || normalized === '.') return null
  const num = Number(normalized)
  return Number.isFinite(num) ? num : null
}

function normalizeDateString(rawDate: string): string | undefined {
  const trimmed = rawDate.trim()
  if (!trimmed) return undefined
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmy) {
    const [, dd, mm, yyyy] = dmy
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
  }
  return undefined
}

function detectPackageTier(text: string): ShortQuotationPackage | undefined {
  const upper = text.trim().toUpperCase()
  if (upper === 'PLATINUM') return 'PLATINUM'
  if (upper === 'PREMIUM') return 'PREMIUM'
  if (upper === 'LUXURY') return 'LUXURY'
  if (upper === 'MIX' || upper === 'MIXED') return 'MIX'
  return undefined
}

function isFloorLabel(label: string): boolean {
  return /\b(FLOOR|GROUND|BASEMENT|ROOFTOP|ROOF\s*TOP|MEZZANINE|DUPLEX|TRIPLEX|LEVEL)\b/i.test(
    label,
  )
}

function isSummaryLabel(label: string): boolean {
  const upper = label.trim().toUpperCase()
  return upper === 'TOTAL' || upper === 'ALL TOTAL' || upper === 'SUB TOTAL' || upper === 'SUBTOTAL'
}

function isGrandTotalLabel(label: string): boolean {
  return /^GRAND\s*TOTAL$/i.test(label.trim())
}

function parseHeaderMetadata(lines: string[]): {
  packageTier?: ShortQuotationPackage
  quotationDate?: string
  clientName?: string
  clientAddress?: string
  subject?: string
  introLetter?: string
} {
  let packageTier: ShortQuotationPackage | undefined
  let quotationDate: string | undefined
  let clientName: string | undefined
  let clientAddress: string | undefined
  let subject: string | undefined
  const introLines: string[] = []
  let inIntro = false
  let expectClientNameNext = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    const pkg = detectPackageTier(line)
    if (pkg) {
      packageTier = pkg
      continue
    }

    // Check for Date: ... anywhere on the line
    const dateMatch = line.match(/Date\s*:\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{2,4})/i)
    if (dateMatch && !quotationDate) {
      quotationDate = normalizeDateString(dateMatch[1])
    }

    if (/^Quotation\s+for\s*:/i.test(line)) {
      const afterColon = line
        .replace(/^Quotation\s+for\s*:/i, '')
        .replace(/Date\s*:\s*[0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{2,4}/i, '')
        .trim()
      if (afterColon) {
        clientName = afterColon
      } else {
        expectClientNameNext = true
      }
      continue
    }

    if (expectClientNameNext) {
      if (!/^(Address|Subject|Dear)\b/i.test(line)) {
        clientName = line
        expectClientNameNext = false
        continue
      }
      expectClientNameNext = false
    }

    if (/^Address\s*:/i.test(line)) {
      clientAddress = line.replace(/^Address\s*:/i, '').trim()
      continue
    }

    if (/^Subject\s*:/i.test(line)) {
      subject = line.replace(/^Subject\s*:/i, '').trim()
      continue
    }

    if (/^Dear\b/i.test(line)) {
      inIntro = true
      introLines.push(line)
      continue
    }

    if (inIntro) {
      introLines.push(line)
    }
  }

  return {
    packageTier,
    quotationDate,
    clientName,
    clientAddress,
    subject,
    introLetter: introLines.length > 0 ? introLines.join('\n') : undefined,
  }
}

/**
 * Parse an Excel (.xlsx, .xls) or CSV (.csv) ArrayBuffer into Short Quotation structure.
 */
export function parseShortQuotationFile(buffer: ArrayBuffer): ParsedShortQuotationResult {
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    throw new Error('The uploaded file has no sheets.')
  }

  const sheet = workbook.Sheets[firstSheetName]
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  })

  const rows = rawRows.map((row) => (Array.isArray(row) ? row.map(cleanCell) : []))

  // 1. Locate table header row: SL | NAME | QTY SFT | UNIT PRICE | TOTAL
  let headerRowIdx = -1
  let slCol = -1
  let nameCol = -1
  let qtyCol = -1
  let priceCol = -1
  let totalCol = -1

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const upperCells = row.map((c) => c.toUpperCase())
    const foundSl = upperCells.findIndex((c) => c === 'SL' || c === 'SL NO' || c === 'SL.')
    const foundName = upperCells.findIndex(
      (c) => c === 'NAME' || c === 'ITEM' || c === 'DESCRIPTION' || c === 'PARTICULARS',
    )

    if (foundSl !== -1 && foundName !== -1 && foundName > foundSl) {
      headerRowIdx = i
      slCol = foundSl
      nameCol = foundName
      qtyCol = upperCells.findIndex((c, idx) => idx > foundName && (c.includes('QTY') || c.includes('SFT') || c.includes('SQFT')))
      priceCol = upperCells.findIndex((c, idx) => idx > foundName && (c.includes('PRICE') || c.includes('RATE')))
      totalCol = upperCells.findIndex((c, idx) => idx > foundName && c.includes('TOTAL'))

      // Positional fallbacks if columns were slightly differently named
      if (qtyCol === -1) qtyCol = foundName + 1
      if (priceCol === -1) priceCol = foundName + 2
      if (totalCol === -1) totalCol = foundName + 3
      break
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find the quotation table header row (SL, NAME, QTY SFT, UNIT PRICE, TOTAL).',
    )
  }

  // 2. Parse metadata lines above the header row
  const metadataLines: string[] = []
  for (let i = 0; i < headerRowIdx; i++) {
    for (const cell of rows[i]) {
      if (!cell) continue
      for (const subLine of cell.split(/\r?\n/)) {
        if (subLine.trim()) metadataLines.push(subLine.trim())
      }
    }
  }
  const metadata = parseHeaderMetadata(metadataLines)

  // 3. Parse table rows into Floors -> Rooms -> Lines
  const floors: ShortQuotationFloor[] = []
  const rooms: ShortQuotationRoom[] = []
  const footerNotes: string[] = []

  let currentFloor: ShortQuotationFloor | null = null
  let currentRoom: ShortQuotationRoom | null = null
  let fileGrandTotal: number | null = null
  let afterGrandTotal = false
  let itemCount = 0
  let computedTotal = 0

  const ensureFloor = (name: string) => {
    const floor: ShortQuotationFloor = {
      id: `floor-${crypto.randomUUID()}`,
      name: name.trim(),
      sortOrder: floors.length,
    }
    floors.push(floor)
    currentFloor = floor
    currentRoom = null
    return floor
  }

  const ensureRoom = (name: string) => {
    if (!currentFloor) {
      ensureFloor('FIRST FLOOR')
    }
    const room: ShortQuotationRoom = {
      id: `room-${crypto.randomUUID()}`,
      floorId: currentFloor!.id,
      name: name.trim(),
      sortOrder: rooms.filter((r) => r.floorId === currentFloor!.id).length,
      lines: [],
    }
    rooms.push(room)
    currentRoom = room
    return room
  }

  // Helper to inspect if a row is a numbered product row
  const isProductRow = (row: string[]) => {
    const slVal = row[slCol] ?? ''
    const nameVal = row[nameCol] ?? ''
    return /^\d+$/.test(slVal) && nameVal.length > 0
  }

  // Helper to get a section/header label from a non-product row
  const getHeaderLabel = (row: string[]) => {
    const slVal = row[slCol] ?? ''
    const nameVal = row[nameCol] ?? ''
    const qtyVal = row[qtyCol] ?? ''
    const priceVal = row[priceCol] ?? ''
    const totalVal = row[totalCol] ?? ''
    if (qtyVal || priceVal) return ''
    if (slVal && !nameVal && !totalVal) return slVal
    if (!slVal && nameVal && !totalVal) return nameVal
    return ''
  }

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    const nonEmptyCells = row.filter(Boolean)
    if (nonEmptyCells.length === 0) continue

    const slVal = row[slCol] ?? ''
    const nameVal = row[nameCol] ?? ''
    const qtyVal = row[qtyCol] ?? ''
    const priceVal = row[priceCol] ?? ''
    const totalVal = row[totalCol] ?? ''

    if (afterGrandTotal) {
      // Collect footer notes
      const noteText =
        /^\d+$/.test(slVal) && nameVal
          ? nameVal
          : nonEmptyCells.join(' ').trim()
      if (noteText) {
        footerNotes.push(noteText)
      }
      continue
    }

    // Check Grand Total
    if (isGrandTotalLabel(nameVal) || isGrandTotalLabel(slVal)) {
      fileGrandTotal = parseNumber(totalVal) ?? parseNumber(nonEmptyCells[nonEmptyCells.length - 1])
      afterGrandTotal = true
      continue
    }

    // Skip TOTAL / ALL TOTAL summary rows
    if (isSummaryLabel(nameVal) || isSummaryLabel(slVal)) {
      continue
    }

    // Product row
    if (isProductRow(row)) {
      if (!currentRoom) {
        ensureRoom('GENERAL AREA')
      }

      const isPackage =
        /^(package|lump\s*sum|ls)$/i.test(qtyVal) ||
        (parseNumber(qtyVal) === null && parseNumber(priceVal) === null && (parseNumber(totalVal) ?? 0) > 0)

      const quantitySqft = isPackage ? null : parseNumber(qtyVal)
      const unitPrice = isPackage ? null : parseNumber(priceVal)
      const parsedTotal = parseNumber(totalVal)
      const total =
        parsedTotal !== null
          ? Math.round(parsedTotal)
          : quantitySqft !== null && unitPrice !== null
            ? Math.round(quantitySqft * unitPrice)
            : 0

      const line: ShortQuotationLine = {
        id: `line-${crypto.randomUUID()}`,
        name: nameVal,
        quantitySqft,
        unitPrice,
        total,
        isLumpSum: isPackage,
        included: true,
      }

      currentRoom!.lines.push(line)
      itemCount += 1
      computedTotal += total
      continue
    }

    // Floor or Room header row
    const headerLabel = getHeaderLabel(row)
    if (headerLabel) {
      // Look ahead to the next non-empty, non-summary row to see if it's also a header
      let nextIsHeader = false
      for (let j = i + 1; j < rows.length; j++) {
        const nextRow = rows[j]
        if (nextRow.every((c) => !c)) continue
        const nextName = nextRow[nameCol] ?? ''
        const nextSl = nextRow[slCol] ?? ''
        if (isSummaryLabel(nextName) || isSummaryLabel(nextSl) || isGrandTotalLabel(nextName)) continue
        if (getHeaderLabel(nextRow)) {
          nextIsHeader = true
        }
        break
      }

      if (isFloorLabel(headerLabel) || nextIsHeader) {
        ensureFloor(headerLabel)
      } else {
        ensureRoom(headerLabel)
      }
    }
  }

  return {
    ...metadata,
    floors,
    rooms,
    footerNotes,
    stats: {
      floorCount: floors.length,
      roomCount: rooms.length,
      itemCount,
      computedTotal,
      fileGrandTotal,
    },
  }
}
