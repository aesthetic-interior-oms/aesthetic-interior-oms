import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { canCreatePO } from '@/lib/purchase-order'
import { canAssignProcurement } from '@/lib/procurement-roles'

export const runtime = 'nodejs'

const DELIVERY_LOCATIONS = new Set(['SITE', 'INVENTORY'])

function parseExpectedDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const raw = value.trim()
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Procurement provides the expected delivery date and delivery location
 * (Site or Inventory) for a purchased Indent / Purchase Order.
 *
 * This only captures and stores the information. Where it is consumed
 * (site teams, inventory, notifications) is decided later.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  const auth = await requireDatabaseRoles([])
  if (!auth.ok) return auth.response

  const roles = auth.actorRoles ?? []
  const departments = auth.actor.userDepartments ?? []

  if (!canCreatePO(roles, departments)) {
    return NextResponse.json(
      { error: 'Only Procurement team can provide delivery information' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const expectedDeliveryDate = parseExpectedDate(body.expectedDeliveryDate)
  const deliveryLocation =
    typeof body.deliveryLocation === 'string' &&
    DELIVERY_LOCATIONS.has(body.deliveryLocation.toUpperCase())
      ? (body.deliveryLocation.toUpperCase() as 'SITE' | 'INVENTORY')
      : null

  if (!expectedDeliveryDate) {
    return NextResponse.json(
      { error: 'A valid expected delivery date is required' },
      { status: 400 },
    )
  }

  if (!deliveryLocation) {
    return NextResponse.json(
      { error: 'Delivery location must be either SITE or INVENTORY' },
      { status: 400 },
    )
  }

  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    select: {
      id: true,
      poNo: true,
      status: true,
      indent: {
        select: {
          requisition: { select: { procurementAssigneeId: true } },
        },
      },
    },
  })

  if (!po) {
    return NextResponse.json({ error: 'Purchase Order not found' }, { status: 404 })
  }

  if (po.status === 'REJECTED') {
    return NextResponse.json(
      { error: 'Delivery information cannot be set on a rejected Purchase Order' },
      { status: 409 },
    )
  }

  // A procurement member may only update Purchase Orders on requisitions
  // delegated to them. Leaders / Project Coordinators / Admins can update any.
  const isOverseer = canAssignProcurement(roles, departments)
  const assigneeId = po.indent.requisition.procurementAssigneeId
  if (!isOverseer && assigneeId && assigneeId !== auth.actorUserId) {
    return NextResponse.json(
      { error: 'This requisition is assigned to another procurement member' },
      { status: 403 },
    )
  }

  const updated = await prisma.purchaseOrder.update({
    where: { id },
    data: {
      expectedDeliveryDate,
      deliveryLocation,
      deliveryScheduledById: auth.actorUserId,
      deliveryScheduledAt: new Date(),
    },
    select: {
      id: true,
      poNo: true,
      status: true,
      expectedDeliveryDate: true,
      deliveryLocation: true,
      deliveryScheduledAt: true,
      deliveryScheduledBy: { select: { id: true, fullName: true } },
    },
  })

  return NextResponse.json({ success: true, data: updated })
}
