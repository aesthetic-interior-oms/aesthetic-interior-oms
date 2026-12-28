import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { LeadAssignmentDepartment, LeadStage } from '@/generated/prisma/client'
import { getDepartmentNameAliases } from '@/lib/department-normalization'
import { getSavedProjectClientsList } from '@/lib/conveyance-project-clients-server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/admin/site-work-list
 * Returns all ongoing site-work projects (same criteria visible to Project Coordinator
 * once site work starts), along with assigned team members and eligible Electric Engineers.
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

    if (!isAdmin && !isPc) {
      return NextResponse.json(
        { success: false, error: 'Access denied' },
        { status: 403 },
      )
    }

    const ongoingCondition = {
      OR: [
        { isSiteWorkActive: true },
        { siteWorkRequests: { some: { status: 'ACCEPTED' as const } } },
        {
          stage: {
            in: [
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
      stage: {
        notIn: [LeadStage.CLOSED, LeadStage.VISIT_CANCELLED],
      },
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

    const electricEngineerAliases = getDepartmentNameAliases('ELECTRIC_ENGINEER')

    const [leads, electricEngineersList, tempProjectClients] = await Promise.all([
      prisma.lead.findMany({
        where: {
          AND: [agreementFilter, ongoingCondition, { isSiteWorkDisabled: false }],
        },
        select: {
          id: true,
          name: true,
          location: true,
          phone: true,
          stage: true,
          subStatus: true,
          agreementType: true,
          agreementValue: true,
          agreementSqft: true,
          budget: true,
          created_at: true,
          updated_at: true,
          isSiteWorkActive: true,
          siteWorkStartedAt: true,
          siteWorkRequests: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              note: true,
              createdAt: true,
            },
          },
          assignments: {
            where: {
              department: {
                in: [
                  LeadAssignmentDepartment.PROJECT_COORDINATOR,
                  LeadAssignmentDepartment.SITE_ENGINEER,
                  LeadAssignmentDepartment.ELECTRIC_ENGINEER,
                  LeadAssignmentDepartment.ELECTRICIAN,
                  LeadAssignmentDepartment.SR_CRM,
                ],
              },
            },
            select: {
              id: true,
              department: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  phone: true,
                },
              },
            },
          },
          siteDeliveryLogs: {
            select: {
              id: true,
              deliveryDate: true,
              condition: true,
            },
            orderBy: { deliveryDate: 'desc' },
          },
          purchaseOrders: {
            select: {
              id: true,
              status: true,
              totalAmount: true,
            },
          },
        },
        orderBy: [{ siteWorkStartedAt: 'desc' }, { updated_at: 'desc' }],
      }),
      prisma.user.findMany({
        where: {
          isActive: true,
          userDepartments: {
            some: {
              department: {
                name: {
                  in: electricEngineerAliases,
                },
              },
            },
          },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          leadAssignments: {
            where: {
              department: LeadAssignmentDepartment.ELECTRIC_ENGINEER,
            },
            select: { id: true },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
      getSavedProjectClientsList(),
    ])

    const tempProjectsByLeadId = new Map<
      string,
      Array<{ id: string; projectName: string; clientName: string; linkedAt: string | null }>
    >()
    for (const item of tempProjectClients) {
      if (!item.linkedLeadId) continue
      const existing = tempProjectsByLeadId.get(item.linkedLeadId) ?? []
      existing.push({
        id: item.id,
        projectName: item.projectName,
        clientName: item.clientName,
        linkedAt: item.linkedAt ?? null,
      })
      tempProjectsByLeadId.set(item.linkedLeadId, existing)
    }

    let activeSiteWorkCount = 0
    let inExecutionCount = 0
    let unassignedElectricEngineerCount = 0

    const projects = leads.map((lead) => {
      const assignedProjectCoordinator =
        lead.assignments.find(
          (a) => a.department === LeadAssignmentDepartment.PROJECT_COORDINATOR,
        )?.user ?? null
      const assignedSrCrm =
        lead.assignments.find(
          (a) => a.department === LeadAssignmentDepartment.SR_CRM,
        )?.user ?? null
      const assignedSiteEngineers = lead.assignments
        .filter((a) => a.department === LeadAssignmentDepartment.SITE_ENGINEER)
        .map((a) => a.user)
      const assignedElectricEngineers = lead.assignments
        .filter((a) => a.department === LeadAssignmentDepartment.ELECTRIC_ENGINEER)
        .map((a) => a.user)
      const assignedElectricians = lead.assignments
        .filter((a) => a.department === LeadAssignmentDepartment.ELECTRICIAN)
        .map((a) => a.user)

      if (lead.isSiteWorkActive) activeSiteWorkCount++
      if (lead.stage === LeadStage.SITE_EXECUTION) inExecutionCount++
      if (assignedElectricEngineers.length === 0) unassignedElectricEngineerCount++

      const deliveries = lead.siteDeliveryLogs || []
      const deliveryIssues = deliveries.filter(
        (d) =>
          d.condition === 'PARTIAL' ||
          d.condition === 'DAMAGED' ||
          d.condition === 'REJECTED',
      ).length

      const totalPOs = lead.purchaseOrders.length
      const totalAmount = lead.purchaseOrders.reduce(
        (sum, po) => sum + (Number(po.totalAmount) || 0),
        0,
      )

      return {
        id: lead.id,
        name: lead.name,
        location: lead.location,
        phone: lead.phone,
        stage: lead.stage,
        subStatus: lead.subStatus,
        agreementType: lead.agreementType,
        agreementValue: lead.agreementValue,
        agreementSqft: lead.agreementSqft,
        budget: lead.budget,
        created_at: lead.created_at,
        updated_at: lead.updated_at,
        isSiteWorkActive: lead.isSiteWorkActive,
        siteWorkStartedAt: lead.siteWorkStartedAt,
        latestSiteWorkRequest: lead.siteWorkRequests?.[0] ?? null,
        assignedProjectCoordinator,
        assignedSrCrm,
        assignedSiteEngineers,
        assignedElectricEngineers,
        assignedElectricians,
        deliveriesSummary: {
          total: deliveries.length,
          issues: deliveryIssues,
          latestDate: deliveries.length > 0 ? deliveries[0].deliveryDate : null,
        },
        purchasedSummary: {
          totalPOs,
          totalAmount,
        },
        linkedTempProjects: tempProjectsByLeadId.get(lead.id) ?? [],
      }
    })

    const electricEngineers = electricEngineersList.map((ee) => ({
      id: ee.id,
      fullName: ee.fullName,
      email: ee.email,
      phone: ee.phone,
      activeProjectsCount: ee.leadAssignments.length,
    }))

    return NextResponse.json({
      success: true,
      data: {
        projects,
        electricEngineers,
        summary: {
          totalProjects: projects.length,
          activeSiteWorkCount,
          inExecutionCount,
          unassignedElectricEngineerCount,
        },
      },
    })
  } catch (error) {
    console.error('[admin/site-work-list][GET]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to load site work list' },
      { status: 500 },
    )
  }
}
