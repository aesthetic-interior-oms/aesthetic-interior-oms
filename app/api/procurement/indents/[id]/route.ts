import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  canAccessIndents,
  canDeleteIndent,
  canEditIndent,
  getIndentPermissions,
  isIndentApprover,
  isIndentHardLocked,
} from '@/lib/indent-workflow'
import { notifyPOLeadVerifiers, notifyUsersWithPush } from '@/lib/po-notifications'
import { Prisma } from '@/generated/prisma/client'

export const dynamic = 'force-dynamic'

const INDENT_DETAIL_INCLUDE = {
  lead: {
    select: { id: true, name: true, phone: true, location: true },
  },
  requisition: {
    select: { id: true, requisitionNo: true, status: true, procurementAssigneeId: true },
  },
  createdBy: {
    select: { id: true, fullName: true },
  },
  submittedBy: {
    select: { id: true, fullName: true },
  },
  approvedBy: {
    select: { id: true, fullName: true },
  },
  finalApprovedBy: {
    select: { id: true, fullName: true },
  },
  rejectedBy: {
    select: { id: true, fullName: true },
  },
  purchaseOrder: {
    select: {
      id: true,
      poNo: true,
      status: true,
      totalAmount: true,
      rejectionReason: true,
      leadVerificationNote: true,
      accountsNote: true,
      leadVerifiedAt: true,
      approvedAt: true,
      leadVerifiedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      rejectedBy: { select: { fullName: true } },
      expectedDeliveryDate: true,
      deliveryLocation: true,
      deliveryScheduledAt: true,
      deliveryScheduledBy: { select: { id: true, fullName: true } },
    },
  },
  items: {
    orderBy: { billedAt: 'asc' as const },
    include: {
      requisitionItem: {
        select: {
          id: true,
          materialName: true,
          specifications: true,
          workCategory: true,
          finalQuantity: true,
          unit: true,
          status: true,
          purchasedQuantity: true,
          purchasedAt: true,
          variantAttributes: true,
        },
      },
      billedBy: {
        select: { id: true, fullName: true },
      },
    },
  },
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireDatabaseRoles([])
  if (!auth.ok) return auth.response

  const roles = auth.actorRoles ?? []
  const departments = auth.actor.userDepartments ?? []
  if (!canAccessIndents(roles, departments)) {
    return NextResponse.json({ error: 'Procurement or Project Coordinator access required' }, { status: 403 })
  }

  const { id: indentId } = await params
  const indent = await prisma.materialIndent.findUnique({
    where: { id: indentId },
    include: INDENT_DETAIL_INCLUDE,
  })

  if (!indent) {
    return NextResponse.json({ error: 'Indent not found' }, { status: 404 })
  }

  const isApprover = isIndentApprover(roles, departments)
  if (
    !isApprover &&
    indent.createdById !== auth.actorUserId &&
    indent.requisition.procurementAssigneeId !== auth.actorUserId
  ) {
    return NextResponse.json({ error: 'You do not have permission to view this indent' }, { status: 403 })
  }

  const isOwnerOrAssignee =
    indent.createdById === auth.actorUserId ||
    indent.requisition.procurementAssigneeId === auth.actorUserId

  return NextResponse.json({
    success: true,
    data: {
      ...indent,
      permissions: getIndentPermissions({
        indentStatus: indent.status,
        poStatus: indent.purchaseOrder?.status,
        itemCount: indent.items.length,
        isApprover,
        isOwnerOrAssignee,
      }),
    },
  })
}

async function syncRequisitionStatus(requisitionId: string) {
  const remainingItems = await prisma.materialRequisitionItem.findMany({
    where: { requisitionId },
    select: {
      finalQuantity: true,
      indentItems: { select: { quantity: true } },
    },
  })
  const fullyBilled =
    remainingItems.length > 0 &&
    remainingItems.every(
      (item) =>
        item.indentItems.reduce((sum, row) => sum + Number(row.quantity), 0) >=
        item.finalQuantity - 0.0001,
    )
  const anyBilled = remainingItems.some((item) =>
    item.indentItems.some((row) => Number(row.quantity) > 0),
  )

  await prisma.materialRequisition.update({
    where: { id: requisitionId },
    data: {
      status: fullyBilled ? 'FULFILLED' : anyBilled ? 'IN_PROCUREMENT' : 'SUBMITTED',
    },
  })
}

