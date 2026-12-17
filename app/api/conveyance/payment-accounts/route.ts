import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canVerifyConveyance, getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import {
  CONVEYANCE_PAYMENT_ACCOUNTS_ACTION,
  CONVEYANCE_PAYMENT_ACCOUNTS_KEY,
  parsePaymentAccountsConfig,
} from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canVerifyConveyance(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }
  const accounts = await getSavedPaymentAccountsConfig()
  return NextResponse.json({ success: true, accounts })
}

export async function PUT(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can manage payment accounts.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  const parsed = parsePaymentAccountsConfig(body?.accounts ?? body)
  if (!parsed) {
    return NextResponse.json(
      { success: false, error: 'Invalid payment account details. Please check all required fields.' },
      { status: 400 },
    )
  }

  const previous = await getSavedPaymentAccountsConfig()
  await prisma.conveyanceAuditLog.create({
    data: {
      requestId: CONVEYANCE_PAYMENT_ACCOUNTS_KEY,
      actorId: actor.id,
      action: CONVEYANCE_PAYMENT_ACCOUNTS_ACTION,
      beforeData: JSON.parse(JSON.stringify(previous)),
      afterData: JSON.parse(JSON.stringify(parsed)),
    },
  })

  return NextResponse.json({ success: true, accounts: parsed })
}
