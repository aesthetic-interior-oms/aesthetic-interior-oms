import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getConveyanceActor } from '@/lib/conveyance'
import { normalizeBangladeshMobile } from '@/lib/bkash-payout'
import {
  CONVEYANCE_USER_BKASH_ACTION,
  getUserSavedBkashNumber,
  userBkashKey,
} from '@/lib/conveyance-user-bkash-server'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const bkashNumber = await getUserSavedBkashNumber(actor.id)
  return NextResponse.json({ success: true, bkashNumber })
}

export async function PUT(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const raw = typeof body?.bkashNumber === 'string' ? body.bkashNumber.trim() : ''
  const normalized = raw ? normalizeBangladeshMobile(raw) : null

  if (raw && !normalized) {
    return NextResponse.json(
      {
        success: false,
        error: 'Please enter a valid 11-digit Bangladeshi bKash number (e.g., 017XXXXXXXX).',
      },
      { status: 400 },
    )
  }

  const previous = await getUserSavedBkashNumber(actor.id)
  await prisma.conveyanceAuditLog.create({
    data: {
      requestId: userBkashKey(actor.id),
      actorId: actor.id,
      action: CONVEYANCE_USER_BKASH_ACTION,
      beforeData: { bkashNumber: previous },
      afterData: { bkashNumber: normalized },
    },
  })

  return NextResponse.json({ success: true, bkashNumber: normalized })
}
