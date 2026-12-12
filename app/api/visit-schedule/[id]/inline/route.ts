import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  ActivityType,
  LeadStage,
  LeadSubStatus,
  NotificationType,
  Prisma,
  ProjectStatus,
  VisitStatus,
  VisitType,
} from '@/generated/prisma/client'
import { canInlineEditVisitRecord } from '@/lib/visit-edit-policy'
import { logActivity } from '@/lib/activity-log-service'
import { normalizeDepartmentName } from '@/lib/department-normalization'

type RouteContext = { params: Promise<{ id: string }> }

type InlineUpdateBody = {
  clientName?: unknown
  clientPhone?: unknown
  location?: unknown
  scheduledAt?: unknown
  potentialFollowUpAt?: unknown
  projectSqft?: unknown
  projectStatus?: unknown
  visitFee?: unknown
  status?: unknown
  cancellationReason?: unknown
  assignedToId?: unknown
  notes?: unknown
}

function toTrimmedStringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function leadSubStatusFromVisitStatus(
  status: VisitStatus,
  currentStage: LeadStage,
  visitType: VisitType,
): { stage: LeadStage; subStatus: LeadSubStatus } | null {
  const visitStages = new Set<LeadStage>([
    LeadStage.VISIT_PHASE,
    LeadStage.PARTIAL_VISIT_PHASE,
    LeadStage.VISIT_SCHEDULED,
    LeadStage.VISIT_RESCHEDULED,
    LeadStage.VISIT_COMPLETED,
    LeadStage.VISIT_CANCELLED,
  ])
  if (!visitStages.has(currentStage)) return null
  const stage =
    currentStage === LeadStage.PARTIAL_VISIT_PHASE || visitType === VisitType.PARTIAL_WORK_VISIT
      ? LeadStage.PARTIAL_VISIT_PHASE
      : LeadStage.VISIT_PHASE
  if (status === VisitStatus.SCHEDULED) return { stage, subStatus: LeadSubStatus.VISIT_SCHEDULED }
  if (status === VisitStatus.COMPLETED) return { stage, subStatus: LeadSubStatus.VISIT_COMPLETED }
  if (status === VisitStatus.RESCHEDULED) return { stage, subStatus: LeadSubStatus.VISIT_RESCHEDULED }
  if (status === VisitStatus.POTENTIAL) return { stage, subStatus: LeadSubStatus.VISIT_RESCHEDULED }
  if (status === VisitStatus.CANCELLED) return { stage, subStatus: LeadSubStatus.VISIT_CANCELLED }
  return null
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireDatabaseRoles([], request)
    if (!authResult.ok) return authResult.response

    const { id: rawVisitId } = await context.params
    const visitId = typeof rawVisitId === 'string' ? rawVisitId.trim() : ''
    if (!visitId) {
      return NextResponse.json({ success: false, error: 'Invalid visit id' }, { status: 400 })
    }

    const actor = await prisma.user.findUnique({
      where: { id: authResult.actorUserId },
      select: {
        id: true,
        fullName: true,
        userDepartments: {
          select: { department: { select: { name: true } } },
        },
      },
    })

    if (!actor) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    const departments = new Set(
      actor.userDepartments
        .map((row) => normalizeDepartmentName(row.department.name) ?? row.department.name)
        .filter(Boolean),
    )
    const roleNames = new Set(authResult.actorRoles.map((r) => r.toUpperCase()))

    const isAdmin = departments.has('ADMIN') || roleNames.has('ADMIN')
    const isJrCrm = departments.has('JR_CRM') || roleNames.has('JR_CRM')
    const isVisitDepartment =
      departments.has('VISIT_TEAM') || departments.has('SPECIALIST_DESIGN_CONSULTANTS')

    const existing = await prisma.visit.findUnique({
      where: { id: visitId },
      select: {
        id: true,
        leadId: true,
        assignedToId: true,
        scheduledAt: true,
        potentialFollowUpAt: true,
        location: true,
        visitFee: true,
        projectSqft: true,
        projectStatus: true,
        status: true,
        visitType: true,
        notes: true,
        lead: {
          select: {
            id: true,
            name: true,
            phone: true,
            location: true,
            stage: true,
            subStatus: true,
          },
        },
      },
    })

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Visit not found' }, { status: 404 })
    }

    const permission = canInlineEditVisitRecord({
      isAdmin,
      isJrCrm,
      isVisitDepartment,
      leadStage: existing.lead.stage,
      leadSubStatus: existing.lead.subStatus,
    })

    if (!permission.allowed) {
      return NextResponse.json(
        { success: false, error: permission.reason || 'Not authorized to edit this visit' },
        { status: 403 },
      )
    }

    let body: InlineUpdateBody
    try {
      body = (await request.json()) as InlineUpdateBody
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
    }

    const leadUpdate: Prisma.LeadUpdateInput = {}
    const visitUpdate: Prisma.VisitUpdateInput = {}
    const changedFields: string[] = []

    if ('clientName' in body) {
      const name = toTrimmedStringOrNull(body.clientName)
      if (!name) {
        return NextResponse.json({ success: false, error: 'Client name cannot be empty' }, { status: 400 })
      }
      if (name !== existing.lead.name) {
        leadUpdate.name = name
        changedFields.push('clientName')
      }
    }

    if ('clientPhone' in body) {
      const phone = toTrimmedStringOrNull(body.clientPhone)
      if (phone !== existing.lead.phone) {
        leadUpdate.phone = phone
        changedFields.push('clientPhone')
      }
    }

    if ('location' in body) {
      const location = toTrimmedStringOrNull(body.location)
      if (!location) {
        return NextResponse.json({ success: false, error: 'Location cannot be empty' }, { status: 400 })
      }
      if (location !== existing.location) {
        visitUpdate.location = location
        leadUpdate.location = location
        changedFields.push('location')
      }
    }

    if ('scheduledAt' in body) {
      const rawDate = toTrimmedStringOrNull(body.scheduledAt)
      if (!rawDate) {
        return NextResponse.json({ success: false, error: 'Scheduled date/time is required' }, { status: 400 })
      }
      const parsedDate = new Date(rawDate)
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ success: false, error: 'Invalid scheduled date/time' }, { status: 400 })
      }
      if (parsedDate.getTime() !== existing.scheduledAt.getTime()) {
        visitUpdate.scheduledAt = parsedDate
        changedFields.push('scheduledAt')
      }
    }

    let shouldResetPotentialNotifications = false

    if ('potentialFollowUpAt' in body) {
      const rawFollowUp = toTrimmedStringOrNull(body.potentialFollowUpAt)
      if (!rawFollowUp) {
        if (existing.potentialFollowUpAt !== null) {
          visitUpdate.potentialFollowUpAt = null
          changedFields.push('potentialFollowUpAt')
          shouldResetPotentialNotifications = true
        }
      } else {
        const parsedFollowUp = new Date(rawFollowUp)
        if (Number.isNaN(parsedFollowUp.getTime())) {
          return NextResponse.json({ success: false, error: 'Invalid follow-up date' }, { status: 400 })
        }
        if (
          !existing.potentialFollowUpAt ||
          parsedFollowUp.getTime() !== existing.potentialFollowUpAt.getTime()
        ) {
          visitUpdate.potentialFollowUpAt = parsedFollowUp
          changedFields.push('potentialFollowUpAt')
          shouldResetPotentialNotifications = true
        }
      }
    }

    if ('projectSqft' in body) {
      if (body.projectSqft === null || body.projectSqft === '') {
        if (existing.projectSqft !== null) {
          visitUpdate.projectSqft = null
          changedFields.push('projectSqft')
        }
      } else {
        const sqft = Number(body.projectSqft)
        if (!Number.isFinite(sqft) || sqft < 0) {
          return NextResponse.json({ success: false, error: 'Project sqft must be a non-negative number' }, { status: 400 })
        }
        if (sqft !== existing.projectSqft) {
          visitUpdate.projectSqft = sqft
          changedFields.push('projectSqft')
        }
      }
    }

    if ('projectStatus' in body) {
      const rawStatus = toTrimmedStringOrNull(body.projectStatus)
      if (!rawStatus || rawStatus === 'NONE') {
        if (existing.projectStatus !== null) {
          visitUpdate.projectStatus = null
          changedFields.push('projectStatus')
        }
      } else {
        const normalized = rawStatus.toUpperCase()
        if (!Object.values(ProjectStatus).includes(normalized as ProjectStatus)) {
          return NextResponse.json({ success: false, error: 'Invalid project status' }, { status: 400 })
        }
        if (normalized !== existing.projectStatus) {
          visitUpdate.projectStatus = normalized as ProjectStatus
          changedFields.push('projectStatus')
        }
      }
    }

    if ('visitFee' in body) {
      if (body.visitFee === null || body.visitFee === '') {
        if (existing.visitFee !== 0) {
          visitUpdate.visitFee = 0
          changedFields.push('visitFee')
        }
      } else {
        const fee = Number(body.visitFee)
        if (!Number.isFinite(fee) || fee < 0) {
          return NextResponse.json({ success: false, error: 'Visit fee must be a non-negative number' }, { status: 400 })
        }
        if (fee !== existing.visitFee) {
          visitUpdate.visitFee = fee
          changedFields.push('visitFee')
        }
      }
    }

    if ('status' in body) {
      const rawVisitStatus = toTrimmedStringOrNull(body.status)
      if (!rawVisitStatus || !Object.values(VisitStatus).includes(rawVisitStatus as VisitStatus)) {
        return NextResponse.json({ success: false, error: 'Invalid visit status' }, { status: 400 })
      }
      const nextStatus = rawVisitStatus as VisitStatus
      if (nextStatus !== existing.status) {
        if (nextStatus === VisitStatus.COMPLETED && !isAdmin && !isVisitDepartment) {
          return NextResponse.json(
            {
              success: false,
              error: 'Jr. CRM cannot mark a visit as Completed. Only Visit Team or Admin can complete visits.',
            },
            { status: 403 },
          )
        }

        if (nextStatus === VisitStatus.RESCHEDULED) {
          const rawNewDate = toTrimmedStringOrNull(body.scheduledAt)
          if (!rawNewDate || Number.isNaN(new Date(rawNewDate).getTime())) {
            return NextResponse.json(
              { success: false, error: 'A new visit date & time is required to reschedule a visit.' },
              { status: 400 },
            )
          }
        }

        if (nextStatus === VisitStatus.CANCELLED) {
          const reason = toTrimmedStringOrNull(body.cancellationReason)
          if (!reason) {
            return NextResponse.json(
              { success: false, error: 'A cancellation reason is required to cancel a visit.' },
              { status: 400 },
            )
          }
          const cancelNote = `Cancelled Reason: ${reason}`
          visitUpdate.notes = existing.notes
            ? `${existing.notes}\n${cancelNote}`
            : cancelNote
          changedFields.push('cancellationReason')
        }

        if (nextStatus === VisitStatus.POTENTIAL) {
          const rawFollowUp = toTrimmedStringOrNull(body.potentialFollowUpAt)
          if (!rawFollowUp || Number.isNaN(new Date(rawFollowUp).getTime())) {
            return NextResponse.json(
              { success: false, error: 'A follow-up date is required when marking a visit as Potential.' },
              { status: 400 },
            )
          }
        }

        visitUpdate.status = nextStatus
        changedFields.push('status')
        if (nextStatus !== VisitStatus.POTENTIAL && existing.potentialFollowUpAt !== null) {
          visitUpdate.potentialFollowUpAt = null
          shouldResetPotentialNotifications = true
        }
        const leadWorkflow = leadSubStatusFromVisitStatus(
          nextStatus,
          existing.lead.stage,
          existing.visitType,
        )
        if (leadWorkflow) {
          leadUpdate.stage = leadWorkflow.stage
          leadUpdate.subStatus = leadWorkflow.subStatus
        }
      }
    }

    if ('assignedToId' in body) {
      const assigneeId = toTrimmedStringOrNull(body.assignedToId)
      if (!assigneeId || assigneeId === 'UNASSIGNED') {
        if (existing.assignedToId !== null) {
          visitUpdate.assignedTo = { disconnect: true }
          changedFields.push('assignedToId')
        }
      } else if (assigneeId !== existing.assignedToId) {
        const userExists = await prisma.user.findUnique({
          where: { id: assigneeId },
          select: { id: true },
        })
        if (!userExists) {
          return NextResponse.json({ success: false, error: 'Selected assignee not found' }, { status: 404 })
        }
        visitUpdate.assignedTo = { connect: { id: assigneeId } }
        changedFields.push('assignedToId')
      }
    }

    if ('notes' in body) {
      const notes = toTrimmedStringOrNull(body.notes)
      if (notes !== existing.notes) {
        visitUpdate.notes = notes
        changedFields.push('notes')
      }
    }

    if (changedFields.length === 0) {
      return NextResponse.json({
        success: true,
        data: existing,
        message: 'No changes detected',
      })
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(leadUpdate).length > 0) {
        await tx.lead.update({
          where: { id: existing.leadId },
          data: leadUpdate,
        })
      }

      const updatedVisit = await tx.visit.update({
        where: { id: existing.id },
        data: visitUpdate,
        select: {
          id: true,
          leadId: true,
          assignedToId: true,
          scheduledAt: true,
          potentialFollowUpAt: true,
          visitFee: true,
          status: true,
          visitType: true,
          projectSqft: true,
          projectStatus: true,
          location: true,
          notes: true,
          lead: {
            select: {
              id: true,
              name: true,
              phone: true,
              location: true,
              stage: true,
              subStatus: true,
            },
          },
          assignedTo: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
            },
          },
        },
      })

      await logActivity(tx, {
        leadId: existing.leadId,
        userId: actor.id,
        type: ActivityType.VISIT_SCHEDULED,
        description: `${actor.fullName} updated visit sheet fields (${changedFields.join(', ')})`,
      })

      if (shouldResetPotentialNotifications) {
        await tx.notification.deleteMany({
          where: {
            visitId: existing.id,
            type: NotificationType.VISIT_POTENTIAL_FOLLOWUP,
          },
        })
      }

      return updatedVisit
    })

    return NextResponse.json({ success: true, data: updated })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        { success: false, error: 'Phone number already belongs to another lead' },
        { status: 400 },
      )
    }
    console.error('Error inline-updating visit:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to save inline edit' },
      { status: 500 },
    )
  }
}
