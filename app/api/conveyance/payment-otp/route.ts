import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getConveyanceActor } from '@/lib/conveyance'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const now = new Date()
  const activeOtps = await prisma.conveyancePaymentOtp.findMany({
    where: {
      recipientId: actor.id,
      status: 'PENDING',
      expiresAt: { gt: now },
    },
    include: {
      generatedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })

  if (activeOtps.length === 0) {
    return NextResponse.json({ success: true, otps: [] })
  }

  const allRequestIds = [...new Set(activeOtps.flatMap((o) => o.requestIds))]
  const requests = allRequestIds.length
    ? await prisma.conveyanceRequest.findMany({
        where: { id: { in: allRequestIds } },
        select: {
          id: true,
          voucherNo: true,
          clientName: true,
          clientLocation: true,
          amount: true,
          approvedAmount: true,
          status: true,
          createdAt: true,
        },
      })
    : []

  const requestMap = new Map(requests.map((r) => [r.id, r]))

  return NextResponse.json({
    success: true,
    otps: activeOtps.map((otp) => ({
      id: otp.id,
      code: otp.code,
      totalAmount: otp.totalAmount,
      expiresAt: otp.expiresAt.toISOString(),
      createdAt: otp.createdAt.toISOString(),
      generatedByName: otp.generatedBy.fullName,
      requests: otp.requestIds
        .map((id) => requestMap.get(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    })),
  })
}
