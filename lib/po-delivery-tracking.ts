import prisma from '@/lib/prisma'
import {
  LeadAssignmentDepartment,
  MaterialItemStatus,
  NotificationType,
  PurchaseDeliveryLocation,
} from '@/generated/prisma/client'
import { notifyUsersWithPush } from '@/lib/po-notifications'

export type MaterialDeliveryState = 'PENDING' | 'PARTIAL' | 'DELIVERED'

export type IndentItemDeliveryTracking = {
  orderedQty: number
  deliveredQty: number
  missingQty: number
  deliveryState: MaterialDeliveryState
  effectiveExpectedDate: string | null
  isOverdue: boolean
  isRescheduled: boolean
  needsReschedule: boolean
}

const DELIVERED_OR_LATER_STATUSES = new Set<MaterialItemStatus>([
  'DELIVERED',
  'RECEIVED',
  'APPLIED',
  'STORED',
])

const FULLY_COMPLETED_STATUSES = new Set<MaterialItemStatus>([
  'RECEIVED',
  'APPLIED',
  'STORED',
])

/**
 * Returns today's YYYY-MM-DD string in Asia/Dhaka (+06:00).
 */
export function getTodayDhakaYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/**
 * Normalizes a Date or ISO string to YYYY-MM-DD (UTC date portion, matching how date inputs are stored).
 */
export function toUtcDateYmd(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

/**
 * Parses a YYYY-MM-DD string or ISO timestamp into midnight UTC Date.
 */
export function parseExpectedDeliveryDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const raw = value.trim()
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw
  const parsed = new Date(normalized)
  if (Number.isNaN(parsed.getTime())) return null
  return new Date(`${parsed.toISOString().slice(0, 10)}T00:00:00.000Z`)
}

/**
 * Returns true strictly after the scheduled calendar day has ended in Asia/Dhaka.
 */
export function isDeliveryDatePast(
  expectedDate: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  const scheduledYmd = toUtcDateYmd(expectedDate)
  if (!scheduledYmd) return false
  return scheduledYmd < getTodayDhakaYmd(now)
}

