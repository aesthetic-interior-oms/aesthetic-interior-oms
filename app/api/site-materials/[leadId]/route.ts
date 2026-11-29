import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { MaterialDeliveryMethod, MaterialItemStatus, SiteDeliveryCondition } from '@/generated/prisma/client'

export const dynamic = 'force-dynamic'

function normalizeDepts(userDepartments: unknown): Set<string> {
  if (!Array.isArray(userDepartments)) return new Set()
  return new Set(
    userDepartments.map((d) =>
      typeof d === 'string' ? d.trim().toUpperCase().replace(/\s+/g, '_') : '',
    ),
  )
}

async function authorizeProjectAccess(leadId: string, actorUserId: string, actorDepts: Set<string>, actorRoles: string[]) {
  const isPrivileged =
    actorDepts.has('ADMIN') ||
    actorDepts.has('PROJECT_COORDINATOR') ||
    actorDepts.has('PROJECT_CORDINATOR') ||
    actorDepts.has('PROCUREMENT') ||
    actorDepts.has('ACCOUNTS') ||
    actorRoles.some((r) => ['ADMIN', 'PROJECT_COORDINATOR', 'PROCUREMENT', 'ACCOUNTS'].includes(r.toUpperCase()))

  if (isPrivileged) return { allowed: true, leadExists: true }

  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      assignedTo: true,
      primaryOwnerUserId: true,
      assignments: {
        where: { userId: actorUserId },
        select: { id: true },
      },
      phaseTasks: {
        where: { assigneeUserId: actorUserId },
        select: { id: true },
      },
    },
  })

  if (!lead) return { allowed: false, leadExists: false }

  const isMember =
    lead.assignedTo === actorUserId ||
    lead.primaryOwnerUserId === actorUserId ||
    lead.assignments.length > 0 ||
    lead.phaseTasks.length > 0

  return { allowed: isMember, leadExists: true }
}

