import { NextRequest, NextResponse } from 'next/server'
import { ActivityType, NotificationType } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { logActivity } from '@/lib/activity-log-service'
import {
  analyzeAgreementImpact,
  syncRequisitionDisabledStatus,
} from '@/lib/quotation-version-impact'

export const runtime = 'nodejs'

function canPromoteAgreementQuotation(
  actorDepartments: string[],
  actorRoles: string[],
): boolean {
  const depts = new Set(
    actorDepartments
      .map((d) => normalizeDepartmentName(d))
      .filter((d): d is string => Boolean(d)),
  )
  const roles = new Set(actorRoles.map((r) => r.toUpperCase()))

  return (
    depts.has('ADMIN') ||
    roles.has('ADMIN') ||
    depts.has('PROJECT_COORDINATOR') ||
    depts.has('PROJECT_CORDINATOR') ||
    roles.has('PROJECT_COORDINATOR') ||
    roles.has('PROJECT_CORDINATOR') ||
    Array.from(roles).some(
      (r) => r.includes('PROJECT_COORDINATOR') || r.includes('PROJECT_CORDINATOR'),
    )
  )
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; submissionId: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([], req)
    if (!authResult.ok) return authResult.response

    if (
      !canPromoteAgreementQuotation(
        authResult.actor.userDepartments ?? [],
        authResult.actorRoles ?? [],
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Only Project Coordinator or Admin can set a New Agreement Quotation',
        },
        { status: 403 },
      )
    }

    const { id: leadId, submissionId } = await params
    const body = (await req.json().catch(() => ({}))) as {
      dryRun?: boolean
      note?: string
    }
    const dryRun = Boolean(body?.dryRun)
    const userNote =
      typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null

    const result = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({
        where: { id: leadId },
        select: {
          id: true,
          name: true,
          agreementValue: true,
          initialAgreementValue: true,
          activeAgreementSubmissionId: true,
          quotationDrafts: {
            where: { draftKey: { in: ['detail:slot:1', 'detail'] } },
            orderBy: { updatedAt: 'desc' },
            take: 1,
            select: { id: true, draftKey: true, content: true, grandTotal: true },
          },
        },
      })

      if (!lead) throw new Error('LEAD_NOT_FOUND')

      const targetSubmission = await tx.quotationWorkSubmission.findFirst({
        where: { id: submissionId, leadId },
        select: {
          id: true,
          versionNumber: true,
          versionName: true,
          contentSnapshot: true,
          grandTotal: true,
          productCount: true,
          quotationType: true,
          isActiveAgreement: true,
        },
      })

      if (!targetSubmission) throw new Error('SUBMISSION_NOT_FOUND')

      // Find previous Agreement Quotation snapshot (either active submission or baseline draft)
      const previousActiveSubmission = lead.activeAgreementSubmissionId
        ? await tx.quotationWorkSubmission.findFirst({
            where: { id: lead.activeAgreementSubmissionId, leadId },
            select: {
              id: true,
              versionName: true,
              contentSnapshot: true,
              grandTotal: true,
            },
          })
        : await tx.quotationWorkSubmission.findFirst({
            where: { leadId, isActiveAgreement: true },
            select: {
              id: true,
              versionName: true,
              contentSnapshot: true,
              grandTotal: true,
            },
          })

      const previousSnapshot =
        previousActiveSubmission?.contentSnapshot ??
        lead.quotationDrafts[0]?.content ??
        null

      const previousAgreementValue =
        previousActiveSubmission?.grandTotal ??
        lead.agreementValue ??
        lead.quotationDrafts[0]?.grandTotal ??
        0

      const newAgreementValue =
        targetSubmission.grandTotal > 0
          ? targetSubmission.grandTotal
          : previousAgreementValue

      const impactAnalysis = await analyzeAgreementImpact({
        tx,
        leadId,
        previousSnapshot,
        newSnapshot: targetSubmission.contentSnapshot,
        previousAgreementValue,
        newAgreementValue,
      })

      if (dryRun) {
        return {
          dryRun: true,
          targetSubmission: {
            id: targetSubmission.id,
            versionNumber: targetSubmission.versionNumber,
            versionName: targetSubmission.versionName,
            grandTotal: targetSubmission.grandTotal,
            productCount: targetSubmission.productCount,
          },
          impactAnalysis,
        }
      }

      const now = new Date()

      // 1. Demote any previously active Agreement Quotation
      await tx.quotationWorkSubmission.updateMany({
        where: { leadId, isActiveAgreement: true },
        data: { isActiveAgreement: false },
      })

      // 2. Promote target submission to Active Agreement Quotation & forward to Accounts
      await tx.quotationWorkSubmission.update({
        where: { id: targetSubmission.id },
        data: {
          isActiveAgreement: true,
          approvalStatus: 'FORWARDED_TO_ACCOUNTS',
          forwardedToAccountsAt: now,
          promotedToAgreementAt: now,
          promotedById: authResult.actorUserId,
          impactAnalysis: impactAnalysis as any,
        },
      })

      // 2b. Sync disabled status on existing MaterialRequisitionItems (never deleting history)
      await syncRequisitionDisabledStatus({
        tx,
        leadId,
        newSnapshot: targetSubmission.contentSnapshot,
        versionName: targetSubmission.versionName,
      })

      // 3. Update Lead pointers & agreementValue (preserving initialAgreementValue)
      await tx.lead.update({
        where: { id: leadId },
        data: {
          activeAgreementSubmissionId: targetSubmission.id,
          ...(newAgreementValue > 0
            ? {
                agreementValue: newAgreementValue,
                budget: newAgreementValue,
                ...(lead.initialAgreementValue === null
                  ? { initialAgreementValue: previousAgreementValue || newAgreementValue }
                  : {}),
              }
            : {}),
        },
      })

      // 4. Sync active QuotationDraft (detail:slot:1) so downstream future requisitions/progress see updated scope
      if (targetSubmission.contentSnapshot) {
        await tx.quotationDraft.upsert({
          where: { leadId_draftKey: { leadId, draftKey: 'detail:slot:1' } },
          create: {
            leadId,
            draftKey: 'detail:slot:1',
            createdById: authResult.actorUserId,
            updatedById: authResult.actorUserId,
            quotationType: targetSubmission.quotationType ?? 'STANDARD',
            content: targetSubmission.contentSnapshot as any,
            grandTotal: newAgreementValue,
            status: 'FINALIZED',
          },
          update: {
            updatedById: authResult.actorUserId,
            ...(targetSubmission.quotationType
              ? { quotationType: targetSubmission.quotationType }
              : {}),
            content: targetSubmission.contentSnapshot as any,
            grandTotal: newAgreementValue,
            status: 'FINALIZED',
          },
        })
      }

      // 5. Log financial impact for Accounts in AgreementValueLog
      const deltaText =
        impactAnalysis.accountsImpact.valueDelta >= 0
          ? `+৳${impactAnalysis.accountsImpact.valueDelta.toLocaleString()}`
          : `-৳${Math.abs(impactAnalysis.accountsImpact.valueDelta).toLocaleString()}`
      const defaultLogNote = `Promoted "${targetSubmission.versionName}" (V${targetSubmission.versionNumber}) as New Agreement Quotation. Financial impact: ${deltaText} (+${impactAnalysis.diff.added.length} added, -${impactAnalysis.diff.removed.length} removed, ${impactAnalysis.diff.modified.length} modified).${userNote ? ` Note: ${userNote}` : ''}`

      await tx.agreementValueLog.create({
        data: {
          leadId,
          amount: newAgreementValue,
          note: defaultLogNote,
          createdById: authResult.actorUserId,
          quotationSubmissionId: targetSubmission.id,
          versionTitle: targetSubmission.versionName,
        },
      })

      // 6. Log activity on the project
      await logActivity(tx, {
        leadId,
        userId: authResult.actorUserId,
        type: ActivityType.NOTE,
        description: defaultLogNote,
      })

      // 7. Notify Accounts team about the New Agreement Quotation
      const accountsUsers = await tx.user.findMany({
        where: {
          isActive: true,
          userDepartments: { some: { department: { name: 'ACCOUNTS' } } },
        },
        select: { id: true },
      })
      const notifyIds = accountsUsers
        .map((u) => u.id)
        .filter((uid) => uid !== authResult.actorUserId)
      if (notifyIds.length > 0) {
        await tx.notification.createMany({
          data: notifyIds.map((userId) => ({
            userId,
            leadId,
            type: NotificationType.LEAD_ASSIGNED_TO_YOU,
            title: 'New Agreement Quotation Forwarded to Accounts',
            message: `${lead.name}: "${targetSubmission.versionName}" (${deltaText})`,
            scheduledFor: now,
          })),
        })
      }

      return {
        dryRun: false,
        targetSubmission: {
          id: targetSubmission.id,
          versionNumber: targetSubmission.versionNumber,
          versionName: targetSubmission.versionName,
          grandTotal: targetSubmission.grandTotal,
          productCount: targetSubmission.productCount,
        },
        impactAnalysis,
      }
    })

    return NextResponse.json({
      success: true,
      data: result,
      message: dryRun
        ? 'Impact analysis preview generated'
        : `"${result.targetSubmission.versionName}" is now the active Agreement Quotation`,
    })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'LEAD_NOT_FOUND') {
        return NextResponse.json(
          { success: false, error: 'Project not found' },
          { status: 404 },
        )
      }
      if (error.message === 'SUBMISSION_NOT_FOUND') {
        return NextResponse.json(
          { success: false, error: 'Quotation version not found' },
          { status: 404 },
        )
      }
    }
    console.error(
      '[pc/projects/:id/quotation-versions/:submissionId/promote][POST] Error:',
      error,
    )
    return NextResponse.json(
      { success: false, error: 'Failed to promote Agreement Quotation' },
      { status: 500 },
    )
  }
}