export function formatDeliveryDateLabel(value: Date | string | null | undefined): string {
  const ymd = toUtcDateYmd(value)
  if (!ymd) return 'N/A'
  const date = new Date(`${ymd}T00:00:00.000Z`)
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatDeliveryLocationLabel(
  location: PurchaseDeliveryLocation | string | null | undefined,
): string {
  if (location === 'INVENTORY') return 'Inventory'
  if (location === 'SITE') return 'Site'
  return 'Unassigned Location'
}

function getBatchDeliveredTotal(variantAttributes: unknown): number {
  if (!variantAttributes || typeof variantAttributes !== 'object') return 0
  const record = (variantAttributes as Record<string, unknown>).deliveryRecord
  if (!record || typeof record !== 'object') return 0
  const total = Number((record as Record<string, unknown>).totalDelivered ?? 0)
  return Number.isFinite(total) && total > 0 ? total : 0
}

type SiblingIndentAllocationInput = {
  id: string
  quantity: unknown
  billedAt?: Date | string
}

type ComputeTrackingInput = {
  indentItemId: string
  orderedQuantity: unknown
  itemExpectedDeliveryDate?: Date | string | null
  poExpectedDeliveryDate?: Date | string | null
  poStatus?: string | null
  requisitionItem: {
    status: MaterialItemStatus
    receivedQuantity?: number | null
    variantAttributes?: unknown
    indentItems?: SiblingIndentAllocationInput[]
  }
  now?: Date
}

/**
 * Computes delivery progress, partial-delivery missing quantity, and overdue status
 * for a single MaterialIndentItem, supporting FIFO allocation when a requisition item
 * is split across multiple indents.
 */
export function computeIndentItemDeliveryTracking(
  input: ComputeTrackingInput,
): IndentItemDeliveryTracking {
  const now = input.now ?? new Date()
  const orderedQty = Math.max(0, Number(input.orderedQuantity ?? 0))
  const reqItem = input.requisitionItem

  const recordedReceived = Math.max(
    0,
    Number(reqItem.receivedQuantity ?? 0),
    getBatchDeliveredTotal(reqItem.variantAttributes),
  )

  // Allocate recorded delivered qty chronologically across sibling indent items if present
  let allocatedDelivered = Math.min(orderedQty, recordedReceived)
  if (reqItem.indentItems && reqItem.indentItems.length > 1) {
    const sorted = [...reqItem.indentItems].sort((a, b) => {
      const aTime = a.billedAt ? new Date(a.billedAt).getTime() : 0
      const bTime = b.billedAt ? new Date(b.billedAt).getTime() : 0
      return aTime - bTime
    })
    let remainingPool = recordedReceived
    for (const row of sorted) {
      const rowQty = Math.max(0, Number(row.quantity ?? 0))
      const used = Math.min(rowQty, remainingPool)
      remainingPool = Math.max(0, remainingPool - used)
      if (row.id === input.indentItemId) {
        allocatedDelivered = used
        break
      }
    }
  }

  let deliveredQty = Number(allocatedDelivered.toFixed(3))

  // If marked DELIVERED / RECEIVED / APPLIED / STORED without quantity logs, treat as full delivery.
  // If partial quantity WAS logged (0 < recordedReceived < total), preserve exact partial missing qty.
  if (recordedReceived <= 0.0001 && DELIVERED_OR_LATER_STATUSES.has(reqItem.status)) {
    deliveredQty = orderedQty
  } else if (
    FULLY_COMPLETED_STATUSES.has(reqItem.status) &&
    deliveredQty >= orderedQty - 0.0001
  ) {
    deliveredQty = orderedQty
  }

  const missingQty = Math.max(0, Number((orderedQty - deliveredQty).toFixed(3)))

  let deliveryState: MaterialDeliveryState = 'PENDING'
  if (missingQty <= 0.0001) {
    deliveryState = 'DELIVERED'
  } else if (deliveredQty > 0.0001) {
    deliveryState = 'PARTIAL'
  }

  const itemDateYmd = toUtcDateYmd(input.itemExpectedDeliveryDate)
  const poDateYmd = toUtcDateYmd(input.poExpectedDeliveryDate)
  const effectiveYmd = itemDateYmd ?? poDateYmd
  const effectiveExpectedDate = effectiveYmd ? `${effectiveYmd}T00:00:00.000Z` : null

  const isRescheduled = Boolean(itemDateYmd && (!poDateYmd || itemDateYmd !== poDateYmd))
  const poActive = input.poStatus !== 'REJECTED'
  const isOverdue =
    poActive &&
    missingQty > 0.0001 &&
    Boolean(effectiveYmd && isDeliveryDatePast(effectiveYmd, now))

  return {
    orderedQty,
    deliveredQty,
    missingQty,
    deliveryState,
    effectiveExpectedDate,
    isOverdue,
    isRescheduled,
    needsReschedule: isOverdue,
  }
}

/**
 * Resolves all recipient user IDs for delivery alerts & reschedule notifications:
 * - Procurement (assigned member, PO/Indent creator, scheduler; fallback to Procurement dept)
 * - Procurement Team Leader
 * - Admin
 * - Site -> Site Engineer (project-assigned, or fallback to Site Engineer dept)
 * - Inventory -> Accounts + Project Coordinator
 */
export async function getDeliveryNotificationRecipients(params: {
  leadId: string
  deliveryLocation?: PurchaseDeliveryLocation | null
  procurementAssigneeId?: string | null
  poCreatedById?: string | null
  indentCreatedById?: string | null
  deliveryScheduledById?: string | null
  excludeUserId?: string | null
}): Promise<string[]> {
  const [
    leadersAndAdmins,
    siteAssignments,
    accountsAndPcUsers,
    pcAssignments,
    procurementDeptUsers,
  ] = await Promise.all([
    prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          {
            userRoles: {
              some: {
                role: {
                  name: {
                    in: [
                      'PROCUREMENT_TEAM_LEADER',
                      'PROCUREMENT_LEADER',
                      'Procurement Team Leader',
                      'ADMIN',
                      'Admin',
                    ],
                  },
                },
              },
            },
          },
          {
            userDepartments: {
              some: {
                department: {
                  name: { in: ['ADMIN', 'Admin'] },
                },
              },
            },
          },
        ],
      },
      select: { id: true },
    }),
    params.deliveryLocation === 'SITE'
      ? prisma.leadAssignment.findMany({
          where: {
            leadId: params.leadId,
            department: LeadAssignmentDepartment.SITE_ENGINEER,
            user: { isActive: true },
          },
          select: { userId: true },
        })
      : Promise.resolve([]),
    params.deliveryLocation === 'INVENTORY'
      ? prisma.user.findMany({
          where: {
            isActive: true,
            OR: [
              {
                userDepartments: {
                  some: {
                    department: {
                      name: {
                        in: [
                          'ACCOUNTS',
                          'Accounts',
                          'FINANCE',
                          'Finance',
                          'PROJECT_COORDINATOR',
                          'PROJECT_CORDINATOR',
                          'Project Coordinator',
                          'Project_Coordinator',
                        ],
                      },
                    },
                  },
                },
              },
              {
                userRoles: {
                  some: {
                    role: {
                      name: {
                        in: [
                          'ACCOUNTS',
                          'Accounts',
                          'PROJECT_COORDINATOR',
                          'PROJECT_CORDINATOR',
                          'Project Coordinator',
                        ],
                      },
                    },
                  },
                },
              },
            ],
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    params.deliveryLocation === 'INVENTORY'
      ? prisma.leadAssignment.findMany({
          where: {
            leadId: params.leadId,
            department: LeadAssignmentDepartment.PROJECT_COORDINATOR,
            user: { isActive: true },
          },
          select: { userId: true },
        })
      : Promise.resolve([]),
    // Fallback if no specific procurement user is linked on the requisition/PO
    !params.procurementAssigneeId && !params.poCreatedById && !params.indentCreatedById
      ? prisma.user.findMany({
          where: {
            isActive: true,
            userDepartments: {
              some: {
                department: {
                  name: {
                    in: [
                      'PROCUREMENT',
                      'Procurement',
                      'Procurement & Supply Chain',
                      'PROCUREMENT_DEPARTMENT',
                      'PROCUREMENT_SUPPLY_CHAIN',
                    ],
                  },
                },
              },
            },
          },
          select: { id: true },
        })
      : Promise.resolve([]),
  ])

  const recipientIds = new Set<string>()

  if (params.procurementAssigneeId) recipientIds.add(params.procurementAssigneeId)
  if (params.poCreatedById) recipientIds.add(params.poCreatedById)
  if (params.indentCreatedById) recipientIds.add(params.indentCreatedById)
  if (params.deliveryScheduledById) recipientIds.add(params.deliveryScheduledById)

  for (const row of procurementDeptUsers) recipientIds.add(row.id)
  for (const row of leadersAndAdmins) recipientIds.add(row.id)
  for (const row of accountsAndPcUsers) recipientIds.add(row.id)
  for (const row of pcAssignments) recipientIds.add(row.userId)

  if (params.deliveryLocation === 'SITE') {
    if (siteAssignments.length > 0) {
      for (const row of siteAssignments) recipientIds.add(row.userId)
    } else {
      const allSiteEngineers = await prisma.user.findMany({
        where: {
          isActive: true,
          userDepartments: {
            some: {
              department: {
                name: {
                  in: [
                    'SITE_ENGINEER',
                    'Site Engineer',
                    'Site_Engineer',
                    'SITE_ENGINEERING',
                    'Site Engineering',
                  ],
                },
              },
            },
          },
        },
        select: { id: true },
      })
      for (const row of allSiteEngineers) recipientIds.add(row.id)
    }
  }

  if (params.excludeUserId) {
    recipientIds.delete(params.excludeUserId)
  }

  return Array.from(recipientIds)
}

