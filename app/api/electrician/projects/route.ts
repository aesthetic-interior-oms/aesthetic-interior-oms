import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { LeadAssignmentDepartment, LeadStage } from '@/generated/prisma/client'

export const dynamic = 'force-dynamic'

/**
 * GET /api/electrician/projects
 * Returns active site projects assigned to the logged-in electrician.
 * Admin, Project Coordinator, and Electric Engineer can view all active site projects.
 */
export async function GET() {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const actorDepartments = new Set(
      (authResult.actor.userDepartments ?? []).map((d: unknown) =>
        typeof d === 'string' ? d.trim().toUpperCase().replace(/\s+/g, '_') : '',
      ),
    )
    const actorRoles = authResult.actorRoles ?? []
    const isAdmin =
      actorDepartments.has('ADMIN') ||
      actorRoles.some((r) => r.toUpperCase() === 'ADMIN')
    const isPc =
      actorDepartments.has('PROJECT_COORDINATOR') ||
      actorDepartments.has('PROJECT_CORDINATOR') ||
      actorRoles.some((r) => r.toUpperCase().includes('PROJECT_COORDINATOR'))
    const isElectricEngineer =
      actorDepartments.has('ELECTRIC_ENGINEER') ||
      actorDepartments.has('ELECTRICAL_ENGINEER') ||
      actorRoles.some((r) => r.toUpperCase().includes('ELECTRIC_ENGINEER'))

    const canViewAll = isAdmin || isPc || isElectricEngineer

    // Match the same ongoing site project criteria used by /api/electric-engineer/projects
    // so every project an electrician can be assigned to is visible to them.
    const ongoingCondition = {
      OR: [
        { isSiteWorkActive: true },
        { siteWorkRequests: { some: { status: 'ACCEPTED' as const } } },
        {
          stage: {
            in: [
              LeadStage.CONVERSION,
              LeadStage.SITE_EXECUTION,
              LeadStage.QUALITY_CHECK,
              LeadStage.HANDOVER,
            ],
          },
        },
        { siteDeliveryLogs: { some: {} } },
      ],
    }

    const agreementFilter = {
      OR: [
        { stage: LeadStage.CONVERSION },
        {
          stage: {
            in: [
              LeadStage.PROJECT_SETUP,
              LeadStage.MATERIAL_PLANNING,
              LeadStage.PROCUREMENT,
              LeadStage.SITE_EXECUTION,
              LeadStage.QUALITY_CHECK,
              LeadStage.HANDOVER,
            ],
          },
        },
        { agreementType: { not: null } },
        { agreementValue: { gt: 0 } },
      ],
    }

    const projects = await prisma.lead.findMany({
      where: {
        isSiteWorkDisabled: false,
        stage: {
          notIn: [LeadStage.CLOSED, LeadStage.VISIT_CANCELLED],
        },
        ...(canViewAll
          ? {
              AND: [agreementFilter, ongoingCondition],
            }
          : {
              AND: [
                {
                  OR: [
                    {
                      assignments: {
                        some: {
                          userId: authResult.actorUserId,
                          department: LeadAssignmentDepartment.ELECTRICIAN,
                        },
                      },
                    },
                    {
                      electricianSupportLogs: {
                        some: {
                          electricianId: authResult.actorUserId,
                        },
                      },
                    },
                    {
                      AND: [
                        agreementFilter,
                        ongoingCondition,
                        {
                          OR: [
                            { assignments: { some: { userId: authResult.actorUserId } } },
                            { assignedTo: authResult.actorUserId },
                            { primaryOwnerUserId: authResult.actorUserId },
                            { phaseTasks: { some: { assigneeUserId: authResult.actorUserId } } },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            }),
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        name: true,
        location: true,
        phone: true,
        stage: true,
        subStatus: true,
        budget: true,
        created_at: true,
      },
    })

    return NextResponse.json({ success: true, data: { projects } })
  } catch (error) {
    console.error('[electrician/projects][GET]', error)
    return NextResponse.json({ success: false, error: 'Failed to load projects' }, { status: 500 })
  }
}
