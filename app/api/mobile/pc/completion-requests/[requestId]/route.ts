import { NextRequest, NextResponse } from 'next/server'
import { NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { requireMobileAuth } from '@/lib/mobile-auth'
import { sendPushToUser } from '@/lib/fcm-service'
import {
  getUserRoleFlags,
  reviewCompletionRequest,
  ServiceError,
} from '@/lib/site-completion-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * PATCH /api/mobile/pc/completion-requests/[requestId]
 * Approves or rejects a Site Engineer's completion request from the mobile app.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> },
) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const { user } = authResult
    const { isAdmin, isPc } = await getUserRoleFlags(user.id, user.roles)

    if (!isAdmin && !isPc) {
      return NextResponse.json(
        { ok: false, error: 'Only Project Coordinator or Admin can review completion requests' },
        { status: 403 },
      )
    }

    const { requestId } = await params
    const body = await request.json().catch(() => ({}))
    const { action, rejectionReason } = body as {
      action?: 'APPROVE' | 'REJECT'
      rejectionReason?: string
    }

    if (action !== 'APPROVE' && action !== 'REJECT') {
      return NextResponse.json(
        { ok: false, error: 'action must be APPROVE or REJECT' },
        { status: 400 },
      )
    }

    const result = await reviewCompletionRequest({
      requestId,
      action,
      rejectionReason,
      reviewerId: user.id,
      reviewerFullName: user.fullName,
    })

    // Notify the requesting Site Engineer (in-app DB + FCM push)
    try {
      const reqRecord = await prisma.siteItemCompletionRequest.findUnique({
        where: { id: requestId },
        select: {
          requestedById: true,
          leadId: true,
          lineIds: true,
          lead: { select: { name: true } },
        },
      })

      if (reqRecord?.requestedById) {
        const projectName = reqRecord.lead?.name || 'Project Site'
        const itemCount = Array.isArray(reqRecord.lineIds) ? reqRecord.lineIds.length : 0
        const itemsLabel = itemCount > 0 ? `${itemCount} item${itemCount === 1 ? '' : 's'}` : 'completion request'
        const isApproved = action === 'APPROVE'
        const title = isApproved ? 'Completion Request Approved' : 'Completion Request Rejected'
        const message = isApproved
          ? `Your ${itemsLabel} completion request for ${projectName} has been approved.`
          : `Your ${itemsLabel} completion request for ${projectName} was rejected.${rejectionReason?.trim() ? ` Reason: ${rejectionReason.trim()}` : ''}`
        const fcmType = isApproved ? 'COMPLETION_REQUEST_APPROVED' : 'COMPLETION_REQUEST_REJECTED'

        await prisma.notification.create({
          data: {
            userId: reqRecord.requestedById,
            leadId: reqRecord.leadId,
            type: NotificationType.LEAD_ASSIGNED_TO_YOU,
            title,
            message,
            scheduledFor: new Date(),
          },
        })

        await sendPushToUser(reqRecord.requestedById, title, message, {
          type: fcmType,
          leadId: reqRecord.leadId,
          leadName: projectName,
          requestId,
        })
      }
    } catch (notifErr) {
      console.error('[PATCH /api/mobile/pc/completion-requests/[requestId]] Failed to notify site engineer:', notifErr)
    }

    return NextResponse.json({
      ok: true,
      data: result.request,
      scopeProgress: result.scopeProgress,
      message:
        action === 'APPROVE'
          ? 'Completion request approved and project progress updated.'
          : 'Completion request rejected.',
    })
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status })
    }
    console.error('[PATCH /api/mobile/pc/completion-requests/[requestId]]', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to review completion request' },
      { status: 500 },
    )
  }
}
