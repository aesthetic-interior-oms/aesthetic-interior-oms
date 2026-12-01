import { NextRequest, NextResponse } from 'next/server'
import { LeadAssignmentDepartment, QuotationWorkType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { logQuotationWorkActivity } from '@/lib/quotation-daily-work'
import {
  buildQuotationLeadWhere,
  canAccessQuotationDraft,
  canEditQuotationDraft,
} from '@/lib/quotation-auth'
import { calculateQuotationTotals, normalizeQuotationContent } from '@/lib/quotation-calculations'
import { getDetailVersionTitle } from '@/lib/detail-quotation-format'
import { calculateLeadQuotationSqftSummary } from '@/lib/quotation-sqft-calculator'
import { recalculateQuotationUserPerformance } from '@/lib/quotation-performance'
import {
  applyQuotationTypeToContent,
  buildDefaultQuotationContent,
  DEFAULT_QUOTATION_TEMPLATE_KEY,
  getQuotationTemplate,
  listQuotationTemplates,
} from '@/lib/quotation-templates'
import { getMergedQuotationTemplates } from '@/lib/quotation-overrides'
import {
  buildDefaultShortQuotationContent,
  DEFAULT_SHORT_FOOTER_NOTES,
  DEFAULT_SHORT_INTRO_LETTER,
  DEFAULT_SHORT_TERMS,
} from '@/lib/short-quotation-default'
import {
  buildShortQuotationSummary,
  normalizeShortQuotationContent,
  todayShortQuotationDate,
} from '@/lib/short-quotation-calculations'
import {
  isDetailQuotationContent,
  isShortQuotationContent,
  resolveQuotationDocumentType,
  type QuotationStoredContent,
} from '@/lib/quotation-document'
import { extractQuotationItems } from '@/lib/quotation-version-impact'
import type {
  ShortQuotationContent,
  ShortQuotationFloor,
  ShortQuotationLine,
  ShortQuotationPackage,
  ShortQuotationRoom,
} from '@/lib/short-quotation-types'
import type {
  QuotationDraftContent,
  QuotationDraftPayload,
  QuotationFileType,
  QuotationArea,
  QuotationLineItem,
  QuotationSection,
} from '@/lib/quotation-types'

type RouteContext = { params: Promise<{ id: string }> }

type SaveQuotationDraftBody = {
  documentType?: unknown
  slotIndex?: unknown
  saveAllSlots?: unknown
  targetSlots?: unknown
  quotationType?: unknown
  projectSqft?: unknown
  content?: unknown
  status?: unknown
}

async function resolveLeadId(context: RouteContext): Promise<string | null> {
  const resolvedParams = await context.params
  const id = resolvedParams?.id
  if (typeof id !== 'string') return null
  const trimmed = id.trim()
  return trimmed.length > 0 ? trimmed : null
}

function toOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value.trim().replace(/,/g, ''))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function toQuotationType(value: unknown): QuotationFileType | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toUpperCase()
  if (normalized === 'MIX') return 'MIXED'
  if (
    normalized === 'PREMIUM' ||
    normalized === 'STANDARD' ||
    normalized === 'BASIC' ||
    normalized === 'MIXED' ||
    normalized === 'PLATINUM' ||
    normalized === 'LUXURY'
  ) {
    return normalized as QuotationFileType
  }
  return null
}

function toDraftStatus(value: unknown): 'DRAFT' | 'FINALIZED' | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toUpperCase()
  if (normalized === 'DRAFT' || normalized === 'FINALIZED') return normalized
  return null
}

function toRequestedDocumentType(value: unknown): 'short' | 'detail' | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (normalized === 'short' || normalized === 'detail') return normalized
  return null
}

function toShortQuotationPackage(value: unknown): ShortQuotationPackage | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toUpperCase()
  if (normalized === 'PLATINUM' || normalized === 'PREMIUM' || normalized === 'LUXURY' || normalized === 'MIX') {
    return normalized
  }
  if (normalized === 'MIXED') {
    return 'MIX'
  }
  return null
}

function toShortQuotationLine(value: unknown): ShortQuotationLine | null {
  if (typeof value !== 'object' || value === null) return null
  const line = value as Record<string, unknown>
  if (typeof line.id !== 'string' || typeof line.name !== 'string') return null
  return {
    id: line.id,
    name: line.name,
    quantitySqft: toOptionalNumber(line.quantitySqft),
    unitPrice: toOptionalNumber(line.unitPrice),
    total: toOptionalNumber(line.total) ?? 0,
    isLumpSum: Boolean(line.isLumpSum),
    // Preserve included flag — false means temporarily disabled by SR CRM / quotation team
    included: line.included === false ? false : true,
    unitPriceLabel: typeof line.unitPriceLabel === 'string' ? line.unitPriceLabel : undefined,
    catalogItemId: typeof line.catalogItemId === 'string' ? line.catalogItemId : undefined,
    catalogTemplateKey: typeof line.catalogTemplateKey === 'string' ? line.catalogTemplateKey : undefined,
    materials: typeof line.materials === 'string' ? line.materials : undefined,
  }
}

