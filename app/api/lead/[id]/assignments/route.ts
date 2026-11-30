import prisma from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';
import { requireDatabaseRoles } from '@/lib/authz';
import { logUserAssigned } from '@/lib/activity-log-service';
import { autoCompletePendingFollowups } from '@/lib/followup-auto-complete';
import { sendPushToUser } from '@/lib/fcm-service';
import {
  LeadAssignmentDepartment,
  LeadPhaseTaskStatus,
  LeadPhaseType,
  LeadPrimaryOwnerDepartment,
  LeadStage,
  VisitStatus,
} from '@/generated/prisma/client';
import { normalizeDepartmentName } from '@/lib/department-normalization';

export const runtime = 'nodejs';
export const preferredRegion = 'sin1';

const debugLog = (...args: unknown[]) => {
  if (process.env.NODE_ENV !== 'production') {
    // console.log(...args);
  }
  void args;
};

const BOQ_FLOW_SUBSTATUSES = new Set([
  'BOQ_ASSIGNED',
  'BOQ_WORKING',
  'BOQ_COMPLETED',
  'BOQ_CORRECTION',
]);

const DEPARTMENT_MEMBERSHIP_ALIASES: Partial<Record<LeadAssignmentDepartment, string[]>> = {
  BOQ: ['BOQ', 'BOQ Team', 'BOQ Department', 'BOQ_TEAM', 'BOQ_DEPARTMENT'],
};

type AssignmentBody = {
  userId?: unknown;
  department?: unknown;
};

function toOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// GET - Fetch all assignments for a lead
// Returns all departments and their assigned users
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    debugLog('🔵 [GET /api/lead/[id]/assignments] - Request received');
    
    const resolvedParams = await params;
    const leadId = resolvedParams?.id;
    debugLog('🔍 [GET /api/lead/[id]/assignments] - Resolved leadId:', leadId);
    
    if (!leadId || typeof leadId !== 'string') {
      debugLog('🔴 [GET /api/lead/[id]/assignments] - Invalid leadId');
      return NextResponse.json(
        { success: false, error: 'Invalid lead id' },
        { status: 400 }
      );
    }

    // Fetch the lead with all its assignments
    debugLog('🔎 [GET /api/lead/[id]/assignments] - Looking up lead');
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        assignments: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
      },
    });
    debugLog('📊 [GET /api/lead/[id]/assignments] - Lead found:', lead);

    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'Lead not found' },
        { status: 404 }
      );
    }

    debugLog('✨ [GET /api/lead/[id]/assignments] - Response prepared with', lead.assignments.length, 'assignments');
    return NextResponse.json({
      success: true,
      data: {
        leadId: lead.id,
        leadName: lead.name,
        assignments: lead.assignments,
      },
    });
  } catch (error) {
    console.error('❌ [GET /api/lead/[id]/assignments] - Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch assignments' },
      { status: 500 }
    );
  }
}