/**
 * GET /api/site-materials/[leadId]
 * Returns all individual materials for a project with lifecycle status, delivery date,
 * ordered vs. received quantities, responsible receiver (Site Engineer / Electrician),
 * delivery method (Vendor / Own Team), and receipt history.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return auth.response

    const { leadId } = await params
    const actorDepts = normalizeDepts(auth.actor.userDepartments)
    const access = await authorizeProjectAccess(leadId, auth.actorUserId, actorDepts, auth.actorRoles ?? [])
    if (!access.leadExists) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
    }
    if (!access.allowed) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const [lead, assignments, items] = await Promise.all([
      prisma.lead.findUnique({
        where: { id: leadId },
        select: {
          id: true,
          name: true,
          location: true,
          phone: true,
          stage: true,
          subStatus: true,
        },
      }),
      prisma.leadAssignment.findMany({
        where: {
          leadId,
          department: { in: ['SITE_ENGINEER', 'ELECTRICIAN'] },
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              userDepartments: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.materialRequisitionItem.findMany({
        where: {
          requisition: {
            leadId,
            status: { notIn: ['CANCELLED', 'REJECTED'] },
          },
        },
        include: {
          requisition: {
            select: {
              id: true,
              requisitionNo: true,
              status: true,
              createdAt: true,
            },
          },
          indentItems: {
            include: {
              indent: {
                select: {
                  id: true,
                  indentNo: true,
                  vendorName: true,
                  createdAt: true,
                  purchaseOrder: {
                    select: {
                      id: true,
                      poNo: true,
                      status: true,
                      supplierName: true,
                      approvedAt: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
            orderBy: { billedAt: 'desc' },
          },
          responsibleUser: {
            select: { id: true, fullName: true, email: true, userDepartments: true },
          },
          receivedBy: {
            select: { id: true, fullName: true },
          },
          appliedBy: {
            select: { id: true, fullName: true },
          },
          deliveryReceipts: {
            include: {
              receivedBy: { select: { id: true, fullName: true } },
              deliveryLog: { select: { id: true, challanNo: true, vendorName: true } },
            },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ requisition: { createdAt: 'desc' } }, { id: 'asc' }],
      }),
    ])

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
    }

    const defaultResponsible = assignments[0]?.user ?? null

    const enrichedItems = items.map((item) => {
      const latestIndentItem = item.indentItems[0] ?? null
      const po = latestIndentItem?.indent?.purchaseOrder ?? null

      // Derive effective status for legacy items where PO was approved before status sync
      let effectiveStatus: MaterialItemStatus = item.status
      if (effectiveStatus === 'BILLED' && po && (po.status === 'APPROVED' || po.status === 'FULFILLED')) {
        effectiveStatus = 'APPROVED'
      }

      const orderedQuantity = item.purchasedQuantity ?? item.finalQuantity
      const receivedQuantity = item.receivedQuantity ?? 0
      const pendingQuantity = Math.max(0, Number((orderedQuantity - receivedQuantity).toFixed(3)))
      const isFullyReceived =
        effectiveStatus === 'RECEIVED' ||
        effectiveStatus === 'APPLIED' ||
        (receivedQuantity > 0 && pendingQuantity <= 0.0001)

      const responsibleMember = item.responsibleUser ?? defaultResponsible

      return {
        id: item.id,
        requisitionId: item.requisitionId,
        requisitionNo: item.requisition.requisitionNo,
        requisitionStatus: item.requisition.status,
        workCategory: item.workCategory,
        materialName: item.materialName,
        specifications: item.specifications,
        unit: item.unit,
        productionPhase: item.productionPhase,
        remarks: item.remarks,
        status: effectiveStatus,
        orderedQuantity,
        finalQuantity: item.finalQuantity,
        purchasedQuantity: item.purchasedQuantity,
        receivedQuantity,
        pendingQuantity,
        isFullyReceived,
        purchasedAt: item.purchasedAt,
        deliveryDate: item.deliveryDate,
        deliveryMethod: item.deliveryMethod,
        deliveredAt: item.deliveredAt,
        receivedAt: item.receivedAt,
        receivedBy: item.receivedBy,
        appliedAt: item.appliedAt,
        appliedBy: item.appliedBy,
        responsibleMember,
        vendorName:
          latestIndentItem?.vendorName ||
          latestIndentItem?.indent?.vendorName ||
          po?.supplierName ||
          null,
        indentNo: latestIndentItem?.indent?.indentNo ?? null,
        poNo: po?.poNo ?? null,
        poStatus: po?.status ?? null,
        poApprovedAt: po?.approvedAt ?? null,
        deliveryReceipts: item.deliveryReceipts,
      }
    })

    const assignedMembers = assignments.map((a) => ({
      id: a.user.id,
      fullName: a.user.fullName,
      email: a.user.email,
      phone: a.user.phone,
      department: a.department,
      assignedAt: a.createdAt,
    }))

    return NextResponse.json({
      success: true,
      data: {
        project: lead,
        assignedMembers,
        items: enrichedItems,
      },
    })
  } catch (error) {
    console.error('Error fetching site materials:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to load site materials' },
      { status: 500 },
    )
  }
}

/**
 * PATCH /api/site-materials/[leadId]
 * Update individual material delivery metadata (deliveryDate, deliveryMethod, responsibleUserId)
 * or transition status (MARK_DELIVERED, MARK_APPLIED).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return auth.response

    const { leadId } = await params
    const actorDepts = normalizeDepts(auth.actor.userDepartments)
    const access = await authorizeProjectAccess(leadId, auth.actorUserId, actorDepts, auth.actorRoles ?? [])
    if (!access.leadExists) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
    }
    if (!access.allowed) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const action = typeof body.action === 'string' ? body.action : 'UPDATE_DELIVERY_INFO'
    const itemIds: string[] = Array.isArray(body.requisitionItemIds)
      ? body.requisitionItemIds.filter((id: unknown): id is string => typeof id === 'string')
      : typeof body.requisitionItemId === 'string'
        ? [body.requisitionItemId]
        : []

    if (itemIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'requisitionItemId or requisitionItemIds is required' },
        { status: 400 },
      )
    }

    const items = await prisma.materialRequisitionItem.findMany({
      where: {
        id: { in: itemIds },
        requisition: { leadId },
      },
      select: { id: true, status: true },
    })

    if (items.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No matching materials found for this project' },
        { status: 404 },
      )
    }

    const validDeliveryMethod: MaterialDeliveryMethod | undefined =
      body.deliveryMethod === 'VENDOR' || body.deliveryMethod === 'OWN_TEAM'
        ? body.deliveryMethod
        : undefined

    const parsedDeliveryDate =
      typeof body.deliveryDate === 'string' && body.deliveryDate && !Number.isNaN(Date.parse(body.deliveryDate))
        ? new Date(body.deliveryDate)
        : undefined

    const responsibleUserId =
      typeof body.responsibleUserId === 'string' && body.responsibleUserId
        ? body.responsibleUserId
        : undefined

    const now = new Date()

    if (action === 'MARK_DELIVERED') {
      await prisma.materialRequisitionItem.updateMany({
        where: {
          id: { in: items.map((i) => i.id) },
          status: { in: ['BILLED', 'APPROVED', 'PURCHASED'] },
        },
        data: {
          status: 'DELIVERED',
          deliveredAt: now,
          ...(parsedDeliveryDate ? { deliveryDate: parsedDeliveryDate } : { deliveryDate: now }),
          ...(validDeliveryMethod ? { deliveryMethod: validDeliveryMethod } : {}),
          ...(responsibleUserId ? { responsibleUserId } : {}),
        },
      })
    } else if (action === 'MARK_APPLIED') {
      await prisma.materialRequisitionItem.updateMany({
        where: {
          id: { in: items.map((i) => i.id) },
          status: { in: ['DELIVERED', 'RECEIVED'] },
        },
        data: {
          status: 'APPLIED',
          appliedAt: now,
          appliedById: auth.actorUserId,
        },
      })
    } else {
      // UPDATE_DELIVERY_INFO
      const updateData: {
        deliveryDate?: Date | null
        deliveryMethod?: MaterialDeliveryMethod | null
        responsibleUserId?: string | null
      } = {}

      if (body.deliveryDate === null) {
        updateData.deliveryDate = null
      } else if (parsedDeliveryDate) {
        updateData.deliveryDate = parsedDeliveryDate
      }

      if (body.deliveryMethod === null) {
        updateData.deliveryMethod = null
      } else if (validDeliveryMethod) {
        updateData.deliveryMethod = validDeliveryMethod
      }

      if (body.responsibleUserId === null) {
        updateData.responsibleUserId = null
      } else if (responsibleUserId) {
        updateData.responsibleUserId = responsibleUserId
      }

      if (Object.keys(updateData).length === 0) {
        return NextResponse.json(
          { success: false, error: 'No valid fields provided to update' },
          { status: 400 },
        )
      }

      await prisma.materialRequisitionItem.updateMany({
        where: { id: { in: items.map((i) => i.id) } },
        data: updateData,
      })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating site material:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update material' },
      { status: 500 },
    )
  }
}

/**
 * POST /api/site-materials/[leadId]
 * Check off & verify individual received materials (supports full or partial quantity).
 * Tracks ordered vs. received, keeps remaining pending, and sets status to RECEIVED when complete.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return auth.response

    const { leadId } = await params
    const actorDepts = normalizeDepts(auth.actor.userDepartments)
    const access = await authorizeProjectAccess(leadId, auth.actorUserId, actorDepts, auth.actorRoles ?? [])
    if (!access.leadExists) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
    }
    if (!access.allowed) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const rawItems: Array<{
      requisitionItemId: string
      quantityReceived: number
      deliveryMethod?: 'VENDOR' | 'OWN_TEAM'
      deliveryDate?: string
      condition?: SiteDeliveryCondition
      notes?: string
    }> = Array.isArray(body.items)
      ? body.items
      : body.requisitionItemId
        ? [
            {
              requisitionItemId: body.requisitionItemId,
              quantityReceived: Number(body.quantityReceived),
              deliveryMethod: body.deliveryMethod,
              deliveryDate: body.deliveryDate,
              condition: body.condition,
              notes: body.notes,
            },
          ]
        : []

    if (rawItems.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one material item is required' },
        { status: 400 },
      )
    }

    const now = new Date()

    const result = await prisma.$transaction(async (tx) => {
      const dbItems = await tx.materialRequisitionItem.findMany({
        where: {
          id: { in: rawItems.map((i) => i.requisitionItemId) },
          requisition: { leadId },
        },
        include: {
          indentItems: {
            include: {
              indent: { select: { vendorName: true } },
            },
          },
        },
      })

      const itemMap = new Map(dbItems.map((i) => [i.id, i]))
      const summaryParts: string[] = []
      let totalQty = 0
      let primaryVendor: string | null = typeof body.vendorName === 'string' && body.vendorName.trim() ? body.vendorName.trim() : null

      for (const entry of rawItems) {
        const item = itemMap.get(entry.requisitionItemId)
        if (!item) {
          throw new Error(`Material item not found: ${entry.requisitionItemId}`)
        }
        const qty = Number(entry.quantityReceived)
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error(`Invalid received quantity for ${item.materialName}`)
        }

        const orderedQty = item.purchasedQuantity ?? item.finalQuantity
        const prevReceived = item.receivedQuantity ?? 0
        const nextReceived = Number(Math.min(orderedQty, prevReceived + qty).toFixed(3))
        const isComplete = nextReceived >= orderedQty - 0.0001

        const deliveryMethod: MaterialDeliveryMethod | null =
          entry.deliveryMethod === 'VENDOR' || entry.deliveryMethod === 'OWN_TEAM'
            ? entry.deliveryMethod
            : body.deliveryMethod === 'VENDOR' || body.deliveryMethod === 'OWN_TEAM'
              ? body.deliveryMethod
              : item.deliveryMethod ?? null

        const deliveryDate =
          entry.deliveryDate && !Number.isNaN(Date.parse(entry.deliveryDate))
            ? new Date(entry.deliveryDate)
            : body.deliveryDate && !Number.isNaN(Date.parse(body.deliveryDate))
              ? new Date(body.deliveryDate)
              : item.deliveryDate ?? now

        const condition: SiteDeliveryCondition =
          entry.condition && ['GOOD', 'PARTIAL', 'DAMAGED', 'REJECTED'].includes(entry.condition)
            ? entry.condition
            : isComplete
              ? 'GOOD'
              : 'PARTIAL'

        if (!primaryVendor) {
          primaryVendor =
            item.indentItems[0]?.vendorName ||
            item.indentItems[0]?.indent?.vendorName ||
            null
        }

        summaryParts.push(`${item.materialName} (${qty} ${item.unit})`)
        totalQty += qty

        await tx.materialRequisitionItem.update({
          where: { id: item.id },
          data: {
            receivedQuantity: nextReceived,
            receivedById: auth.actorUserId,
            receivedAt: now,
            deliveredAt: item.deliveredAt ?? now,
            deliveryDate,
            ...(deliveryMethod ? { deliveryMethod } : {}),
            ...(item.responsibleUserId ? {} : { responsibleUserId: auth.actorUserId }),
            status: isComplete ? 'RECEIVED' : 'DELIVERED',
          },
        })
      }

      const overallCondition: SiteDeliveryCondition =
        body.condition && ['GOOD', 'PARTIAL', 'DAMAGED', 'REJECTED'].includes(body.condition)
          ? body.condition
          : rawItems.some((entry) => {
                const item = itemMap.get(entry.requisitionItemId)
                if (!item) return false
                const ordered = item.purchasedQuantity ?? item.finalQuantity
                return (item.receivedQuantity ?? 0) + Number(entry.quantityReceived) < ordered - 0.0001
              })
            ? 'PARTIAL'
            : 'GOOD'

      const deliveryLog = await tx.siteDeliveryLog.create({
        data: {
          leadId,
          receivedById: auth.actorUserId,
          challanNo: typeof body.challanNo === 'string' && body.challanNo.trim() ? body.challanNo.trim() : null,
          vendorName: primaryVendor,
          itemsSummary: summaryParts.join(', '),
          quantity: totalQty,
          deliveryDate:
            body.deliveryDate && !Number.isNaN(Date.parse(body.deliveryDate))
              ? new Date(body.deliveryDate)
              : now,
          condition: overallCondition,
          notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null,
        },
      })

      for (const entry of rawItems) {
        const item = itemMap.get(entry.requisitionItemId)!
        const orderedQty = item.purchasedQuantity ?? item.finalQuantity
        const isComplete = (item.receivedQuantity ?? 0) + Number(entry.quantityReceived) >= orderedQty - 0.0001

        await tx.siteMaterialReceipt.create({
          data: {
            leadId,
            requisitionItemId: item.id,
            deliveryLogId: deliveryLog.id,
            receivedById: auth.actorUserId,
            quantityReceived: Number(entry.quantityReceived),
            deliveryMethod:
              entry.deliveryMethod === 'VENDOR' || entry.deliveryMethod === 'OWN_TEAM'
                ? entry.deliveryMethod
                : body.deliveryMethod === 'VENDOR' || body.deliveryMethod === 'OWN_TEAM'
                  ? body.deliveryMethod
                  : item.deliveryMethod ?? null,
            deliveryDate:
              entry.deliveryDate && !Number.isNaN(Date.parse(entry.deliveryDate))
                ? new Date(entry.deliveryDate)
                : now,
            condition: isComplete ? 'GOOD' : 'PARTIAL',
            notes: typeof entry.notes === 'string' && entry.notes.trim() ? entry.notes.trim() : null,
          },
        })
      }

      return { deliveryLogId: deliveryLog.id, count: rawItems.length }
    })

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    console.error('Error receiving site materials:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to verify received materials',
      },
      { status: 400 },
    )
  }
}
