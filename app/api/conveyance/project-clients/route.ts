import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LeadStage } from '@/generated/prisma/client'
import { getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import {
  CONVEYANCE_PROJECT_CLIENTS_ACTION,
  CONVEYANCE_PROJECT_CLIENTS_KEY,
  parseProjectClientsList,
} from '@/lib/conveyance-project-clients'
import { getSavedProjectClientsList } from '@/lib/conveyance-project-clients-server'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

async function getPermanentSiteWorkProjects() {
  return prisma.lead.findMany({
    where: {
      isSiteWorkDisabled: false,
      stage: { notIn: [LeadStage.CLOSED, LeadStage.VISIT_CANCELLED] },
      OR: [
        { isSiteWorkActive: true },
        { siteWorkRequests: { some: { status: 'ACCEPTED' } } },
        {
          stage: {
            in: [
              LeadStage.SITE_EXECUTION,
              LeadStage.QUALITY_CHECK,
              LeadStage.HANDOVER,
            ],
          },
        },
        { siteDeliveryLogs: { some: {} } },
      ],
    },
    select: {
      id: true,
      name: true,
      location: true,
      stage: true,
      phone: true,
    },
    orderBy: [{ isSiteWorkActive: 'desc' }, { updated_at: 'desc' }],
    take: 300,
  })
}

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const [items, siteWorkProjects] = await Promise.all([
    getSavedProjectClientsList(),
    getPermanentSiteWorkProjects(),
  ])
  const activeItems = items.filter((item) => item.isActive)

  return NextResponse.json({
    success: true,
    items,
    activeItems,
    siteWorkProjects,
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
  const prevMap = new Map(previous.map((item) => [item.id, item]))

  const linkedLeadIds = [
    ...new Set(
      parsed
        .map((item) => item.linkedLeadId)
        .filter((id): id is string => Boolean(id)),
    ),
  ]

  const leads = linkedLeadIds.length
    ? await prisma.lead.findMany({
        where: { id: { in: linkedLeadIds } },
        select: { id: true, name: true, location: true },
      })
    : []
  const leadMap = new Map(leads.map((lead) => [lead.id, lead]))

  for (const leadId of linkedLeadIds) {
    if (!leadMap.has(leadId)) {
      return NextResponse.json(
        { success: false, error: 'One or more selected permanent Site Work projects could not be found.' },
        { status: 400 },
      )
    }
  }

  const nowIso = new Date().toISOString()
  const enriched = parsed.map((item) => {
    if (!item.linkedLeadId) {
      return {
        ...item,
        linkedLeadId: null,
        linkedLeadName: null,
        linkedLeadLocation: null,
        linkedAt: null,
        linkedByName: null,
      }
    }
    const lead = leadMap.get(item.linkedLeadId)!
    const prev = prevMap.get(item.id)
    const linkChanged = !prev || prev.linkedLeadId !== item.linkedLeadId
    return {
      ...item,
      linkedLeadId: lead.id,
      linkedLeadName: lead.name,
      linkedLeadLocation: lead.location,
      linkedAt: linkChanged ? nowIso : (prev?.linkedAt ?? item.linkedAt ?? nowIso),
      linkedByName: linkChanged ? actor.fullName : (prev?.linkedByName ?? item.linkedByName ?? actor.fullName),
    }
  })

  await prisma.conveyanceAuditLog.create({
    data: {
      requestId: CONVEYANCE_PROJECT_CLIENTS_KEY,
      actorId: actor.id,
      action: CONVEYANCE_PROJECT_CLIENTS_ACTION,
      beforeData: JSON.parse(JSON.stringify(previous)),
      afterData: JSON.parse(JSON.stringify(enriched)),
    },
  })

  return NextResponse.json({
    success: true,
    items: enriched,
    activeItems: enriched.filter((item) => item.isActive),
  })
}
