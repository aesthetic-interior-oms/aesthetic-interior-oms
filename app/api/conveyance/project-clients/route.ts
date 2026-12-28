import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import {
  CONVEYANCE_PROJECT_CLIENTS_ACTION,
  CONVEYANCE_PROJECT_CLIENTS_KEY,
  parseProjectClientsList,
} from '@/lib/conveyance-project-clients'
import { getSavedProjectClientsList } from '@/lib/conveyance-project-clients-server'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const items = await getSavedProjectClientsList()
  const activeItems = items.filter((item) => item.isActive)

  return NextResponse.json({
    success: true,
    items,
    activeItems,
    canManage: isConveyanceAccounts(actor),
  })
}

export async function PUT(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can manage the conveyance project & client list.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  const parsed = parseProjectClientsList(body?.items ?? body)
  if (!parsed) {
    return NextResponse.json(
      { success: false, error: 'Invalid project & client list. Every entry requires a Project Name and Client Name.' },
      { status: 400 },
    )
  }

  const previous = await getSavedProjectClientsList()
  await prisma.conveyanceAuditLog.create({
    data: {
      requestId: CONVEYANCE_PROJECT_CLIENTS_KEY,
      actorId: actor.id,
      action: CONVEYANCE_PROJECT_CLIENTS_ACTION,
      beforeData: JSON.parse(JSON.stringify(previous)),
      afterData: JSON.parse(JSON.stringify(parsed)),
    },
  })

  return NextResponse.json({
    success: true,
    items: parsed,
    activeItems: parsed.filter((item) => item.isActive),
  })
}
