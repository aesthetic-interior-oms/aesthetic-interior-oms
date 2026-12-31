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

/**
 * GET /api/lead/[id]/electricians/support
 * Returns all support electrician visit logs for a project.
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

    const logs = await prisma.electricianSupportLog.findMany({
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
    })

    return NextResponse.json({ success: true, data: logs })
  } catch (error) {
    console.error('[GET /api/lead/[id]/electricians/support]', error)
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
 * POST /api/lead/[id]/electricians/support
 * Logs a support electrician visit/assignment for a project with date & time present.
 * Body: { electricianId: string, presentAt: string, notes?: string }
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
            'Only Electric Engineer, Project Coordinator, or Admin can assign Support Electricians',
        },
        { status: 403 },
      )
    }

    const { id: leadId } = await params
    const body = (await request.json().catch(() => ({}))) as {
      electricianId?: string
      presentAt?: string
      notes?: string
    }

    const electricianId = body.electricianId?.trim() || ''
    const presentAtRaw = body.presentAt?.trim() || ''
    const notes = body.notes?.trim() || null

    if (!leadId || !electricianId || !presentAtRaw) {
      return NextResponse.json(
        {
          success: false,
          error: 'Project, Support Electrician, and Date/Time Present are required',
        },
        { status: 400 },
      )
    }

    const presentAt = new Date(presentAtRaw)
    if (Number.isNaN(presentAt.getTime())) {
      return NextResponse.json(
        { success: false, error: 'Invalid presentAt date/time' },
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

    const existingLeadRole = await prisma.leadAssignment.findUnique({
      where: {
        leadId_department_userId: {
          leadId,
          department: LeadAssignmentDepartment.ELECTRICIAN,
          userId: electricianId,
        },
      },
      select: { id: true, electricianRole: true },
    })

    if (existingLeadRole?.electricianRole === ElectricianAssignmentRole.LEAD) {
      return NextResponse.json(
        {
          success: false,
          error:
            'This electrician is already the Lead Electrician for this project.',
        },
        { status: 400 },
      )
    }

    const supportLog = await prisma.$transaction(async (tx) => {
      if (!existingLeadRole) {
        await tx.leadAssignment.create({
          data: {
            leadId,
            department: LeadAssignmentDepartment.ELECTRICIAN,
            userId: electricianId,
            electricianRole: ElectricianAssignmentRole.SUPPORT,
            assignmentStatus: ElectricianAssignmentStatus.PENDING,
            assignedById: authResult.actorUserId,
          },
        })
      }

      return tx.electricianSupportLog.create({
        data: {
          leadId,
          electricianId,
          assignedById: authResult.actorUserId,
          assignedAt: new Date(),
          presentAt,
          status: ElectricianAssignmentStatus.PENDING,
          notes,
        },
        include: {
          electrician: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          assignedBy: {
            select: { id: true, fullName: true },
          },
        },
      })
    })

    await notifyElectricianAssignment({
      userId: electricianId,
      leadId,
      projectName: lead.name,
      role: 'SUPPORT',
      presentAt,
      assignedByName: authResult.actor.fullName,
    })

    return NextResponse.json(
      {
        success: true,
        data: supportLog,
        message: 'Support electrician assigned and logged.',
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[POST /api/lead/[id]/electricians/support]', error)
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
 * DELETE /api/lead/[id]/electricians/support?logId=...
 * Deletes a support electrician log entry.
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
            'Only Electric Engineer, Project Coordinator, or Admin can remove support logs',
        },
        { status: 403 },
      )
    }

    const { id: leadId } = await params
    const url = new URL(request.url)
    const logId = url.searchParams.get('logId')?.trim() || ''

    if (!leadId || !logId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID and Log ID are required' },
        { status: 400 },
      )
    }

    await prisma.electricianSupportLog.deleteMany({
      where: { id: logId, leadId },
    })

    return NextResponse.json({
      success: true,
      message: 'Support electrician log removed.',
    })
  } catch (error) {
    console.error('[DELETE /api/lead/[id]/electricians/support]', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    )
  }
}
