import { NextRequest, NextResponse } from 'next/server'
import { NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { sendPushToUser } from '@/lib/fcm-service'
import {
  getUserRoleFlags,
  reviewCompletionRequest,
  ServiceError,
} from '@/lib/site-completion-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * PATCH /api/pc/completion-requests/[requestId]
 * Approves or rejects a Site Engineer's item completion request.
 * Only when approved are the selected items marked as completed in the quotation & project progress updated.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ requestId: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([], req)
    if (!authResult.ok) return authResult.response

    const { isAdmin, isPc } = await getUserRoleFlags(
      authResult.actorUserId,
      authResult.actorRoles,
    )

    if (!isAdmin && !isPc) {
      return NextResponse.json(
        { success: false, error: 'Only Project Coordinator or Admin can approve or reject completion requests' },
        { status: 403 },
      )
    }

    const { requestId } = await params
    const body = await req.json().catch(() => ({}))
    const { action, rejectionReason } = body as {
      action?: 'APPROVE' | 'REJECT'
      rejectionReason?: string
    }

    if (action !== 'APPROVE' && action !== 'REJECT') {
      return NextResponse.json(
        { success: false, error: 'action must be APPROVE or REJECT' },
        { status: 400 },
      )
    }

    const result = await reviewCompletionRequest({
      requestId,
      action,
      rejectionReason,
      reviewerId: authResult.actorUserId,
      reviewerFullName: authResult.actor.fullName,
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
      console.error('[PATCH /api/pc/completion-requests/[requestId]] Failed to notify site engineer:', notifErr)
    }

    return NextResponse.json({
      success: true,
      data: result.request,
      scopeProgress: result.scopeProgress,
      message:
        action === 'APPROVE'
          ? 'Completion request approved and project progress updated.'
          : 'Completion request rejected.',
    })
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      )
    }
    console.error('[PATCH /api/pc/completion-requests/[requestId]]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to review completion request' },
      { status: 500 },
    )
  }
}
