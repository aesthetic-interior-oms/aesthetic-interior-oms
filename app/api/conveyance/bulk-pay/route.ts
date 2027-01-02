import { NextRequest, NextResponse } from 'next/server'
import { NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { sendPushToUser } from '@/lib/fcm-service'
import { parseConveyancePaymentDetails, type ConveyancePaymentDetails } from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'
import { executeBkashB2CPayout } from '@/lib/bkash-payout'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function POST(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  if (!isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can mark requests as paid.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  const rawIds: unknown[] = Array.isArray(body?.ids) ? body.ids : []
  const ids = [...new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))]
  if (ids.length === 0 || ids.length > 200) {
    return NextResponse.json(
      { success: false, error: 'Select between 1 and 200 approved requests to mark as paid.' },
      { status: 400 },
    )
  }

  const note = typeof body?.accountsNote === 'string' ? body.accountsNote.trim().slice(0, 500) : ''
  const accountsConfig = await getSavedPaymentAccountsConfig()
  const parsedPayment = parseConveyancePaymentDetails(body?.paymentDetails, accountsConfig)
  if (!parsedPayment.ok) {
    return NextResponse.json({ success: false, error: parsedPayment.error }, { status: 400 })
  }
  const paymentDetails = parsedPayment.details
  const departments = actor.userDepartments.map((r) => normalizeDepartmentName(r.department.name))
  const isAdmin = departments.includes('ADMIN')

  const existing = await prisma.conveyanceRequest.findMany({
    where: { id: { in: ids } },
    include: {
      bills: { orderBy: { date: 'asc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
    },
  })

  const eligible = existing.filter(
    (row) => row.status === 'APPROVED' && (isAdmin || row.requesterId !== actor.id),
  )

  if (eligible.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Only approved requests can be marked paid.' },
      { status: 409 },
    )
  }

  const wantsDirectBkash =
    Boolean(body?.paymentDetails?.bkashDirectPayout) &&
    paymentDetails.method === 'MOBILE_BANKING' &&
    paymentDetails.mobileProvider === 'bKash'

  const eligibleWithPayout: Array<{
    current: (typeof eligible)[number]
    resolvedPaymentDetails: ConveyancePaymentDetails
  }> = []
  const failedPayouts: Array<{ id: string; voucherNo: string | null; error: string }> = []

  if (wantsDirectBkash) {
    for (const current of eligible) {
      const payoutAmount = current.approvedAmount ?? current.amount
      const invoiceNo =
        current.voucherNo ||
        `CONV-${current.id.slice(-8).toUpperCase()}-${Date.now().toString().slice(-5)}`
      const bkashRes = await executeBkashB2CPayout({
        amount: payoutAmount,
        receiverMobileNumber: paymentDetails.receiverMobileNumber ?? '',
        merchantInvoiceNumber: invoiceNo,
      })
      if (!bkashRes.ok) {
        failedPayouts.push({
          id: current.id,
          voucherNo: current.voucherNo,
          error: bkashRes.error,
        })
        continue
      }
      eligibleWithPayout.push({
        current,
        resolvedPaymentDetails: {
          ...paymentDetails,
          bkashDirectPayout: true,
          bkashTrxId: bkashRes.trxID,
          bkashPaymentId: bkashRes.paymentID,
          bkashTransactionStatus: bkashRes.transactionStatus,
          bkashPayoutMode: bkashRes.mode,
        },
      })
    }

    if (eligibleWithPayout.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: failedPayouts[0]?.error || 'bKash B2C payout failed for all selected requests.',
          failedPayouts,
        },
        { status: 502 },
      )
    }
  } else {
    for (const current of eligible) {
      eligibleWithPayout.push({ current, resolvedPaymentDetails: paymentDetails })
    }
  }

  const now = new Date()
  const updatedRows = await prisma.$transaction(async (tx) => {
    const results = []
    for (const { current, resolvedPaymentDetails } of eligibleWithPayout) {
      const beforeData = JSON.parse(JSON.stringify(current))
      const row = await tx.conveyanceRequest.update({
        where: { id: current.id },
        data: {
          status: 'PAID',
          ...(note ? { accountsNote: note } : {}),
          reviewedById: actor.id,
          reviewedAt: now,
        },
        include: {
          bills: { orderBy: { date: 'asc' } },
          companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
        },
      })
      const afterPayload = JSON.parse(JSON.stringify(row)) as Record<string, unknown>
      afterPayload.paymentDetails = resolvedPaymentDetails
      await tx.conveyanceAuditLog.create({
        data: {
          requestId: current.id,
          actorId: actor.id,
          action: 'STATUS_CHANGED',
          beforeData,
          afterData: JSON.parse(JSON.stringify(afterPayload)),
        },
      })
      results.push({ current, row })
    }
    return results
  })

  // Notify requesters (in-app DB + FCM push), non-blocking on individual failures
  await Promise.allSettled(
    updatedRows.map(async ({ current, row }) => {
      try {
        const displayAmount = (row.approvedAmount ?? current.amount).toLocaleString('en-BD', {
          maximumFractionDigits: 2,
        })
        const notifTitle = 'Conveyance Paid'
        const notifMessage = `Your conveyance request for ${current.clientName} (৳${displayAmount}) has been marked as paid.`
        await prisma.notification.create({
          data: {
            userId: current.requesterId,
            type: NotificationType.LEAD_ASSIGNED_TO_YOU,
            title: notifTitle,
            message: notifMessage,
            scheduledFor: new Date(),
          },
        })
        await sendPushToUser(current.requesterId, notifTitle, notifMessage, {
          type: 'CONVEYANCE_PAID',
          conveyanceId: current.id,
        })
      } catch (notifErr) {
        console.error('[POST /api/conveyance/bulk-pay] Failed to notify requester:', notifErr)
      }
    }),
  )

  return NextResponse.json({
    success: true,
    updatedCount: updatedRows.length,
    skippedCount: ids.length - updatedRows.length,
    failedPayouts,
  })
}
