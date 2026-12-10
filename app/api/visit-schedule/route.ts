import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireDatabaseRoles } from '@/lib/authz';
import { ActivityType, LeadAssignmentDepartment, LeadStage, Prisma, VisitStatus, VisitType } from '@/generated/prisma/client';
import { hasVisitTeamLeadershipRole } from '@/lib/visit-team-roles';
import { hasJrArchitectureLeaderRole } from '@/lib/jr-architecture-roles';

function toOptionalString(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toVisitStatus(value: string | null): VisitStatus | null {
  if (!value) return null;
  return Object.values(VisitStatus).includes(value as VisitStatus)
    ? (value as VisitStatus)
    : null;
}

//Get function - 

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireDatabaseRoles([], request);
    if (!authResult.ok) {
      return authResult.response;
    }

    const actor = await prisma.user.findUnique({
      where: { id: authResult.actorUserId },
      select: {
        id: true,
        userDepartments: {
          select: {
            department: { select: { name: true } },
          },
        },
      },
    });

    const departmentNames = new Set(
      (actor?.userDepartments ?? []).map((row) => row.department.name),
    );
    const isAdmin = departmentNames.has('ADMIN');
    const isSpecialistDesignConsultant = departmentNames.has('SPECIALIST_DESIGN_CONSULTANTS');
    const isVisitTeam = departmentNames.has('VISIT_TEAM');
    const isVisitDepartment = isVisitTeam || isSpecialistDesignConsultant;
    const isJuniorCrm = departmentNames.has('JR_CRM');
    const isSeniorCrm = departmentNames.has('SR_CRM');
    const isVisitTeamLeader = hasVisitTeamLeadershipRole(authResult.actorRoles);
    const isJrArchitect = departmentNames.has('JR_ARCHITECT');
    const isJrArchitectLeader = isJrArchitect && hasJrArchitectureLeaderRole(authResult.actorRoles);

    if (!isAdmin && !isVisitDepartment && !isJuniorCrm && !isSeniorCrm && !isJrArchitectLeader) {
      return NextResponse.json(
        { success: false, error: 'Not authorized to view visit schedules' },
        { status: 403 },
      );
    }

    const leadId = toOptionalString(request.nextUrl.searchParams.get('leadId'));
    const assignedToId = toOptionalString(request.nextUrl.searchParams.get('assignedToId'));
    const mode = toOptionalString(request.nextUrl.searchParams.get('mode'));
    const scope = toOptionalString(request.nextUrl.searchParams.get('scope'));
    const accessContext = toOptionalString(request.nextUrl.searchParams.get('accessContext'));
    const statusParam = toOptionalString(request.nextUrl.searchParams.get('status'));
    const status = toVisitStatus(statusParam);
    const requiresVisitTeamLeader = scope === 'all' && accessContext === 'queue';
    const isGlobalVisitDashboardScope = scope === 'dashboard' && (isAdmin || (isVisitTeam && !isSpecialistDesignConsultant));
    const shouldRestrictToSeniorCrmLeads =
      isSeniorCrm && (scope === 'sr-assigned' || (!isAdmin && !isJuniorCrm && !isVisitTeam));
    if (isVisitTeam && requiresVisitTeamLeader && !isVisitTeamLeader) {
      return NextResponse.json(
        { success: false, error: 'Only visit team leaders can access visit schedule queue' },
        { status: 403 },
      );
    }

    const visitTypeParam = toOptionalString(request.nextUrl.searchParams.get('visitType'));
    const isNotScheduledFilter = statusParam === 'NOT_SCHEDULED';

    if (statusParam && !status && !isNotScheduledFilter) {
      return NextResponse.json({ success: false, error: 'Invalid visit status filter' }, { status: 400 });
    }

    const visits = isNotScheduledFilter ? [] : await prisma.visit.findMany({
      where: {
        ...(leadId ? { leadId } : {}),
        ...(shouldRestrictToSeniorCrmLeads
          ? {
              lead: {
                assignments: {
                  some: {
                    department: LeadAssignmentDepartment.SR_CRM,
                    userId: authResult.actorUserId,
                  },
                },
              },
              ...(assignedToId ? { assignedToId } : {}),
            }
          : isGlobalVisitDashboardScope
            ? {}
            : isAdmin || isJuniorCrm || isJrArchitectLeader || (isSpecialistDesignConsultant && (scope === 'all' || accessContext === 'queue'))
            ? assignedToId
              ? { assignedToId }
              : {}
            : scope === 'all' && !isSpecialistDesignConsultant
              ? assignedToId
                ? { assignedToId }
                : {}
              : mode === 'support'
              ? { supportAssignments: { some: { supportUserId: authResult.actorUserId } } }
              : mode === 'lead'
                ? { assignedToId: authResult.actorUserId }
                : {
                    OR: [
                      { assignedToId: authResult.actorUserId },
                      { supportAssignments: { some: { supportUserId: authResult.actorUserId } } },
                    ],
                  }),
        ...(status ? { status } : {}),
        ...(visitTypeParam === 'NORMAL'
          ? { visitType: { not: VisitType.PARTIAL_WORK_VISIT } }
          : visitTypeParam === 'PARTIAL_WORK_VISIT'
            ? { visitType: VisitType.PARTIAL_WORK_VISIT }
            : isSpecialistDesignConsultant
              ? { visitType: VisitType.PARTIAL_WORK_VISIT }
              : isVisitTeam && !isAdmin
                ? { visitType: { not: VisitType.PARTIAL_WORK_VISIT } }
                : visitTypeParam && Object.values(VisitType).includes(visitTypeParam as VisitType)
                  ? { visitType: visitTypeParam as VisitType }
                  : {}),
      },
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
        createdById: true,
        createdAt: true,
        updatedAt: true,
        lead: {
          select: {
            id: true,
            name: true,
            phone: true,
            location: true,
            stage: true,
            subStatus: true,
            assignments: {
              where: {
                department: {
                  in: [LeadAssignmentDepartment.SR_CRM, LeadAssignmentDepartment.QUOTATION],
                },
              },
              select: {
                id: true,
                department: true,
                user: { select: { id: true, fullName: true, email: true } },
              },
            },
          },
        },
        assignedTo: { select: { id: true, fullName: true, email: true, phone: true } },
        createdBy: { select: { id: true, fullName: true } },
        visitPayments: {
          select: {
            id: true,
            amount: true,
            date: true,
          },
        },
        supportAssignments: {
          select: {
            id: true,
            supportUserId: true,
            createdAt: true,
            supportUser: { select: { id: true, fullName: true, email: true } },
            result: { select: { id: true, completedAt: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        supportResults: {
          select: {
            id: true,
            visitId: true,
            supportAssignmentId: true,
            supportUserId: true,
            clientName: true,
            projectArea: true,
            projectStatus: true,
            extraConcern: true,
            completedAt: true,
            supportUser: { select: { id: true, fullName: true, email: true } },
            files: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { completedAt: 'desc' },
        },
        result: {
          select: {
            id: true,
            visitId: true,
            summary: true,
            measurements: true,
            clientMood: true,
            clientPotentiality: true,
            projectType: true,
            clientPersonality: true,
            budgetRange: true,
            timelineUrgency: true,
            stylePreference: true,
            completedAt: true,
            files: {
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        updateRequests: {
          where: { status: 'PENDING' },
          select: {
            id: true,
            visitId: true,
            type: true,
            status: true,
            reason: true,
            requestedScheduleAt: true,
            requestedById: true,
            resolvedById: true,
            createdAt: true,
            resolvedAt: true,
            requestedBy: { select: { id: true, fullName: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { scheduledAt: 'desc' },
    });

    const normalizedVisits = visits.map((visit) => {
      const totalPaid = visit.visitPayments.reduce((sum, p) => sum + p.amount, 0)
      return {
        ...visit,
        feeIsPaid: visit.visitFee > 0 && totalPaid >= visit.visitFee,
        feeIsPartiallyPaid: visit.visitFee > 0 && totalPaid > 0 && totalPaid < visit.visitFee,
        feePaidAmount: totalPaid,
        isUnscheduledLead: false,
      }
    })

    // For Partial Visits (Special Design Consultants), also include unscheduled partial leads
    let unscheduledVisits: Array<Record<string, unknown>> = []
    if (
      (!status || isNotScheduledFilter) &&
      (isSpecialistDesignConsultant || visitTypeParam === VisitType.PARTIAL_WORK_VISIT)
    ) {
      const allVisits = await prisma.visit.findMany({
        select: { leadId: true },
        distinct: ['leadId'],
      })
      const existingLeadIdsWithAnyVisit = new Set(allVisits.map((v) => v.leadId))

      const partialLeadFilter: Prisma.LeadWhereInput = {
        OR: [
          { stage: { in: [LeadStage.PARTIAL_VISIT_PHASE, LeadStage.PARTIAL_QUOTATION_PHASE] } },
          {
            assignments: {
              some: {
                department: LeadAssignmentDepartment.SPECIALIST_DESIGN_CONSULTANTS,
              },
            },
          },
          {
            visits: {
              some: {
                visitType: VisitType.PARTIAL_WORK_VISIT,
              },
            },
          },
        ],
      }

      const unscheduledLeads = await prisma.lead.findMany({
        where: {
          ...(leadId ? { id: leadId } : {}),
          id: { notIn: Array.from(existingLeadIdsWithAnyVisit) },
          ...partialLeadFilter,
          ...(isAdmin
            ? {}
            : {
                OR: [
                  {
                    assignments: {
                      some: {
                        userId: authResult.actorUserId,
                        department: LeadAssignmentDepartment.SPECIALIST_DESIGN_CONSULTANTS,
                      },
                    },
                  },
                  {
                    activities: {
                      some: {
                        type: ActivityType.LEAD_CREATED,
                        userId: authResult.actorUserId,
                      },
                    },
                  },
                  { assignedTo: authResult.actorUserId },
                ],
              }),
        },
        select: {
          id: true,
          name: true,
          phone: true,
          location: true,
          budget: true,
          stage: true,
          subStatus: true,
          created_at: true,
          updated_at: true,
          assignee: { select: { id: true, fullName: true, email: true, phone: true } },
        },
        orderBy: { created_at: 'desc' },
      })

      unscheduledVisits = unscheduledLeads.map((uLead) => ({
        id: `unscheduled-${uLead.id}`,
        leadId: uLead.id,
        assignedToId: authResult.actorUserId,
        scheduledAt: uLead.created_at.toISOString(),
        visitFee: 0,
        status: 'NOT_SCHEDULED',
        visitType: VisitType.PARTIAL_WORK_VISIT,
        projectSqft: null,
        projectStatus: null,
        location: uLead.location ?? '',
        notes: null,
        createdById: authResult.actorUserId,
        createdAt: uLead.created_at,
        updatedAt: uLead.updated_at,
        lead: {
          id: uLead.id,
          name: uLead.name,
          phone: uLead.phone ?? '',
          location: uLead.location,
          budget: uLead.budget,
          stage: uLead.stage,
          subStatus: uLead.subStatus,
          assignments: [],
        },
        assignedTo: uLead.assignee ?? {
          id: authResult.actorUserId,
          fullName: authResult.actor.fullName ?? 'Specialist Design Consultant',
          email: authResult.actor.email ?? '',
          phone: null,
        },
        createdBy: {
          id: authResult.actorUserId,
          fullName: authResult.actor.fullName ?? 'Specialist Design Consultant',
        },
        visitPayments: [],
        supportAssignments: [],
        supportResults: [],
        result: null,
        updateRequests: [],
        feeIsPaid: false,
        feeIsPartiallyPaid: false,
        feePaidAmount: 0,
        isUnscheduledLead: true,
      }))
    }

    const allVisits = isNotScheduledFilter
      ? unscheduledVisits
      : [...unscheduledVisits, ...normalizedVisits]

    return NextResponse.json({ success: true, data: allVisits });
  } catch (error) {
    console.error('[visit-schedule][GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch visit schedules' }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: 'GET, OPTIONS',
    },
  });
}