function toShortQuotationContent(value: unknown): ShortQuotationContent | null {
  if (!isShortQuotationContent(value)) return null
  const record = value as Record<string, unknown>
  const packageTier = toShortQuotationPackage(record.packageTier) ?? 'PREMIUM'

  const floors = Array.isArray(record.floors)
    ? record.floors
        .map((item) => {
          if (typeof item !== 'object' || item === null) return null
          const floor = item as Record<string, unknown>
          if (typeof floor.id !== 'string' || typeof floor.name !== 'string') return null
          return {
            id: floor.id,
            name: floor.name,
            sortOrder: typeof floor.sortOrder === 'number' ? floor.sortOrder : 0,
          } satisfies ShortQuotationFloor
        })
        .filter((item): item is ShortQuotationFloor => Boolean(item))
    : []

  const rooms = Array.isArray(record.rooms)
    ? record.rooms
        .map((item) => {
          if (typeof item !== 'object' || item === null) return null
          const room = item as Record<string, unknown>
          if (
            typeof room.id !== 'string' ||
            typeof room.floorId !== 'string' ||
            typeof room.name !== 'string'
          ) {
            return null
          }
          const lines = Array.isArray(room.lines)
            ? room.lines
                .map((line) => toShortQuotationLine(line))
                .filter((line): line is ShortQuotationLine => Boolean(line))
            : []
          return {
            id: room.id,
            floorId: room.floorId,
            name: room.name,
            sortOrder: typeof room.sortOrder === 'number' ? room.sortOrder : 0,
            lines,
          } satisfies ShortQuotationRoom
        })
        .filter((item): item is ShortQuotationRoom => Boolean(item))
    : []

  const footerNotes = Array.isArray(record.footerNotes)
    ? record.footerNotes.filter((note): note is string => typeof note === 'string')
    : DEFAULT_SHORT_FOOTER_NOTES

  const terms = typeof record.terms === 'string' && record.terms.trim() ? record.terms : DEFAULT_SHORT_TERMS

  return {
    version: 1,
    documentType: 'short',
    packageTier,
    quotationDate: typeof record.quotationDate === 'string' ? record.quotationDate : '',
    quotationCode: typeof record.quotationCode === 'string' ? record.quotationCode : undefined,
    downloadedAt: typeof record.downloadedAt === 'string' ? record.downloadedAt : undefined,
    clientName: typeof record.clientName === 'string' ? record.clientName : '',
    clientAddress: typeof record.clientAddress === 'string' ? record.clientAddress : '',
    subject: typeof record.subject === 'string' ? record.subject : '',
    introLetter: typeof record.introLetter === 'string' && record.introLetter.trim() ? record.introLetter : DEFAULT_SHORT_INTRO_LETTER,
    terms,
    floors,
    rooms,
    footerNotes,
    // Preserve version title from user-named "Save As" versions
    versionTitle: typeof record.versionTitle === 'string' && record.versionTitle.trim() ? record.versionTitle.trim() : undefined,
  }
}

