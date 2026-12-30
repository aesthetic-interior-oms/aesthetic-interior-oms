import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canManageConveyanceHistory, getConveyanceActor } from '@/lib/conveyance'
import { enrichConveyanceAuditLog } from '@/lib/conveyance-audit-details'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

const DEFAULT_RETENTION_DAYS = 90
const PROTECTED_CONFIG_ACTIONS = [
  'PAYMENT_ACCOUNTS_CONFIG',
  'PROJECT_CLIENTS_CONFIG',
  'COLUMN_LAYOUT_CONFIG',
]

async function pruneOldAuditLogs(olderThanDays: number) {
  const safeDays = Math.max(7, Math.min(3650, olderThanDays))
  const cutoff = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000)
  const result = await prisma.conveyanceAuditLog.deleteMany({
    where: {
      createdAt: { lt: cutoff },
      action: { notIn: PROTECTED_CONFIG_ACTIONS },
    },
  })
  return { deletedCount: result.count, retentionDays: safeDays }
}

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canManageConveyanceHistory(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  // Automatic retention cleanup so logs never grow infinitely
  const { deletedCount } = await pruneOldAuditLogs(DEFAULT_RETENTION_DAYS)

  const params = request.nextUrl.searchParams
  const actionFilter = params.get('action')?.trim() || 'ALL'
  const limitParam = Number(params.get('limit') || '250')
  const take = Number.isFinite(limitParam) ? Math.max(20, Math.min(500, limitParam)) : 250

  const where =
    actionFilter === 'ALL'
      ? {}
      : actionFilter === 'SETTINGS'
        ? { action: { in: PROTECTED_CONFIG_ACTIONS } }
        : { action: actionFilter }

  const [rawLogs, totalCount] = await Promise.all([
    prisma.conveyanceAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      include: { actor: { select: { id: true, fullName: true } } },
    }),
    prisma.conveyanceAuditLog.count({ where }),
  ])

  const logs = rawLogs.map((row) => enrichConveyanceAuditLog(row))

  return NextResponse.json({
    success: true,
    logs,
    totalCount,
    retentionDays: DEFAULT_RETENTION_DAYS,
    autoPrunedCount: deletedCount,
  })
}

export async function DELETE(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canManageConveyanceHistory(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  const daysParam = Number(request.nextUrl.searchParams.get('olderThanDays') || String(DEFAULT_RETENTION_DAYS))
  const olderThanDays = Number.isFinite(daysParam) ? daysParam : DEFAULT_RETENTION_DAYS
  const { deletedCount, retentionDays } = await pruneOldAuditLogs(olderThanDays)

  return NextResponse.json({
    success: true,
    deletedCount,
    retentionDays,
  })
}
