import { NextRequest, NextResponse } from 'next/server'
import { NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { canVerifyConveyance, getConveyanceActor, isConveyanceAccounts } from '@/lib/conveyance'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { sendPushToUser } from '@/lib/fcm-service'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getConveyanceActor()
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canVerifyConveyance(actor)) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  const { id } = await context.params
  const body = await request.json().catch(() => null)
  const status = body?.status
  const note = typeof body?.accountsNote === 'string' ? body.accountsNote.trim().slice(0, 500) : null
  if (!['APPROVED', 'REJECTED', 'PAID'].includes(status)) return NextResponse.json({ success: false, error: 'Invalid status.' }, { status: 400 })

  // Only Accounts or Admin can mark as PAID
  if (status === 'PAID' && !isConveyanceAccounts(actor)) {
    return NextResponse.json({ success: false, error: 'Only Accounts or Admin can mark requests as paid.' }, { status: 403 })
  }

  const current = await prisma.conveyanceRequest.findUnique({ where: { id } })
  if (!current) return NextResponse.json({ success: false, error: 'Request not found.' }, { status: 404 })

  // Reviewers cannot approve their own conveyance requests (unless Admin)
  const departments = actor.userDepartments.map((r) => normalizeDepartmentName(r.department.name))
  const isAdmin = departments.includes('ADMIN')
  if (current.requesterId === actor.id && !isAdmin) {
    return NextResponse.json({ success: false, error: 'You cannot review your own conveyance request.' }, { status: 403 })
  }

  if (status === 'PAID' && current.status !== 'APPROVED') return NextResponse.json({ success: false, error: 'Only approved requests can be marked paid.' }, { status: 409 })
  if (['APPROVED', 'REJECTED'].includes(status) && current.status !== 'PENDING') return NextResponse.json({ success: false, error: 'This request has already been reviewed.' }, { status: 409 })

  const originalAmount = current.amount

  // PC-adjusted approved amount: validate if provided
  let resolvedApprovedAmount = originalAmount
  if (status === 'APPROVED' && typeof body?.approvedAmount === 'number') {
    const proposed = Math.round((body.approvedAmount + Number.EPSILON) * 100) / 100
    if (!Number.isFinite(proposed) || proposed < 0) {
      return NextResponse.json({ success: false, error: 'Approved amount must be a positive number.' }, { status: 400 })
    }
    if (proposed > originalAmount) {
      return NextResponse.json({ success: false, error: 'Approved amount cannot exceed the original requested amount.' }, { status: 400 })
    }
    resolvedApprovedAmount = proposed
  }

  // Auto-generate PC deduction note when amount is reduced
  let pcNote: string | null = null
  if (status === 'APPROVED' && resolvedApprovedAmount < originalAmount) {
    const deducted = Math.round((originalAmount - resolvedApprovedAmount + Number.EPSILON) * 100) / 100
    pcNote = `PC deducted ৳${deducted.toLocaleString('en-BD', { maximumFractionDigits: 2 })} from prepared amount of ৳${originalAmount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}.`
  }

  const voucherNo = typeof body?.voucherNo === 'string' ? body.voucherNo.trim() || null : current.voucherNo
  if (status === 'APPROVED' && voucherNo?.length && voucherNo.length > 80) return NextResponse.json({ success: false, error: 'Voucher number is too long.' }, { status: 400 })
  try {
    const assignedVoucher = status === 'APPROVED' && !voucherNo
      ? `CV-${current.createdAt.toISOString().slice(0, 10).replaceAll('-', '')}-${id.slice(-6).toUpperCase()}`
      : voucherNo
    const updated = await prisma.conveyanceRequest.update({ where: { id }, data: {
      status,
      ...(status === 'APPROVED' ? { approvedAmount: resolvedApprovedAmount, voucherNo: assignedVoucher, pcNote } : {}),
      ...(status === 'REJECTED' ? { approvedAmount: 0 } : {}),
      ...(note !== null ? { accountsNote: note } : {}),
      reviewedById: actor.id,
      reviewedAt: new Date(),
    } })

    // Notify requester (in-app DB + FCM push)
    try {
      const displayAmount = (
        status === 'APPROVED'
          ? resolvedApprovedAmount
          : (updated.approvedAmount ?? current.amount)
      ).toLocaleString('en-BD', { maximumFractionDigits: 2 })

      const notifTitle =
        status === 'APPROVED'
          ? 'Conveyance Request Approved'
          : status === 'PAID'
            ? 'Conveyance Paid'
            : 'Conveyance Request Rejected'

      const notifMessage =
        status === 'APPROVED'
          ? `Your conveyance request for ${current.clientName} (৳${displayAmount}) has been approved.`
          : status === 'PAID'
            ? `Your conveyance request for ${current.clientName} (৳${displayAmount}) has been marked as paid.`
            : `Your conveyance request for ${current.clientName} was rejected.${note ? ` Note: ${note}` : ''}`

      const fcmType =
        status === 'APPROVED'
          ? 'CONVEYANCE_APPROVED'
          : status === 'PAID'
            ? 'CONVEYANCE_PAID'
            : 'CONVEYANCE_REJECTED'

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
        type: fcmType,
        conveyanceId: id,
      })
    } catch (notifErr) {
      console.error('[PATCH /api/conveyance/[id]] Failed to notify requester:', notifErr)
    }

    return NextResponse.json({ success: true, request: updated })
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return NextResponse.json({ success: false, error: 'That voucher number is already in use.' }, { status: 409 })
    throw error
  }
}