function toDetailQuotationContent(value: unknown): QuotationDraftContent | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.sections) || !Array.isArray(record.lineItems)) return null

  const sections = record.sections
    .map((item) => {
      if (typeof item !== 'object' || item === null) return null
      const section = item as Record<string, unknown>
      if (typeof section.id !== 'string' || typeof section.name !== 'string') return null
      return {
        id: section.id,
        name: section.name,
        sortOrder: typeof section.sortOrder === 'number' ? section.sortOrder : 0,
        ...(typeof section.sectionType === 'string' ? { sectionType: section.sectionType as any } : {}),
      } satisfies QuotationSection
    })
    .filter((item): item is QuotationSection => Boolean(item))

  const areas = Array.isArray(record.areas)
    ? record.areas
        .map((item) => {
          if (typeof item !== 'object' || item === null) return null
          const area = item as Record<string, unknown>
          if (typeof area.id !== 'string' || typeof area.floorId !== 'string' || typeof area.name !== 'string') return null
          return {
            id: area.id,
            floorId: area.floorId,
            name: area.name,
            sortOrder: typeof area.sortOrder === 'number' ? area.sortOrder : 0,
          } satisfies QuotationArea
        })
        .filter((item): item is QuotationArea => Boolean(item))
    : []

  const lineItems = record.lineItems
    .map((item) => {
      if (typeof item !== 'object' || item === null) return null
      const line = item as Record<string, unknown>
      if (
        typeof line.id !== 'string' ||
        typeof line.sectionId !== 'string' ||
        typeof line.description !== 'string'
      ) {
        return null
      }
      const parsed: QuotationLineItem = {
        id: line.id,
        sectionId: line.sectionId,
        ...(typeof line.areaId === 'string' && line.areaId.trim() ? { areaId: line.areaId.trim() } : {}),
        description: line.description,
        unit:
          line.unit === 'sqft' ||
          line.unit === 'nos' ||
          line.unit === 'ls' ||
          line.unit === 'rmt' ||
          line.unit === 'rft'
            ? line.unit
            : 'sqft',
        rate: toOptionalNumber(line.rate) ?? 0,
        quantity: toOptionalNumber(line.quantity) ?? 0,
        amount: toOptionalNumber(line.amount) ?? 0,
        included: line.included === false ? false : true,
        isCustom: Boolean(line.isCustom),
      }
      if (typeof line.templateId === 'string' && line.templateId.trim()) {
        parsed.templateId = line.templateId.trim()
      }
      if (typeof line.catalogTemplateKey === 'string' && line.catalogTemplateKey.trim()) {
        parsed.catalogTemplateKey = line.catalogTemplateKey.trim()
      }
      if (line.isFinishingElectrical === true) {
        parsed.isFinishingElectrical = true
      }
      const serialNo = toOptionalNumber(line.serialNo)
      if (serialNo !== null) parsed.serialNo = serialNo
      if (typeof line.materials === 'string' && line.materials.trim()) {
        parsed.materials = line.materials
      }
      const rateMin = toOptionalNumber(line.rateMin)
      const rateMax = toOptionalNumber(line.rateMax)
      if (rateMin !== null) parsed.rateMin = rateMin
      if (rateMax !== null) parsed.rateMax = rateMax
      if (line.priceOnRequest === true) parsed.priceOnRequest = true
      if (typeof line.notes === 'string' && line.notes.trim()) {
        parsed.notes = line.notes
      }
      if (typeof line.unitPriceLabel === 'string') {
        parsed.unitPriceLabel = line.unitPriceLabel
      }
      return parsed
    })
    .filter((item): item is QuotationLineItem => item !== null)

  const templateKey =
    typeof record.templateKey === 'string' && record.templateKey.trim()
      ? record.templateKey.trim()
      : DEFAULT_QUOTATION_TEMPLATE_KEY

  return {
    version: 1,
    documentType: 'detail',
    templateKey,
    sections,
    areas,
    lineItems,
    discountPercent: toOptionalNumber(record.discountPercent) ?? 0,
    discountAmount: toOptionalNumber(record.discountAmount) ?? 0,
    taxPercent: toOptionalNumber(record.taxPercent) ?? 0,
    notes: typeof record.notes === 'string' ? record.notes : '',
    terms:
      typeof record.terms === 'string' && record.terms.trim()
        ? record.terms
        : getQuotationTemplate(templateKey).defaultTerms,
    quotationDate: typeof record.quotationDate === 'string' ? record.quotationDate : undefined,
    quotationCode: typeof record.quotationCode === 'string' ? record.quotationCode : undefined,
    downloadedAt: typeof record.downloadedAt === 'string' ? record.downloadedAt : undefined,
    subject: typeof record.subject === 'string' ? record.subject : undefined,
    introLetter: typeof record.introLetter === 'string' ? record.introLetter : undefined,
    paymentTerms: typeof record.paymentTerms === 'string' ? record.paymentTerms : undefined,
    durationNotes: typeof record.durationNotes === 'string' ? record.durationNotes : undefined,
    drawingDesign: typeof record.drawingDesign === 'string' ? record.drawingDesign : undefined,
    signatoryName: typeof record.signatoryName === 'string' ? record.signatoryName : undefined,
    signatoryTitle: typeof record.signatoryTitle === 'string' ? record.signatoryTitle : undefined,
    summarySubject: typeof record.summarySubject === 'string' ? record.summarySubject : undefined,
    clientName: typeof record.clientName === 'string' ? record.clientName : undefined,
    clientAddress: typeof record.clientAddress === 'string' ? record.clientAddress : undefined,
    versionTitle: typeof record.versionTitle === 'string' ? record.versionTitle : undefined,
  }
}

function parseStoredQuotationContent(value: unknown): QuotationStoredContent | null {
  const shortContent = toShortQuotationContent(value)
  if (shortContent) return shortContent
  return toDetailQuotationContent(value)
}

function toSlotIndex(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3) return value
  if (typeof value === 'string') {
    const parsed = parseInt(value.trim(), 10)
    if (parsed >= 1 && parsed <= 3) return parsed
  }
  return 1
}

function buildDraftKey(
  documentType: 'short' | 'detail',
  packageTier?: ShortQuotationPackage | null,
  slotIndex: number = 1,
) {
  if (documentType === 'detail') {
    return slotIndex === 1 ? 'detail' : `detail:slot:${slotIndex}`
  }
  return `short:${(packageTier ?? 'PREMIUM').toLowerCase()}`
}

function buildOwnedDraftKey(baseDraftKey: string, ownerUserId: string) {
  return `${baseDraftKey}:owner:${ownerUserId}`
}

