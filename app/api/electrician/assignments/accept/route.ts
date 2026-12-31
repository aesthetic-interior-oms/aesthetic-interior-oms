import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  ElectricianAssignmentStatus,
  NotificationType,
} from '@/generated/prisma/client'

export const dynamic = 'force-dynamic'

/**
 * POST /api/electrician/assignments/accept
 * Electrician accepts a Lead or Support assignment from their mobile app.
 * Records acceptedAt AND notificationReceivedAt.
 * Body: { assignmentId: string, assignmentType: 'LEAD' | 'SUPPORT' }
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const body = (await request.json().catch(() => ({}))) as {
      assignmentId?: string
      assignmentType?: 'LEAD' | 'SUPPORT'
    }

    const assignmentId = body.assignmentId?.trim() || ''
    const assignmentType = body.assignmentType === 'SUPPORT' ? 'SUPPORT' : 'LEAD'

    if (!assignmentId) {
      return NextResponse.json(
        { success: false, error: 'assignmentId is required' },
        { status: 400 },
      )
    }

    const now = new Date()
    let leadId: string | null = null

    if (assignmentType === 'SUPPORT') {
      const existing = await prisma.electricianSupportLog.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          electricianId: true,
          leadId: true,
          status: true,
          acceptedAt: true,
          notificationReceivedAt: true,
        },
      })

      if (!existing) {
        return NextResponse.json(
          { success: false, error: 'Support assignment not found' },
          { status: 404 },
        )
      }

      if (existing.electricianId !== authResult.actorUserId) {
        return NextResponse.json(
          { success: false, error: 'You can only accept your own assignments' },
          { status: 403 },
        )
      }

      leadId = existing.leadId
      const updated = await prisma.electricianSupportLog.update({
        where: { id: assignmentId },
        data: {
          status: ElectricianAssignmentStatus.ACCEPTED,
          acceptedAt: existing.acceptedAt ?? now,
          notificationReceivedAt: existing.notificationReceivedAt ?? now,
        },
      })

      await prisma.notification.updateMany({
        where: {
          userId: authResult.actorUserId,
          leadId: existing.leadId,
          type: NotificationType.ELECTRICAL_ASSIGNMENT,
          isRead: false,
        },
        data: { isRead: true, readAt: now },
      })

      return NextResponse.json({
        success: true,
        data: updated,
        message: 'Support assignment accepted and notification receipt recorded.',
      })
    }

    const existingLeadAssignment = await prisma.leadAssignment.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        userId: true,
        leadId: true,
        acceptedAt: true,
        notificationReceivedAt: true,
      },
    })

    if (!existingLeadAssignment) {
      return NextResponse.json(
        { success: false, error: 'Lead assignment not found' },
        { status: 404 },
      )
    }

    if (existingLeadAssignment.userId !== authResult.actorUserId) {
      return NextResponse.json(
        { success: false, error: 'You can only accept your own assignments' },
        { status: 403 },
      )
    }

    leadId = existingLeadAssignment.leadId
    const updated = await prisma.leadAssignment.update({
      where: { id: assignmentId },
      data: {
        assignmentStatus: ElectricianAssignmentStatus.ACCEPTED,
        acceptedAt: existingLeadAssignment.acceptedAt ?? now,
        notificationReceivedAt:
          existingLeadAssignment.notificationReceivedAt ?? now,
      },
    })

    if (leadId) {
      await prisma.notification.updateMany({
        where: {
          userId: authResult.actorUserId,
          leadId,
          type: NotificationType.ELECTRICAL_ASSIGNMENT,
          isRead: false,
        },
        data: { isRead: true, readAt: now },
      })
    }

    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Assignment accepted and notification receipt recorded.',
    })
  } catch (error) {
    console.error('[POST /api/electrician/assignments/accept]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to accept assignment' },
      { status: 500 },
    )
  }
}
