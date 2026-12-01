import type prisma from '@/lib/prisma'

export type QuotationSnapshotLineItem = {
  id?: string
  name?: string
  description?: string
  specification?: string
  quantity?: number
  unitPrice?: number
  total?: number
  amount?: number
  included?: boolean
}

export type ExtractedQuotationItem = {
  id: string | null
  name: string
  description: string
  quantity: number
  unitPrice: number
  total: number
  included: boolean
  sectionName: string
  areaName: string
}

export type QuotationDiffItem = {
  id: string | null
  name: string
  sectionName: string
  areaName: string
  quantity: number
  unitPrice: number
  total: number
}

export type QuotationModifiedField = {
  id: string | null
  name: string
  field: 'quantity' | 'unitPrice' | 'description'
  oldValue: unknown
  newValue: unknown
}

export type DetailedQuotationDiff = {
  added: QuotationDiffItem[]
  removed: QuotationDiffItem[]
  disabled: QuotationDiffItem[]
  enabled: QuotationDiffItem[]
  modified: QuotationModifiedField[]
  previousTotal: number
  newTotal: number
  totalDiff: number
  previousCount: number
  newCount: number
  productCountDiff: number
}

export type AffectedRequisitionRecord = {
  itemId: string
  materialName: string
  quotationLineItemId: string | null
  requisitionNo: string
  requisitionStatus: string
  requisitionedQty: number
  purchasedQty: number
  receivedQty: number
  poNumbers: string[]
  impactType:
    | 'DISABLED_IN_QUOTATION'
    | 'REMOVED_AFTER_REQUISITION'
    | 'QTY_REDUCED_BELOW_PURCHASED'
    | 'QTY_OR_SPEC_CHANGED'
  note: string
}

export type AgreementImpactAnalysis = {
  generatedAt: string
  diff: DetailedQuotationDiff
  accountsImpact: {
    previousAgreementValue: number
    newAgreementValue: number
    valueDelta: number
    percentChange: number | null
  }
  procurementImpact: {
    totalExistingRequisitions: number
    totalExistingRequisitionItems: number
    affectedItemsCount: number
    affectedWithPurchasesCount: number
    affectedItems: AffectedRequisitionRecord[]
    historicalRecordsPreserved: true
  }
  projectProgressImpact: {
    totalCompletionRequests: number
    pendingCompletionRequests: number
    approvedCompletionRequests: number
    addedScopeCount: number
    removedScopeCount: number
    disabledScopeCount: number
    modifiedScopeCount: number
  }
}

