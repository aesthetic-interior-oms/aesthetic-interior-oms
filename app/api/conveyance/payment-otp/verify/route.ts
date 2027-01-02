import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { sendPushToUser } from '@/lib/fcm-service'
import { parseConveyancePaymentDetails, type ConveyancePaymentDetails } from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'
import { executeBkashB2CPayout } from '@/lib/bkash-payout'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

const MAX_OTP_ATTEMPTS = 5
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

export async function POST(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  if (!isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can verify payment OTPs.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  const otpId = typeof body?.otpId === 'string' ? body.otpId.trim() : ''
  const code = typeof body?.code === 'string' ? body.code.trim() : ''
  const note = typeof body?.accountsNote === 'string' ? body.accountsNote.trim().slice(0, 500) : ''

  if (!otpId || !/^\d{4}$/.test(code)) {
    return NextResponse.json(
      { success: false, error: 'Enter the 4-digit OTP shared by the employee.' },
      { status: 400 },
    )
  }

  const accountsConfig = await getSavedPaymentAccountsConfig()
  const parsedPayment = parseConveyancePaymentDetails(body?.paymentDetails, accountsConfig)
  if (!parsedPayment.ok) {
    return NextResponse.json({ success: false, error: parsedPayment.error }, { status: 400 })
  }
  let paymentDetails: ConveyancePaymentDetails = parsedPayment.details

  const otp = await prisma.conveyancePaymentOtp.findUnique({
    where: { id: otpId },
    include: {
      recipient: { select: { id: true, fullName: true } },
    },
  })

  if (!otp) {
    return NextResponse.json({ success: false, error: 'OTP record not found.' }, { status: 404 })
  }

  const departments = actor.userDepartments.map((r) => normalizeDepartmentName(r.department.name))
  const isAdmin = departments.includes('ADMIN')
  if (!isAdmin && otp.recipientId === actor.id) {
    return NextResponse.json(
      { success: false, error: 'You cannot mark your own conveyance requests as paid.' },
      { status: 403 },
    )
  }

  if (otp.status === 'VERIFIED') {
    return NextResponse.json(
      { success: false, error: 'This OTP has already been verified and paid.' },
      { status: 409 },
    )
  }
  if (otp.status !== 'PENDING') {
    return NextResponse.json(
      { success: false, error: 'This OTP is no longer active. Please generate a new OTP.' },
      { status: 409 },
    )
  }

  const now = new Date()
  if (otp.expiresAt <= now) {
    await prisma.conveyancePaymentOtp.update({
      where: { id: otp.id },
      data: { status: 'EXPIRED' },
    })
    return NextResponse.json(
      { success: false, error: 'This OTP has expired. Please generate a new OTP.' },
      { status: 400 },
    )
  }

  if (otp.attempts >= MAX_OTP_ATTEMPTS) {
    await prisma.conveyancePaymentOtp.update({
      where: { id: otp.id },
      data: { status: 'CANCELLED' },
    })
    return NextResponse.json(
      { success: false, error: 'Too many invalid attempts. Please generate a new OTP.' },
      { status: 429 },
    )
  }

  if (otp.code !== code) {
    const nextAttempts = otp.attempts + 1
    const exhausted = nextAttempts >= MAX_OTP_ATTEMPTS
    await prisma.conveyancePaymentOtp.update({
      where: { id: otp.id },
      data: {
        attempts: nextAttempts,
        ...(exhausted ? { status: 'CANCELLED' } : {}),
      },
    })
    const remaining = MAX_OTP_ATTEMPTS - nextAttempts
    return NextResponse.json(
      {
        success: false,
        error: exhausted
          ? 'Incorrect OTP. Maximum attempts reached — please generate a new OTP.'
          : `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      },
      { status: 400 },
    )
  }

  const existing = await prisma.conveyanceRequest.findMany({
    where: {
      id: { in: otp.requestIds },
      requesterId: otp.recipientId,
      status: 'APPROVED',
    },
    include: {
      bills: { orderBy: { date: 'asc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
    },
  })

  if (existing.length === 0) {
    return NextResponse.json(
      { success: false, error: 'No approved requests remain in this batch.' },
      { status: 409 },
    )
  }

  const wantsDirectBkash =
    Boolean(body?.paymentDetails?.bkashDirectPayout) &&
    paymentDetails.method === 'MOBILE_BANKING' &&
    paymentDetails.mobileProvider === 'bKash'

  if (wantsDirectBkash) {
    const batchAmount = roundMoney(
      existing.reduce((sum, row) => sum + (row.approvedAmount ?? row.amount), 0),
    )
    const invoiceNo = `OTP-${otp.id.slice(-8).toUpperCase()}-${Date.now().toString().slice(-5)}`
    const bkashRes = await executeBkashB2CPayout({
      amount: batchAmount,
      receiverMobileNumber: paymentDetails.receiverMobileNumber ?? '',
      merchantInvoiceNumber: invoiceNo,
    })
    if (!bkashRes.ok) {
      return NextResponse.json({ success: false, error: bkashRes.error }, { status: 502 })
    }
    paymentDetails = {
      ...paymentDetails,
      bkashDirectPayout: true,
      bkashTrxId: bkashRes.trxID,
      bkashPaymentId: bkashRes.paymentID,
      bkashTransactionStatus: bkashRes.transactionStatus,
      bkashPayoutMode: bkashRes.mode,
    }
  }

  const updatedRows = await prisma.$transaction(async (tx) => {
    await tx.conveyancePaymentOtp.update({
      where: { id: otp.id },
      data: {
        status: 'VERIFIED',
        verifiedAt: now,
      },
    })

    const results = []
    for (const current of existing) {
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
      afterPayload.paymentDetails = paymentDetails
      afterPayload.otpId = otp.id
      await tx.conveyanceAuditLog.create({
        data: {
          requestId: current.id,
          actorId: actor.id,
          action: 'STATUS_CHANGED',
          beforeData,
          afterData: JSON.parse(JSON.stringify(afterPayload)),
        },
      })
      results.push(row)
    }
    return results
  })

  const totalPaid = roundMoney(
    updatedRows.reduce((sum, r) => sum + (r.approvedAmount ?? r.amount), 0),
  )

  await sendPushToUser(
    otp.recipientId,
    'Conveyance Payment Confirmed',
    `${updatedRows.length} conveyance ${updatedRows.length === 1 ? 'request' : 'requests'} (৳${totalPaid.toLocaleString('en-BD', { maximumFractionDigits: 2 })}) marked as Paid.`,
    {
      type: 'CONVEYANCE_PAID',
      screen: 'conveyance',
    },
  ).catch(() => undefined)

  return NextResponse.json({
    success: true,
    paidCount: updatedRows.length,
    totalAmount: totalPaid,
    updatedIds: updatedRows.map((r) => r.id),
  })
}
