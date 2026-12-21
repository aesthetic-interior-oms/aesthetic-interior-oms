import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canVerifyConveyance, getConveyanceActor } from '@/lib/conveyance'
import {
  coerceColumnLayoutConfig,
  parseColumnLayoutConfig,
} from '@/lib/conveyance-columns'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

const COLUMN_LAYOUT_ACTION = 'COLUMN_LAYOUT_CONFIG'
const layoutKeyForUser = (userId: string) => `CONVEYANCE_COLUMN_LAYOUT:${userId}`

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canVerifyConveyance(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  const latest = await prisma.conveyanceAuditLog.findFirst({
    where: {
      requestId: layoutKeyForUser(actor.id),
      action: COLUMN_LAYOUT_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { afterData: true },
  })

  return NextResponse.json({
    success: true,
    config: coerceColumnLayoutConfig(latest?.afterData),
  })
}

export async function PUT(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canVerifyConveyance(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const parsed = parseColumnLayoutConfig(body?.config ?? body)
  if (!parsed) {
    return NextResponse.json(
      { success: false, error: 'Invalid column layout configuration.' },
      { status: 400 },
    )
  }

  const latest = await prisma.conveyanceAuditLog.findFirst({
    where: {
      requestId: layoutKeyForUser(actor.id),
      action: COLUMN_LAYOUT_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { afterData: true },
  })

  await prisma.conveyanceAuditLog.create({
    data: {
      requestId: layoutKeyForUser(actor.id),
      actorId: actor.id,
      action: COLUMN_LAYOUT_ACTION,
      beforeData: JSON.parse(JSON.stringify(coerceColumnLayoutConfig(latest?.afterData))),
      afterData: JSON.parse(JSON.stringify(parsed)),
    },
  })

  return NextResponse.json({ success: true, config: parsed })
}