let lastOverdueCheckAt = 0
const OVERDUE_CHECK_THROTTLE_MS = 3 * 60 * 1000

/**
 * Checks all non-rejected Purchase Orders with a scheduled delivery date (PO-level or item-level).
 * Whenever the scheduled date has passed and any material still has missing/undelivered quantity
 * (including partial deliveries), atomically claims `overdueAlertSentForDate` and triggers a
 * RED ALERT in-app + push notification.
 */
export async function checkOverduePurchaseDeliveries(options?: {
  force?: boolean
}): Promise<{ alertsSent: number; overdueItemsDetected: number }> {
  const nowMs = Date.now()
  if (!options?.force && nowMs - lastOverdueCheckAt < OVERDUE_CHECK_THROTTLE_MS) {
    return { alertsSent: 0, overdueItemsDetected: 0 }
  }
  lastOverdueCheckAt = nowMs

  const now = new Date()
  const todayDhakaYmd = getTodayDhakaYmd(now)
  const todayUtcBoundary = new Date(`${todayDhakaYmd}T00:00:00.000Z`)

  const candidatePOs = await prisma.purchaseOrder.findMany({
    where: {
      status: { not: 'REJECTED' },
      OR: [
        { expectedDeliveryDate: { lt: todayUtcBoundary } },
        {
          indent: {
            items: {
              some: {
                expectedDeliveryDate: { lt: todayUtcBoundary },
              },
            },
          },
        },
      ],
    },
    include: {
      lead: { select: { id: true, name: true } },
      indent: {
        include: {
          requisition: {
            select: { id: true, requisitionNo: true, procurementAssigneeId: true },
          },
          items: {
            include: {
              requisitionItem: {
                select: {
                  id: true,
                  materialName: true,
                  unit: true,
                  status: true,
                  receivedQuantity: true,
                  variantAttributes: true,
                  indentItems: {
                    select: { id: true, quantity: true, billedAt: true },
                  },
                },
              },
            },
          },
        },
      },
    },
    take: 150,
  })

  let alertsSent = 0
  let overdueItemsDetected = 0

  for (const po of candidatePOs) {
    // Group overdue & un-notified items by their effective scheduled date (YYYY-MM-DD)
    const byDueDate = new Map<
      string,
      Array<{
        indentItemId: string
        materialName: string
        unit: string
        missingQty: number
        orderedQty: number
        deliveredQty: number
        deliveryState: MaterialDeliveryState
      }>
    >()

    for (const indentItem of po.indent.items) {
      const tracking = computeIndentItemDeliveryTracking({
        indentItemId: indentItem.id,
        orderedQuantity: indentItem.quantity,
        itemExpectedDeliveryDate: indentItem.expectedDeliveryDate,
        poExpectedDeliveryDate: po.expectedDeliveryDate,
        poStatus: po.status,
        requisitionItem: indentItem.requisitionItem,
        now,
      })

      if (!tracking.isOverdue || !tracking.effectiveExpectedDate) continue
      overdueItemsDetected++

      const dueYmd = tracking.effectiveExpectedDate.slice(0, 10)
      const alreadySentYmd = toUtcDateYmd(indentItem.overdueAlertSentForDate)
      if (alreadySentYmd === dueYmd) continue

      const list = byDueDate.get(dueYmd) ?? []
      list.push({
        indentItemId: indentItem.id,
        materialName: indentItem.requisitionItem.materialName,
        unit: indentItem.requisitionItem.unit,
        missingQty: tracking.missingQty,
        orderedQty: tracking.orderedQty,
        deliveredQty: tracking.deliveredQty,
        deliveryState: tracking.deliveryState,
      })
      byDueDate.set(dueYmd, list)
    }

    for (const [dueYmd, overdueItems] of byDueDate.entries()) {
      const dueDateObj = new Date(`${dueYmd}T00:00:00.000Z`)
      const claimedCount = await prisma.$transaction(async (tx) => {
        const res = await tx.materialIndentItem.updateMany({
          where: {
            id: { in: overdueItems.map((i) => i.indentItemId) },
            OR: [
              { overdueAlertSentForDate: null },
              { overdueAlertSentForDate: { not: dueDateObj } },
            ],
          },
          data: { overdueAlertSentForDate: dueDateObj },
        })
        return res.count
      })

      if (claimedCount === 0) continue

      const recipientIds = await getDeliveryNotificationRecipients({
        leadId: po.leadId,
        deliveryLocation: po.deliveryLocation,
        procurementAssigneeId: po.indent.requisition.procurementAssigneeId,
        poCreatedById: po.createdById,
        indentCreatedById: po.indent.createdById,
        deliveryScheduledById: po.deliveryScheduledById,
      })

      if (recipientIds.length === 0) continue

      const locationLabel = formatDeliveryLocationLabel(po.deliveryLocation)
      const dueLabel = formatDeliveryDateLabel(dueDateObj)
      const previewList = overdueItems
        .slice(0, 3)
        .map((item) =>
          item.deliveryState === 'PARTIAL'
            ? `${item.materialName} (${item.missingQty}/${item.orderedQty} ${item.unit} missing)`
            : `${item.materialName} (${item.missingQty} ${item.unit})`,
        )
        .join(', ')
      const extraCount = overdueItems.length > 3 ? ` +${overdueItems.length - 3} more` : ''

      const title = `🚨 RED ALERT: Delivery Overdue (${po.poNo})`
      const message = `${po.lead.name} [${locationLabel}]: Expected delivery on ${dueLabel} passed, and ${overdueItems.length} material(s) are still not delivered — ${previewList}${extraCount}. Please deliver or set a new delivery date.`

      await notifyUsersWithPush({
        userIds: recipientIds,
        leadId: po.leadId,
        type: NotificationType.PO_DELIVERY_OVERDUE,
        title,
        message,
        pushData: {
          poNo: po.poNo,
          poId: po.id,
          severity: 'RED_ALERT',
          deliveryLocation: po.deliveryLocation ?? '',
          expectedDeliveryDate: dueYmd,
        },
      })

      alertsSent++
    }
  }

  return { alertsSent, overdueItemsDetected }
}

