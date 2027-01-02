import { NextRequest, NextResponse } from 'next/server'
import { NotificationType, Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { canManageConveyanceHistory, canVerifyConveyance, getConveyanceActor, isBoqTeamLeader, isConveyanceAccounts, isProcurementMemberRequester, isProjectCoordinator, isRequisitionLeader, isVisitTeamLeader, isVisitTeamMemberRequester, resolveConveyanceCompanions } from '@/lib/conveyance'
import { getEffectiveConveyanceImageUrls, parseConveyanceBills, parseConveyanceCompanions, parseConveyanceImageUrls, takaAmountInWords } from '@/lib/conveyance-bills'
import { parseConveyancePaymentDetails, type ConveyancePaymentDetails } from '@/lib/conveyance-payment'
import { getSavedPaymentAccountsConfig } from '@/lib/conveyance-payment-server'
import { executeBkashB2CPayout } from '@/lib/bkash-payout'
import { getSavedProjectClientsList } from '@/lib/conveyance-project-clients-server'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { sendPushToUser } from '@/lib/fcm-service'
import { isGCSUploadUrl } from '@/lib/gcs-storage'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const { id } = await context.params
  const body = await request.json().catch(() => null)
  const status = body?.status

  // Accounts action: connect an existing/old conveyance request to a project from the project list
  if (status === undefined && body?.action === 'ASSIGN_PROJECT') {
    if (!isConveyanceAccounts(actor)) {
      return NextResponse.json(
        { success: false, error: 'Only Accounts or Admin can connect a conveyance request to a project.' },
        { status: 403 },
      )
    }

    const current = await prisma.conveyanceRequest.findUnique({
      where: { id },
      include: {
        bills: { orderBy: { date: 'asc' } },
        companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
      },
    })
    if (!current) return NextResponse.json({ success: false, error: 'Request not found.' }, { status: 404 })

    const rawProjectName = typeof body?.clientName === 'string' ? body.clientName.trim() : ''
    const rawClientName = typeof body?.clientLocation === 'string' ? body.clientLocation.trim() : ''
    if (!rawProjectName || !rawClientName) {
      return NextResponse.json(
        { success: false, error: 'Select a valid project and client from the list.' },
        { status: 400 },
      )
    }

    const savedList = await getSavedProjectClientsList()
    const matched = savedList.find(
      (item) =>
        item.isActive &&
        item.projectName.trim().toLowerCase() === rawProjectName.toLowerCase() &&
        item.clientName.trim().toLowerCase() === rawClientName.toLowerCase(),
    )
    if (!matched) {
      return NextResponse.json(
        { success: false, error: 'Selected project and client was not found in the active project list.' },
        { status: 400 },
      )
    }

    const beforeData = JSON.parse(JSON.stringify(current))
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.conveyanceRequest.update({
        where: { id },
        data: {
          clientName: matched.projectName,
          clientLocation: matched.clientName,
        },
        include: {
          bills: { orderBy: { date: 'asc' } },
          companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
        },
      })
      await tx.conveyanceAuditLog.create({
        data: {
          requestId: id,
          actorId: actor.id,
          action: 'PROJECT_ASSIGNED',
          beforeData,
          afterData: JSON.parse(JSON.stringify(row)),
        },
      })
      return row
    })

    return NextResponse.json({ success: true, request: updated })
  }

  // Owner edit flow (when status is not being changed)
  if (status === undefined) {
    const current = await prisma.conveyanceRequest.findUnique({
      where: { id },
      include: {
        bills: { orderBy: { date: 'asc' } },
        companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
      },
    })
    if (!current) return NextResponse.json({ success: false, error: 'Request not found.' }, { status: 404 })

    const canManageHistory = canManageConveyanceHistory(actor)
    const isOwner = current.requesterId === actor.id
    if (!isOwner && !canManageHistory) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    if (!canManageHistory && current.status !== 'PENDING' && current.status !== 'REJECTED') {
      return NextResponse.json(
        { success: false, error: 'Approved or paid conveyance requests cannot be edited.' },
        { status: 409 },
      )
    }

    const parsed = parseConveyanceBills(body?.bills)
    const hasCompanionsField = body?.companions !== undefined
    const parsedCompanions = hasCompanionsField ? parseConveyanceCompanions(body?.companions) : []
    const clientName = typeof body?.clientName === 'string' ? body.clientName.trim() : current.clientName ?? ''
    const clientLocation = typeof body?.clientLocation === 'string' ? body.clientLocation.trim() : current.clientLocation ?? ''
    const note = typeof body?.note === 'string' ? body.note.trim() : body?.note === null ? '' : current.note ?? ''
    const hasImagesField = body?.imageUrls !== undefined || body?.imageUrl !== undefined
    const parsedImageUrls = hasImagesField
      ? parseConveyanceImageUrls(
          body?.imageUrls,
          body?.imageUrl,
          (url) => isGCSUploadUrl(url, 'conveyance-requests'),
        )
      : getEffectiveConveyanceImageUrls(current)
    if (!parsed || !parsedCompanions || note.length > 1000 || !clientName || clientName.length > 250 || !clientLocation || clientLocation.length > 500 || !parsedImageUrls) {
      return NextResponse.json(
        { success: false, error: 'Complete the project and client details, valid bill rows, and attach up to 15 uploaded conveyance images if provided.' },
        { status: 400 },
      )
    }

    const resolvedCompanions = hasCompanionsField
      ? await resolveConveyanceCompanions(parsedCompanions, current.requesterId)
      : null
    if (hasCompanionsField && !resolvedCompanions) {
      return NextResponse.json({ success: false, error: 'One or more selected accompanying members are invalid or inactive.' }, { status: 400 })
    }

    const isResubmittingRejected = isOwner && current.status === 'REJECTED'
    const beforeData = JSON.parse(JSON.stringify(current))
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.conveyanceRequest.update({
        where: { id },
        data: {
          clientName,
          clientLocation,
          note: note || null,
          imageUrl: parsedImageUrls[0] ?? null,
          imageUrls: parsedImageUrls,
          amount: parsed.total,
          ...(isResubmittingRejected
            ? {
                status: 'PENDING',
                approvedAmount: null,
                reviewedById: null,
                reviewedAt: null,
                accountsNote: null,
                pcNote: null,
                voucherNo: null,
              }
            : current.approvedAmount == null
              ? {}
              : { approvedAmount: Math.min(current.approvedAmount, parsed.total) }),
          bills: {
            deleteMany: {},
            create: parsed.bills.map((bill) => ({
              date: new Date(`${bill.date}T00:00:00.000Z`),
              from: bill.from,
              to: bill.to,
              mode: bill.mode,
              purpose: bill.purpose,
              amount: bill.amount,
            })),
          },
          ...(resolvedCompanions
            ? {
                companions: {
                  deleteMany: {},
                  ...(resolvedCompanions.length ? { create: resolvedCompanions } : {}),
                },
              }
            : {}),
        },
        include: {
          bills: { orderBy: { date: 'asc' } },
          companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
        },
      })
      await tx.conveyanceAuditLog.create({ data: {
        requestId: id,
        actorId: actor.id,
        action: isResubmittingRejected ? 'CORRECTED' : 'EDITED',
        beforeData,
        afterData: JSON.parse(JSON.stringify(row)),
      } })
      return row
    })

    return NextResponse.json({
      success: true,
      request: { ...updated, amountInWords: takaAmountInWords(parsed.total) },
    })
  }

  // Verifier review flow (APPROVED / REJECTED / PAID)
  if (!canVerifyConveyance(actor)) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  const note = typeof body?.accountsNote === 'string' ? body.accountsNote.trim().slice(0, 500) : null
  if (!['APPROVED', 'REJECTED', 'PAID'].includes(status)) return NextResponse.json({ success: false, error: 'Invalid status.' }, { status: 400 })

  // Only Accounts or Admin can mark as PAID
  if (status === 'PAID' && !isConveyanceAccounts(actor)) {
    return NextResponse.json({ success: false, error: 'Only Accounts or Admin can mark requests as paid.' }, { status: 403 })
  }

  const current = await prisma.conveyanceRequest.findUnique({
    where: { id },
    include: {
      bills: { orderBy: { date: 'asc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
      requester: {
        select: {
          userDepartments: { select: { department: { select: { name: true } } } },
          userRoles: { select: { role: { select: { name: true } } } },
        },
      },
    },
  })
  if (!current) return NextResponse.json({ success: false, error: 'Request not found.' }, { status: 404 })

  // Project Coordinator and Requisition Leader conveyance requests can ONLY be approved/rejected by Accounts or Admin
  const requesterDepts = (current.requester?.userDepartments ?? []).map((r) =>
    normalizeDepartmentName(r.department.name),
  )
  const requesterRoles = (current.requester?.userRoles ?? []).map((r) =>
    r.role.name.trim().toUpperCase().replace(/\s+/g, '_'),
  )
  const isRequesterPc =
    requesterDepts.includes('PROJECT_COORDINATOR') ||
    requesterDepts.includes('PROJECT_CORDINATOR') ||
    requesterRoles.includes('PROJECT_COORDINATOR') ||
    requesterRoles.includes('PROJECT_CORDINATOR')
  const isRequesterRequisitionLeader =
    requesterRoles.includes('PROCUREMENT_TEAM_LEADER') ||
    requesterRoles.includes('PROCUREMENT_LEADER') ||
    requesterRoles.includes('REQUISITION_LEADER') ||
    requesterRoles.includes('REQUISITION_TEAM_LEADER') ||
    (requesterDepts.includes('PROCUREMENT') &&
      (requesterRoles.includes('LEADER') || requesterRoles.includes('TEAM_LEADER')))
  const isRequesterBoqLeader =
    requesterRoles.includes('BOQ_TEAM_LEADER') ||
    requesterRoles.includes('BOQ_LEADER') ||
    (requesterDepts.includes('BOQ') &&
      (requesterRoles.includes('LEADER') || requesterRoles.includes('TEAM_LEADER')))
  const isRequesterVisitTeamLeader =
    requesterRoles.includes('VISIT_TEAM_LEADER') ||
    requesterRoles.includes('VISIT_TEAM_CO_LEADER') ||
    (requesterDepts.includes('VISIT_TEAM') &&
      (requesterRoles.includes('LEADER') || requesterRoles.includes('TEAM_LEADER')))

  if (isRequesterPc && !isConveyanceAccounts(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts or Admin can review Project Coordinator conveyance requests.' },
      { status: 403 },
    )
  }

  if ((isRequesterRequisitionLeader || isRequesterBoqLeader || isRequesterVisitTeamLeader) && !isConveyanceAccounts(actor) && !isProjectCoordinator(actor)) {
    return NextResponse.json(
      { success: false, error: 'Only Accounts, Admin, or Project Coordinator can review leader conveyance requests.' },
      { status: 403 },
    )
  }

  // Procurement Leader can ONLY review requests submitted by Procurement members
  const isProcurementLeaderOnly =
    !isConveyanceAccounts(actor) &&
    isRequisitionLeader(actor) &&
    !isProjectCoordinator(actor) &&
    !isBoqTeamLeader(actor)
  if (isProcurementLeaderOnly && !isProcurementMemberRequester(current.requester)) {
    return NextResponse.json(
      { success: false, error: 'Procurement Leader can only review conveyance requests submitted by Procurement members.' },
      { status: 403 },
    )
  }

  // Visit Team Leader can ONLY review requests submitted by Visit Team members
  const isVisitTeamLeaderOnly =
    !isConveyanceAccounts(actor) &&
    isVisitTeamLeader(actor) &&
    !isProjectCoordinator(actor) &&
    !isBoqTeamLeader(actor) &&
    !isRequisitionLeader(actor)
  if (isVisitTeamLeaderOnly && !isVisitTeamMemberRequester(current.requester)) {
    return NextResponse.json(
      { success: false, error: 'Visit Team Leader can only review conveyance requests submitted by Visit Team members.' },
      { status: 403 },
    )
  }

  // Reviewers cannot approve their own conveyance requests (unless Admin)
  const departments = actor.userDepartments.map((r) => normalizeDepartmentName(r.department.name))
  const isAdmin = departments.includes('ADMIN')
  if (current.requesterId === actor.id && !isAdmin) {
    return NextResponse.json({ success: false, error: 'You cannot review your own conveyance request.' }, { status: 403 })
  }

  if (status === 'PAID' && current.status !== 'APPROVED') return NextResponse.json({ success: false, error: 'Only approved requests can be marked paid.' }, { status: 409 })
  if (status === 'APPROVED' && current.status !== 'PENDING') return NextResponse.json({ success: false, error: 'This request has already been reviewed.' }, { status: 409 })
  if (status === 'REJECTED') {
    const canRejectApproved =
      current.status === 'APPROVED' &&
      (isConveyanceAccounts(actor) || isProjectCoordinator(actor))
    if (current.status !== 'PENDING' && !canRejectApproved) {
      return NextResponse.json(
        { success: false, error: 'Only pending requests (or approved requests by Accounts or PC) can be rejected.' },
        { status: 409 },
      )
    }
  }

  let paymentDetails: ConveyancePaymentDetails | null = null
  if (status === 'PAID') {
    const accountsConfig = await getSavedPaymentAccountsConfig()
    const parsedPayment = parseConveyancePaymentDetails(body?.paymentDetails, accountsConfig)
    if (!parsedPayment.ok) {
      return NextResponse.json({ success: false, error: parsedPayment.error }, { status: 400 })
    }
    paymentDetails = parsedPayment.details

    const wantsDirectBkash =
      Boolean(body?.paymentDetails?.bkashDirectPayout) &&
      paymentDetails.method === 'MOBILE_BANKING' &&
      paymentDetails.mobileProvider === 'bKash'

    if (wantsDirectBkash) {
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
  }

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

  // Auto-generate deduction note when amount is reduced
  let pcNote: string | null = null
  if (status === 'APPROVED' && resolvedApprovedAmount < originalAmount) {
    const deducted = Math.round((originalAmount - resolvedApprovedAmount + Number.EPSILON) * 100) / 100
    const reviewerLabel = isProjectCoordinator(actor)
      ? 'PC'
      : isRequisitionLeader(actor)
        ? 'Procurement Leader'
        : isVisitTeamLeader(actor)
          ? 'Visit Team Leader'
          : isConveyanceAccounts(actor)
            ? 'Accounts'
            : 'Verifier'
    pcNote = `${reviewerLabel} deducted ৳${deducted.toLocaleString('en-BD', { maximumFractionDigits: 2 })} from prepared amount of ৳${originalAmount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}.`
  }

  const voucherNo = typeof body?.voucherNo === 'string' ? body.voucherNo.trim() || null : current.voucherNo
  if (status === 'APPROVED' && voucherNo?.length && voucherNo.length > 80) return NextResponse.json({ success: false, error: 'Voucher number is too long.' }, { status: 400 })
  try {
    const assignedVoucher = status === 'APPROVED' && !voucherNo
      ? `CV-${current.createdAt.toISOString().slice(0, 10).replaceAll('-', '')}-${id.slice(-6).toUpperCase()}`
      : voucherNo
    const beforeData = JSON.parse(JSON.stringify(current))
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.conveyanceRequest.update({ where: { id }, data: {
        status,
        ...(status === 'APPROVED' ? { approvedAmount: resolvedApprovedAmount, voucherNo: assignedVoucher, pcNote } : {}),
        ...(status === 'REJECTED' ? { approvedAmount: 0 } : {}),
        ...(note !== null ? { accountsNote: note } : {}),
        reviewedById: actor.id,
        reviewedAt: new Date(),
      }, include: {
        bills: { orderBy: { date: 'asc' } },
        companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
      } })
      const afterPayload = JSON.parse(JSON.stringify(row)) as Record<string, unknown>
      if (paymentDetails) {
        afterPayload.paymentDetails = paymentDetails
      }
      await tx.conveyanceAuditLog.create({ data: {
        requestId: id,
        actorId: actor.id,
        action: 'STATUS_CHANGED',
        beforeData,
        afterData: JSON.parse(JSON.stringify(afterPayload)),
      } })
      return row
    })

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

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const { id } = await context.params
  const current = await prisma.conveyanceRequest.findUnique({
    where: { id },
    include: {
      bills: { orderBy: { date: 'asc' } },
      companions: { select: { id: true, userId: true, name: true }, orderBy: { createdAt: 'asc' } },
    },
  })
  if (!current) return NextResponse.json({ success: false, error: 'Request not found.' }, { status: 404 })

  const canManageHistory = canManageConveyanceHistory(actor)
  const isOwner = current.requesterId === actor.id
  if (!isOwner && !canManageHistory) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  if (!canManageHistory && current.status !== 'PENDING' && current.status !== 'REJECTED') {
    return NextResponse.json(
      { success: false, error: 'Approved or paid conveyance requests cannot be deleted.' },
      { status: 409 },
    )
  }

  await prisma.$transaction(async (tx) => {
    await tx.conveyanceAuditLog.create({ data: {
      requestId: id,
      actorId: actor.id,
      action: 'DELETED',
      beforeData: JSON.parse(JSON.stringify(current)),
      afterData: Prisma.JsonNull,
    } })
    await tx.conveyanceRequest.delete({ where: { id } })
  })
  return NextResponse.json({ success: true })
}
