import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  ElectricianAssignmentRole,
  ElectricianAssignmentStatus,
  LeadAssignmentDepartment,
} from '@/generated/prisma/client'
import {
  canManageElectricians,
  notifyElectricianAssignment,
} from '@/lib/electrical-assignments'

export const dynamic = 'force-dynamic'

function formatElectricianAssignment(a: {
  id: string
  electricianRole: ElectricianAssignmentRole | null
  assignmentStatus: ElectricianAssignmentStatus
  createdAt: Date
  acceptedAt: Date | null
  notificationReceivedAt: Date | null
  user: { id: string; fullName: string; email: string; phone: string | null }
}) {
  return {
    assignmentId: a.id,
    id: a.user.id,
    fullName: a.user.fullName,
    email: a.user.email,
    phone: a.user.phone,
    electricianRole: a.electricianRole ?? ElectricianAssignmentRole.LEAD,
    assignmentStatus: a.assignmentStatus,
    assignedAt: a.createdAt,
    acceptedAt: a.acceptedAt,
    notificationReceivedAt: a.notificationReceivedAt,
  }
}

/**
 * GET /api/lead/[id]/electricians
 * Returns assigned electricians (with Lead/Support role & acceptance status) and support logs.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const { id: leadId } = await params
    if (!leadId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID is required' },
        { status: 400 },
      )
    }

    const [assignments, supportLogs] = await Promise.all([
      prisma.leadAssignment.findMany({
        where: {
          leadId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
        },
        include: {
          user: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.electricianSupportLog.findMany({
        where: { leadId },
        include: {
          electrician: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          assignedBy: {
            select: { id: true, fullName: true },
          },
        },
        orderBy: { presentAt: 'desc' },
      }),
    ])

    const formatted = assignments.map(formatElectricianAssignment)

    return NextResponse.json({
      success: true,
      data: formatted,
      supportLogs,
    })
  } catch (error) {
    console.error('[GET /api/lead/[id]/electricians]', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    )
  }
}

/**
 * PUT /api/lead/[id]/electricians
 * Assigns or updates the single Lead Electrician (and optionally syncs userIds).
 * Body: { leadElectricianId?: string | null, userIds?: string[] }
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    if (
      !canManageElectricians(
        authResult.actor.userDepartments ?? [],
        authResult.actorRoles ?? [],
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Only Electric Engineer, Project Coordinator, or Admin can assign Electricians',
        },
        { status: 403 },
      )
    }

    const { id: leadId } = await params
    if (!leadId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID is required' },
        { status: 400 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      leadElectricianId?: string | null
      userIds?: string[]
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, name: true },
    })

    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'Lead not found' },
        { status: 404 },
      )
    }

    const hasExplicitLeadField = Object.prototype.hasOwnProperty.call(
      body,
      'leadElectricianId',
    )
    const leadElectricianId = hasExplicitLeadField
      ? body.leadElectricianId?.trim() || null
      : Array.isArray(body.userIds) && body.userIds.length > 0
        ? body.userIds[0]
        : null

    let newlyAssignedLeadId: string | null = null

    await prisma.$transaction(async (tx) => {
      const existingLeadAssignments = await tx.leadAssignment.findMany({
        where: {
          leadId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
        },
      })

      const previousLead = existingLeadAssignments.find(
        (a) =>
          a.electricianRole === ElectricianAssignmentRole.LEAD ||
          a.electricianRole === null,
      )

      if (hasExplicitLeadField) {
        // Remove previous LEAD assignment(s) that are not the new leadElectricianId
        const previousLeadIdsToRemove = existingLeadAssignments
          .filter(
            (a) =>
              (a.electricianRole === ElectricianAssignmentRole.LEAD ||
                a.electricianRole === null) &&
              a.userId !== leadElectricianId,
          )
          .map((a) => a.id)

        if (previousLeadIdsToRemove.length > 0) {
          await tx.leadAssignment.deleteMany({
            where: { id: { in: previousLeadIdsToRemove } },
          })
        }

        if (leadElectricianId) {
          const alreadySameLead =
            previousLead && previousLead.userId === leadElectricianId

          await tx.leadAssignment.upsert({
            where: {
              leadId_department_userId: {
                leadId,
                department: LeadAssignmentDepartment.ELECTRICIAN,
                userId: leadElectricianId,
              },
            },
            create: {
              leadId,
              department: LeadAssignmentDepartment.ELECTRICIAN,
              userId: leadElectricianId,
              electricianRole: ElectricianAssignmentRole.LEAD,
              assignmentStatus: ElectricianAssignmentStatus.PENDING,
              assignedById: authResult.actorUserId,
            },
            update: {
              electricianRole: ElectricianAssignmentRole.LEAD,
              ...(alreadySameLead
                ? {}
                : {
                    assignmentStatus: ElectricianAssignmentStatus.PENDING,
                    assignedById: authResult.actorUserId,
                    acceptedAt: null,
                    notificationReceivedAt: null,
                  }),
            },
          })

          if (!alreadySameLead) {
            newlyAssignedLeadId = leadElectricianId
          }
        }
      } else {
        // Legacy userIds sync path (first user becomes LEAD, rest SUPPORT)
        const userIds: string[] = Array.isArray(body.userIds)
          ? body.userIds.filter(Boolean)
          : []
        const existingUserIds = new Set(
          existingLeadAssignments.map((a) => a.userId),
        )

        await tx.leadAssignment.deleteMany({
          where: {
            leadId,
            department: LeadAssignmentDepartment.ELECTRICIAN,
            ...(userIds.length > 0 ? { userId: { notIn: userIds } } : {}),
          },
        })

        for (let i = 0; i < userIds.length; i++) {
          const uid = userIds[i]
          const role =
            i === 0
              ? ElectricianAssignmentRole.LEAD
              : ElectricianAssignmentRole.SUPPORT
          const isNew = !existingUserIds.has(uid)

          await tx.leadAssignment.upsert({
            where: {
              leadId_department_userId: {
                leadId,
                department: LeadAssignmentDepartment.ELECTRICIAN,
                userId: uid,
              },
            },
            create: {
              leadId,
              department: LeadAssignmentDepartment.ELECTRICIAN,
              userId: uid,
              electricianRole: role,
              assignmentStatus: ElectricianAssignmentStatus.PENDING,
              assignedById: authResult.actorUserId,
            },
            update: {
              electricianRole: role,
            },
          })

          if (isNew && role === ElectricianAssignmentRole.LEAD) {
            newlyAssignedLeadId = uid
          }
        }
      }
    })

    if (newlyAssignedLeadId) {
      await notifyElectricianAssignment({
        userId: newlyAssignedLeadId,
        leadId,
        projectName: lead.name,
        role: 'LEAD',
        assignedByName: authResult.actor.fullName,
      })
    }

    const updatedAssignments = await prisma.leadAssignment.findMany({
      where: {
        leadId,
        department: LeadAssignmentDepartment.ELECTRICIAN,
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    })

    return NextResponse.json({
      success: true,
      data: updatedAssignments.map(formatElectricianAssignment),
      message: 'Lead Electrician updated successfully.',
    })
  } catch (error) {
    console.error('[PUT /api/lead/[id]/electricians]', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    )
  }
}

/**
 * POST /api/lead/[id]/electricians
 * Assigns an Electrician (defaults to LEAD; enforces single LEAD per project).
 * Body: { userId: string, role?: 'LEAD' | 'SUPPORT' }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    if (
      !canManageElectricians(
        authResult.actor.userDepartments ?? [],
        authResult.actorRoles ?? [],
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Only Electric Engineer, Project Coordinator, or Admin can assign Electricians',
        },
        { status: 403 },
      )
    }

    const { id: leadId } = await params
    const body = (await request.json().catch(() => ({}))) as {
      userId?: string
      role?: 'LEAD' | 'SUPPORT'
    }
    const userId = body.userId?.trim() || ''
    const role =
      body.role === 'SUPPORT'
        ? ElectricianAssignmentRole.SUPPORT
        : ElectricianAssignmentRole.LEAD

    if (!leadId || !userId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID and User ID are required' },
        { status: 400 },
      )
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, name: true },
    })
    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'Lead not found' },
        { status: 404 },
      )
    }

    if (role === ElectricianAssignmentRole.LEAD) {
      await prisma.leadAssignment.deleteMany({
        where: {
          leadId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
          OR: [
            { electricianRole: ElectricianAssignmentRole.LEAD },
            { electricianRole: null },
          ],
          userId: { not: userId },
        },
      })
    }

    const assignment = await prisma.leadAssignment.upsert({
      where: {
        leadId_department_userId: {
          leadId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
          userId,
        },
      },
      create: {
        leadId,
        department: LeadAssignmentDepartment.ELECTRICIAN,
        userId,
        electricianRole: role,
        assignmentStatus: ElectricianAssignmentStatus.PENDING,
        assignedById: authResult.actorUserId,
      },
      update: {
        electricianRole: role,
        assignmentStatus: ElectricianAssignmentStatus.PENDING,
        assignedById: authResult.actorUserId,
        acceptedAt: null,
        notificationReceivedAt: null,
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    })

    await notifyElectricianAssignment({
      userId,
      leadId,
      projectName: lead.name,
      role: role === ElectricianAssignmentRole.LEAD ? 'LEAD' : 'SUPPORT',
      assignedByName: authResult.actor.fullName,
    })

    return NextResponse.json({
      success: true,
      data: formatElectricianAssignment(assignment),
      message: 'Electrician assigned successfully.',
    })
  } catch (error) {
    console.error('[POST /api/lead/[id]/electricians]', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    )
  }
}

/**
 * DELETE /api/lead/[id]/electricians?userId=...
 * Removes an assigned Electrician from the project.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    if (
      !canManageElectricians(
        authResult.actor.userDepartments ?? [],
        authResult.actorRoles ?? [],
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Only Electric Engineer, Project Coordinator, or Admin can remove Electricians',
        },
        { status: 403 },
      )
    }

    const { id: leadId } = await params
    const url = new URL(request.url)
    let userId = url.searchParams.get('userId') || ''
    if (!userId) {
      const body = await request.json().catch(() => ({}))
      userId = typeof body?.userId === 'string' ? body.userId : ''
    }

    if (!leadId || !userId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID and User ID are required' },
        { status: 400 },
      )
    }

    await prisma.leadAssignment.deleteMany({
      where: {
        leadId,
        department: LeadAssignmentDepartment.ELECTRICIAN,
        userId,
      },
    })

    const remaining = await prisma.leadAssignment.findMany({
      where: {
        leadId,
        department: LeadAssignmentDepartment.ELECTRICIAN,
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    })

    return NextResponse.json({
      success: true,
      data: remaining.map(formatElectricianAssignment),
      message: 'Electrician removed from project.',
    })
  } catch (error) {
    console.error('[DELETE /api/lead/[id]/electricians]', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    )
  }
}