export function extractQuotationItems(snapshot: unknown): ExtractedQuotationItem[] {
  if (!snapshot || typeof snapshot !== 'object') return []
  const content = snapshot as {
    sections?: Array<{
      id?: string
      name?: string
      title?: string
      areas?: Array<{
        name?: string
        title?: string
        lineItems?: QuotationSnapshotLineItem[]
      }>
    }>
    areas?: Array<{
      id?: string
      floorId?: string
      name?: string
      title?: string
    }>
    lineItems?: Array<
      QuotationSnapshotLineItem & {
        sectionId?: string
        areaId?: string
        materials?: string
        rate?: number
      }
    >
    floors?: Array<{
      id?: string
      name?: string
      title?: string
      areas?: Array<{
        name?: string
        title?: string
        groups?: Array<{
          name?: string
          lines?: QuotationSnapshotLineItem[]
        }>
        lineItems?: QuotationSnapshotLineItem[]
      }>
    }>
    rooms?: Array<{
      id?: string
      floorId?: string
      name?: string
      lines?: Array<{
        id?: string
        name?: string
        quantitySqft?: number | null
        unitPrice?: number | null
        total?: number
        isLumpSum?: boolean
        included?: boolean
        materials?: string
      }>
    }>
  }

  const items: ExtractedQuotationItem[] = []
  const seenIds = new Set<string>()

  const pushItem = (
    item: QuotationSnapshotLineItem & { materials?: string; rate?: number },
    sectionName: string,
    areaName: string,
  ) => {
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : null
    if (id && seenIds.has(id)) return
    if (id) seenIds.add(id)

    const qty = Number(item.quantity ?? 0)
    const price = Number(item.unitPrice ?? item.rate ?? 0)
    const total = Number(item.total ?? item.amount ?? qty * price)
    const rawName = (item.name ?? item.description ?? 'Unnamed item').trim() || 'Unnamed item'
    const rawSpec = String(item.materials ?? item.specification ?? (item.name ? item.description ?? '' : '')).trim()

    items.push({
      id,
      name: rawName,
      description: rawSpec,
      quantity: Number.isFinite(qty) ? qty : 0,
      unitPrice: Number.isFinite(price) ? price : 0,
      total: Number.isFinite(total) ? total : 0,
      included: item.included !== false,
      sectionName,
      areaName,
    })
  }

  // 1. Current Detail Quotation format: top-level sections[] + areas[] + lineItems[]
  if (Array.isArray(content.lineItems) && content.lineItems.length > 0) {
    const sectionMap = new Map<string, string>()
    for (const sec of content.sections ?? []) {
      if (sec.id) sectionMap.set(sec.id, sec.name ?? sec.title ?? 'General')
    }
    const areaMap = new Map<string, string>()
    for (const area of content.areas ?? []) {
      if (area.id) areaMap.set(area.id, area.name ?? area.title ?? 'General')
    }
    for (const item of content.lineItems) {
      const sectionName = (item.sectionId && sectionMap.get(item.sectionId)) || 'General'
      const areaName = (item.areaId && areaMap.get(item.areaId)) || 'General'
      pushItem(item, sectionName, areaName)
    }
  }

  // 2. Legacy nested detail format: sections[].areas[].lineItems[]
  for (const section of content.sections ?? []) {
    const sectionName = section.name ?? section.title ?? 'General'
    for (const area of section.areas ?? []) {
      const areaName = area.name ?? area.title ?? 'General'
      for (const item of area.lineItems ?? []) {
        pushItem(item, sectionName, areaName)
      }
    }
  }

  // 3. Legacy floor-nested format: floors[].areas[].lineItems[] / groups[].lines[]
  for (const floor of content.floors ?? []) {
    const sectionName = floor.name ?? floor.title ?? 'General'
    for (const area of floor.areas ?? []) {
      const areaName = area.name ?? area.title ?? 'General'
      for (const item of area.lineItems ?? []) {
        pushItem(item, sectionName, areaName)
      }
      for (const group of area.groups ?? []) {
        for (const item of group.lines ?? []) {
          pushItem(item, sectionName, areaName)
        }
      }
    }
  }

  // 4. Short Quotation format: floors[] + rooms[].lines[]
  if (Array.isArray(content.rooms) && content.rooms.length > 0) {
    const floorMap = new Map<string, string>()
    for (const floor of content.floors ?? []) {
      if (floor.id) floorMap.set(floor.id, floor.name ?? floor.title ?? 'General')
    }
    for (const room of content.rooms) {
      const sectionName = (room.floorId && floorMap.get(room.floorId)) || 'General'
      const areaName = room.name ?? 'General'
      for (const line of room.lines ?? []) {
        const isLumpSum = Boolean(line.isLumpSum)
        const qty = isLumpSum ? 1 : Number(line.quantitySqft ?? 0)
        const total = Number(line.total ?? 0)
        const unitPrice = isLumpSum ? total : Number(line.unitPrice ?? 0)
        pushItem(
          {
            id: line.id,
            name: line.name,
            specification: line.materials,
            quantity: Number.isFinite(qty) ? qty : 0,
            unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
            total: Number.isFinite(total) ? total : 0,
            included: line.included,
          },
          sectionName,
          areaName,
        )
      }
    }
  }

  return items
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function computeDetailedQuotationDiff(
  currentSnapshot: unknown,
  previousSnapshot: unknown,
): DetailedQuotationDiff {
  const currentItems = extractQuotationItems(currentSnapshot)
  const previousItems = extractQuotationItems(previousSnapshot)

  const prevById = new Map<string, ExtractedQuotationItem>()
  const prevByKey = new Map<string, ExtractedQuotationItem>()
  for (const item of previousItems) {
    if (item.id) prevById.set(item.id, item)
    prevByKey.set(
      `${normalizeName(item.sectionName)}::${normalizeName(item.areaName)}::${normalizeName(item.name)}`,
      item,
    )
    if (!prevByKey.has(normalizeName(item.name))) {
      prevByKey.set(normalizeName(item.name), item)
    }
  }

  const currById = new Map<string, ExtractedQuotationItem>()
  const currByKey = new Map<string, ExtractedQuotationItem>()
  for (const item of currentItems) {
    if (item.id) currById.set(item.id, item)
    currByKey.set(
      `${normalizeName(item.sectionName)}::${normalizeName(item.areaName)}::${normalizeName(item.name)}`,
      item,
    )
    if (!currByKey.has(normalizeName(item.name))) {
      currByKey.set(normalizeName(item.name), item)
    }
  }

  const added: QuotationDiffItem[] = []
  const removed: QuotationDiffItem[] = []
  const disabled: QuotationDiffItem[] = []
  const enabled: QuotationDiffItem[] = []
  const modified: QuotationModifiedField[] = []

  for (const item of currentItems) {
    const compositeKey = `${normalizeName(item.sectionName)}::${normalizeName(item.areaName)}::${normalizeName(item.name)}`
    const prev =
      (item.id && prevById.get(item.id)) ||
      prevByKey.get(compositeKey) ||
      prevByKey.get(normalizeName(item.name)) ||
      null

    if (!prev) {
      if (item.included) {
        added.push({
          id: item.id,
          name: item.name,
          sectionName: item.sectionName,
          areaName: item.areaName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })
      }
    } else {
      if (prev.included && !item.included) {
        disabled.push({
          id: item.id,
          name: item.name,
          sectionName: item.sectionName,
          areaName: item.areaName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })
      } else if (!prev.included && item.included) {
        enabled.push({
          id: item.id,
          name: item.name,
          sectionName: item.sectionName,
          areaName: item.areaName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })
      }

      if (item.quantity !== prev.quantity) {
        modified.push({
          id: item.id,
          name: item.name,
          field: 'quantity',
          oldValue: prev.quantity,
          newValue: item.quantity,
        })
      }
      if (item.unitPrice !== prev.unitPrice) {
        modified.push({
          id: item.id,
          name: item.name,
          field: 'unitPrice',
          oldValue: prev.unitPrice,
          newValue: item.unitPrice,
        })
      }
      if (item.description !== prev.description) {
        modified.push({
          id: item.id,
          name: item.name,
          field: 'description',
          oldValue: prev.description || '(empty)',
          newValue: item.description || '(empty)',
        })
      }
    }
  }

  for (const item of previousItems) {
    const compositeKey = `${normalizeName(item.sectionName)}::${normalizeName(item.areaName)}::${normalizeName(item.name)}`
    const curr =
      (item.id && currById.get(item.id)) ||
      currByKey.get(compositeKey) ||
      currByKey.get(normalizeName(item.name)) ||
      null

    if (!curr && item.included) {
      removed.push({
        id: item.id,
        name: item.name,
        sectionName: item.sectionName,
        areaName: item.areaName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      })
    }
  }

  const activeCurr = currentItems.filter((i) => i.included)
  const activePrev = previousItems.filter((i) => i.included)
  const newTotal = activeCurr.reduce((sum, i) => sum + i.total, 0)
  const previousTotal = activePrev.reduce((sum, i) => sum + i.total, 0)

  return {
    added,
    removed,
    disabled,
    enabled,
    modified,
    previousTotal,
    newTotal,
    totalDiff: newTotal - previousTotal,
    previousCount: activePrev.length,
    newCount: activeCurr.length,
    productCountDiff: activeCurr.length - activePrev.length,
  }
}

export function suggestQuotationVersionName(
  changes: DetailedQuotationDiff,
  versionNumber: number,
  isPostAgreement: boolean,
): string {
  const { added, removed, disabled, modified } = changes
  const totalChanges = added.length + removed.length + disabled.length + modified.length

  if (versionNumber === 1 && totalChanges === 0) {
    return 'Initial Quotation'
  }

  const parts: string[] = []
  if (added.length > 0) parts.push(`Added ${added.length} item${added.length !== 1 ? 's' : ''}`)
  if (disabled.length > 0) parts.push(`Disabled ${disabled.length} item${disabled.length !== 1 ? 's' : ''}`)
  if (removed.length > 0) parts.push(`Removed ${removed.length} item${removed.length !== 1 ? 's' : ''}`)

  const priceChanges = modified.filter((m) => m.field === 'unitPrice').length
  const qtyChanges = modified.filter((m) => m.field === 'quantity').length
  const specChanges = modified.filter((m) => m.field === 'description').length
  if (priceChanges > 0) parts.push(`Modified ${priceChanges} price${priceChanges !== 1 ? 's' : ''}`)
  if (qtyChanges > 0) parts.push(`Updated ${qtyChanges} qty`)
  if (specChanges > 0) parts.push(`Updated ${specChanges} spec${specChanges !== 1 ? 's' : ''}`)

  if (parts.length > 0) return parts.join(', ')
  if (isPostAgreement) return `Post-Agreement Revision ${versionNumber}`
  return `Quotation Version ${versionNumber}`
}

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

export async function analyzeAgreementImpact(input: {
  tx: PrismaTx
  leadId: string
  previousSnapshot: unknown
  newSnapshot: unknown
  previousAgreementValue: number
  newAgreementValue: number
}): Promise<AgreementImpactAnalysis> {
  const { tx, leadId, previousSnapshot, newSnapshot, previousAgreementValue, newAgreementValue } = input
  const diff = computeDetailedQuotationDiff(newSnapshot, previousSnapshot)

  const [requisitions, completionRequests] = await Promise.all([
    tx.materialRequisition.findMany({
      where: { leadId },
      select: {
        id: true,
        requisitionNo: true,
        status: true,
        items: {
          select: {
            id: true,
            quotationLineItemId: true,
            materialName: true,
            finalQuantity: true,
            purchasedQuantity: true,
            receivedQuantity: true,
            indentItems: {
              select: {
                quantity: true,
                indent: {
                  select: {
                    purchaseOrder: {
                      select: { poNo: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    tx.siteItemCompletionRequest.findMany({
      where: { leadId },
      select: { id: true, status: true },
    }),
  ])

  const allNewItems = extractQuotationItems(newSnapshot)
  const knownIds = new Set(allNewItems.map((i) => i.id).filter((id): id is string => Boolean(id)))
  const disabledItems = allNewItems.filter((i) => !i.included)
  const disabledIds = new Set(disabledItems.map((d) => d.id).filter((id): id is string => Boolean(id)))
  const disabledNames = new Set(disabledItems.map((d) => normalizeName(d.name)))

  const removedIds = new Set(diff.removed.map((r) => r.id).filter((id): id is string => Boolean(id)))
  const removedNames = new Set(diff.removed.map((r) => normalizeName(r.name)))
  const modifiedById = new Map<string, QuotationModifiedField[]>()
  const modifiedByName = new Map<string, QuotationModifiedField[]>()

  for (const mod of diff.modified) {
    if (mod.id) {
      const arr = modifiedById.get(mod.id) ?? []
      arr.push(mod)
      modifiedById.set(mod.id, arr)
    }
    const key = normalizeName(mod.name)
    const arr = modifiedByName.get(key) ?? []
    arr.push(mod)
    modifiedByName.set(key, arr)
  }

  const affectedItems: AffectedRequisitionRecord[] = []
  let totalReqItems = 0

  for (const req of requisitions) {
    for (const item of req.items) {
      totalReqItems += 1
      const poNumbers = Array.from(
        new Set(
          item.indentItems
            .map((ii) => ii.indent?.purchaseOrder?.poNo)
            .filter((poNo): poNo is string => Boolean(poNo)),
        ),
      )
      const purchasedQty = Number(item.purchasedQuantity ?? 0)
      const receivedQty = Number(item.receivedQuantity ?? 0)
      const nameKey = normalizeName(item.materialName)
      const hasKnownIdMatch = Boolean(item.quotationLineItemId && knownIds.has(item.quotationLineItemId))

      const isDisabled = hasKnownIdMatch
        ? disabledIds.has(item.quotationLineItemId as string)
        : (item.quotationLineItemId ? disabledIds.has(item.quotationLineItemId) : false) ||
          disabledNames.has(nameKey)

      if (isDisabled) {
        affectedItems.push({
          itemId: item.id,
          materialName: item.materialName,
          quotationLineItemId: item.quotationLineItemId,
          requisitionNo: req.requisitionNo,
          requisitionStatus: req.status,
          requisitionedQty: item.finalQuantity,
          purchasedQty,
          receivedQty,
          poNumbers,
          impactType: 'DISABLED_IN_QUOTATION',
          note:
            purchasedQty > 0 || poNumbers.length > 0
              ? `Product disabled in new Agreement Quotation. Already purchased (${purchasedQty}, ${poNumbers.join(', ') || 'PO recorded'}) — historical records preserved; blocked from new requisition work.`
              : `Product disabled in new Agreement Quotation. Requisition ${req.requisitionNo} item marked Disabled in Quotation (no new procurement allowed).`,
        })
        continue
      }

      const isRemoved =
        (item.quotationLineItemId && removedIds.has(item.quotationLineItemId)) ||
        removedNames.has(nameKey)

      if (isRemoved) {
        affectedItems.push({
          itemId: item.id,
          materialName: item.materialName,
          quotationLineItemId: item.quotationLineItemId,
          requisitionNo: req.requisitionNo,
          requisitionStatus: req.status,
          requisitionedQty: item.finalQuantity,
          purchasedQty,
          receivedQty,
          poNumbers,
          impactType: 'REMOVED_AFTER_REQUISITION',
          note:
            purchasedQty > 0 || poNumbers.length > 0
              ? `Item removed from new Agreement Quotation, but ${purchasedQty} already purchased (${poNumbers.join(', ') || 'PO recorded'}). Historical record preserved.`
              : `Item removed from new Agreement Quotation after requisition ${req.requisitionNo}. Historical requisition preserved.`,
        })
        continue
      }

      const mods =
        (item.quotationLineItemId && modifiedById.get(item.quotationLineItemId)) ||
        modifiedByName.get(nameKey) ||
        []

      if (mods.length > 0) {
        const qtyMod = mods.find((m) => m.field === 'quantity')
        const newQty = qtyMod ? Number(qtyMod.newValue ?? 0) : null
        const belowPurchased = newQty !== null && purchasedQty > 0 && newQty < purchasedQty

        affectedItems.push({
          itemId: item.id,
          materialName: item.materialName,
          quotationLineItemId: item.quotationLineItemId,
          requisitionNo: req.requisitionNo,
          requisitionStatus: req.status,
          requisitionedQty: item.finalQuantity,
          purchasedQty,
          receivedQty,
          poNumbers,
          impactType: belowPurchased ? 'QTY_REDUCED_BELOW_PURCHASED' : 'QTY_OR_SPEC_CHANGED',
          note: belowPurchased
            ? `New quotation qty (${newQty}) is less than already purchased qty (${purchasedQty}). Existing purchase preserved.`
            : `Product ${mods.map((m) => m.field).join('/')} changed in new Agreement Quotation. Existing requisition ${req.requisitionNo} preserved.`,
        })
      }
    }
  }

  const valueDelta = newAgreementValue - previousAgreementValue
  const percentChange =
    previousAgreementValue > 0
      ? Number(((valueDelta / previousAgreementValue) * 100).toFixed(2))
      : null

  return {
    generatedAt: new Date().toISOString(),
    diff,
    accountsImpact: {
      previousAgreementValue,
      newAgreementValue,
      valueDelta,
      percentChange,
    },
    procurementImpact: {
      totalExistingRequisitions: requisitions.length,
      totalExistingRequisitionItems: totalReqItems,
      affectedItemsCount: affectedItems.length,
      affectedWithPurchasesCount: affectedItems.filter(
        (a) => a.purchasedQty > 0 || a.poNumbers.length > 0,
      ).length,
      affectedItems,
      historicalRecordsPreserved: true,
    },
    projectProgressImpact: {
      totalCompletionRequests: completionRequests.length,
      pendingCompletionRequests: completionRequests.filter((c) => c.status === 'PENDING').length,
      approvedCompletionRequests: completionRequests.filter((c) => c.status === 'APPROVED').length,
      addedScopeCount: diff.added.length,
      removedScopeCount: diff.removed.length,
      disabledScopeCount: diff.disabled.length,
      modifiedScopeCount: diff.modified.length,
    },
  }
}

export async function syncRequisitionDisabledStatus(input: {
  tx: PrismaTx
  leadId: string
  newSnapshot: unknown
  versionName: string
}) {
  const { tx, leadId, newSnapshot, versionName } = input
  if (!newSnapshot) return

  const allItems = extractQuotationItems(newSnapshot)
  const disabledIds = new Set(
    allItems.filter((i) => !i.included && i.id).map((i) => i.id as string),
  )
  const disabledNames = new Set(
    allItems.filter((i) => !i.included).map((i) => normalizeName(i.name)),
  )

  const enabledIds = new Set(
    allItems.filter((i) => i.included && i.id).map((i) => i.id as string),
  )
  const enabledNames = new Set(
    allItems.filter((i) => i.included).map((i) => normalizeName(i.name)),
  )

  const reqItems = await tx.materialRequisitionItem.findMany({
    where: { requisition: { leadId } },
    select: {
      id: true,
      quotationLineItemId: true,
      materialName: true,
      isQuotationDisabled: true,
      purchasedQuantity: true,
    },
  })

  const now = new Date()
  for (const item of reqItems) {
    const nameKey = normalizeName(item.materialName)
    const idIsDisabled = Boolean(item.quotationLineItemId && disabledIds.has(item.quotationLineItemId))
    const idIsEnabled = Boolean(item.quotationLineItemId && enabledIds.has(item.quotationLineItemId))

    // Prefer exact quotationLineItemId match when that ID exists in the snapshot
    const isNowDisabled = idIsDisabled || (!idIsEnabled && disabledNames.has(nameKey))
    const isNowEnabled = idIsEnabled || (!idIsDisabled && enabledNames.has(nameKey))

    if (isNowDisabled && !item.isQuotationDisabled) {
      await tx.materialRequisitionItem.update({
        where: { id: item.id },
        data: {
          isQuotationDisabled: true,
          quotationDisabledAt: now,
          quotationDisabledNote: `Disabled in Agreement Quotation "${versionName}"${
            Number(item.purchasedQuantity ?? 0) > 0
              ? ' (existing purchase history preserved)'
              : ''
          }`,
        },
      })
    } else if (isNowEnabled && !isNowDisabled && item.isQuotationDisabled) {
      await tx.materialRequisitionItem.update({
        where: { id: item.id },
        data: {
          isQuotationDisabled: false,
          quotationDisabledAt: null,
          quotationDisabledNote: null,
        },
      })
    }
  }
}