/**
 * Notifies Procurement, Procurement Team Leader, Admin, and location teams
 * (Site Engineer for SITE; Accounts + Project Coordinator for INVENTORY)
 * when missed/undelivered materials are assigned a new delivery date.
 */
export async function notifyRescheduledDelivery(params: {
  poId: string
  poNo: string
  leadId: string
  leadName: string
  deliveryLocation: PurchaseDeliveryLocation | null
  procurementAssigneeId: string | null
  poCreatedById: string
  indentCreatedById: string
  deliveryScheduledById: string | null
  actorUserId: string
  actorName: string
  rescheduledItems: Array<{
    materialName: string
    missingQty: number
    orderedQty: number
    unit: string
    deliveryState: MaterialDeliveryState
    previousDate: string | null
    newDate: string
  }>
}) {
  if (params.rescheduledItems.length === 0) return

  const recipientIds = await getDeliveryNotificationRecipients({
    leadId: params.leadId,
    deliveryLocation: params.deliveryLocation,
    procurementAssigneeId: params.procurementAssigneeId,
    poCreatedById: params.poCreatedById,
    indentCreatedById: params.indentCreatedById,
    deliveryScheduledById: params.deliveryScheduledById,
    excludeUserId: params.actorUserId,
  })

  if (recipientIds.length === 0) return

  const locationLabel = formatDeliveryLocationLabel(params.deliveryLocation)
  const itemSummary = params.rescheduledItems
    .slice(0, 3)
    .map((item) => {
      const qtyLabel =
        item.deliveryState === 'PARTIAL'
          ? `${item.missingQty}/${item.orderedQty} ${item.unit} remaining`
          : `${item.missingQty} ${item.unit}`
      return `${item.materialName} (${qtyLabel} → ${formatDeliveryDateLabel(item.newDate)})`
    })
    .join(', ')
  const extraCount =
    params.rescheduledItems.length > 3 ? ` +${params.rescheduledItems.length - 3} more` : ''

  const title = `📅 Delivery Rescheduled (${params.poNo})`
  const message = `${params.actorName} updated delivery date(s) for ${params.rescheduledItems.length} pending material(s) in ${params.poNo} (${params.leadName} · ${locationLabel}): ${itemSummary}${extraCount}.`

  await notifyUsersWithPush({
    userIds: recipientIds,
    leadId: params.leadId,
    type: NotificationType.PO_DELIVERY_RESCHEDULED,
    title,
    message,
    pushData: {
      poNo: params.poNo,
      poId: params.poId,
      deliveryLocation: params.deliveryLocation ?? '',
    },
  })
}
