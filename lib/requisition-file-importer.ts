import * as mammoth from 'mammoth'
import * as XLSX from 'xlsx'
import type { RequisitionItemInput } from '@/lib/boq-service'

export type RequisitionImportFileType =
  | 'AUTO'
  | 'WALL_PANELING'
  | 'CABINETS_CLOSETS'
  | 'CEILING_ELECTRICAL'
  | 'ACCESSORIES'
  | 'APPLIANCES'
  | 'EXTRA'

export type ParsedRequisitionRow = {
  srNo: string
  productGroup: string
  description: string
  qty: number
  unit: string
  remark: string
  workCategory:
    | 'WALL_PANELING'
    | 'CABINETS_CLOSETS'
    | 'CEILING'
    | 'ELECTRICAL_WORK'
    | 'ACCESSORIES'
    | 'APPLIANCES'
    | 'FURNITURE'
    | 'PAINT'
  subType: string
  subTypeLabel: string
  item: RequisitionItemInput
}

export type ParsedRequisitionResult = {
  projectName?: string
  address?: string
  date?: string
  detectedFileType: Exclude<RequisitionImportFileType, 'AUTO'>
  rows: ParsedRequisitionRow[]
  stats: {
    totalRows: number
    sectionCounts: Record<string, number>
  }
}

