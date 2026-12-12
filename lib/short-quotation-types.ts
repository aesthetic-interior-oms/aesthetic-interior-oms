export type ShortQuotationPackage = 'PLATINUM' | 'PREMIUM' | 'LUXURY' | 'MIX'

export type ShortQuotationLine = {
  id: string
  name: string
  quantitySqft: number | null
  unitPrice: number | null
  total: number
  isLumpSum: boolean
  included?: boolean
  unitPriceLabel?: string
  /** Reference to a detail-quotation catalog item (informational only, not shown in PDF) */
  catalogItemId?: string
  /** Which catalog template the item came from */
  catalogTemplateKey?: string
  /** Catalog item materials description */
  materials?: string
}

export type ShortQuotationRoom = {
  id: string
  floorId: string
  name: string
  sortOrder: number
  lines: ShortQuotationLine[]
}

export type ShortQuotationFloor = {
  id: string
  name: string
  sortOrder: number
}

export type ShortQuotationContent = {
  version: 1
  documentType: 'short'
  packageTier: ShortQuotationPackage
  versionTitle?: string
  quotationDate: string
  expiryMonth?: string
  quotationCode?: string
  downloadedAt?: string
  clientName: string
  clientAddress: string
  subject: string
  introLetter: string
  terms?: string
  floors: ShortQuotationFloor[]
  rooms: ShortQuotationRoom[]
  footerNotes: string[]
  discountAmount?: number
  discountPercent?: number
}

export type ShortQuotationLineWithSerial = ShortQuotationLine & {
  serialNo: number
  roomId: string
  roomName: string
  floorId: string
  floorName: string
}

export type ShortQuotationRoomSummary = {
  room: ShortQuotationRoom
  floorName: string
  lines: ShortQuotationLineWithSerial[]
  total: number
}

export type ShortQuotationFloorSummary = {
  floor: ShortQuotationFloor
  rooms: ShortQuotationRoomSummary[]
  total: number
}

export type ShortQuotationSummary = {
  floors: ShortQuotationFloorSummary[]
  grandTotal: number
  allLines: ShortQuotationLineWithSerial[]
}
