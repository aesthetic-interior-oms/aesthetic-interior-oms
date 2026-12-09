import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireMobileAuth } from '@/lib/mobile-auth'

export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  let reqId = ''
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) {
      console.warn('[GET /api/mobile/procurement/requisitions/[id]] Auth failed')
      return authResult.response
    }

    const { id } = await context.params
    reqId = id
    console.info(
      `[GET /api/mobile/procurement/requisitions/${id}] Fetching for user=${authResult.user.id}`,
    )

    const [requisition, suppliers] = await Promise.all([
      prisma.materialRequisition.findUnique({
        where: { id },
        include: {
          lead: {
            select: { id: true, name: true, phone: true, location: true, stage: true },
          },
          createdBy: {
            select: { fullName: true, email: true },
          },
          items: {
            orderBy: [{ workCategory: 'asc' }, { id: 'asc' }],
            include: {
              indentItems: {
                select: {
                  id: true,
                  quantity: true,
                  unitPrice: true,
                  total: true,
                  vendorName: true,
                },
              },
            },
          },
          indents: {
            orderBy: { createdAt: 'desc' },
            include: {
              createdBy: {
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
                orderBy: { billedAt: 'asc' },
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
            },
          },
        },
      }),
      prisma.supplier.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          supplierCode: true,
          name: true,
          companyName: true,
          phone: true,
          email: true,
          supplyCategory: true,
        },
        orderBy: { name: 'asc' },
      }),
    ])

    if (!requisition) {
      console.warn(
        `[GET /api/mobile/procurement/requisitions/${reqId}] Not found`,
      )
      return NextResponse.json(
        { ok: false, error: 'Requisition not found' },
        { status: 404 },
      )
    }

    console.info(
      `[GET /api/mobile/procurement/requisitions/${reqId}] Success: items=${requisition.items.length}, indents=${requisition.indents.length}, suppliers=${suppliers.length}`,
    )

    return NextResponse.json({
      ok: true,
      data: {
        requisition,
        suppliers,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(
      `[GET /api/mobile/procurement/requisitions/${reqId}] Error:`,
      error,
    )
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to load requisition details',
        details: message,
      },
      { status: 500 },
    )
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const { status } = body || {}

    if (!['SUBMITTED', 'IN_PROCUREMENT', 'FULFILLED'].includes(status)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid requisition status' },
        { status: 400 },
      )
    }

    if (status === 'FULFILLED') {
      const pendingPoCount = await prisma.purchaseOrder.count({
        where: {
          indent: { requisitionId: id },
          status: {
            in: ['PENDING_LEAD_APPROVAL', 'PENDING_ACCOUNTS_APPROVAL', 'APPROVED'],
          },
        },
      })
      if (pendingPoCount > 0) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Verify & complete all open Purchase Orders before marking the requisition fulfilled.',
          },
          { status: 409 },
        )
      }
    }

    const updated = await prisma.materialRequisition.update({
      where: { id },
      data: { status },
      select: { id: true, status: true, updatedAt: true },
    })

    return NextResponse.json({ ok: true, data: updated })
  } catch (error) {
    console.error('[PATCH /api/mobile/procurement/requisitions/[id]] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to update requisition status' },
      { status: 500 },
    )
  }
}