/**
 * PATCH /api/procurement/indents/[id]
 * Supports:
 * 1. action: 'SUBMIT_FOR_APPROVAL' -> DRAFT -> PENDING_APPROVAL (Procurement user forwards to Leader/PC)
 * 2. action: 'APPROVE'             -> PENDING_APPROVAL -> LEADER_APPROVED (Leader/PC approves; Procurement user locked out, Leader/PC can edit)
 * 3. action: 'FINAL_APPROVE'       -> PENDING_APPROVAL|LEADER_APPROVED -> FINAL_APPROVED (Leader/PC final approval; permanently locked & connected to Accounts via PO)
 * 4. action: 'REJECT'              -> PENDING_APPROVAL|LEADER_APPROVED -> DRAFT (returns to Procurement user with rejectionReason)
 * 5. action: 'COMPLETE_PURCHASE'   -> FINAL_APPROVED|ISSUED -> PURCHASED (after Accounts PO approval; permanently locked)
 * 6. action: 'ADD_ITEMS'           -> adds selected requisition items into this existing indent (if editable)
 * 7. action: 'EDIT' (default)      -> edits indent metadata and/or item quantities/prices/vendors (if editable)
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireDatabaseRoles([])
  if (!auth.ok) return auth.response

  const roles = auth.actorRoles ?? []
  const departments = auth.actor.userDepartments ?? []
  if (!canAccessIndents(roles, departments)) {
    return NextResponse.json({ error: 'Procurement or Project Coordinator access required' }, { status: 403 })
  }

  const isApprover = isIndentApprover(roles, departments)

  const { id: indentId } = await params
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 })
  }

  try {
    let postCommitNotify:
      | { kind: 'SUBMIT'; leadId: string; indentNo: string; totalAmount: number }
      | { kind: 'FINAL_APPROVE'; leadId: string; poNo: string; totalAmount: number; createdById: string }
      | { kind: 'REJECT'; leadId: string; indentNo: string; reason: string; createdById: string }
      | null = null

    const updatedIndent = await prisma.$transaction(async (tx) => {
      const existing = await tx.materialIndent.findUnique({
        where: { id: indentId },
        include: {
          lead: { select: { id: true, name: true } },
          requisition: {
            select: {
              id: true,
              status: true,
              procurementAssigneeId: true,
            },
          },
          items: {
            include: {
              requisitionItem: {
                include: { indentItems: true },
              },
            },
          },
          purchaseOrder: true,
        },
      })

      if (!existing) {
        throw new Error('Indent not found')
      }

      const isOwnerOrAssignee =
        existing.createdById === auth.actorUserId ||
        existing.requisition.procurementAssigneeId === auth.actorUserId

      if (!isApprover && !isOwnerOrAssignee) {
        throw new Error('You do not have permission to modify this indent')
      }

      const now = new Date()

      if (body.action === 'SUBMIT_FOR_APPROVAL') {
        if (existing.status !== 'DRAFT') {
          throw new Error(`Only Draft indents can be sent for approval (current status: ${existing.status})`)
        }
        if (existing.items.length === 0) {
          throw new Error('Add at least one item before sending for approval')
        }
        const saved = await tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            status: 'PENDING_APPROVAL',
            submittedById: auth.actorUserId,
            submittedAt: now,
            rejectedById: null,
            rejectedAt: null,
            rejectionReason: null,
          },
          include: INDENT_DETAIL_INCLUDE,
        })
        postCommitNotify = {
          kind: 'SUBMIT',
          leadId: existing.leadId,
          indentNo: existing.indentNo,
          totalAmount: Number(existing.total),
        }
        return saved
      }

      if (body.action === 'APPROVE') {
        if (!isApprover) {
          throw new Error('Only Procurement Leader or Project Coordinator can approve indents')
        }
        if (existing.status !== 'PENDING_APPROVAL') {
          throw new Error(`Indent must be Pending Approval to approve (current status: ${existing.status})`)
        }
        return tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            status: 'LEADER_APPROVED',
            approvedById: auth.actorUserId,
            approvedAt: now,
          },
          include: INDENT_DETAIL_INCLUDE,
        })
      }

      if (body.action === 'FINAL_APPROVE') {
        if (!isApprover) {
          throw new Error('Only Procurement Leader or Project Coordinator can give final approval')
        }
        if (existing.status !== 'PENDING_APPROVAL' && existing.status !== 'LEADER_APPROVED') {
          throw new Error(`Indent must be Pending Approval or Approved before Final Approval (current status: ${existing.status})`)
        }
        if (existing.items.length === 0) {
          throw new Error('Cannot final approve an indent with no items')
        }

        const note = typeof body.note === 'string' ? body.note.trim() || null : null
        let poNo = existing.purchaseOrder?.poNo ?? null

        if (!existing.purchaseOrder) {
          const year = now.getFullYear()
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`purchase-order-${year}`}))`
          const prevPoCount = await tx.purchaseOrder.count({
            where: { poNo: { startsWith: `PO-${year}-` } },
          })
          poNo = `PO-${year}-${String(prevPoCount + 1).padStart(3, '0')}`
          await tx.purchaseOrder.create({
            data: {
              poNo,
              indentId: existing.id,
              leadId: existing.leadId,
              status: 'PENDING_ACCOUNTS_APPROVAL',
              totalAmount: Number(existing.total),
              supplierName: existing.vendorName || existing.items[0]?.vendorName || null,
              notes: existing.notes,
              createdById: existing.createdById,
              leadVerifiedById: auth.actorUserId,
              leadVerifiedAt: now,
              leadVerificationNote: note,
            },
          })
        } else if (existing.purchaseOrder.status === 'PENDING_LEAD_APPROVAL') {
          await tx.purchaseOrder.update({
            where: { id: existing.purchaseOrder.id },
            data: {
              status: 'PENDING_ACCOUNTS_APPROVAL',
              totalAmount: Number(existing.total),
              leadVerifiedById: auth.actorUserId,
              leadVerifiedAt: now,
              leadVerificationNote: note,
            },
          })
        }

        const saved = await tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            status: 'FINAL_APPROVED',
            approvedById: existing.approvedById ?? auth.actorUserId,
            approvedAt: existing.approvedAt ?? now,
            finalApprovedById: auth.actorUserId,
            finalApprovedAt: now,
          },
          include: INDENT_DETAIL_INCLUDE,
        })

        if (poNo) {
          postCommitNotify = {
            kind: 'FINAL_APPROVE',
            leadId: existing.leadId,
            poNo,
            totalAmount: Number(existing.total),
            createdById: existing.createdById,
          }
        }
        return saved
      }

      if (body.action === 'REJECT') {
        if (!isApprover) {
          throw new Error('Only Procurement Leader or Project Coordinator can reject indents')
        }
        if (existing.status !== 'PENDING_APPROVAL' && existing.status !== 'LEADER_APPROVED') {
          throw new Error(`Only indents pending approval or in leader review can be rejected (current status: ${existing.status})`)
        }
        if (isIndentHardLocked(existing.status, existing.purchaseOrder?.status)) {
          throw new Error('Final approved or purchased indents cannot be rejected')
        }
        const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
        if (!reason) {
          throw new Error('Rejection reason is required')
        }

        const saved = await tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            status: 'DRAFT',
            rejectedById: auth.actorUserId,
            rejectedAt: now,
            rejectionReason: reason,
            approvedById: null,
            approvedAt: null,
          },
          include: INDENT_DETAIL_INCLUDE,
        })
        postCommitNotify = {
          kind: 'REJECT',
          leadId: existing.leadId,
          indentNo: existing.indentNo,
          reason,
          createdById: existing.createdById,
        }
        return saved
      }

      if (body.action === 'COMPLETE_PURCHASE') {
        if (['DRAFT', 'PENDING_APPROVAL', 'LEADER_APPROVED', 'CANCELLED'].includes(existing.status)) {
          throw new Error('Indent must be final approved and approved by Accounts before completing purchase')
        }
        if (existing.status === 'PURCHASED') {
          throw new Error('Indent is already purchased')
        }
        if (existing.purchaseOrder) {
          if (existing.purchaseOrder.status === 'PENDING_LEAD_APPROVAL') {
            throw new Error(
              'Purchase Order must be verified by Procurement Leader / PC / Admin and approved by Accounts first',
            )
          }
          if (existing.purchaseOrder.status === 'PENDING_ACCOUNTS_APPROVAL') {
            throw new Error(
              'Purchase Order is awaiting Accounts approval before purchase completion',
            )
          }
          if (existing.purchaseOrder.status === 'REJECTED') {
            throw new Error('Rejected Purchase Orders cannot be fulfilled')
          }
          if (existing.purchaseOrder.status === 'FULFILLED') {
            throw new Error('Purchase Order is already fulfilled')
          }
        }

        const verifiedItems = Array.isArray(body.verifiedItems)
          ? (body.verifiedItems as Array<{
              indentItemId: string
              purchased: boolean
              actualQuantity?: number
            }>)
          : null

        const now = new Date()
        const verifyMap = new Map((verifiedItems ?? []).map((v) => [v.indentItemId, v]))

        for (const indentItem of existing.items) {
          const decision = verifyMap.get(indentItem.id)

          if (verifiedItems && decision && decision.purchased === false) {
            await tx.materialIndentItem.delete({
              where: { id: indentItem.id },
            })

            const remainingIndentCount = await tx.materialIndentItem.count({
              where: { requisitionItemId: indentItem.requisitionItemId },
            })

            if (remainingIndentCount === 0) {
              await tx.materialRequisitionItem.update({
                where: { id: indentItem.requisitionItemId },
                data: {
                  status: 'NOTED',
                  purchasedQuantity: null,
                  purchasedAt: null,
                },
              })
            }
          } else {
            let finalQty = Number(indentItem.quantity)
            if (decision && decision.actualQuantity !== undefined && decision.actualQuantity !== null) {
              const parsedQty = Number(decision.actualQuantity)
              if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
                throw new Error(
                  `Invalid purchased quantity for ${indentItem.requisitionItem.materialName}`,
                )
              }
              finalQty = parsedQty
            }

            if (Math.abs(finalQty - Number(indentItem.quantity)) > 0.0001) {
              const unitPrice = Number(indentItem.unitPrice)
              await tx.materialIndentItem.update({
                where: { id: indentItem.id },
                data: {
                  quantity: new Prisma.Decimal(finalQty),
                  total: new Prisma.Decimal(finalQty * unitPrice),
                },
              })
            }

            await tx.materialRequisitionItem.update({
              where: { id: indentItem.requisitionItemId },
              data: {
                status: 'PURCHASED',
                purchasedQuantity: finalQty,
                purchasedAt: now,
              },
            })
          }
        }

        const allLines = await tx.materialIndentItem.findMany({
          where: { indentId: existing.id },
        })
        const subtotal = allLines.reduce((sum, row) => sum + Number(row.total), 0)
        const total =
          subtotal + Number(existing.transportCost) + Number(existing.otherCosts)

        const saved = await tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            status: 'PURCHASED',
            purchasedAt: now,
            subtotal: new Prisma.Decimal(subtotal),
            total: new Prisma.Decimal(total),
            ...(typeof body.notes === 'string' && body.notes.trim()
              ? {
                  notes: existing.notes
                    ? `${existing.notes}\n${body.notes.trim()}`
                    : body.notes.trim(),
                }
              : {}),
          },
          include: INDENT_DETAIL_INCLUDE,
        })

        if (existing.purchaseOrder) {
          await tx.purchaseOrder.update({
            where: { id: existing.purchaseOrder.id },
            data: {
              status: 'FULFILLED',
              totalAmount: Number(saved.total),
            },
          })
        }

        return saved
      }

      // From here onward, only ADD_ITEMS or EDIT remain — enforce workflow edit locks
      if (
        !canEditIndent({
          indentStatus: existing.status,
          poStatus: existing.purchaseOrder?.status,
          isApprover,
          isOwnerOrAssignee,
        })
      ) {
        if (isIndentHardLocked(existing.status, existing.purchaseOrder?.status)) {
          throw new Error(
            'This indent has received final approval / been connected to Accounts or purchased and can no longer be edited',
          )
        }
        if (existing.status === 'LEADER_APPROVED' && !isApprover) {
          throw new Error(
            'This indent has been approved. Only Procurement Leader or Project Coordinator can edit it',
          )
        }
        throw new Error('You do not have permission to edit this indent')
      }

      if (body.action === 'ADD_ITEMS') {
        if (!Array.isArray(body.items) || body.items.length === 0) {
          throw new Error('Select at least one requisition item to add')
        }

        const requested = new Map<
          string,
          { quantity: number; unitPrice: number; vendorName?: string | null }
        >()
        for (const row of body.items) {
          if (row?.unitPrice === undefined || row?.unitPrice === null || row?.unitPrice === '') {
            throw new Error('Enter a unit price for every selected item')
          }
          const quantity = Number(row?.quantity)
          const unitPrice = Number(row?.unitPrice)
          const rowVendor =
            typeof row?.vendorName === 'string' && row.vendorName.trim()
              ? row.vendorName.trim()
              : null
          if (
            typeof row?.itemId !== 'string' ||
            !Number.isFinite(quantity) ||
            quantity <= 0 ||
            !Number.isFinite(unitPrice) ||
            unitPrice < 0 ||
            requested.has(row.itemId)
          ) {
            throw new Error(
              'Each item needs a unique ID, positive quantity, and non-negative unit price',
            )
          }
          requested.set(row.itemId, { quantity, unitPrice, vendorName: rowVendor })
        }

        const reqItems = await tx.materialRequisitionItem.findMany({
          where: {
            requisitionId: existing.requisitionId,
            id: { in: [...requested.keys()] },
          },
          include: { indentItems: true },
        })

        if (reqItems.length !== requested.size) {
          throw new Error('One or more selected items do not belong to this indent’s requisition')
        }

        const existingByReqItemId = new Map(
          existing.items.map((item) => [item.requisitionItemId, item]),
        )

        const fallbackVendor =
          (typeof body.vendorName === 'string' && body.vendorName.trim()) ||
          existing.vendorName ||
          null

        for (const reqItem of reqItems) {
          const input = requested.get(reqItem.id)!
          const alreadyBilled = reqItem.indentItems.reduce(
            (sum, row) => sum + Number(row.quantity),
            0,
          )
          if (input.quantity + alreadyBilled > reqItem.finalQuantity + 0.0001) {
            throw new Error(`Quantity exceeds remaining amount for ${reqItem.materialName}`)
          }

          const existingLine = existingByReqItemId.get(reqItem.id)
          if (existingLine) {
            const newQty = Number(existingLine.quantity) + input.quantity
            const newTotal = newQty * input.unitPrice
            await tx.materialIndentItem.update({
              where: { id: existingLine.id },
              data: {
                quantity: new Prisma.Decimal(newQty),
                unitPrice: new Prisma.Decimal(input.unitPrice),
                total: new Prisma.Decimal(newTotal),
                vendorName: input.vendorName || existingLine.vendorName || fallbackVendor,
                billedById: auth.actorUserId,
                billedAt: new Date(),
              },
            })
          } else {
            await tx.materialIndentItem.create({
              data: {
                indentId: existing.id,
                requisitionItemId: reqItem.id,
                quantity: new Prisma.Decimal(input.quantity),
                unitPrice: new Prisma.Decimal(input.unitPrice),
                total: new Prisma.Decimal(input.quantity * input.unitPrice),
                vendorName: input.vendorName || fallbackVendor,
                billedById: auth.actorUserId,
              },
            })
          }
        }

        await tx.materialRequisitionItem.updateMany({
          where: {
            id: { in: reqItems.map((i) => i.id) },
            status: 'NOTED',
          },
          data: { status: 'BILLED' },
        })

        const allLines = await tx.materialIndentItem.findMany({
          where: { indentId: existing.id },
        })
        const subtotal = allLines.reduce((sum, row) => sum + Number(row.total), 0)
        const extraTransport = Number(body.transportCost ?? 0)
        const extraOther = Number(body.otherCosts ?? 0)
        const transportCost =
          Number(existing.transportCost) +
          (Number.isFinite(extraTransport) && extraTransport > 0 ? extraTransport : 0)
        const otherCosts =
          Number(existing.otherCosts) +
          (Number.isFinite(extraOther) && extraOther > 0 ? extraOther : 0)
        const total = subtotal + transportCost + otherCosts

        const saved = await tx.materialIndent.update({
          where: { id: existing.id },
          data: {
            subtotal: new Prisma.Decimal(subtotal),
            transportCost: new Prisma.Decimal(transportCost),
            otherCosts: new Prisma.Decimal(otherCosts),
            total: new Prisma.Decimal(total),
            ...(typeof body.notes === 'string' && body.notes.trim()
              ? {
                  notes: existing.notes
                    ? `${existing.notes}\n${body.notes.trim()}`
                    : body.notes.trim(),
                }
              : {}),
          },
          include: {
            items: {
              include: {
                requisitionItem: {
                  select: {
                    id: true,
                    materialName: true,
                    specifications: true,
                    workCategory: true,
                    finalQuantity: true,
                    unit: true,
                  },
                },
              },
            },
          },
        })

        if (existing.purchaseOrder) {
          await tx.purchaseOrder.update({
            where: { id: existing.purchaseOrder.id },
            data: {
              totalAmount: Number(saved.total),
              supplierName:
                saved.vendorName || allLines[0]?.vendorName || existing.purchaseOrder.supplierName,
            },
          })
        }

        return saved
      }

      // Default: EDIT indent & its line items
      const transportCost =
        body.transportCost !== undefined
          ? Number(body.transportCost)
          : Number(existing.transportCost)
      const otherCosts =
        body.otherCosts !== undefined ? Number(body.otherCosts) : Number(existing.otherCosts)

      if (![transportCost, otherCosts].every((n) => Number.isFinite(n) && n >= 0)) {
        throw new Error('Transport and other costs must be non-negative numbers')
      }

      const vendorName =
        body.vendorName !== undefined
          ? typeof body.vendorName === 'string'
            ? body.vendorName.trim() || null
            : null
          : existing.vendorName

      const notes =
        body.notes !== undefined
          ? typeof body.notes === 'string'
            ? body.notes.trim() || null
            : null
          : existing.notes

      if (Array.isArray(body.items)) {
        const lineById = new Map(existing.items.map((item) => [item.id, item]))
        for (const itemUpdate of body.items) {
          const line = lineById.get(itemUpdate?.id)
          if (!line) continue

          const nextQty = Number(itemUpdate.quantity)
          const nextPrice = Number(itemUpdate.unitPrice)
          if (!Number.isFinite(nextQty) || nextQty <= 0) {
            throw new Error(`Invalid quantity for ${line.requisitionItem.materialName}`)
          }
          if (!Number.isFinite(nextPrice) || nextPrice < 0) {
            throw new Error(`Invalid unit price for ${line.requisitionItem.materialName}`)
          }

          const billedElsewhere = line.requisitionItem.indentItems
            .filter((other) => other.id !== line.id)
            .reduce((sum, other) => sum + Number(other.quantity), 0)

          if (billedElsewhere + nextQty > line.requisitionItem.finalQuantity + 0.0001) {
            throw new Error(
              `Quantity exceeds remaining amount for ${line.requisitionItem.materialName} (max ${Math.max(0, line.requisitionItem.finalQuantity - billedElsewhere)})`,
            )
          }

          const nextVendor =
            itemUpdate.vendorName !== undefined
              ? typeof itemUpdate.vendorName === 'string'
                ? itemUpdate.vendorName.trim() || null
                : null
              : line.vendorName

          await tx.materialIndentItem.update({
            where: { id: line.id },
            data: {
              quantity: new Prisma.Decimal(nextQty),
              unitPrice: new Prisma.Decimal(nextPrice),
              total: new Prisma.Decimal(nextQty * nextPrice),
              vendorName: nextVendor,
            },
          })
        }
      }

      const allLines = await tx.materialIndentItem.findMany({
        where: { indentId: existing.id },
      })
      const subtotal = allLines.reduce((sum, row) => sum + Number(row.total), 0)
      const total = subtotal + transportCost + otherCosts

      const saved = await tx.materialIndent.update({
        where: { id: existing.id },
        data: {
          vendorName,
          transportCost: new Prisma.Decimal(transportCost),
          otherCosts: new Prisma.Decimal(otherCosts),
          subtotal: new Prisma.Decimal(subtotal),
          total: new Prisma.Decimal(total),
          notes,
        },
        include: {
          items: {
            include: {
              requisitionItem: {
                select: {
                  id: true,
                  materialName: true,
                  specifications: true,
                  workCategory: true,
                  finalQuantity: true,
                  unit: true,
                },
              },
            },
          },
        },
      })

      if (existing.purchaseOrder) {
        await tx.purchaseOrder.update({
          where: { id: existing.purchaseOrder.id },
          data: {
            totalAmount: Number(saved.total),
            supplierName:
              saved.vendorName || allLines[0]?.vendorName || existing.purchaseOrder.supplierName,
            notes: saved.notes,
          },
        })
      }

      return saved
    })

    await syncRequisitionStatus(updatedIndent.requisitionId)

    if (postCommitNotify) {
      const notifyPayload = postCommitNotify as
        | { kind: 'SUBMIT'; leadId: string; indentNo: string; totalAmount: number }
        | { kind: 'FINAL_APPROVE'; leadId: string; poNo: string; totalAmount: number; createdById: string }
        | { kind: 'REJECT'; leadId: string; indentNo: string; reason: string; createdById: string }

      if (notifyPayload.kind === 'SUBMIT') {
        await notifyPOLeadVerifiers({
          leadId: notifyPayload.leadId,
          poNo: notifyPayload.indentNo,
          totalAmount: notifyPayload.totalAmount,
          createdById: auth.actorUserId,
        })
      } else if (notifyPayload.kind === 'FINAL_APPROVE') {
        try {
          const accountsUsers = await prisma.user.findMany({
            where: {
              isActive: true,
              userDepartments: {
                some: {
                  department: { name: { in: ['ACCOUNTS', 'Accounts', 'FINANCE', 'Finance'] } },
                },
              },
            },
            select: { id: true },
          })
          if (accountsUsers.length > 0) {
            await notifyUsersWithPush({
              userIds: accountsUsers.map((u) => u.id),
              leadId: notifyPayload.leadId,
              title: 'Final Approved Indent Ready for Accounts',
              message: `${notifyPayload.poNo} has received final approval and is ready for Accounts review (৳${notifyPayload.totalAmount.toLocaleString()}).`,
              pushData: { poNo: notifyPayload.poNo },
            })
          }
          if (notifyPayload.createdById !== auth.actorUserId) {
            await notifyUsersWithPush({
              userIds: [notifyPayload.createdById],
              leadId: notifyPayload.leadId,
              title: 'Indent Final Approved',
              message: `${notifyPayload.poNo} received final approval and was forwarded to Accounts.`,
              pushData: { poNo: notifyPayload.poNo },
            })
          }
        } catch {}
      } else if (notifyPayload.kind === 'REJECT') {
        await notifyUsersWithPush({
          userIds: [notifyPayload.createdById],
          leadId: notifyPayload.leadId,
          title: 'Indent Returned for Revision',
          message: `${notifyPayload.indentNo} was returned to Draft: "${notifyPayload.reason}"`,
          pushData: { indentNo: notifyPayload.indentNo },
        })
      }
    }

    return NextResponse.json({ success: true, data: updatedIndent })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update indent' },
      { status: 400 },
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireDatabaseRoles([])
  if (!auth.ok) return auth.response

  const roles = auth.actorRoles ?? []
  const departments = auth.actor.userDepartments ?? []
  if (!canAccessIndents(roles, departments)) {
    return NextResponse.json({ error: 'Procurement or Project Coordinator access required' }, { status: 403 })
  }

  const isApprover = isIndentApprover(roles, departments)
  const { id: indentId } = await params

  try {
    const deleted = await prisma.$transaction(async (tx) => {
      const existing = await tx.materialIndent.findUnique({
        where: { id: indentId },
        include: {
          requisition: { select: { id: true, procurementAssigneeId: true } },
          items: { select: { requisitionItemId: true } },
          purchaseOrder: { select: { id: true, status: true } },
        },
      })

      if (!existing) {
        throw new Error('Indent not found')
      }

      const isOwnerOrAssignee =
        existing.createdById === auth.actorUserId ||
        existing.requisition.procurementAssigneeId === auth.actorUserId

      if (
        !canDeleteIndent({
          indentStatus: existing.status,
          poStatus: existing.purchaseOrder?.status,
          isApprover,
          isOwnerOrAssignee,
        })
      ) {
        throw new Error(
          'Indents can only be deleted while in Draft or Pending Approval before Leader/PC approval',
        )
      }

      const reqItemIds = Array.from(new Set(existing.items.map((i) => i.requisitionItemId)))

      await tx.materialIndent.delete({ where: { id: existing.id } })

      for (const reqItemId of reqItemIds) {
        const remainingCount = await tx.materialIndentItem.count({
          where: { requisitionItemId: reqItemId },
        })
        if (remainingCount === 0) {
          await tx.materialRequisitionItem.update({
            where: { id: reqItemId },
            data: {
              status: 'NOTED',
              purchasedQuantity: null,
              purchasedAt: null,
            },
          })
        }
      }

      return { id: existing.id, requisitionId: existing.requisitionId }
    })

    await syncRequisitionStatus(deleted.requisitionId)
    return NextResponse.json({ success: true, data: { id: deleted.id } })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete indent' },
      { status: 400 },
    )
  }
}
