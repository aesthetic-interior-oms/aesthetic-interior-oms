import * as mammoth from 'mammoth'
import * as XLSX from 'xlsx'
import type {
  QuotationArea,
  QuotationLineItem,
  QuotationSection,
} from '@/lib/quotation-types'

export type ExtractedDetailRow = {
  sl: string
  name: string
  materials: string
  qty: string
  unitPrice: string
  total: string
  explicitFloor?: string
  explicitArea?: string
}

export type ParsedDetailQuotationResult = {
  quotationDate?: string
  clientName?: string
  clientAddress?: string
  subject?: string
  introLetter?: string
  terms?: string
  notes?: string
  sections: QuotationSection[]
  areas: QuotationArea[]
  lineItems: QuotationLineItem[]
  stats: {
    floorCount: number
    areaCount: number
    itemCount: number
    computedTotal: number
    fileGrandTotal: number | null
  }
}

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\u00A0/g, ' ').trim()
}

function parseNumber(value: string): number | null {
  const cleaned = value.replace(/,/g, '').replace(/[^\d.-]/g, '').trim()
  if (!cleaned || cleaned === '-' || cleaned === '.') return null
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : null
}

function normalizeDateString(rawDate: string): string | undefined {
  const trimmed = rawDate.trim()
  if (!trimmed) return undefined
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmy) {
    const [, dd, mm, yyyy] = dmy
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
  }
  return undefined
}

function decodeHtmlEntities(html: string): string {
  return html
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

function htmlToLines(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
  return decodeHtmlEntities(withBreaks)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

function parseHeaderMetadata(lines: string[]): {
  quotationDate?: string
  clientName?: string
  clientAddress?: string
  subject?: string
  introLetter?: string
} {
  let quotationDate: string | undefined
  let clientName: string | undefined
  let clientAddress: string | undefined
  let subject: string | undefined
  const introLines: string[] = []
  let inIntro = false
  let expectClientName = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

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
        expectClientName = true
      }
      continue
    }

    if (expectClientName) {
      if (!/^(Address|Subject|Dear|Date)\b/i.test(line)) {
        clientName = line
        expectClientName = false
        continue
      }
      expectClientName = false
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
    quotationDate,
    clientName,
    clientAddress,
    subject,
    introLetter: introLines.length > 0 ? introLines.join('\n') : undefined,
  }
}