function cleanStr(val: unknown): string {
  return String(val ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeUnit(raw: string): string {
  const u = raw.trim()
  if (!u) return 'Pcs'
  const lower = u.toLowerCase()
  if (lower === 'pcs' || lower === 'pc' || lower === 'pieces' || lower === 'piece' || lower === 'nos') return 'Pcs'
  if (lower === 'kg' || lower === 'kgs') return 'Kg'
  if (lower === 'rft' || lower === 'r.ft') return 'RFT'
  if (lower === 'sft' || lower === 'sq.ft' || lower === 'sqft') return 'Sft'
  if (lower === 'pack' || lower === 'packs' || lower === 'pkt') return 'Pack'
  if (lower === 'role' || lower === 'roll' || lower === 'rolls') return 'Roll'
  if (lower === 'box' || lower === 'boxes') return 'Box'
  if (lower === 'set' || lower === 'sets') return 'Set'
  if (lower === 'lot') return 'Lot'
  if (lower === 'ltr' || lower === 'litre' || lower === 'liter') return 'Ltr'
  if (lower === 'coil') return 'Coil'
  return u
}

export function parseQtyAndUnit(unitCell: string, qtyCell?: string): { qty: number; unit: string } {
  const qStr = cleanStr(qtyCell)
  const uStr = cleanStr(unitCell)

  if (qStr) {
    const qMatch = qStr.match(/[\d,.]+/)
    const qty = qMatch ? parseFloat(qMatch[0].replace(/,/g, '')) : 1
    return {
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      unit: normalizeUnit(uStr || qStr.replace(/[\d,.]+/g, '').trim() || 'Pcs'),
    }
  }

  if (!uStr) return { qty: 1, unit: 'Pcs' }

  const match = uStr.match(/^([\d,.]+)\s*(.*)$/)
  if (match) {
    const qty = parseFloat(match[1].replace(/,/g, ''))
    const unit = normalizeUnit(match[2] || 'Pcs')
    return {
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      unit,
    }
  }

  return { qty: 1, unit: normalizeUnit(uStr) }
}

function detectLaminateTypeFromText(text: string): 'PRELAMINATED' | 'HPL' | 'DUCO' {
  const t = text.trim()
  if (!t) return 'PRELAMINATED'
  if (/\b(duco|docu|glossy|soft\s*matt|lacquer)\b/i.test(t)) return 'DUCO'
  if (
    /\b(hpl|green\s*laminate|glh|formica|merino|virgo|centurylam|royal\s*touch|sunmica|l-\d+|a-\d+)\b/i.test(t)
  ) {
    // Note: "Elegant A-7116" / "Starlight" / "Champagne Gold" are pre-laminated unless explicitly HPL/laminate brand
    if (/\b(champagne|champaign|starlight|elegant|elegent)\b/i.test(t) && !/\b(hpl|green\s*laminate|glh)\b/i.test(t)) {
      return 'PRELAMINATED'
    }
    return 'HPL'
  }
  return 'PRELAMINATED'
}

function parseBoardDescription(desc: string): {
  thickness: string
  baseMaterial: string
  frontLaminate: string
  backLaminate: string
  frontType: 'PRELAMINATED' | 'HPL' | 'DUCO' | ''
  backType: 'PRELAMINATED' | 'HPL' | 'DUCO' | ''
  isPvc: boolean
  isRaw: boolean
} {
  const clean = cleanStr(desc)
  const thkMatch = clean.match(/^(\d+(?:\.\d+)?\s*mm)\b/i)
  const thickness = thkMatch ? thkMatch[1].replace(/\s+/g, '').toLowerCase() : ''
  const remainder = thkMatch ? clean.slice(thkMatch[0].length).trim() : clean

  // PVC Board
  if (/\bpvc\b/i.test(remainder)) {
    return {
      thickness: thickness || '3mm',
      baseMaterial: 'PVC Board',
      frontLaminate: '',
      backLaminate: '',
      frontType: '',
      backType: '',
      isPvc: true,
      isRaw: true,
    }
  }

  // Raw / Ply / Garjon / Particle / Raw MDF without laminate
  if (
    /\b(garjon|gorjon|ply|plywood|raw\s*mdf|raw\s*board|particle|back\s*garjon)\b/i.test(remainder) &&
    !remainder.includes('+')
  ) {
    const cleanedBase = remainder.replace(/^back\s+/i, '').trim()
    return {
      thickness: thickness || '6mm',
      baseMaterial: cleanedBase || 'Garjon Ply',
      frontLaminate: '',
      backLaminate: '',
      frontType: '',
      backType: '',
      isPvc: false,
      isRaw: true,
    }
  }

  // Split by '+' for Front + Back laminate
  const parts = remainder.split(/\s*\+\s*/).map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) {
    const front = parts[0]
    const back = parts.slice(1).join(' + ')
    const frontType = detectLaminateTypeFromText(front)
    const backType = detectLaminateTypeFromText(back)
    const baseMaterial =
      frontType === 'HPL' || backType === 'HPL'
        ? 'MR MDF Architect Grade Board'
        : /\bchampag?n?e?\s*gold\b/i.test(front)
          ? 'MR MDF Architect Grade Board'
          : 'MR MDF / Melamine Board'

    return {
      thickness: thickness || '12mm',
      baseMaterial,
      frontLaminate: front,
      backLaminate: back,
      frontType,
      backType,
      isPvc: false,
      isRaw: false,
    }
  }

  // Single finish (e.g. "18mm Champaign Gold", "18mm Elegant A-7116")
  const singleFinish = remainder
  const fType = detectLaminateTypeFromText(singleFinish)
  const isChampagne = /\bchampag?n?e?\s*gold\b/i.test(singleFinish)
  const baseMaterial = isChampagne
    ? 'MR MDF Architect Grade Board'
    : 'MR MDF / Melamine Board'

  return {
    thickness: thickness || '18mm',
    baseMaterial,
    frontLaminate: singleFinish,
    backLaminate: singleFinish,
    frontType: fType,
    backType: fType,
    isPvc: false,
    isRaw: false,
  }
}

function classifyRow(
  rawGroup: string,
  description: string,
  qty: number,
  unit: string,
  remark: string,
  srNo: string,
  fileTypeHint: RequisitionImportFileType,
): ParsedRequisitionRow {
  const grp = rawGroup.toLowerCase()
  const desc = description.trim()
  const descLower = desc.toLowerCase()

  // ── 1. BOARDS ──
  const isBoardGroup =
    /\b(board|ply|mdf|pvc|carcass|shutter|laminate)\b/i.test(grp) ||
    (!grp && /^\d+\s*mm\b/i.test(desc) && !/\b(t\s*bit|profile|strip|light|cable)\b/i.test(desc))

  if (isBoardGroup) {
    const parsed = parseBoardDescription(desc)
    const isCabinet = fileTypeHint === 'CABINETS_CLOSETS' || /\b(carcass|shutter|cabinet)\b/i.test(grp)

    if (isCabinet) {
      const subType = parsed.frontType === 'HPL' || parsed.backType === 'HPL' ? 'HPL_PASTING' : 'CORE_BOARDS'
      return {
        srNo,
        productGroup: rawGroup || 'Board',
        description: desc,
        qty,
        unit,
        remark,
        workCategory: 'CABINETS_CLOSETS',
        subType,
        subTypeLabel: subType === 'HPL_PASTING' ? 'Cabinets — Shutter Finishes' : 'Cabinets — Carcass Core Boards',
        item: {
          workCategory: 'CABINETS_CLOSETS',
          materialName: parsed.baseMaterial || desc,
          specifications: desc,
          netQuantity: qty,
          wastagePercent: 0,
          finalQuantity: qty,
          unit,
          productionPhase: parsed.isPvc ? 'Waterproof Backing' : 'Carcass / Shutter',
          remarks: remark,
          variantAttributes: {
            cabinetSubType: subType,
            coreThickness: parsed.thickness,
            baseMaterial: parsed.baseMaterial,
            boardMakeType: 'FACTORY_MADE',
            frontLaminateCode: parsed.frontLaminate,
            backLaminateCode: parsed.backLaminate,
            frontLaminateType: parsed.frontType || undefined,
            backLaminateType: parsed.backType || undefined,
            isHplPasting: parsed.frontType === 'HPL' || parsed.backType === 'HPL',
            functionalUsage: parsed.isPvc ? 'Waterproof Backing' : '',
          },
        },
      }
    }

    return {
      srNo,
      productGroup: rawGroup || 'Board',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'WALL_PANELING',
      subType: 'CORE_BOARDS',
      subTypeLabel: 'Wall Paneling — Core Boards',
      item: {
        workCategory: 'WALL_PANELING',
        materialName: parsed.baseMaterial || desc,
        specifications: desc,
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: parsed.isPvc ? 'Waterproof Backing' : '',
        remarks: remark,
        variantAttributes: {
          wpSubType: 'CORE_BOARDS',
          coreThickness: parsed.thickness,
          baseMaterial: parsed.baseMaterial,
          boardMakeType: 'FACTORY_MADE',
          laminateTopSurface: parsed.frontLaminate,
          surfaceCodeFinish: parsed.backLaminate,
          boardLaminateType: parsed.frontType || undefined,
          boardBackLaminateType: parsed.backType || undefined,
          functionalUsage: parsed.isPvc ? 'Waterproof Backing' : '',
        },
      },
    }
  }

  // ── 2. DECORATIVE PANELS (PU Stone, Charcoal, T-Bit, Louvers, WPC, Fluted) ──
  const isDecorative =
    /\b(pu\s*stone|charcol|charcoal|t\s*bit|t-bit|louver|fluted|wpc|decorative|profile|marble\s*sheet|uv\s*sheet|acrylic)\b/i.test(
      `${grp} ${desc}`,
    )

  if (isDecorative) {
    const thkMatch = desc.match(/(\d+(?:\.\d+)?\s*mm)/i)
    const thickness = thkMatch ? thkMatch[1].replace(/\s+/g, '') : ''
    let materialName = rawGroup || 'Decorative Panel'
    if (/charcol|charcoal/i.test(grp)) materialName = 'Charcoal Panel'
    else if (/pu\s*stone/i.test(grp)) materialName = 'PU Stone'
    else if (/t\s*bit|t-bit/i.test(`${grp} ${desc}`)) materialName = 'T-Bit Profile'

    const isTBit = materialName === 'T-Bit Profile'
    const remainingAfterThk = thkMatch ? desc.replace(thkMatch[0], '').replace(/\s+/g, ' ').trim() : desc
    const accentMatch = /((?:rose\s*)?gold|black|silver|bronze|champagne)(?:\s*t[-\s]*bit)?/i.exec(remainingAfterThk)
    const accentFinish = isTBit
      ? (accentMatch ? accentMatch[0].trim() : remainingAfterThk)
      : (accentMatch ? accentMatch[0].trim() : '')
    const codeVariant = isTBit ? '' : desc

    return {
      srNo,
      productGroup: rawGroup || 'Decorative Panel',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'WALL_PANELING',
      subType: 'LOUVERS_PROFILES',
      subTypeLabel: 'Wall Paneling — Louvers & Decorative Profiles',
      item: {
        workCategory: 'WALL_PANELING',
        materialName,
        specifications: desc,
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Decorative Finish',
        remarks: remark,
        variantAttributes: {
          wpSubType: 'LOUVERS_PROFILES',
          decorativeType: isTBit ? 'CUSTOMIZE' : 'READYMADE',
          material: materialName,
          thickness,
          codeVariant,
          accentFinish,
        },
      },
    }
  }

  // ── 3. ADHESIVES / GUM ──
  const isAdhesive = /\b(gum|glue|adhesive|solution|aika|lichu|silicone|fevicol|solvent)\b/i.test(`${grp} ${desc}`)
  if (isAdhesive) {
    return {
      srNo,
      productGroup: rawGroup || 'Gum / Adhesive',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'WALL_PANELING',
      subType: 'ADHESIVES',
      subTypeLabel: 'Wall Paneling — Adhesives & Glues',
      item: {
        workCategory: 'WALL_PANELING',
        materialName: desc,
        specifications: rawGroup ? `${rawGroup}: ${desc}` : desc,
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Adhesives',
        remarks: remark,
        variantAttributes: {
          wpSubType: 'ADHESIVES',
          adhesiveType: desc,
        },
      },
    }
  }

  // ── 4. NAILS & PINS (only if explicitly in a Nails/Pins group, otherwise Hardware goes to Hardware/Screw) ──
  const isExplicitNailGroup = /\b(nail|pin|anchor)\b/i.test(grp)
  const isNailPin = isExplicitNailGroup || (!/\bhardware\b/i.test(grp) && /\b(nail|tarkata|pin|anchor|royal\s*bolt)\b/i.test(descLower))
  if (isNailPin) {
    const lenMatch = desc.match(/(\d+(?:\.\d+)?\s*(?:"|inch|in|mm)?)/i)
    return {
      srNo,
      productGroup: rawGroup || 'Nails & Pins',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'WALL_PANELING',
      subType: 'NAILS_PINS',
      subTypeLabel: 'Wall Paneling — Nails & Pins',
      item: {
        workCategory: 'WALL_PANELING',
        materialName: desc,
        specifications: lenMatch ? lenMatch[1] : '',
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Fasteners',
        remarks: remark,
        variantAttributes: {
          wpSubType: 'NAILS_PINS',
          nailType: desc,
          lengthSpec: lenMatch ? lenMatch[1] : '',
        },
      },
    }
  }

  // ── 5. HARDWARE / SCREWS / TAPES / POLY ──
  const isHardware =
    /\b(hardware|screw|nail|tarkata|pin|hinge|channel|handle|lock|knob|poli|poly|maskin|masking|tape|bit)\b/i.test(`${grp} ${desc}`)

  if (isHardware) {
    if (fileTypeHint === 'CABINETS_CLOSETS') {
      return {
        srNo,
        productGroup: rawGroup || 'Hardware',
        description: desc,
        qty,
        unit,
        remark,
        workCategory: 'CABINETS_CLOSETS',
        subType: 'HARDWARE_ACCESSORIES',
        subTypeLabel: 'Cabinets — Hardware & Hinges',
        item: {
          workCategory: 'CABINETS_CLOSETS',
          materialName: desc,
          specifications: rawGroup || '',
          netQuantity: qty,
          wastagePercent: 0,
          finalQuantity: qty,
          unit,
          productionPhase: 'Hardware',
          remarks: remark,
          variantAttributes: {
            cabinetSubType: 'HARDWARE_ACCESSORIES',
          },
        },
      }
    }

    const lenMatch = desc.match(/(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*(?:"|inch|in)?)/i)
    return {
      srNo,
      productGroup: rawGroup || 'Hardware',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'WALL_PANELING',
      subType: 'SCREWS_FASTENERS',
      subTypeLabel: 'Wall Paneling — Screws & Fasteners',
      item: {
        workCategory: 'WALL_PANELING',
        materialName: desc,
        specifications: /\bscrew\b/i.test(desc) && lenMatch ? lenMatch[1] : '',
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Hardware',
        remarks: remark,
        variantAttributes: {
          wpSubType: 'SCREWS_FASTENERS',
          fastenerType: desc,
          lengthInches: /\bscrew\b/i.test(desc) && lenMatch ? lenMatch[1] : '',
        },
      },
    }
  }

  // ── 6. CEILING & ELECTRICAL ──
  if (
    fileTypeHint === 'CEILING_ELECTRICAL' ||
    /\b(ceiling|light|spot|strip|t-?5|driver|switch|socket|wire|cable|gypsum|false\s*ceiling)\b/i.test(`${grp} ${desc}`)
  ) {
    const isElec = /\b(driver|switch|socket|wire|cable|breaker|mcb|electrical)\b/i.test(`${grp} ${desc}`)
    const workCategory = isElec ? 'ELECTRICAL_WORK' : 'CEILING'
    const ceilingSubType = isElec ? 'ELECTRICAL_DEVICES' : 'CEILING_LIGHTING'
    return {
      srNo,
      productGroup: rawGroup || 'Ceiling & Electrical',
      description: desc,
      qty,
      unit,
      remark,
      workCategory,
      subType: ceilingSubType,
      subTypeLabel: isElec ? 'Electrical Devices, Drivers & Switches' : 'Ceiling Lighting & Linear Profiles',
      item: {
        workCategory,
        materialName: desc,
        specifications: rawGroup || '',
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: isElec ? 'Drivers & Power' : 'Ceiling Lighting',
        remarks: remark,
        variantAttributes: {
          ceilingSubType,
        },
      },
    }
  }

  // ── 7. ACCESSORIES / APPLIANCES / FALLBACK ──
  if (fileTypeHint === 'APPLIANCES') {
    return {
      srNo,
      productGroup: rawGroup || 'Appliances',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'APPLIANCES',
      subType: 'CORE_APPLIANCES',
      subTypeLabel: 'Kitchen & Home Appliances',
      item: {
        workCategory: 'APPLIANCES',
        materialName: desc,
        specifications: rawGroup || '',
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Appliances',
        remarks: remark,
        variantAttributes: {
          applianceSubType: 'CORE_APPLIANCES',
        },
      },
    }
  }

  if (fileTypeHint === 'ACCESSORIES') {
    return {
      srNo,
      productGroup: rawGroup || 'Accessories',
      description: desc,
      qty,
      unit,
      remark,
      workCategory: 'ACCESSORIES',
      subType: 'HARDWARE_FITTINGS',
      subTypeLabel: 'Accessories — Hardware & Fittings',
      item: {
        workCategory: 'ACCESSORIES',
        materialName: desc,
        specifications: rawGroup || '',
        netQuantity: qty,
        wastagePercent: 0,
        finalQuantity: qty,
        unit,
        productionPhase: 'Accessories',
        remarks: remark,
        variantAttributes: {
          accessoriesSubType: 'HARDWARE_FITTINGS',
        },
      },
    }
  }

  return {
    srNo,
    productGroup: rawGroup || 'General Material',
    description: desc,
    qty,
    unit,
    remark,
    workCategory: 'FURNITURE',
    subType: 'GENERAL',
    subTypeLabel: rawGroup || 'General & Other Supplies',
    item: {
      workCategory: 'FURNITURE',
      materialName: desc,
      specifications: rawGroup || '',
      netQuantity: qty,
      wastagePercent: 0,
      finalQuantity: qty,
      unit,
      productionPhase: rawGroup || 'General',
      remarks: remark,
      variantAttributes: {},
    },
  }
}

function buildResultFromGrid(
  grid: string[][],
  headerLines: string[],
  fileTypeHint: RequisitionImportFileType,
): ParsedRequisitionResult {
  // Extract metadata from headerLines
  let projectName: string | undefined
  let address: string | undefined
  let date: string | undefined

  for (const line of headerLines) {
    const projMatch = line.match(/Project\s*Name\s*:\s*([^\n]+?)(?:\s+Date\s*:|$)/i)
    if (projMatch && !projectName) projectName = projMatch[1].trim()
    const dateMatch = line.match(/Date\s*:\s*([0-9./-]+)/i)
    if (dateMatch && !date) date = dateMatch[1].trim()
    const addrMatch = line.match(/Address\s*:\s*([^\n]+)/i)
    if (addrMatch && !address) address = addrMatch[1].trim()
  }

  // Locate header row
  let headerIdx = -1
  let colSr = 0
  let colGroup = 1
  let colDesc = 2
  let colQty = -1
  let colUnit = 3
  let colRemark = 4

  for (let i = 0; i < Math.min(grid.length, 25); i++) {
    const row = grid[i].map((c) => cleanStr(c).toUpperCase())
    const hasDesc = row.some((c) => c.includes('DESCRIPTION') || c.includes('MATERIAL') || c.includes('ITEM'))
    const hasUnitOrQty = row.some((c) => c.includes('UNIT') || c.includes('QTY'))
    if (hasDesc && hasUnitOrQty) {
      headerIdx = i
      const srIdx = row.findIndex((c) => c.includes('SR') || c === 'SL' || c === 'SL NO')
      const grpIdx = row.findIndex((c) => c.includes('PRODUCT') || c.includes('CATEGORY') || c.includes('GROUP'))
      const descIdx = row.findIndex((c) => c.includes('DESCRIPTION') || c.includes('MATERIAL') || c.includes('ITEM'))
      const qtyIdx = row.findIndex((c) => c.includes('QTY') || c.includes('QUANTITY'))
      const unitIdx = row.findIndex((c) => c.includes('UNIT'))
      const remIdx = row.findIndex((c) => c.includes('REMARK') || c.includes('NOTE'))

      if (srIdx !== -1) colSr = srIdx
      if (grpIdx !== -1) colGroup = grpIdx
      if (descIdx !== -1) colDesc = descIdx
      colQty = qtyIdx
      if (unitIdx !== -1) colUnit = unitIdx
      if (remIdx !== -1) colRemark = remIdx
      break
    }
  }

  const startRow = headerIdx !== -1 ? headerIdx + 1 : 0
  const parsedRows: ParsedRequisitionRow[] = []
  let activeGroup = ''

  for (let i = startRow; i < grid.length; i++) {
    const row = grid[i]
    const sr = cleanStr(row[colSr])
    const grp = cleanStr(row[colGroup])
    const desc = cleanStr(row[colDesc])
    const qtyRaw = colQty !== -1 ? cleanStr(row[colQty]) : ''
    const unitRaw = cleanStr(row[colUnit])
    const remark = cleanStr(row[colRemark])

    if (grp) activeGroup = grp
    if (!desc) continue
    if (/^(prepared\s*by|checked\s*by|approved\s*by|total|grand\s*total)$/i.test(desc)) continue

    const { qty, unit } = parseQtyAndUnit(unitRaw, qtyRaw)
    parsedRows.push(
      classifyRow(activeGroup, desc, qty, unit, remark, sr, fileTypeHint),
    )
  }

  const sectionCounts: Record<string, number> = {}
  for (const r of parsedRows) {
    sectionCounts[r.subTypeLabel] = (sectionCounts[r.subTypeLabel] || 0) + 1
  }

  let detectedFileType: Exclude<RequisitionImportFileType, 'AUTO'> =
    fileTypeHint !== 'AUTO' ? fileTypeHint : 'WALL_PANELING'

  if (fileTypeHint === 'AUTO' && parsedRows.length > 0) {
    const catCounts: Record<string, number> = {}
    for (const r of parsedRows) {
      catCounts[r.workCategory] = (catCounts[r.workCategory] || 0) + 1
    }
    const topCat = Object.entries(catCounts).sort((a, b) => b[1] - a[1])[0]?.[0]
    if (topCat === 'CABINETS_CLOSETS') detectedFileType = 'CABINETS_CLOSETS'
    else if (topCat === 'CEILING' || topCat === 'ELECTRICAL_WORK') detectedFileType = 'CEILING_ELECTRICAL'
    else if (topCat === 'ACCESSORIES') detectedFileType = 'ACCESSORIES'
    else if (topCat === 'APPLIANCES') detectedFileType = 'APPLIANCES'
    else if (topCat === 'FURNITURE') detectedFileType = 'EXTRA'
    else detectedFileType = 'WALL_PANELING'
  }

  return {
    projectName,
    address,
    date,
    detectedFileType,
    rows: parsedRows,
    stats: {
      totalRows: parsedRows.length,
      sectionCounts,
    },
  }
}

export function parseRequisitionExcelBuffer(
  buffer: Buffer,
  fileTypeHint: RequisitionImportFileType = 'AUTO',
): ParsedRequisitionResult {
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const firstSheet = workbook.SheetNames[0]
  if (!firstSheet) {
    throw new Error('The uploaded Excel file has no sheets.')
  }
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheet], {
    header: 1,
    defval: '',
  })
  const grid = rawRows.map((r) => (Array.isArray(r) ? r.map((c) => cleanStr(c)) : []))
  const headerLines = grid.slice(0, 6).map((r) => r.filter(Boolean).join(' ')).filter(Boolean)
  return buildResultFromGrid(grid, headerLines, fileTypeHint)
}

export async function parseRequisitionDocxBuffer(
  buffer: Buffer,
  fileTypeHint: RequisitionImportFileType = 'AUTO',
): Promise<ParsedRequisitionResult> {
  const { value: html } = await mammoth.convertToHtml({ buffer })
  const headerLines: string[] = []
  const grid: string[][] = []

  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || []
  const beforeTable = html.split(/<table/i)[0] || ''
  const pMatches = beforeTable.match(/<(?:p|h[1-6]|div)[^>]*>([\s\S]*?)<\/(?:p|h[1-6]|div)>/gi) || []
  for (const p of pMatches) {
    const txt = cleanStr(p.replace(/<[^>]+>/g, ' '))
    if (txt) headerLines.push(txt)
  }

  for (const tbl of tableMatches) {
    const trMatches = tbl.match(/<tr[\s\S]*?<\/tr>/gi) || []
    for (const tr of trMatches) {
      const cells: string[] = []
      const tdMatches = tr.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi) || []
      for (const td of tdMatches) {
        cells.push(cleanStr(td.replace(/<[^>]+>/g, ' ')))
      }
      if (cells.some(Boolean)) grid.push(cells)
    }
  }

  if (grid.length === 0) {
    throw new Error('No requisition table was found inside this Word (.docx) document.')
  }

  return buildResultFromGrid(grid, headerLines, fileTypeHint)
}

export async function parseRequisitionPdfBuffer(
  buffer: Buffer,
  fileTypeHint: RequisitionImportFileType = 'AUTO',
): Promise<ParsedRequisitionResult> {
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
  const grid: string[][] = []

  let colBounds: {
    srMaxX: number
    groupMaxX: number
    descMaxX: number
    qtyMaxX: number | null
    unitMaxX: number
  } | null = null
  let tableStarted = false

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

    items.sort((a, b) => b.y - a.y || a.x - b.x)
    const lines: Array<{ y: number; items: TextItem[] }> = []
    for (const item of items) {
      const last = lines[lines.length - 1]
      if (last && Math.abs(last.y - item.y) <= 4.5) {
        last.items.push(item)
      } else {
        lines.push({ y: item.y, items: [item] })
      }
    }
    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x)
    }

    for (const line of lines) {
      const fullText = line.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim()
      if (!fullText) continue

      if (!tableStarted) {
        const upper = fullText.toUpperCase()
        const hasDesc = upper.includes('DESCRIPTION') || upper.includes('MATERIAL')
        const hasUnit = upper.includes('UNIT') || upper.includes('QTY')
        if (hasDesc && hasUnit) {
          const srItem = line.items.find((i) => /^(SR\.?\s*NO|SL\.?)$/i.test(i.str.trim()))
          const grpItem = line.items.find((i) => /PRODUCT|DETAILS|CATEGORY/i.test(i.str.trim()))
          const descItem = line.items.find((i) => /DESCRIPTION|MATERIAL/i.test(i.str.trim()))
          const qtyItem = line.items.find((i) => /^QTY/i.test(i.str.trim()))
          const unitItem = line.items.find((i) => /^UNIT$/i.test(i.str.trim()))
          const remItem = line.items.find((i) => /REMARK/i.test(i.str.trim()))

          if (descItem && (unitItem || qtyItem)) {
            const firstColX = srItem ? srItem.x : 40
            const grpX = grpItem ? grpItem.x : firstColX + 45
            const descX = descItem.x
            const qtyX = qtyItem ? qtyItem.x : null
            const unitX = unitItem ? unitItem.x : (qtyX ? qtyX + 50 : descX + 180)
            const remX = remItem ? remItem.x : unitX + 60

            colBounds = {
              srMaxX: (firstColX + grpX) / 2,
              groupMaxX: (grpX + descX) / 2,
              descMaxX: qtyX ? (descX + qtyX) / 2 : (descX + unitX) / 2,
              qtyMaxX: qtyX ? (qtyX + unitX) / 2 : null,
              unitMaxX: (unitX + remX) / 2,
            }
            tableStarted = true
            grid.push(
              qtyX
                ? ['Sr.no', 'Product Details', 'Description', 'Qty', 'Unit', 'Remark']
                : ['Sr.no', 'Product Details', 'Description', 'Unit', 'Remark'],
            )
            continue
          }
        }
        headerLines.push(fullText)
        continue
      }

      if (/prepared\s*by|checked\s*by|approved\s*by/i.test(fullText)) {
        continue
      }

      if (!colBounds) continue

      let sr = ''
      let grp = ''
      let desc = ''
      let qty = ''
      let unit = ''
      let remark = ''

      for (const item of line.items) {
        const t = item.str.trim()
        if (!t) continue
        if (item.x < colBounds.srMaxX) {
          sr = sr ? `${sr} ${t}` : t
        } else if (item.x < colBounds.groupMaxX) {
          grp = grp ? `${grp} ${t}` : t
        } else if (item.x < colBounds.descMaxX) {
          desc = desc ? `${desc} ${t}` : t
        } else if (colBounds.qtyMaxX !== null && item.x < colBounds.qtyMaxX) {
          qty = qty ? `${qty} ${t}` : t
        } else if (item.x < colBounds.unitMaxX) {
          unit = unit ? `${unit} ${t}` : t
        } else {
          remark = remark ? `${remark} ${t}` : t
        }
      }

      if (colBounds.qtyMaxX !== null) {
        grid.push([sr, grp, desc, qty, unit, remark])
      } else {
        grid.push([sr, grp, desc, unit, remark])
      }
    }
  }

  if (!tableStarted || grid.length <= 1) {
    throw new Error(
      'Could not extract a requisition table from this PDF. Please make sure it is a text-based PDF (not a scanned image), or upload Excel/Word.',
    )
  }

  return buildResultFromGrid(grid, headerLines, fileTypeHint)
}
