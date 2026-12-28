import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { sendPushToUser } from '@/lib/fcm-service'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

const OTP_TTL_MS = 30 * 60 * 1000 // 30 minutes
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

export async function POST(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  if (!isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can generate payment OTPs.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => null)
  const recipientId = typeof body?.recipientId === 'string' ? body.recipientId.trim() : ''
  const rawIds: unknown[] = Array.isArray(body?.requestIds) ? body.requestIds : []
  const requestIds = [
    ...new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)),
  ]

  if (!recipientId || requestIds.length === 0 || requestIds.length > 200) {
    return NextResponse.json(
      { success: false, error: 'Select a valid employee and at least one approved conveyance request.' },
      { status: 400 },
    )
  }

  const departments = actor.userDepartments.map((r) => normalizeDepartmentName(r.department.name))
  const isAdmin = departments.includes('ADMIN')
  if (!isAdmin && recipientId === actor.id) {
    return NextResponse.json(
      { success: false, error: 'You cannot mark your own conveyance requests as paid.' },
      { status: 403 },
    )
  }

  const matchingRequests = await prisma.conveyanceRequest.findMany({
    where: {
      id: { in: requestIds },
      requesterId: recipientId,
      status: 'APPROVED',
    },
    select: {
      id: true,
      amount: true,
      approvedAmount: true,
      requester: { select: { id: true, fullName: true } },
    },
  })

  if (matchingRequests.length === 0) {
    return NextResponse.json(
      { success: false, error: 'No eligible approved requests found for this employee.' },
      { status: 409 },
    )
  }

  const eligibleIds = matchingRequests.map((r) => r.id)
  const totalAmount = roundMoney(
    matchingRequests.reduce((sum, r) => sum + (r.approvedAmount ?? r.amount), 0),
  )

  const code = String(crypto.randomInt(1000, 10000))
  const expiresAt = new Date(Date.now() + OTP_TTL_MS)

  const created = await prisma.$transaction(async (tx) => {
    await tx.conveyancePaymentOtp.updateMany({
      where: {
        recipientId,
        status: 'PENDING',
        requestIds: { hasSome: eligibleIds },
      },
      data: { status: 'CANCELLED' },
    })

    const otp = await tx.conveyancePaymentOtp.create({
      data: {
        code,
        recipientId,
        generatedById: actor.id,
        requestIds: eligibleIds,
        totalAmount,
        status: 'PENDING',
        expiresAt,
      },
    })

    const countLabel = `${eligibleIds.length} conveyance ${eligibleIds.length === 1 ? 'request' : 'requests'}`
    const amountLabel = `৳${totalAmount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`

    const notifTitle = `Conveyance Payment OTP: ${code}`
    const notifMessage = `Share OTP ${code} with Accounts (${actor.fullName}) to confirm receiving ${amountLabel} for ${countLabel}. Valid for 30 minutes.`

    await tx.notification.upsert({
      where: {
        userId_subjectUserId_type: {
          userId: recipientId,
          subjectUserId: actor.id,
          type: NotificationType.CONVEYANCE_PAYMENT_OTP,
        },
      },
      update: {
        title: notifTitle,
        message: notifMessage,
        isRead: false,
        readAt: null,
        createdAt: new Date(),
      },
      create: {
        userId: recipientId,
        subjectUserId: actor.id,
        type: NotificationType.CONVEYANCE_PAYMENT_OTP,
        title: notifTitle,
        message: notifMessage,
      },
    })

    return otp
  })

  const countLabel = `${eligibleIds.length} ${eligibleIds.length === 1 ? 'request' : 'requests'}`
  const amountLabel = `৳${totalAmount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
  await sendPushToUser(
    recipientId,
    `Conveyance Payment OTP: ${code}`,
    `Tell OTP ${code} to Accounts to confirm ${amountLabel} (${countLabel}). Valid for 30 min.`,
    {
      type: 'CONVEYANCE_PAYMENT_OTP',
      otpId: created.id,
      code,
      totalAmount: String(totalAmount),
      requestCount: String(eligibleIds.length),
      screen: 'conveyance',
    },
  ).catch(() => undefined)

  return NextResponse.json({
    success: true,
    otp: {
      id: created.id,
      recipientId: created.recipientId,
      requestIds: created.requestIds,
      totalAmount: created.totalAmount,
      expiresAt: created.expiresAt.toISOString(),
      createdAt: created.createdAt.toISOString(),
    },
  })
}