function matchesBaseDraftKey(draftKey: string, baseDraftKey: string) {
  if (baseDraftKey === 'detail' || baseDraftKey === 'detail:slot:1') {
    return (
      draftKey === 'detail' ||
      draftKey === 'detail:slot:1' ||
      draftKey === 'pc:slot:1' ||
      draftKey.startsWith('detail:owner:') ||
      draftKey.startsWith('detail:slot:1:owner:')
    )
  }
  if (baseDraftKey.startsWith('detail:slot:')) {
    const slotStr = baseDraftKey.replace('detail:slot:', '')
    return (
      draftKey === baseDraftKey ||
      draftKey === `pc:slot:${slotStr}` ||
      draftKey.startsWith(`${baseDraftKey}:owner:`)
    )
  }
  return draftKey === baseDraftKey || draftKey.startsWith(`${baseDraftKey}:owner:`)
}

function isOwnedDraftKey(draftKey: string, ownerUserId: string) {
  return draftKey.endsWith(`:owner:${ownerUserId}`)
}

function pickVisibleDraftsForUser<
  T extends {
    id: string
    draftKey: string
    updatedAt: Date
  },
>(drafts: T[], _ownerUserId: string): T[] {
  const baseKeys = [
    'detail',
    'detail:slot:2',
    'detail:slot:3',
    'short:platinum',
    'short:premium',
    'short:luxury',
    'short:mix',
  ]
  const picked = new Map<string, T>()

  for (const baseKey of baseKeys) {
    const matches = drafts
      .filter((draft) => matchesBaseDraftKey(draft.draftKey, baseKey))
      .sort((first, second) => second.updatedAt.getTime() - first.updatedAt.getTime())
    const selected = matches[0]

    if (selected) {
      picked.set(selected.id, selected)
    }
  }

  return Array.from(picked.values()).sort(
    (first, second) => second.updatedAt.getTime() - first.updatedAt.getTime(),
  )
}

function serializeDraft(draft: {
  id: string
  draftKey?: string
  createdById?: string
  quotationType: string
  projectSqft: number | null
  content: unknown
  grandTotal: number
  status: 'DRAFT' | 'FINALIZED'
  createdAt: Date
  updatedAt: Date
}): QuotationDraftPayload & { id: string; createdAt: string; updatedAt: string } {
  return {
    id: draft.id,
    draftKey: draft.draftKey,
    createdById: draft.createdById,
    quotationType: draft.quotationType as QuotationFileType,
    projectSqft: draft.projectSqft,
    content: draft.content as QuotationDraftContent,
    grandTotal: draft.grandTotal,
    status: draft.status,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
  }
}

