import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { Prisma } from '@/generated/prisma/client'
import {
  canRequestConveyance,
  canVerifyConveyance,
  getConveyanceActor,
  isBoqTeamLeader,
  isConveyanceAccounts,
  isProcurementMemberRequester,
  isProjectCoordinator,
  isProjectCoordinatorRequester,
  isProtectedConveyanceRequester,
  isRequisitionLeader,
  isVisitTeamLeader,
  isVisitTeamMemberRequester,
  parseConveyanceRange,
  resolveConveyanceCompanions,
} from '@/lib/conveyance'
import { getEffectiveConveyanceImageUrls, parseConveyanceBills, parseConveyanceCompanions, parseConveyanceImageUrls, takaAmountInWords } from '@/lib/conveyance-bills'
import { extractPaymentDetails, type ConveyancePaymentDetails } from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'
import { getBkashPayoutStatus } from '@/lib/bkash-payout'
import { getSavedBkashNumbersForUsers } from '@/lib/conveyance-user-bkash-server'
import { matchLinkedSiteWorkForConveyance } from '@/lib/conveyance-project-clients'
import { getSavedProjectClientsList } from '@/lib/conveyance-project-clients-server'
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
  const rawDateBy = params.get('dateBy')
  const dateBy =
    rawDateBy === 'submitted' || rawDateBy === 'approved' || rawDateBy === 'paid'
      ? rawDateBy
      : 'transportation'
  const billWhere: Prisma.ConveyanceBillWhereInput =
    dateBy === 'transportation' ? { date } : {}
  const isAccountsActor = isConveyanceAccounts(actor)
  const isPcActor = isProjectCoordinator(actor)

  const nonAccountsAuditExclusion: Prisma.ConveyanceRequestWhereInput =
    manage && !isAccountsActor
      ? {
          requesterId: { not: actor.id },
          requester: {
            is: {
              AND: [
                {
                  userDepartments: {
                    none: {
                      department: {
                        name: {
                          in: ['PROJECT_COORDINATOR', 'PROJECT_CORDINATOR', 'Project Coordinator', 'Project Cordinator'],
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
                {
                  userRoles: {
                    none: {
                      role: {
                        name: {
                          in: isPcActor
                            ? ['PROJECT_COORDINATOR', 'PROJECT_CORDINATOR']
                            : [
                                'PROJECT_COORDINATOR',
                                'PROJECT_CORDINATOR',
                                'PROCUREMENT_TEAM_LEADER',
                                'PROCUREMENT_LEADER',
                                'REQUISITION_LEADER',
                                'REQUISITION_TEAM_LEADER',
                                'BOQ_TEAM_LEADER',
                                'BOQ_LEADER',
                                'VISIT_TEAM_LEADER',
                                'VISIT_TEAM_CO_LEADER',
                                'LEADER',
                                'TEAM_LEADER',
                              ],
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
        }
      : {}
  const baseWhere: Prisma.ConveyanceRequestWhereInput = {
    ...(dateBy === 'submitted'
      ? { createdAt: date }
      : dateBy === 'transportation'
        ? { bills: { some: billWhere } }
        : {}),
    ...(manage ? nonAccountsAuditExclusion : {}),
  }
  if (!manage) baseWhere.requesterId = actor.id
  const requesterId = manage ? params.get('receivedBy') : null
  if (requesterId) {
    baseWhere.AND = [
      ...(Array.isArray(baseWhere.AND) ? baseWhere.AND : baseWhere.AND ? [baseWhere.AND] : []),
      { requesterId },
    ]
  }
  const voucher = manage ? params.get('voucher')?.trim() : ''
  if (voucher) baseWhere.voucherNo = { contains: voucher, mode: 'insensitive' }

  const status = params.get('status')
  const where: Prisma.ConveyanceRequestWhereInput = { ...baseWhere }
  if (manage && status && status !== 'ALL') {
    where.status = status
  } else if (dateBy === 'approved') {
    where.status = { in: ['APPROVED', 'PAID'] }
  } else if (dateBy === 'paid') {
    where.status = 'PAID'
  }

  const isProcurementLeaderOnly =
    !isAccountsActor &&
    isRequisitionLeader(actor) &&
    !isPcActor &&
    !isBoqTeamLeader(actor)
  const isVisitTeamLeaderOnly =
    !isAccountsActor &&
    isVisitTeamLeader(actor) &&
    !isPcActor &&
    !isBoqTeamLeader(actor) &&
    !isRequisitionLeader(actor)

  const [rawRequestsDb, rawUsers, members, paymentAccounts, projectClients, statusGroup] =
    await Promise.all([
      prisma.conveyanceRequest.findMany({
        where,
        include: {
          requester: {
            select: {
              id: true,
              fullName: true,
              email: true,
              userDepartments: { select: { department: { select: { name: true } } } },
              userRoles: { select: { role: { select: { name: true } } } },
            },
          },
          reviewedBy: { select: { fullName: true } },
          bills: { orderBy: { date: 'desc' } },
          companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      manage
        ? prisma.user.findMany({
            where: { isActive: true, conveyanceRequests: { some: {} } },
            select: isAccountsActor
              ? { id: true, fullName: true }
              : {
                  id: true,
                  fullName: true,
                  userDepartments: { select: { department: { select: { name: true } } } },
                  userRoles: { select: { role: { select: { name: true } } } },
                },
            orderBy: { fullName: 'asc' },
          })
        : Promise.resolve([]),
      !manage
        ? prisma.user.findMany({
            where: { isActive: true },
            select: { id: true, fullName: true },
            orderBy: { fullName: 'asc' },
          })
        : Promise.resolve([]),
      manage ? getSavedPaymentAccountsConfig() : Promise.resolve(null),
      getSavedProjectClientsList(),
      manage && (dateBy === 'submitted' || dateBy === 'transportation')
        ? prisma.conveyanceRequest.groupBy({
            by: ['status'],
            where: {
              ...(dateBy === 'submitted' ? { createdAt: date } : { bills: { some: billWhere } }),
              ...nonAccountsAuditExclusion,
              ...(requesterId ? { AND: [{ requesterId }] } : {}),
              ...(voucher ? { voucherNo: { contains: voucher, mode: 'insensitive' } } : {}),
            },
            _count: { id: true },
          })
        : Promise.resolve([]),
    ])

  const rawRequests =
    manage && !isAccountsActor
      ? rawRequestsDb.filter((r) => {
          if (r.requesterId === actor.id) return false
          if (isPcActor) {
            return !isProjectCoordinatorRequester(r.requester)
          }
          if (isProtectedConveyanceRequester(r.requester)) {
            return false
          }
          if (isProcurementLeaderOnly) {
            return isProcurementMemberRequester(r.requester)
          }
          if (isVisitTeamLeaderOnly) {
            return isVisitTeamMemberRequester(r.requester)
          }
          return true
        })
      : rawRequestsDb
  const users =
    manage && !isAccountsActor
      ? rawUsers
          .filter((u) => {
            if (u.id === actor.id) return false
            if (isPcActor) {
              return !isProjectCoordinatorRequester(u as Parameters<typeof isProjectCoordinatorRequester>[0])
            }
            if (isProtectedConveyanceRequester(u as Parameters<typeof isProtectedConveyanceRequester>[0])) return false
            if (isProcurementLeaderOnly) return isProcurementMemberRequester(u as Parameters<typeof isProcurementMemberRequester>[0])
            if (isVisitTeamLeaderOnly) return isVisitTeamMemberRequester(u as Parameters<typeof isVisitTeamMemberRequester>[0])
            return true
          })
          .map(({ id, fullName }) => ({ id, fullName }))
      : rawUsers.map(({ id, fullName }) => ({ id, fullName }))

  const approvedOrPaidIds = rawRequests
    .filter((r) => r.status === 'APPROVED' || r.status === 'PAID')
    .map((r) => r.id)
  const requesterUserIds = [...new Set([...rawRequests.map((r) => r.requesterId), actor.id])]
  const [auditLogs, bkashNumbersMap] = await Promise.all([
    approvedOrPaidIds.length
      ? prisma.conveyanceAuditLog.findMany({
          where: { requestId: { in: approvedOrPaidIds }, action: 'STATUS_CHANGED' },
          select: {
            requestId: true,
            createdAt: true,
            afterData: true,
            actor: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
    getSavedBkashNumbersForUsers(requesterUserIds),
  ])

  const statusDatesMap = new Map<
    string,
    {
      approvedAt: Date | null
      approvedByName: string | null
      paidAt: Date | null
      paymentDetails: ConveyancePaymentDetails | null
    }
  >()
  for (const log of auditLogs) {
    const afterStatus =
      log.afterData && typeof log.afterData === 'object' && 'status' in log.afterData
        ? (log.afterData as { status?: unknown }).status
        : null
    if (afterStatus !== 'APPROVED' && afterStatus !== 'PAID') continue
    const entry = statusDatesMap.get(log.requestId) ?? {
      approvedAt: null,
      approvedByName: null,
      paidAt: null,
      paymentDetails: null,
    }
    if (afterStatus === 'APPROVED') {
      entry.approvedAt = log.createdAt
      entry.approvedByName = log.actor?.fullName ?? entry.approvedByName
    }
    if (afterStatus === 'PAID') {
      entry.paidAt = log.createdAt
      entry.paymentDetails = extractPaymentDetails(log.afterData) ?? entry.paymentDetails
    }
    statusDatesMap.set(log.requestId, entry)
  }

  const enrichedRequests = rawRequests.map((row) => {
    const dates = statusDatesMap.get(row.id)
    const isApprovedOrPaid = row.status === 'APPROVED' || row.status === 'PAID'
    const approvedAt =
      dates?.approvedAt ?? (isApprovedOrPaid ? row.reviewedAt : null)
    const approvedByName =
      dates?.approvedByName ?? (isApprovedOrPaid ? row.reviewedBy?.fullName ?? null : null)
    const paidAt =
      dates?.paidAt ?? (row.status === 'PAID' ? row.reviewedAt : null)
    const effectiveImageUrls = getEffectiveConveyanceImageUrls(row)
    return {
      ...row,
      imageUrl: effectiveImageUrls[0] ?? null,
      imageUrls: effectiveImageUrls,
      approvedAt,
      approvedByName,
      paidAt,
      paymentDetails: dates?.paymentDetails ?? null,
      requesterBkashNumber: bkashNumbersMap.get(row.requesterId) ?? null,
      linkedSiteWork: matchLinkedSiteWorkForConveyance(
        row.clientName,
        row.clientLocation,
        projectClients,
      ),
      amountInWords: takaAmountInWords(row.amount),
    }
  })

  const requests =
    dateBy === 'approved'
      ? enrichedRequests.filter(
          (r) => r.approvedAt && r.approvedAt >= date.gte && r.approvedAt < date.lt,
        )
      : dateBy === 'paid'
        ? enrichedRequests.filter(
            (r) => r.paidAt && r.paidAt >= date.gte && r.paidAt < date.lt,
          )
        : enrichedRequests

  const billRows = requests.flatMap((row) => row.bills.map((bill) => ({
    ...bill,
    requestId: row.id,
    requestAmount: row.amount,
    requestApprovedAmount: row.approvedAmount,
    clientName: row.clientName,
    clientLocation: row.clientLocation,
    note: row.note,
    imageUrl: row.imageUrl,
    imageUrls: row.imageUrls,
    companions: row.companions,
    submittedAt:
      dateBy === 'approved'
        ? (row.approvedAt ?? row.createdAt)
        : dateBy === 'paid'
          ? (row.paidAt ?? row.createdAt)
          : row.createdAt,
    requester: row.requester,
    status: row.status,
    voucherNo: row.voucherNo,
    accountsNote: row.accountsNote,
    reviewedBy: row.reviewedBy,
  })))
  const userTotalsMap = new Map<string, { userId: string; name: string; count: number; requestCount: Set<string>; amount: number; approvedAmount: number; paidAmount: number }>()
  const dateGroupsMap = new Map<string, { date: string; count: number; requestIds: Set<string>; amount: number; approvedAmount: number; paidAmount: number; bills: typeof billRows }>()
  for (const bill of billRows) {
    const effectiveApproved = bill.requestApprovedAmount ?? bill.requestAmount
    const ratio = bill.requestAmount > 0 ? effectiveApproved / bill.requestAmount : 1
    const billApproved = bill.status === 'APPROVED' || bill.status === 'PAID' ? bill.amount * ratio : 0
    const billPaid = bill.status === 'PAID' ? bill.amount * ratio : 0

    const total = userTotalsMap.get(bill.requester.id) ?? { userId: bill.requester.id, name: bill.requester.fullName, count: 0, requestCount: new Set<string>(), amount: 0, approvedAmount: 0, paidAmount: 0 }
    total.count += 1
    total.requestCount.add(bill.requestId)
    total.amount += bill.amount
    total.approvedAmount += billApproved
    total.paidAmount += billPaid
    userTotalsMap.set(bill.requester.id, total)

    const day = (dateBy === 'transportation' ? bill.date : bill.submittedAt).toISOString().slice(0, 10)
    const group = dateGroupsMap.get(day) ?? { date: day, count: 0, requestIds: new Set<string>(), amount: 0, approvedAmount: 0, paidAmount: 0, bills: [] }
    group.count += 1
    group.requestIds.add(bill.requestId)
    group.amount += bill.amount
    group.approvedAmount += billApproved
    group.paidAmount += billPaid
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
    amount: roundMoney(requests.reduce((sum, r) => sum + r.amount, 0)),
    approvedAmount: roundMoney(requests.reduce((sum, r) => sum + (r.status === 'APPROVED' || r.status === 'PAID' ? (r.approvedAmount ?? r.amount) : 0), 0)),
    paidAmount: roundMoney(requests.reduce((sum, r) => sum + (r.status === 'PAID' ? (r.approvedAmount ?? r.amount) : 0), 0)),
  }

  const statusCounts: Record<string, number> = {
    ALL: 0,
    PENDING: 0,
    APPROVED: 0,
    PAID: 0,
    REJECTED: 0,
  }
  if (manage && (dateBy === 'approved' || dateBy === 'paid')) {
    for (const req of requests) {
      if (req.status in statusCounts) {
        statusCounts[req.status] += 1
      }
      statusCounts.ALL += 1
    }
  } else {
    for (const item of statusGroup) {
      if (item.status in statusCounts) {
        statusCounts[item.status] = item._count.id
      }
      statusCounts.ALL += item._count.id
    }
  }

  const responseRequests = requests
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
    bkashPayoutStatus: manage ? getBkashPayoutStatus() : null,
    myBkashNumber: bkashNumbersMap.get(actor.id) ?? null,
    projectClients: projectClients.filter((item) => item.isActive),
    permissions: {
      canApprove: canVerifyConveyance(actor),
      canMarkPaid: isConveyanceAccounts(actor),
      isAccounts: isConveyanceAccounts(actor),
      isPc: isProjectCoordinator(actor),
      isBoqLeader: isBoqTeamLeader(actor),
      isRequisitionLeader: isRequisitionLeader(actor),
      isVisitTeamLeader: isVisitTeamLeader(actor),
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
  const parsedImageUrls = parseConveyanceImageUrls(
    body?.imageUrls,
    body?.imageUrl,
    (url) => isGCSUploadUrl(url, `conveyance-requests/${actor.id}`),
  )
  if (!clientName || clientName.length > 250 || !clientLocation || clientLocation.length > 500 || !parsed || !parsedCompanions || note.length > 1000 || !parsedImageUrls) {
    return NextResponse.json({ success: false, error: 'Complete the project and client details, valid bill rows, and attach up to 15 uploaded conveyance images if provided.' }, { status: 400 })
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
      imageUrl: parsedImageUrls[0] ?? null,
      imageUrls: parsedImageUrls,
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