// POST - Create or update an assignment
// Assigns a user to a lead for a specific department
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    debugLog('🔵 [POST /api/lead/[id]/assignments] - Request received');
    
    const authResult = await requireDatabaseRoles([]);
    if (!authResult.ok) {
      return authResult.response;
    }
    const actorDepartments = new Set(authResult.actor.userDepartments ?? []);
    const actorRoles = new Set(authResult.actorRoles.map((r) => r.trim().toLowerCase()));
    const isAdmin = actorDepartments.has('ADMIN') || actorRoles.has('admin');
    const isSeniorCrm = actorDepartments.has('SR_CRM');
    const isBoqLeader = authResult.actorRoles.some(
      (r) => r.trim().toUpperCase() === 'BOQ_TEAM_LEADER',
    );
    const isProcurementLeader = authResult.actorRoles.some(
      (r) => r.trim().toUpperCase() === 'PROCUREMENT_TEAM_LEADER',
    );
    const isPc =
      actorDepartments.has('PROJECT_COORDINATOR') ||
      actorDepartments.has('PROJECT_CORDINATOR') ||
      actorRoles.has('project_coordinator');

    if (!isAdmin && !isSeniorCrm && !isBoqLeader && !isPc && !isProcurementLeader) {
      return NextResponse.json(
        { success: false, error: 'Only ADMIN, SR_CRM, Project Coordinator, BOQ Team Leader, or Procurement Team Leader users can assign leads' },
        { status: 403 }
      );
    }
    debugLog('✅ [POST /api/lead/[id]/assignments] - Auth passed');
    const actorUserId = authResult.ok ? authResult.actorUserId : null;

    const resolvedParams = await params;
    const leadId = resolvedParams?.id;
    debugLog('🔍 [POST /api/lead/[id]/assignments] - Resolved leadId:', leadId);
    
    if (!leadId || typeof leadId !== 'string') {
      debugLog('🔴 [POST /api/lead/[id]/assignments] - Invalid leadId');
      return NextResponse.json(
        { success: false, error: 'Invalid lead id' },
        { status: 400 }
      );
    }

    debugLog('📝 [POST /api/lead/[id]/assignments] - Parsing request body');
    const body = (await request.json()) as AssignmentBody;

    const userId = toOptionalString(body.userId);
    const department = toOptionalString(body.department);
    debugLog('👤 [POST /api/lead/[id]/assignments] - userId:', userId, 'department:', department);

    if (!userId || !department) {
      return NextResponse.json(
        { success: false, error: 'userId and department are required' },
        { status: 400 }
      );
    }

    // Validate department enum
    const validDepartments = [
      'ADMIN',
      'SR_CRM',
      'JR_CRM',
      'QUOTATION',
      'VISIT_TEAM',
      'JR_ARCHITECT',
      'VISUALIZER_3D',
      'BOQ',
      'ACCOUNTS',
      'PROJECT_COORDINATOR',
      'SITE_ENGINEER',
      'PROCUREMENT',
      'SPECIALIST_DESIGN_CONSULTANTS',
    ];
    debugLog('🔎 [POST /api/lead/[id]/assignments] - Validating department');
    if (!validDepartments.includes(department)) {
      return NextResponse.json(
        { success: false, error: `Invalid department. Must be one of: ${validDepartments.join(', ')}` },
        { status: 400 }
      );
    }
    debugLog('✅ [POST /api/lead/[id]/assignments] - Department validation passed');

    // Verify lead exists
    debugLog('🔎 [POST /api/lead/[id]/assignments] - Checking lead and user');
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        name: true,
        stage: true,
        subStatus: true,
        agreementType: true,
        accountStatus: true,
      },
    });
    debugLog('📊 [POST /api/lead/[id]/assignments] - Lead lookup result:', lead);

    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'Lead not found' },
        { status: 404 }
      );
    }

    // Verify user exists
    debugLog('🔎 [POST /api/lead/[id]/assignments] - Checking user');
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        userDepartments: {
          select: { department: { select: { name: true } } },
        },
      },
    });
    debugLog('📊 [POST /api/lead/[id]/assignments] - User lookup result:', user);

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    if (department === 'BOQ') {
      const alreadyInBoqFlow = BOQ_FLOW_SUBSTATUSES.has(String(lead.subStatus));
      const confirmedAgreementLead =
        lead.stage === 'CONVERSION' ||
        lead.agreementType !== null ||
        lead.accountStatus !== null;

      if (!alreadyInBoqFlow && lead.subStatus !== 'QUOTATION_APPROVED' && !confirmedAgreementLead) {
        return NextResponse.json(
          { success: false, error: 'BOQ can only be assigned after quotation approval or agreement confirmation.' },
          { status: 400 },
        )
      }
    }

    const userDepartmentNames = new Set(
      (user.userDepartments ?? []).map((row) => normalizeDepartmentName(row.department.name) ?? row.department.name),
    );
    const normalizedDept = normalizeDepartmentName(department) ?? department;
    const allowedDepartmentNames = DEPARTMENT_MEMBERSHIP_ALIASES[department as LeadAssignmentDepartment] ?? [department];
    const normalizedAllowed = new Set([
      normalizedDept,
      ...allowedDepartmentNames.map((n) => normalizeDepartmentName(n) ?? n),
    ]);
    if (!Array.from(userDepartmentNames).some((name) => normalizedAllowed.has(name))) {
      return NextResponse.json(
        { success: false, error: `User is not mapped to ${department} department` },
        { status: 400 },
      );
    }

    let hasVisitsToReassign = false;

    // Create or update assignment
    debugLog('💾 [POST /api/lead/[id]/assignments] - Creating or updating assignment');
    let isUpdate = false;
    const assignment = await prisma.$transaction(async (tx) => {
      // Check if assignment already exists for this lead and department
      debugLog('🔄 [POST /api/lead/[id]/assignments] - Checking for existing assignment');
      const existingAssignment = await tx.leadAssignment.findFirst({
        where: {
          leadId,
          department: department as LeadAssignmentDepartment,
        },
      });
      debugLog('📊 [POST /api/lead/[id]/assignments] - Existing assignment:', existingAssignment);

      let result;
      if (existingAssignment) {
        // Update existing assignment
        isUpdate = true;
        debugLog('🔄 [POST /api/lead/[id]/assignments] - Updating existing assignment');
        result = await tx.leadAssignment.update({
          where: { id: existingAssignment.id },
          data: { userId },
          include: {
            user: {
              select: { id: true, fullName: true, email: true },
            },
          },
        });
      } else {
        // Create new assignment
        debugLog('✨ [POST /api/lead/[id]/assignments] - Creating new assignment');
        result = await tx.leadAssignment.create({
          data: {
            leadId,
            userId,
            department: department as LeadAssignmentDepartment,
          },
          include: {
            user: {
              select: { id: true, fullName: true, email: true },
            },
          },
        });
      }

      // Cleanup any duplicate assignments for same lead & department
      await tx.leadAssignment.deleteMany({
        where: {
          leadId,
          department: department as LeadAssignmentDepartment,
          id: { not: result.id },
        },
      });

      if (department === 'VISIT_TEAM') {
        const visitsToReassign = await tx.visit.findMany({
          where: {
            leadId,
            status: { not: VisitStatus.CANCELLED },
          },
          select: { id: true },
        });

        if (visitsToReassign.length > 0) {
          hasVisitsToReassign = true;
          const visitIds = visitsToReassign.map((visit) => visit.id);
          await tx.visit.updateMany({
            where: { id: { in: visitIds } },
            data: { assignedToId: userId },
          });

          // A visit lead cannot also stay as support on the same visit.
          await tx.visitSupportAssignment.deleteMany({
            where: {
              visitId: { in: visitIds },
              supportUserId: userId,
            },
          });
        }
      }

      if (department === 'BOQ') {
        const keepSubStatus = ['BOQ_WORKING', 'BOQ_COMPLETED'].includes(String(lead.subStatus));
        if (!keepSubStatus) {
          await tx.lead.update({
            where: { id: leadId },
            data: { subStatus: 'BOQ_ASSIGNED' },
          });
        }
      }

      if (department === 'SR_CRM') {
        await tx.lead.update({
          where: { id: leadId },
          data: {
            primaryOwnerDepartment: LeadPrimaryOwnerDepartment.SR_CRM,
            primaryOwnerUserId: userId,
          },
        });
      }

      if (department === 'QUOTATION') {
        const isPostAgreement =
          lead.stage === LeadStage.CONVERSION ||
          lead.stage === LeadStage.PROJECT_SETUP ||
          lead.stage === LeadStage.MATERIAL_PLANNING ||
          lead.stage === LeadStage.PROCUREMENT ||
          lead.stage === LeadStage.SITE_EXECUTION ||
          lead.stage === LeadStage.QUALITY_CHECK ||
          lead.stage === LeadStage.HANDOVER ||
          Boolean((lead as any).agreementType);
        const now = new Date();
        const dueAt = new Date(now);
        dueAt.setDate(dueAt.getDate() + 3);
        const existingTask = await tx.leadPhaseTask.findFirst({
          where: { leadId, phaseType: LeadPhaseType.QUOTATION },
          orderBy: { createdAt: 'desc' },
        });
        if (existingTask) {
          await tx.leadPhaseTask.update({
            where: { id: existingTask.id },
            data: {
              assigneeUserId: userId,
              status: LeadPhaseTaskStatus.OPEN,
              startedAt: now,
              completedAt: null,
              dueAt,
              workDetails: isPostAgreement ? 'Post-agreement quotation revision / variation' : existingTask.workDetails,
              updatedAt: now,
            },
          });
        } else {
          await tx.leadPhaseTask.create({
            data: {
              leadId,
              phaseType: LeadPhaseType.QUOTATION,
              assigneeUserId: userId,
              dueAt,
              startedAt: now,
              status: LeadPhaseTaskStatus.OPEN,
              workDetails: isPostAgreement ? 'Post-agreement quotation revision / variation' : 'Quotation task',
              createdById: actorUserId || userId,
            },
          });
        }
      }

      // Log the assignment activity
      debugLog('📋 [POST /api/lead/[id]/assignments] - Logging user assignment activity');      await logUserAssigned(tx, {
        leadId,
        userId: user.id,
        leadName: `${user.fullName} assigned to ${department} department`,
      });
      debugLog('✅ [POST /api/lead/[id]/assignments] - Assignment activity logged');

      await autoCompletePendingFollowups(tx, {
        leadId,
        userId: actorUserId,
        action: 'assignment update',
      });

      return result;
    });

    if (department === 'BOQ') {
      try {
        await prisma.notification.create({
          data: {
            userId: user.id,
            leadId: lead.id,
            type: 'LEAD_ASSIGNED_TO_YOU',
            title: isUpdate ? 'BOQ assignment updated' : 'New BOQ assignment',
            message: lead.name + ' has been assigned to you for BOQ work.',
            scheduledFor: new Date(),
          },
        })
        await sendPushToUser(
          user.id,
          isUpdate ? 'BOQ assignment updated' : 'New BOQ assignment',
          lead.name + ' has been assigned to you for BOQ work.',
          { type: 'BOQ_ASSIGNED', leadId: lead.id },
        )
      } catch (notificationError) {
        console.error('[POST /api/lead/[id]/assignments] Failed to notify BOQ user:', notificationError)
      }
    }

    if (department === 'QUOTATION') {
      try {
        await prisma.notification.create({
          data: {
            userId: user.id,
            leadId: lead.id,
            type: 'LEAD_ASSIGNED_TO_YOU',
            title: isUpdate ? 'Quotation assignment updated' : 'New Quotation assignment',
            message: lead.name + ' has been assigned to you for quotation work.',
            scheduledFor: new Date(),
          },
        })
        await sendPushToUser(
          user.id,
          isUpdate ? 'Quotation assignment updated' : 'New Quotation assignment',
          lead.name + ' has been assigned to you for quotation work.',
          { type: 'QUOTATION_ASSIGNED', leadId: lead.id },
        )
      } catch (notificationError) {
        console.error('[POST /api/lead/[id]/assignments] Failed to notify Quotation user:', notificationError)
      }
    }

    if (department === 'SITE_ENGINEER') {
      try {
        await prisma.notification.create({
          data: {
            userId: user.id,
            leadId: lead.id,
            type: 'LEAD_ASSIGNED_TO_YOU',
            title: isUpdate ? 'Site project reassigned to you' : 'New site project assigned',
            message: `${lead.name} has been assigned to you for site execution.`,
            scheduledFor: new Date(),
          },
        })
        await sendPushToUser(
          user.id,
          isUpdate ? 'Site project reassigned to you' : 'New site project assigned',
          `${lead.name} has been assigned to you for site execution.`,
          { type: 'SITE_ENGINEER_ASSIGNED', leadId: lead.id, leadName: lead.name },
        )
      } catch (notificationError) {
        console.error('[POST /api/lead/[id]/assignments] Failed to notify Site Engineer:', notificationError)
      }
    }

    if (hasVisitsToReassign) {
      try {
        await sendPushToUser(
          userId,
          'Visit reassigned to you',
          `Visit for ${lead.name} has been assigned to you.`,
          { type: 'VISIT_ASSIGNED', leadId: lead.id },
        );
      } catch (pushErr) {
        console.error('[POST /api/lead/[id]/assignments] Failed to send push notification:', pushErr);
      }
    }

    debugLog('✨ [POST /api/lead/[id]/assignments] - Assignment', isUpdate ? 'updated' : 'created', 'successfully');

    return NextResponse.json(
      {
        success: true,
        data: assignment,
        message: isUpdate
          ? 'Assignment updated successfully'
          : 'Assignment created successfully',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('❌ [POST /api/lead/[id]/assignments] - Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create assignment' },
      { status: 500 }
    );
  }
}
