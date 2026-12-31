import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { LeadAssignmentDepartment } from '@/generated/prisma/client'

export const dynamic = 'force-dynamic'

/**
 * GET /api/electrician/assignments
 * Returns the logged-in electrician's Lead assignments and Support visit logs,
 * including pending/accepted status and notification receipt timestamps.
 */
export async function GET() {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const userId = authResult.actorUserId

    const [leadAssignments, supportLogs] = await Promise.all([
      prisma.leadAssignment.findMany({
        where: {
          userId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
        },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              location: true,
              phone: true,
              stage: true,
              subStatus: true,
            },
          },
          assignedBy: {
            select: { id: true, fullName: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.electricianSupportLog.findMany({
        where: { electricianId: userId },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              location: true,
              phone: true,
              stage: true,
              subStatus: true,
            },
          },
          assignedBy: {
            select: { id: true, fullName: true },
          },
        },
        orderBy: { presentAt: 'desc' },
      }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        leadAssignments: leadAssignments.map((a) => ({
          assignmentId: a.id,
          assignmentType: 'LEAD',
          electricianRole: a.electricianRole ?? 'LEAD',
          status: a.assignmentStatus,
          assignedAt: a.createdAt,
          acceptedAt: a.acceptedAt,
          notificationReceivedAt: a.notificationReceivedAt,
          assignedBy: a.assignedBy,
          project: a.lead,
        })),
        supportAssignments: supportLogs.map((s) => ({
          assignmentId: s.id,
          assignmentType: 'SUPPORT',
          electricianRole: 'SUPPORT',
          status: s.status,
          assignedAt: s.assignedAt,
          presentAt: s.presentAt,
          acceptedAt: s.acceptedAt,
          notificationReceivedAt: s.notificationReceivedAt,
          notes: s.notes,
          assignedBy: s.assignedBy,
          project: s.lead,
        })),
      },
    })
  } catch (error) {
    console.error('[GET /api/electrician/assignments]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to load electrician assignments' },
      { status: 500 },
    )
  }
}
