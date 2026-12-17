import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { Prisma } from '@/generated/prisma/client'
import {
  canRequestConveyance,
  canVerifyConveyance,
  getConveyanceActor,
  isBoqTeamLeader,
  isConveyanceAccounts,
  isProjectCoordinator,
  parseConveyanceRange,
  resolveConveyanceCompanions,
} from '@/lib/conveyance'
import { parseConveyanceBills, parseConveyanceCompanions, takaAmountInWords } from '@/lib/conveyance-bills'
import { extractPaymentDetails, type ConveyancePaymentDetails } from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'
import { isGCSUploadUrl } from '@/lib/gcs-storage'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

export async function GET(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  const params = request.nextUrl.searchParams
  const view = params.get('view')
  const manage = view === 'accounts' || view === 'verification' || view === 'pc' || view === 'boq'
  if (manage && !canVerifyConveyance(actor)) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  const date = parseConveyanceRange(params.get('startDate'), params.get('endDate'))
  if (!date) return NextResponse.json({ success: false, error: 'Invalid date range' }, { status: 400 })
  const dateBy = params.get('dateBy') === 'submitted' ? 'submitted' : 'transportation'
  const billWhere: Prisma.ConveyanceBillWhereInput = dateBy === 'submitted' ? {} : { date }
  const where: Prisma.ConveyanceRequestWhereInput = dateBy === 'submitted' ? { createdAt: date } : { bills: { some: billWhere } }
  if (!manage) where.requesterId = actor.id
  const status = params.get('status')
  if (manage && status && status !== 'ALL') where.status = status
  const requesterId = manage ? params.get('receivedBy') : null
  if (requesterId) where.requesterId = requesterId
  const voucher = manage ? params.get('voucher')?.trim() : ''
  if (voucher) where.voucherNo = { contains: voucher, mode: 'insensitive' }

  const requests = await prisma.conveyanceRequest.findMany({
    where,
    include: {
      requester: { select: { id: true, fullName: true, email: true, userDepartments: { select: { department: { select: { name: true } } } } } },
      reviewedBy: { select: { fullName: true } },
      bills: { where: billWhere, orderBy: { date: 'desc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  })
  const [users, members, paymentAccounts] = await Promise.all([
    manage
      ? prisma.user.findMany({ where: { isActive: true, conveyanceRequests: { some: {} } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } })
      : Promise.resolve([]),
    prisma.user.findMany({ where: { isActive: true }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
    manage ? getSavedPaymentAccountsConfig() : Promise.resolve(null),
  ])

  const billRows = requests.flatMap((row) => row.bills.map((bill) => ({
    ...bill,
    requestId: row.id,
    clientName: row.clientName,
    clientLocation: row.clientLocation,
    note: row.note,
    imageUrl: row.imageUrl,
    companions: row.companions,
    submittedAt: row.createdAt,
    requester: row.requester,
    status: row.status,
    voucherNo: row.voucherNo,
    accountsNote: row.accountsNote,
    reviewedBy: row.reviewedBy,
  })))
  const userTotalsMap = new Map<string, { userId: string; name: string; count: number; requestCount: Set<string>; amount: number; approvedAmount: number; paidAmount: number }>()
  const dateGroupsMap = new Map<string, { date: string; count: number; requestIds: Set<string>; amount: number; approvedAmount: number; paidAmount: number; bills: typeof billRows }>()
  for (const bill of billRows) {
    const total = userTotalsMap.get(bill.requester.id) ?? { userId: bill.requester.id, name: bill.requester.fullName, count: 0, requestCount: new Set<string>(), amount: 0, approvedAmount: 0, paidAmount: 0 }
    total.count += 1
    total.requestCount.add(bill.requestId)
    total.amount += bill.amount
    if (bill.status === 'APPROVED' || bill.status === 'PAID') total.approvedAmount += bill.amount
    if (bill.status === 'PAID') total.paidAmount += bill.amount
    userTotalsMap.set(bill.requester.id, total)

    const day = (dateBy === 'submitted' ? bill.submittedAt : bill.date).toISOString().slice(0, 10)
    const group = dateGroupsMap.get(day) ?? { date: day, count: 0, requestIds: new Set<string>(), amount: 0, approvedAmount: 0, paidAmount: 0, bills: [] }
    group.count += 1
    group.requestIds.add(bill.requestId)
    group.amount += bill.amount
    if (bill.status === 'APPROVED' || bill.status === 'PAID') group.approvedAmount += bill.amount
    if (bill.status === 'PAID') group.paidAmount += bill.amount
    group.bills.push(bill)
    dateGroupsMap.set(day, group)
  }
  const userTotals = [...userTotalsMap.values()].map(({ requestCount, ...row }) => ({ ...row, requestCount: requestCount.size, amount: roundMoney(row.amount), approvedAmount: roundMoney(row.approvedAmount), paidAmount: roundMoney(row.paidAmount) })).sort((a, b) => b.paidAmount - a.paidAmount || a.name.localeCompare(b.name))
  const dateGroups = [...dateGroupsMap.values()].map(({ requestIds, ...row }) => ({ ...row, requestCount: requestIds.size, amount: roundMoney(row.amount), approvedAmount: roundMoney(row.approvedAmount), paidAmount: roundMoney(row.paidAmount) }))
  const monthGroups = new Map<string, typeof dateGroups>()
  for (const group of dateGroups) {
    const month = group.date.slice(0, 7)
    monthGroups.set(month, [...(monthGroups.get(month) ?? []), group])
  }
  const totals = {
    count: requests.length,
    billCount: billRows.length,
    amount: roundMoney(billRows.reduce((sum, bill) => sum + bill.amount, 0)),
    approvedAmount: roundMoney(billRows.reduce((sum, bill) => sum + (bill.status === 'APPROVED' || bill.status === 'PAID' ? bill.amount : 0), 0)),
    paidAmount: roundMoney(billRows.reduce((sum, bill) => sum + (bill.status === 'PAID' ? bill.amount : 0), 0)),
  }

    const statusGroup = manage
    ? await prisma.conveyanceRequest.groupBy({
        by: ['status'],
        where: {
          ...(dateBy === 'submitted' ? { createdAt: date } : { bills: { some: billWhere } }),
          ...(requesterId ? { requesterId } : {}),
          ...(voucher ? { voucherNo: { contains: voucher, mode: 'insensitive' } } : {}),
        },
        _count: { id: true },
      })
    : []

  const statusCounts: Record<string, number> = {
    ALL: 0,
    PENDING: 0,
    APPROVED: 0,
    PAID: 0,
    REJECTED: 0,
  }
  for (const item of statusGroup) {
    if (item.status in statusCounts) {
      statusCounts[item.status] = item._count.id
    }
    statusCounts.ALL += item._count.id
  }

  const requestIds = requests.map((r) => r.id)
  const auditLogs = requestIds.length
    ? await prisma.conveyanceAuditLog.findMany({
        where: { requestId: { in: requestIds }, action: 'STATUS_CHANGED' },
        select: { requestId: true, createdAt: true, afterData: true },
        orderBy: { createdAt: 'asc' },
      })
    : []

  const statusDatesMap = new Map<string, { approvedAt: Date | null; paidAt: Date | null; paymentDetails: ConveyancePaymentDetails | null }>()
  for (const log of auditLogs) {
    const afterStatus =
      log.afterData && typeof log.afterData === 'object' && 'status' in log.afterData
        ? (log.afterData as { status?: unknown }).status
        : null
    if (afterStatus !== 'APPROVED' && afterStatus !== 'PAID') continue
    const entry = statusDatesMap.get(log.requestId) ?? { approvedAt: null, paidAt: null, paymentDetails: null }
    if (afterStatus === 'APPROVED') entry.approvedAt = log.createdAt
    if (afterStatus === 'PAID') {
      entry.paidAt = log.createdAt
      entry.paymentDetails = extractPaymentDetails(log.afterData) ?? entry.paymentDetails
    }
    statusDatesMap.set(log.requestId, entry)
  }

  const responseRequests = requests.map((row) => {
    const dates = statusDatesMap.get(row.id)
    const approvedAt =
      dates?.approvedAt ?? (row.status === 'APPROVED' ? row.reviewedAt : null)
    const paidAt =
      dates?.paidAt ?? (row.status === 'PAID' ? row.reviewedAt : null)
    return {
      ...row,
      approvedAt,
      paidAt,
      paymentDetails: dates?.paymentDetails ?? null,
      amountInWords: takaAmountInWords(row.amount),
    }
  })
  return NextResponse.json({
    success: true,
    requests: responseRequests,
    users,
    members,
    totals,
    userTotals,
    dateGroups,
    monthGroups: [...monthGroups.entries()].map(([month, dates]) => ({ month, dates })),
    statusCounts,
    paymentAccounts,
    permissions: {
      canApprove: true,
      canMarkPaid: isConveyanceAccounts(actor),
      isAccounts: isConveyanceAccounts(actor),
      isPc: isProjectCoordinator(actor),
      isBoqLeader: isBoqTeamLeader(actor),
      currentUserId: actor.id,
    },
    actor: {
      id: actor.id,
      fullName: actor.fullName,
      departments: actor.userDepartments.map((d) => d.department.name),
    },
  })
}

export async function POST(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canRequestConveyance(actor)) return NextResponse.json({ success: false, error: 'Accounts users cannot submit employee conveyance requests.' }, { status: 403 })
  const body = await request.json().catch(() => null)
  const parsed = parseConveyanceBills(body?.bills)
  const parsedCompanions = parseConveyanceCompanions(body?.companions)
  const clientName = typeof body?.clientName === 'string' ? body.clientName.trim() : ''
  const clientLocation = typeof body?.clientLocation === 'string' ? body.clientLocation.trim() : ''
  const note = typeof body?.note === 'string' ? body.note.trim() : ''
  const imageUrl = typeof body?.imageUrl === 'string' ? body.imageUrl.trim() : ''
  if (!clientName || clientName.length > 250 || !clientLocation || clientLocation.length > 500 || !parsed || !parsedCompanions || note.length > 1000 || imageUrl.length > 2000 || (imageUrl && !isGCSUploadUrl(imageUrl, `conveyance-requests/${actor.id}`))) {
    return NextResponse.json({ success: false, error: 'Complete the project and client details, valid bill rows, and attach an image uploaded to this conveyance request if provided.' }, { status: 400 })
  }
  const resolvedCompanions = await resolveConveyanceCompanions(parsedCompanions, actor.id)
  if (!resolvedCompanions) {
    return NextResponse.json({ success: false, error: 'One or more selected accompanying members are invalid or inactive.' }, { status: 400 })
  }
  const created = await prisma.conveyanceRequest.create({
    data: {
      requesterId: actor.id,
      amount: parsed.total,
      note: note || null,
      imageUrl: imageUrl || null,
      clientName,
      clientLocation,
      bills: { create: parsed.bills.map((bill) => ({ date: new Date(`${bill.date}T00:00:00.000Z`), from: bill.from, to: bill.to, mode: bill.mode, purpose: bill.purpose, amount: bill.amount })) },
      ...(resolvedCompanions.length ? { companions: { create: resolvedCompanions } } : {}),
    },
    include: {
      bills: { orderBy: { date: 'asc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
    },
  })
  return NextResponse.json({ success: true, request: { ...created, amountInWords: takaAmountInWords(parsed.total) } }, { status: 201 })
}
