import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { normalizeDepartmentName } from '@/lib/department-normalization'

export const runtime = 'nodejs'

function canManagePcVersions(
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
    depts.has('ACCOUNTS') ||
    depts.has('SR_CRM') ||
    depts.has('QUOTATION') ||
    depts.has('QUOTATION_TEAM') ||
    depts.has('PROCUREMENT')
  )
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([], req)
    if (!authResult.ok) return authResult.response

    if (
      !canManagePcVersions(
        authResult.actor.userDepartments ?? [],
        authResult.actorRoles ?? [],
      )
    ) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 },
      )
    }

    const { id: leadId } = await params

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        name: true,
        stage: true,
        agreementType: true,
        agreementValue: true,
        initialAgreementValue: true,
        activeAgreementSubmissionId: true,
        quotationWorkSubmissions: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            versionNumber: true,
            versionName: true,
            note: true,
            isPostAgreement: true,
            isActiveAgreement: true,
            approvalStatus: true,
            submittedByRole: true,
            forwardedToAccountsAt: true,
            promotedToAgreementAt: true,
            contentSnapshot: true,
            grandTotal: true,
            productCount: true,
            changesSummary: true,
            impactAnalysis: true,
            quotationType: true,
            createdAt: true,
            submittedBy: { select: { id: true, fullName: true } },
            promotedBy: { select: { id: true, fullName: true } },
            files: {
              select: {
                id: true,
                fileName: true,
                url: true,
                fileType: true,
                sizeBytes: true,
              },
            },
          },
        },
        agreementValueLogs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            amount: true,
            note: true,
            versionTitle: true,
            quotationSubmissionId: true,
            createdAt: true,
            createdBy: { select: { id: true, fullName: true } },
          },
        },
      },
    })

    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 },
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        leadId: lead.id,
        leadName: lead.name,
        stage: lead.stage,
        agreementType: lead.agreementType,
        agreementValue: lead.agreementValue,
        initialAgreementValue: lead.initialAgreementValue,
        activeAgreementSubmissionId: lead.activeAgreementSubmissionId,
        versions: lead.quotationWorkSubmissions.map((v) => ({
          ...v,
          forwardedToAccountsAt: v.forwardedToAccountsAt?.toISOString() ?? null,
          promotedToAgreementAt: v.promotedToAgreementAt?.toISOString() ?? null,
          createdAt: v.createdAt.toISOString(),
        })),
        agreementValueLogs: lead.agreementValueLogs.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      },
    })
  } catch (error) {
    console.error('[pc/projects/:id/quotation-versions][GET] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to load quotation versions' },
      { status: 500 },
    )
  }
}