const ROOM_PATTERNS: Array<{ regex: RegExp; normalize?: (match: string) => string }> = [
  { regex: /^(Master\s+Bed\s+Room\s*[-#]?\s*\d+)/i },
  { regex: /^(Master\s+Bed\s*[-#]?\s*\d+)/i },
  { regex: /^(Master\s+Bedroom\s*[-#]?\s*\d+)/i },
  { regex: /^(Master\s+Bed\s+Bath\s+Room)/i },
  { regex: /^(Master\s+Bed\s+Room)/i },
  { regex: /^(Master\s+Bed)/i },
  { regex: /^(Child\s+Bed\s+Bath\s+Room)/i },
  { regex: /^(Child\s+Bed\s+Room\s*[-#]?\s*\d*)/i },
  { regex: /^(Child\s+Bed)/i },
  { regex: /^(Kids\s+Bed\s+Room\s*[-#]?\s*\d*)/i },
  { regex: /^(Guest\s+Bed\s+Bath\s+Room)/i },
  { regex: /^(Guest\s+Bed\s+Room\s*[-#]?\s*\d*)/i },
  { regex: /^(Guest\s+Bed)/i },
  { regex: /^(Bed\s+Room\s*[-#]?\s*\d+)/i },
  { regex: /^(Bedroom\s*[-#]?\s*\d+)/i },
  { regex: /^(Bed\s+Room)/i },
  { regex: /^(Family\s+Living\s+Room)/i },
  { regex: /^(Family\s+Living\s+Area)/i },
  { regex: /^(Family\s+Living)/i },
  { regex: /^(Living\s+Room)/i },
  { regex: /^(Living\s+Space)/i },
  { regex: /^(Drawing\s+Room)/i },
  { regex: /^(Drawing\s+Space)/i },
  { regex: /^(Dining\s+Room)/i },
  { regex: /^(Dining\s+Space)/i },
  { regex: /^(Dining\s+Area)/i },
  { regex: /^(Kitchen)/i },
  { regex: /^(Prayer\s+Room)/i },
  { regex: /^(Foyer)/i },
  { regex: /^(Entry)/i },
  { regex: /^(Lobby)/i },
  { regex: /^(Balcony)/i },
  { regex: /^(Veranda)/i },
  { regex: /^(Terrace)/i },
  { regex: /^(Study\s+Room)/i },
  { regex: /^(Bath\s+Room)/i },
  { regex: /^(Wash\s*room)/i },
  { regex: /^(Store\s+Room)/i },
]

function splitAreaAndProduct(rawName: string): { areaName: string; productName: string } {
  const cleaned = rawName.replace(/\s+/g, ' ').trim()
  for (const { regex } of ROOM_PATTERNS) {
    const match = cleaned.match(regex)
    if (match) {
      const areaName = match[1].replace(/\s+/g, ' ').trim()
      const remainder = cleaned.slice(match[0].length).replace(/^[\s:-]+/, '').trim()
      return {
        areaName,
        productName: remainder.length >= 2 ? remainder : cleaned,
      }
    }
  }
  return {
    areaName: 'General & Finishing',
    productName: cleaned,
  }
}

function buildDetailQuotationFromRows(input: {
  headerLines: string[]
  rows: ExtractedDetailRow[]
  footerLines: string[]
  fileGrandTotal: number | null
}): ParsedDetailQuotationResult {
  const metadata = parseHeaderMetadata(input.headerLines)

  const sections: QuotationSection[] = []
  const areas: QuotationArea[] = []
  const lineItems: QuotationLineItem[] = []

  const sectionByName = new Map<string, QuotationSection>()
  const areaByKey = new Map<string, QuotationArea>()

  const getOrCreateFloor = (name: string): QuotationSection => {
    const key = name.toUpperCase()
    const existing = sectionByName.get(key)
    if (existing) return existing
    const section: QuotationSection = {
      id: `floor-${crypto.randomUUID()}`,
      name,
      sortOrder: sections.length + 1,
      sectionType: 'STANDARD',
    }
    sections.push(section)
    sectionByName.set(key, section)
    return section
  }

  const getOrCreateArea = (floorId: string, areaName: string): QuotationArea => {
    const key = `${floorId}::${areaName.toUpperCase()}`
    const existing = areaByKey.get(key)
    if (existing) return existing
    const area: QuotationArea = {
      id: `area-${crypto.randomUUID()}`,
      floorId,
      name: areaName,
      sortOrder: areas.filter((a) => a.floorId === floorId).length + 1,
    }
    areas.push(area)
    areaByKey.set(key, area)
    return area
  }

  const isFinishingOrElectricalItem = (name: string) =>
    /\b(wall\s*paint|blank\s*wall|electric|wiring|lighting|paint)\b/i.test(name)

  const getOrCreateFinishingSection = (): QuotationSection => {
    const existing = sections.find((s) => s.sectionType === 'FINISHING_ELECTRICAL')
    if (existing) return existing
    const section: QuotationSection = {
      id: `floor-${crypto.randomUUID()}`,
      name: 'Finishing & Electrical Works',
      sortOrder: sections.length + 1,
      sectionType: 'FINISHING_ELECTRICAL',
    }
    sections.push(section)
    sectionByName.set('FINISHING & ELECTRICAL WORKS', section)
    return section
  }

  let computedTotal = 0

  for (const row of input.rows) {
    const normalizedQtyRaw = row.qty.replace(/\s+/g, '').trim()
    const isPackage = /^(package|lumpsum|ls)$/i.test(normalizedQtyRaw)
    const isDashQty = /^[-–—]+$/.test(normalizedQtyRaw) || normalizedQtyRaw === ''
    const isDashPrice = /^[-–—]+$/.test(row.unitPrice.trim()) || row.unitPrice.trim() === ''
    const isDashTotal = /^[-–—]+$/.test(row.total.trim()) || row.total.trim() === ''

    const qtyNum = isPackage || isDashQty ? null : parseNumber(row.qty)
    const priceNum = isPackage || isDashPrice ? null : parseNumber(row.unitPrice)
    const totalNum = isDashTotal ? null : parseNumber(row.total)

    const rawProductName = row.name.replace(/\s+/g, ' ').trim()
    const matchedRoom = row.explicitArea
      ? { areaName: row.explicitArea.trim(), productName: rawProductName }
      : splitAreaAndProduct(rawProductName)

    const isFinishingElectrical =
      isFinishingOrElectricalItem(rawProductName) ||
      (matchedRoom.areaName === 'General & Finishing' && (isDashQty || (qtyNum === null && !isPackage)))

    if (isFinishingElectrical) {
      const feSection = getOrCreateFinishingSection()
      let unit: 'sqft' | 'ls' = 'sqft'
      let quantity = 0
      let rate = 0
      let amount = 0
      let priceOnRequest = false

      if (isPackage) {
        unit = 'ls'
        quantity = 1
        rate = totalNum ?? 0
        amount = totalNum ?? 0
      } else if (qtyNum === null && priceNum === null && totalNum === null) {
        unit = 'ls'
        quantity = 0
        rate = 0
        amount = 0
        priceOnRequest = true
      } else if (qtyNum === null && priceNum !== null) {
        unit = 'sqft'
        quantity = 0
        rate = priceNum
        amount = totalNum ?? 0
      } else {
        unit = 'sqft'
        quantity = qtyNum ?? 0
        rate = priceNum ?? 0
        amount = totalNum ?? Math.round(quantity * rate)
      }

      computedTotal += amount

      lineItems.push({
        id: `item-${crypto.randomUUID()}`,
        sectionId: feSection.id,
        areaId: undefined,
        serialNo: parseNumber(row.sl) ?? lineItems.length + 1,
        description: rawProductName,
        materials: row.materials.trim() || undefined,
        unit,
        priceOnRequest,
        rate,
        quantity,
        amount,
        included: true,
        isCustom: true,
        isFinishingElectrical: true,
      })
      continue
    }

    const floorName = row.explicitFloor?.trim() || 'First Floor'
    const floor = getOrCreateFloor(floorName)
    const area = getOrCreateArea(floor.id, matchedRoom.areaName)
    const productName = matchedRoom.productName

    let unit: 'sqft' | 'ls' = 'sqft'
    let quantity = 0
    let rate = 0
    let amount = 0
    let priceOnRequest = false

    if (isPackage) {
      unit = 'ls'
      quantity = 1
      rate = totalNum ?? 0
      amount = totalNum ?? 0
    } else if (qtyNum === null && priceNum === null && totalNum === null) {
      unit = 'ls'
      quantity = 0
      rate = 0
      amount = 0
      priceOnRequest = true
    } else if (qtyNum === null && priceNum !== null) {
      unit = 'sqft'
      quantity = 0
      rate = priceNum
      amount = totalNum ?? 0
    } else {
      unit = 'sqft'
      quantity = qtyNum ?? 0
      rate = priceNum ?? 0
      amount = totalNum ?? Math.round(quantity * rate)
    }

    computedTotal += amount

    lineItems.push({
      id: `item-${crypto.randomUUID()}`,
      sectionId: floor.id,
      areaId: area.id,
      serialNo: parseNumber(row.sl) ?? lineItems.length + 1,
      description: productName,
      materials: row.materials.trim() || undefined,
      unit,
      priceOnRequest,
      rate,
      quantity,
      amount,
      included: true,
      isCustom: true,
      isFinishingElectrical: undefined,
    })
  }

  // Ensure Finishing & Electrical Works section is sorted last
  sections.sort((a, b) => {
    const aIsFE = a.sectionType === 'FINISHING_ELECTRICAL' ? 1 : 0
    const bIsFE = b.sectionType === 'FINISHING_ELECTRICAL' ? 1 : 0
    if (aIsFE !== bIsFE) return aIsFE - bIsFE
    return a.sortOrder - b.sortOrder
  })
  sections.forEach((s, idx) => {
    s.sortOrder = idx + 1
  })

  // Extract Terms & Condition / Footer text
  const filteredFooter = input.footerLines.filter(
    (line) => !/^In\s+Words\s*:/i.test(line),
  )
  const termsText = filteredFooter.length > 0 ? filteredFooter.join('\n') : undefined

  return {
    ...metadata,
    terms: termsText,
    sections,
    areas,
    lineItems,
    stats: {
      floorCount: sections.length,
      areaCount: areas.length,
      itemCount: lineItems.length,
      computedTotal,
      fileGrandTotal: input.fileGrandTotal,
    },
  }
}

// ─── 1. DOCX Parser (via mammoth HTML) ───────────────────────────────────────

export async function parseDetailDocxBuffer(buffer: Buffer): Promise<ParsedDetailQuotationResult> {
  const { value: html } = await mammoth.convertToHtml({ buffer })

  const tableMatches = Array.from(html.matchAll(/<table[\s\S]*?<\/table>/gi))
  if (tableMatches.length === 0) {
    throw new Error('Could not find a quotation table in this Word (.docx) file.')
  }

  const headerLines: string[] = []
  const footerLines: string[] = []
  const rows: ExtractedDetailRow[] = []
  let fileGrandTotal: number | null = null
  let foundQuotationTable = false
  let lastQuotationTableEnd = 0
  let cursor = 0

  for (const match of tableMatches) {
    const tableHtml = match[0]
    const tableStart = match.index ?? 0
    const betweenText = htmlToLines(html.slice(cursor, tableStart)).split('\n').filter(Boolean)
    if (!foundQuotationTable) {
      headerLines.push(...betweenText)
    }
    cursor = tableStart + tableHtml.length

    const trMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? []
    let tableHasHeader = false
    for (const tr of trMatches) {
      const cellMatches = tr.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []
      const cells = cellMatches.map((cell) => htmlToLines(cell))
      if (cells.length === 0) continue

      const joinedUpper = cells.map((c) => c.toUpperCase()).join(' | ')
      if (joinedUpper.includes('SL') && joinedUpper.includes('NAME')) {
        foundQuotationTable = true
        tableHasHeader = true
        lastQuotationTableEnd = cursor
        continue
      }

      if (!foundQuotationTable) {
        // Non-quotation layout table before the main quotation table (e.g. header/address)
        headerLines.push(...cells.flatMap((c) => c.split('\n')).filter(Boolean))
        continue
      }

      if (!tableHasHeader && cells.length < 4) {
        continue
      }

      lastQuotationTableEnd = cursor

      // Check Total / Grand Total row
      if (cells.some((c) => /^(TOTAL|GRAND\s*TOTAL)$/i.test(c.trim()))) {
        const lastNum = [...cells].reverse().map(parseNumber).find((n) => n !== null)
        if (lastNum !== undefined && lastNum !== null) {
          fileGrandTotal = lastNum
        }
        continue
      }

      const sl = cells[0] ?? ''
      const name = cells[1] ?? ''
      const materials = cells[2] ?? ''
      const qty = cells[3] ?? ''
      const unitPrice = cells[4] ?? ''
      const total = cells[5] ?? ''

      if (/^\d+$/.test(sl.trim()) && name.trim()) {
        rows.push({
          sl: sl.trim(),
          name: name.trim(),
          materials: materials.trim(),
          qty: qty.trim(),
          unitPrice: unitPrice.trim(),
          total: total.trim(),
        })
      } else if (rows.length > 0 && (name || materials)) {
        const prev = rows[rows.length - 1]
        if (name) prev.name = `${prev.name} ${name}`.trim()
        if (materials) prev.materials = `${prev.materials}\n${materials}`.trim()
        if (qty && !prev.qty) prev.qty = qty.trim()
        if (unitPrice && !prev.unitPrice) prev.unitPrice = unitPrice.trim()
        if (total && !prev.total) prev.total = total.trim()
      }
    }
  }

  if (!foundQuotationTable || rows.length === 0) {
    throw new Error('Could not find the quotation table (SL, NAME, MATERIALS, QTY, UNIT PRICE, TOTAL) in this Word (.docx) file.')
  }

  if (lastQuotationTableEnd < html.length) {
    footerLines.push(...htmlToLines(html.slice(lastQuotationTableEnd)).split('\n').filter(Boolean))
  }

  return buildDetailQuotationFromRows({ headerLines, rows, footerLines, fileGrandTotal })
}

// ─── 2. Excel / CSV Parser (via xlsx) ────────────────────────────────────────

export function parseDetailExcelBuffer(buffer: Buffer): ParsedDetailQuotationResult {
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const firstSheet = workbook.SheetNames[0]
  if (!firstSheet) {
    throw new Error('The uploaded spreadsheet has no sheets.')
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheet], {
    header: 1,
    defval: '',
    raw: true,
  })
  const grid = rawRows.map((r) => (Array.isArray(r) ? r.map(cleanText) : []))

  let headerRowIdx = -1
  let slCol = -1
  let nameCol = -1
  let materialsCol = -1
  let qtyCol = -1
  let priceCol = -1
  let totalCol = -1

  for (let i = 0; i < grid.length; i++) {
    const upper = grid[i].map((c) => c.toUpperCase())
    const fSl = upper.findIndex((c) => c === 'SL' || c === 'SL NO' || c === 'SL.')
    const fName = upper.findIndex((c) => c === 'NAME' || c === 'DESCRIPTION' || c === 'ITEM')
    if (fSl !== -1 && fName !== -1 && fName > fSl) {
      headerRowIdx = i
      slCol = fSl
      nameCol = fName
      materialsCol = upper.findIndex((c, idx) => idx > fName && c.includes('MATERIAL'))
      qtyCol = upper.findIndex((c, idx) => idx > fName && (c.includes('QTY') || c.includes('SFT')))
      priceCol = upper.findIndex((c, idx) => idx > fName && (c.includes('PRICE') || c.includes('RATE')))
      totalCol = upper.findIndex((c, idx) => idx > fName && c.includes('TOTAL'))
      if (qtyCol === -1) qtyCol = (materialsCol !== -1 ? materialsCol : fName) + 1
      if (priceCol === -1) priceCol = qtyCol + 1
      if (totalCol === -1) totalCol = priceCol + 1
      break
    }
  }

  if (headerRowIdx === -1) {
    throw new Error('Could not find the quotation table header row (SL, NAME, QTY, UNIT PRICE, TOTAL).')
  }

  const headerLines: string[] = []
  for (let i = 0; i < headerRowIdx; i++) {
    for (const cell of grid[i]) {
      if (cell) headerLines.push(...cell.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    }
  }

  const rows: ExtractedDetailRow[] = []
  const footerLines: string[] = []
  let fileGrandTotal: number | null = null
  let afterGrandTotal = false
  let currentFloor: string | undefined
  let currentArea: string | undefined

  for (let i = headerRowIdx + 1; i < grid.length; i++) {
    const row = grid[i]
    const nonEmpty = row.filter(Boolean)
    if (nonEmpty.length === 0) continue

    const sl = row[slCol] ?? ''
    const name = row[nameCol] ?? ''
    const materials = materialsCol !== -1 ? (row[materialsCol] ?? '') : ''
    const qty = row[qtyCol] ?? ''
    const unitPrice = row[priceCol] ?? ''
    const total = row[totalCol] ?? ''

    if (afterGrandTotal) {
      footerLines.push(nonEmpty.join(' '))
      continue
    }

    if (/^(GRAND\s*TOTAL|TOTAL)$/i.test(name.trim()) || /^(GRAND\s*TOTAL|TOTAL)$/i.test(sl.trim())) {
      const parsed = parseNumber(total)
      if (parsed !== null) fileGrandTotal = parsed
      if (/GRAND\s*TOTAL/i.test(name) || /GRAND\s*TOTAL/i.test(sl)) {
        afterGrandTotal = true
      }
      continue
    }

    if (/^ALL\s*TOTAL$/i.test(name.trim()) || /^ALL\s*TOTAL$/i.test(sl.trim())) {
      continue
    }

    if (/^\d+$/.test(sl.trim()) && name.trim()) {
      rows.push({
        sl: sl.trim(),
        name: name.trim(),
        materials: materials.trim(),
        qty: qty.trim(),
        unitPrice: unitPrice.trim(),
        total: total.trim(),
        explicitFloor: currentFloor,
        explicitArea: currentArea,
      })
      continue
    }

    // Optional explicit Floor/Room header row
    if (sl && !name && !qty && !unitPrice && !total) {
      if (/\b(FLOOR|GROUND|BASEMENT|ROOFTOP|DUPLEX|TRIPLEX)\b/i.test(sl)) {
        currentFloor = sl
        currentArea = undefined
      } else {
        currentArea = sl
      }
    }
  }

  return buildDetailQuotationFromRows({ headerLines, rows, footerLines, fileGrandTotal })
}

// ─── 3. PDF Parser (via pdfjs-dist coordinate table extraction) ───────────────

function isRepeatingPdfChrome(line: string): boolean {
  return (
    /^Aesthetic Interior$/i.test(line) ||
    /^INTERIOR STUDIO$/i.test(line) ||
    /^\+88\s*01329/i.test(line) ||
    /aestheticinteriorstudio@gmail\.com/i.test(line) ||
    /Begum Rokeya Sarani/i.test(line) ||
    /www\.aestheticinteriorbd\.com/i.test(line) ||
    /facebook\.com\/aestheticinteriorofficial/i.test(line)
  )
}

export async function parseDetailPdfBuffer(buffer: Buffer): Promise<ParsedDetailQuotationResult> {
  // @ts-expect-error pdfjs-dist worker module has no type declarations
  const pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  ;(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    useSystemFonts: true,
  })
  const pdf = await loadingTask.promise

  const headerLines: string[] = []
  const footerLines: string[] = []
  const rows: ExtractedDetailRow[] = []
  let fileGrandTotal: number | null = null

  let colBounds: {
    slMaxX: number
    nameMaxX: number
    materialsMaxX: number
    qtyMaxX: number
    priceMaxX: number
  } | null = null

  let tableStarted = false
  let tableEnded = false

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()

    type TextItem = { str: string; x: number; y: number }
    const items: TextItem[] = []
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && rawItem.str.trim()) {
        items.push({
          str: rawItem.str,
          x: rawItem.transform[4],
          y: rawItem.transform[5],
        })
      }
    }

    // Group items into horizontal lines by Y (tolerance 4pt)
    items.sort((a, b) => b.y - a.y || a.x - b.x)
    const lines: Array<{ y: number; items: TextItem[] }> = []
    for (const item of items) {
      const last = lines[lines.length - 1]
      if (last && Math.abs(last.y - item.y) <= 4) {
        last.items.push(item)
      } else {
        lines.push({ y: item.y, items: [item] })
      }
    }
    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x)
    }

    for (const line of lines) {
      const fullLineText = line.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim()
      if (!fullLineText || isRepeatingPdfChrome(fullLineText)) continue

      // Detect table header on page 1 (or wherever it first appears)
      if (!tableStarted) {
        const upper = fullLineText.toUpperCase()
        if (upper.includes('SL') && upper.includes('NAME') && upper.includes('MATERIALS')) {
          const slItem = line.items.find((i) => /^SL$/i.test(i.str.trim()))
          const nameItem = line.items.find((i) => /^NAME$/i.test(i.str.trim()))
          const matItem = line.items.find((i) => /^MATERIALS$/i.test(i.str.trim()))
          const qtyItem = line.items.find((i) => /^QTY/i.test(i.str.trim()))
          const priceItem = line.items.find((i) => /^UNIT/i.test(i.str.trim()))
          const totalItem = line.items.find((i) => /^TOTAL$/i.test(i.str.trim()))

          if (slItem && nameItem && matItem && qtyItem && priceItem && totalItem) {
            colBounds = {
              slMaxX: (slItem.x + nameItem.x) / 2,
              nameMaxX: (nameItem.x + matItem.x) / 2,
              materialsMaxX: (matItem.x + qtyItem.x) / 2,
              qtyMaxX: (qtyItem.x + priceItem.x) / 2,
              priceMaxX: (priceItem.x + totalItem.x) / 2,
            }
            tableStarted = true
            continue
          }
        }
        headerLines.push(fullLineText)
        continue
      }

      if (tableEnded) {
        footerLines.push(fullLineText)
        continue
      }

      // Check for Total / Grand Total row at end of table (no SL number, has "Total" label and a numeric total)
      if (/^(GRAND\s*)?TOTAL\b/i.test(fullLineText) || /\bTOTAL\s+[\d,]+$/i.test(fullLineText)) {
        const nums = line.items.map((i) => parseNumber(i.str)).filter((n): n is number => n !== null)
        if (nums.length > 0 && !/^\d{1,3}\s/.test(fullLineText)) {
          fileGrandTotal = nums[nums.length - 1]
          tableEnded = true
          continue
        }
      }

      if (!colBounds) continue

      // Bucket items into the 6 columns
      const cols = { sl: '', name: '', materials: '', qty: '', unitPrice: '', total: '' }
      for (const item of line.items) {
        const t = item.str.trim()
        if (!t) continue
        if (item.x < colBounds.slMaxX) {
          cols.sl = cols.sl ? `${cols.sl} ${t}` : t
        } else if (item.x < colBounds.nameMaxX) {
          cols.name = cols.name ? `${cols.name} ${t}` : t
        } else if (item.x < colBounds.materialsMaxX) {
          cols.materials = cols.materials ? `${cols.materials} ${t}` : t
        } else if (item.x < colBounds.qtyMaxX) {
          cols.qty = cols.qty ? `${cols.qty}${t}` : t
        } else if (item.x < colBounds.priceMaxX) {
          cols.unitPrice = cols.unitPrice ? `${cols.unitPrice} ${t}` : t
        } else {
          cols.total = cols.total ? `${cols.total} ${t}` : t
        }
      }

      if (/^\d{1,3}$/.test(cols.sl.trim())) {
        rows.push({
          sl: cols.sl.trim(),
          name: cols.name.trim(),
          materials: cols.materials.trim(),
          qty: cols.qty.trim(),
          unitPrice: cols.unitPrice.trim(),
          total: cols.total.trim(),
        })
      } else if (rows.length > 0) {
        const prev = rows[rows.length - 1]
        if (cols.name) prev.name = `${prev.name} ${cols.name}`.trim()
        if (cols.materials) prev.materials = prev.materials ? `${prev.materials}\n${cols.materials}` : cols.materials
        if (cols.qty) prev.qty = `${prev.qty}${cols.qty}`.trim()
        if (cols.unitPrice && !prev.unitPrice) prev.unitPrice = cols.unitPrice.trim()
        if (cols.total && !prev.total) prev.total = cols.total.trim()
      }
    }
  }

  if (!tableStarted || rows.length === 0) {
    throw new Error(
      'Could not extract the quotation table from this PDF. Please make sure it is a text-based PDF (not a scanned image).',
    )
  }

  return buildDetailQuotationFromRows({ headerLines, rows, footerLines, fileGrandTotal })
}
