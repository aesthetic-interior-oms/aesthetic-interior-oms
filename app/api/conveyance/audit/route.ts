import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canManageConveyanceHistory, getConveyanceActor } from '@/lib/conveyance'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function GET() {
  const actor = await getConveyanceActor()
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canManageConveyanceHistory(actor)) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })

  const logs = await prisma.conveyanceAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 300,
    include: { actor: { select: { id: true, fullName: true } } },
  })
  return NextResponse.json({ success: true, logs })
}