function resolveTemplateKey(value: string | null): string {
  if (!value?.trim()) return DEFAULT_QUOTATION_TEMPLATE_KEY
  const template = getQuotationTemplate(value.trim())
  return template.key
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const leadId = await resolveLeadId(context)
    if (!leadId) {
      return NextResponse.json({ success: false, error: 'Invalid lead id' }, { status: 400 })
    }

    const actorDepartments = authResult.actor.userDepartments ?? []
    if (!canAccessQuotationDraft(actorDepartments)) {
      return NextResponse.json(
        { success: false, error: 'Only quotation team, Senior CRM, or Admin can access quotation drafts' },
        { status: 403 },
      )
    }

    const leadWhere = buildQuotationLeadWhere({
      leadId,
      actorUserId: authResult.actorUserId,
      actorDepartments,
      actorRoles: authResult.actorRoles,
    })
    if (!leadWhere) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const lead = await prisma.lead.findFirst({
      where: leadWhere,
      select: {
        id: true,
        name: true,
        location: true,
        stage: true,
        subStatus: true,
        agreementType: true,
        activeAgreementSubmissionId: true,
        visits: {
          orderBy: { scheduledAt: 'desc' },
          take: 1,
          select: { projectSqft: true, visitType: true },
        },
        assignments: {
          where: { department: LeadAssignmentDepartment.QUOTATION },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { userId: true },
        },
        quotationDrafts: {
          orderBy: { updatedAt: 'desc' },
        },
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead not found or not accessible' }, { status: 404 })
    }

    const assignedQuotationUserId = lead.assignments[0]?.userId ?? null
    const isPartialLead =
      lead.stage === 'PARTIAL_VISIT_PHASE' ||
      lead.stage === 'PARTIAL_QUOTATION_PHASE' ||
      lead.visits[0]?.visitType === 'PARTIAL_WORK_VISIT'

    const canEdit = canEditQuotationDraft({
      actorDepartments,
      actorUserId: authResult.actorUserId,
      leadSubStatus: lead.subStatus,
      assignedQuotationUserId,
      leadStage: lead.stage,
      isPartialLead,
    })

    const projectSqft = lead.visits[0]?.projectSqft ?? null
    const requestedTemplateKey = resolveTemplateKey(request.nextUrl.searchParams.get('templateKey'))
    const requestedDocumentType = toRequestedDocumentType(request.nextUrl.searchParams.get('documentType'))
    const requestedShortPackage = toShortQuotationPackage(request.nextUrl.searchParams.get('packageTier')) ?? 'PREMIUM'
    const requestedSlot = toSlotIndex(request.nextUrl.searchParams.get('slot'))
    const requestedDraftKey = requestedDocumentType
      ? buildDraftKey(requestedDocumentType, requestedShortPackage, requestedSlot)
      : null
    const savedDrafts = lead.quotationDrafts ?? []
    const visibleDrafts = pickVisibleDraftsForUser(savedDrafts, authResult.actorUserId)
    const matchingRequestedDrafts = requestedDraftKey
      ? savedDrafts
          .filter((draft) => matchesBaseDraftKey(draft.draftKey, requestedDraftKey))
          .sort((first, second) => second.updatedAt.getTime() - first.updatedAt.getTime())
      : []
    // CRITICAL FIX: When a specific draft key (e.g. short:platinum, short:luxury, detail:slot:2) is requested,
    // only select the matching draft. Never fall back to visibleDrafts[0] (which may be a different package tier like short:premium),
    // because that caused packages to mirror and overwrite each other.
    const selectedDraft = requestedDraftKey
      ? (matchingRequestedDrafts[0] ?? null)
      : (visibleDrafts[0] ?? null)

    const availableSlots = [1, 2, 3].map((s) => {
      const bKey = s === 1 ? 'detail' : `detail:slot:${s}`
      const matches = savedDrafts
        .filter((d) => matchesBaseDraftKey(d.draftKey, bKey))
        .sort((first, second) => second.updatedAt.getTime() - first.updatedAt.getTime())
      const foundDraft = matches[0]

      const c = foundDraft?.content as Record<string, unknown> | undefined
      const title =
        typeof c?.versionTitle === 'string' && c.versionTitle.trim() && !c.versionTitle.startsWith('Version ')
          ? c.versionTitle.trim()
          : getDetailVersionTitle(s)

      let subtotal = foundDraft?.grandTotal ?? 0
      let discountAmount = 0
      if (foundDraft && isDetailQuotationContent(foundDraft.content)) {
        const norm = normalizeQuotationContent(foundDraft.content as QuotationDraftContent)
        const totals = calculateQuotationTotals(norm)
        subtotal = totals.subtotal
        discountAmount = totals.discountAmount
      }

      return {
        slotIndex: s,
        exists: Boolean(foundDraft),
        title,
        subtotal,
        discountAmount,
        grandTotal: foundDraft?.grandTotal ?? 0,
        updatedAt: foundDraft?.updatedAt?.toISOString() ?? null,
      }
    })

    const sqftSummary = calculateLeadQuotationSqftSummary(visibleDrafts, 0)

    if (!selectedDraft) {
      let shortContent: ShortQuotationContent
      // If requesting a short quotation tier that has not been saved yet,
      // inherit rooms & floors from another existing short draft if available,
      // so the user doesn't have to rebuild all rooms from scratch, BUT strictly set packageTier to requestedShortPackage.
      const existingShortDraft = savedDrafts.find((d) => isShortQuotationContent(d.content))
      if (requestedDocumentType === 'short' && existingShortDraft && isShortQuotationContent(existingShortDraft.content)) {
        const baseNorm = normalizeShortQuotationContent(existingShortDraft.content as ShortQuotationContent)
        shortContent = {
          ...baseNorm,
          packageTier: requestedShortPackage,
          quotationCode: undefined,
          downloadedAt: undefined,
          floors: baseNorm.floors.map((f) => ({ ...f })),
          rooms: baseNorm.rooms.map((r) => ({
            ...r,
            lines: r.lines.map((l) => ({ ...l })),
          })),
          footerNotes: [...baseNorm.footerNotes],
        }
      } else {
        shortContent = buildDefaultShortQuotationContent({
          clientName: lead.name,
          clientAddress: lead.location,
          packageTier: requestedShortPackage,
        })
      }
      const shortSummary = buildShortQuotationSummary(shortContent)
      const detailContent = buildDefaultQuotationContent({
        templateKey: requestedTemplateKey,
        quotationType: 'STANDARD',
        projectSqft,
      })
      detailContent.versionTitle = getDetailVersionTitle(requestedSlot)
      const detailTotals = calculateQuotationTotals(detailContent)

      const mergedTemplates = await getMergedQuotationTemplates()

      return NextResponse.json({
        success: true,
        data: {
          draft: null,
          documentType: requestedDocumentType ?? ('short' as const),
          defaultDraft: {
            quotationType: requestedShortPackage as QuotationFileType,
            projectSqft,
            content: shortContent,
            grandTotal: shortSummary.grandTotal,
            status: 'DRAFT' as const,
          },
          defaultDetailDraft: {
            quotationType: 'STANDARD' as QuotationFileType,
            projectSqft,
            content: detailContent,
            grandTotal: detailTotals.grandTotal,
            status: 'DRAFT' as const,
          },
          availableSlots,
          sqftSummary,
          templates: listQuotationTemplates(),
          fullTemplates: mergedTemplates,
          lead: {
            id: lead.id,
            name: lead.name,
            location: lead.location,
            subStatus: lead.subStatus,
            projectSqft,
          },
          canEdit,
        },
      })
    }

    const savedContent = selectedDraft.content
    const documentType = resolveQuotationDocumentType(savedContent)
    const mergedTemplates = await getMergedQuotationTemplates()

    let draftToReturn = selectedDraft
    if (requestedDocumentType === 'short' && isShortQuotationContent(savedContent)) {
      draftToReturn = {
        ...selectedDraft,
        quotationType: requestedShortPackage,
        content: {
          ...(savedContent as ShortQuotationContent),
          packageTier: requestedShortPackage,
        },
      }
    }

    const POST_AGREEMENT_STAGES = new Set([
      'CONVERSION',
      'PROJECT_SETUP',
      'MATERIAL_PLANNING',
      'PROCUREMENT',
      'SITE_EXECUTION',
      'QUALITY_CHECK',
      'HANDOVER',
    ])
    const isPostAgreement =
      POST_AGREEMENT_STAGES.has(lead.stage as string) ||
      Boolean(lead.agreementType)

    let protectedItemIds: string[] = []
    if (isPostAgreement && documentType === 'detail') {
      const activeAgreementSub = lead.activeAgreementSubmissionId
        ? await prisma.quotationWorkSubmission.findFirst({
            where: { id: lead.activeAgreementSubmissionId, leadId: lead.id },
            select: { contentSnapshot: true },
          })
        : await prisma.quotationWorkSubmission.findFirst({
            where: { leadId: lead.id, isActiveAgreement: true },
            select: { contentSnapshot: true },
          })

      const baselineDraft =
        lead.quotationDrafts.find((d) => d.draftKey === 'detail:slot:1') ??
        lead.quotationDrafts.find((d) => d.draftKey === 'detail')

      const sourceSnapshot =
        activeAgreementSub?.contentSnapshot ?? baselineDraft?.content ?? null

      if (sourceSnapshot) {
        protectedItemIds = extractQuotationItems(sourceSnapshot)
          .map((item) => item.id)
          .filter((id): id is string => Boolean(id))
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        draft: serializeDraft(draftToReturn),
        documentType,
        defaultDraft: null,
        availableSlots,
        sqftSummary,
        templates: listQuotationTemplates(),
        fullTemplates: mergedTemplates,
        activeTemplate:
          documentType === 'detail' && isDetailQuotationContent(savedContent)
            ? getQuotationTemplate(savedContent.templateKey).key
            : null,
        lead: {
          id: lead.id,
          name: lead.name,
          location: lead.location,
          subStatus: lead.subStatus,
          projectSqft: selectedDraft.projectSqft ?? projectSqft,
        },
        canEdit,
        isPostAgreement,
        protectedItemIds,
      },
    })
  } catch (error) {
    console.error('[lead/:id/quotation-draft][GET] Error:', error)
    return NextResponse.json({ success: false, error: 'Failed to load quotation draft' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const leadId = await resolveLeadId(context)
    if (!leadId) {
      return NextResponse.json({ success: false, error: 'Invalid lead id' }, { status: 400 })
    }

    const body = (await request.json().catch(() => ({}))) as SaveQuotationDraftBody
    const requestedSlot = toSlotIndex(body.slotIndex)
    const saveAllSlots = Boolean(body.saveAllSlots)
    const targetSlotsInput = Array.isArray(body.targetSlots)
      ? (body.targetSlots as unknown[]).map((s: unknown) => toSlotIndex(s)).filter((s: number, i: number, self: number[]) => self.indexOf(s) === i)
      : [1, 2, 3]

    const quotationType = toQuotationType(body.quotationType) ?? 'STANDARD'
    const projectSqft = toOptionalNumber(body.projectSqft)
    const contentInput = parseStoredQuotationContent(body.content)
    const status = toDraftStatus(body.status) ?? 'DRAFT'

    if (!contentInput) {
      return NextResponse.json({ success: false, error: 'Invalid quotation content' }, { status: 400 })
    }

    const actorDepartments = authResult.actor.userDepartments ?? []
    if (!canAccessQuotationDraft(actorDepartments)) {
      return NextResponse.json(
        { success: false, error: 'Only quotation team, Senior CRM, or Admin can save quotation drafts' },
        { status: 403 },
      )
    }

    const leadWhere = buildQuotationLeadWhere({
      leadId,
      actorUserId: authResult.actorUserId,
      actorDepartments,
      actorRoles: authResult.actorRoles,
    })
    if (!leadWhere) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const lead = await prisma.lead.findFirst({
      where: leadWhere,
      select: {
        id: true,
        stage: true,
        subStatus: true,
        agreementType: true,
        activeAgreementSubmissionId: true,
        visits: {
          orderBy: { scheduledAt: 'desc' },
          take: 1,
          select: { projectSqft: true, visitType: true },
        },
        assignments: {
          where: { department: LeadAssignmentDepartment.QUOTATION },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { userId: true },
        },
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead not found or not accessible' }, { status: 404 })
    }

    const assignedQuotationUserId = lead.assignments[0]?.userId ?? null
    const isPartialLead =
      lead.stage === 'PARTIAL_VISIT_PHASE' ||
      lead.stage === 'PARTIAL_QUOTATION_PHASE' ||
      lead.visits[0]?.visitType === 'PARTIAL_WORK_VISIT'

    const canEdit = canEditQuotationDraft({
      actorDepartments,
      actorUserId: authResult.actorUserId,
      leadSubStatus: lead.subStatus,
      assignedQuotationUserId,
      leadStage: lead.stage,
      isPartialLead,
    })

    if (!canEdit) {
      return NextResponse.json(
        {
          success: false,
          error: 'Quotation can only be edited while work is in progress on an assigned lead',
        },
        { status: 403 },
      )
    }

    const resolvedProjectSqft =
      projectSqft && projectSqft > 0 ? projectSqft : lead.visits[0]?.projectSqft ?? null

    const isShort = isShortQuotationContent(contentInput)
    const savedQuotationDate =
      typeof contentInput?.quotationDate === 'string' && contentInput.quotationDate.trim().length > 0
        ? contentInput.quotationDate.trim()
        : todayShortQuotationDate()
    const calculatedContent = isShort
      ? normalizeShortQuotationContent(contentInput)
      : normalizeQuotationContent(
          applyQuotationTypeToContent(contentInput, quotationType),
        )
    const normalizedContent = {
      ...calculatedContent,
      quotationDate: savedQuotationDate,
    }
    const grandTotal = isShort
      ? buildShortQuotationSummary(normalizedContent as ShortQuotationContent).grandTotal
      : calculateQuotationTotals(normalizedContent as QuotationDraftContent).grandTotal
    const storedQuotationType = isShort
      ? (normalizedContent as ShortQuotationContent).packageTier
      : quotationType

    const documentType = isShort ? 'short' : 'detail'

    if (!isShort && saveAllSlots) {
      const targetSlots = targetSlotsInput.length > 0 ? targetSlotsInput : [1, 2, 3]
      const upsertPromises = targetSlots.flatMap((s: number) => {
        const bKey = s === 1 ? 'detail' : `detail:slot:${s}`
        const dKey = buildOwnedDraftKey(bKey, authResult.actorUserId)
        const slotContent = {
          ...normalizedContent,
          versionTitle: getDetailVersionTitle(s),
        }
        const ownedUpsert = prisma.quotationDraft.upsert({
          where: { leadId_draftKey: { leadId: lead.id, draftKey: dKey } },
          create: {
            leadId: lead.id,
            draftKey: dKey,
            createdById: authResult.actorUserId,
            updatedById: authResult.actorUserId,
            quotationType: storedQuotationType,
            projectSqft: resolvedProjectSqft,
            content: slotContent,
            grandTotal,
            status,
          },
          update: {
            updatedById: authResult.actorUserId,
            quotationType: storedQuotationType,
            projectSqft: resolvedProjectSqft,
            content: slotContent,
            grandTotal,
            status,
          },
        })
        // Also sync the shared base key so other roles always read the latest version
        const baseUpsert = prisma.quotationDraft.upsert({
          where: { leadId_draftKey: { leadId: lead.id, draftKey: bKey } },
          create: {
            leadId: lead.id,
            draftKey: bKey,
            createdById: authResult.actorUserId,
            updatedById: authResult.actorUserId,
            quotationType: storedQuotationType,
            projectSqft: resolvedProjectSqft,
            content: slotContent,
            grandTotal,
            status,
          },
          update: {
            updatedById: authResult.actorUserId,
            quotationType: storedQuotationType,
            projectSqft: resolvedProjectSqft,
            content: slotContent,
            grandTotal,
            status,
          },
        })
        return [ownedUpsert, baseUpsert]
      })

      const results = await Promise.all(upsertPromises)
      // Owned drafts are at even indices (0, 2, 4…); pick the primary slot's owned draft
      const primaryIndex = targetSlots.indexOf(requestedSlot)
      const ownedResultIndex = (primaryIndex >= 0 ? primaryIndex : 0) * 2
      const savedDraft = results[ownedResultIndex]

      if (grandTotal > 0) {
        await prisma.lead.update({
          where: { id: lead.id },
          data: {
            budget: grandTotal,
            quotationType: storedQuotationType,
          },
        }).catch((err) => {
          console.error('[lead/:id/quotation-draft][PUT] Lead budget sync error:', err)
        })
      }

      void recalculateQuotationUserPerformance(authResult.actorUserId).catch((err) => {
        console.error('[lead/:id/quotation-draft][PUT] Performance sync error:', err)
      })

      void logQuotationWorkActivity(
        authResult.actorUserId,
        lead.id,
        isShort ? QuotationWorkType.SHORT : QuotationWorkType.DETAIL,
        isShort ? 'Saved Short Quotation' : 'Saved Detail Quotation (All Slots)',
      )

      return NextResponse.json({
        success: true,
        data: serializeDraft(savedDraft),
        message: 'Quotation saved to all detail versions',
      })
    }

    const requestedShortPackage = documentType === 'short' ? (normalizedContent as ShortQuotationContent).packageTier : null
    const baseDraftKey = buildDraftKey(documentType, requestedShortPackage, requestedSlot)
    const draftKey = buildOwnedDraftKey(baseDraftKey, authResult.actorUserId)

    const savedDraft = await prisma.quotationDraft.upsert({
      where: { leadId_draftKey: { leadId: lead.id, draftKey } },
      create: {
        leadId: lead.id,
        draftKey,
        createdById: authResult.actorUserId,
        updatedById: authResult.actorUserId,
        quotationType: storedQuotationType,
        projectSqft: resolvedProjectSqft,
        content: normalizedContent,
        grandTotal,
        status,
      },
      update: {
        updatedById: authResult.actorUserId,
        quotationType: storedQuotationType,
        projectSqft: resolvedProjectSqft,
        content: normalizedContent,
        grandTotal,
        status,
      },
    })

    // Sync the shared base key so other roles (Admin, SR CRM, Accounts) always read the latest version
    if (draftKey !== baseDraftKey) {
      await prisma.quotationDraft.upsert({
        where: { leadId_draftKey: { leadId: lead.id, draftKey: baseDraftKey } },
        create: {
          leadId: lead.id,
          draftKey: baseDraftKey,
          createdById: authResult.actorUserId,
          updatedById: authResult.actorUserId,
          quotationType: storedQuotationType,
          projectSqft: resolvedProjectSqft,
          content: normalizedContent,
          grandTotal,
          status,
        },
        update: {
          updatedById: authResult.actorUserId,
          quotationType: storedQuotationType,
          projectSqft: resolvedProjectSqft,
          content: normalizedContent,
          grandTotal,
          status,
        },
      }).catch((err) => {
        console.error('[lead/:id/quotation-draft][PUT] baseDraftKey sync error:', err)
      })
    }

    if (grandTotal > 0) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          budget: grandTotal,
          quotationType: storedQuotationType,
        },
      }).catch((err) => {
        console.error('[lead/:id/quotation-draft][PUT] Lead budget sync error:', err)
      })
    }

    void recalculateQuotationUserPerformance(authResult.actorUserId).catch((err) => {
      console.error('[lead/:id/quotation-draft][PUT] Performance sync error:', err)
    })

    void logQuotationWorkActivity(
      authResult.actorUserId,
      lead.id,
      isShort ? QuotationWorkType.SHORT : QuotationWorkType.DETAIL,
      isShort ? 'Saved Short Quotation' : 'Saved Detail Quotation',
    )

    return NextResponse.json({
      success: true,
      data: serializeDraft(savedDraft),
      message: 'Quotation draft saved',
    })
  } catch (error) {
    console.error('[lead/:id/quotation-draft][PUT] Error:', error)
    return NextResponse.json({ success: false, error: 'Failed to save quotation draft' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const leadId = await resolveLeadId(context)
    if (!leadId) {
      return NextResponse.json({ success: false, error: 'Invalid lead id' }, { status: 400 })
    }

    const requestedSlot = toSlotIndex(request.nextUrl.searchParams.get('slot'))
    if (requestedSlot === 1) {
      return NextResponse.json({ success: false, error: 'Slot 1 cannot be deleted' }, { status: 400 })
    }

    const actorDepartments = authResult.actor.userDepartments ?? []
    if (!canAccessQuotationDraft(actorDepartments)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const leadWhere = buildQuotationLeadWhere({
      leadId,
      actorUserId: authResult.actorUserId,
      actorDepartments,
      actorRoles: authResult.actorRoles,
    })
    if (!leadWhere) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const baseDraftKey = `detail:slot:${requestedSlot}`
    const ownedDraftKey = buildOwnedDraftKey(baseDraftKey, authResult.actorUserId)

    await prisma.quotationDraft.deleteMany({
      where: {
        leadId,
        OR: [
          { draftKey: baseDraftKey },
          { draftKey: ownedDraftKey },
          { draftKey: { startsWith: `${baseDraftKey}:owner:` } },
        ],
      },
    })

    return NextResponse.json({ success: true, message: `Version ${requestedSlot} deleted` })
  } catch (error) {
    console.error('[lead/:id/quotation-draft][DELETE] Error:', error)
    return NextResponse.json({ success: false, error: 'Failed to delete draft version' }, { status: 500 })
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: 'GET, PUT, DELETE, OPTIONS' } })
}
