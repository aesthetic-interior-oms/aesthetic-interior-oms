import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LeadAssignmentDepartment } from '@/generated/prisma/client'
import { requireDatabaseRoles } from '@/lib/authz'

function normalizeMonthKey(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^\d{4}-\d{2}$/.test(trimmed)) return trimmed
  return null
}

export async function GET(request: Request) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const actorDepartments = new Set(authResult.actor.userDepartments ?? [])
    const canView =
      actorDepartments.has('ADMIN') ||
      actorDepartments.has('QUOTATION') ||
      actorDepartments.has('QUOTATION_TEAM') ||
      actorDepartments.has('SR_CRM') ||
      actorDepartments.has('PROJECT_COORDINATOR')

    if (!canView) {
      return NextResponse.json(
        { success: false, error: 'Access restricted to Quotation Team and Admin' },
        { status: 403 },
      )
    }

    const { searchParams } = new URL(request.url)
    const requestedMonth = searchParams.get('month')
    const monthKey = normalizeMonthKey(requestedMonth)

    // ── Fetch leads that have QuotationWorkSubmissions ───────────────────────
    const leadsWithNew = await prisma.lead.findMany({
      where: {
        quotationWorkSubmissions: {
          some: { department: LeadAssignmentDepartment.QUOTATION },
        },
      },
      select: {
        id: true,
        name: true,
        phone: true,
        location: true,
        stage: true,
        subStatus: true,
        budget: true,
        agreementType: true,
        assignments: {
          where: {
            department: {
              in: [LeadAssignmentDepartment.SR_CRM, LeadAssignmentDepartment.QUOTATION],
            },
          },
          select: {
            department: true,
            user: { select: { id: true, fullName: true } },
          },
        },
        quotationWorkSubmissions: {
          where: { department: LeadAssignmentDepartment.QUOTATION },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            versionNumber: true,
            versionName: true,
            note: true,
            isPostAgreement: true,
            grandTotal: true,
            productCount: true,
            changesSummary: true,
            quotationType: true,
            createdAt: true,
            submittedBy: { select: { id: true, fullName: true } },
            files: {
              select: { id: true, fileName: true, url: true, fileType: true, sizeBytes: true },
            },
          },
        },
      },
    })

    // ── Also fetch leads that only have legacy CadWorkSubmissions ────────────
    const legacyLeadIds = new Set(leadsWithNew.map((l) => l.id))
    const leadsLegacy = await prisma.lead.findMany({
      where: {
        cadWorkSubmissions: {
          some: { department: LeadAssignmentDepartment.QUOTATION },
        },
        id: { notIn: Array.from(legacyLeadIds) },
      },
      select: {
        id: true,
        name: true,
        phone: true,
        location: true,
        stage: true,
        subStatus: true,
        budget: true,
        agreementType: true,
        assignments: {
          where: {
            department: {
              in: [LeadAssignmentDepartment.SR_CRM, LeadAssignmentDepartment.QUOTATION],
            },
          },
          select: {
            department: true,
            user: { select: { id: true, fullName: true } },
          },
        },
        cadWorkSubmissions: {
          where: { department: LeadAssignmentDepartment.QUOTATION },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            versionNumber: true,
            versionName: true,
            note: true,
            createdAt: true,
            submittedBy: { select: { id: true, fullName: true } },
            files: {
              select: { id: true, fileName: true, url: true, fileType: true, sizeBytes: true },
            },
          },
        },
      },
    })

    // ── Helper: compute monthKey from first submission date ──────────────────
    function toMonthKey(date: Date): string {
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      return `${y}-${m}`
    }

    // ── Determine post-agreement stages ──────────────────────────────────────
    const POST_AGREEMENT_STAGES = new Set([
      'CONVERSION', 'PROJECT_SETUP', 'MATERIAL_PLANNING',
      'PROCUREMENT', 'SITE_EXECUTION', 'QUALITY_CHECK', 'HANDOVER',
    ])

    // ── Map new-style leads ──────────────────────────────────────────────────
    const newEntries = leadsWithNew.map((lead) => {
      const subs = lead.quotationWorkSubmissions
      const firstSub = subs[0]
      const firstDate = firstSub?.createdAt ?? new Date()
      const mk = toMonthKey(firstDate)

      return {
        leadId: lead.id,
        leadName: lead.name,
        phone: lead.phone,
        location: lead.location,
        stage: lead.stage as string,
        subStatus: lead.subStatus as string | null,
        budget: lead.budget,
        agreementType: lead.agreementType,
        firstQuotationDate: firstDate.toISOString(),
        monthKey: mk,
        isLegacy: false,
        srCrmAssignee: lead.assignments.find((a) => a.department === 'SR_CRM')?.user ?? null,
        quotationAssignee: lead.assignments.find((a) => a.department === 'QUOTATION')?.user ?? null,
        whenLead: subs
          .filter((s) => !s.isPostAgreement)
          .map((s) => ({
            id: s.id,
            versionNumber: s.versionNumber,
            versionName: s.versionName,
            note: s.note,
            grandTotal: s.grandTotal,
            productCount: s.productCount,
            changesSummary: s.changesSummary as any,
            createdAt: s.createdAt.toISOString(),
            isPostAgreement: s.isPostAgreement,
            quotationType: s.quotationType,
            submittedBy: s.submittedBy,
            files: s.files.map((f) => ({ ...f })),
          })),
        afterAgreement: subs
          .filter((s) => s.isPostAgreement)
          .map((s) => ({
            id: s.id,
            versionNumber: s.versionNumber,
            versionName: s.versionName,
            note: s.note,
            grandTotal: s.grandTotal,
            productCount: s.productCount,
            changesSummary: s.changesSummary as any,
            createdAt: s.createdAt.toISOString(),
            isPostAgreement: s.isPostAgreement,
            quotationType: s.quotationType,
            submittedBy: s.submittedBy,
            files: s.files.map((f) => ({ ...f })),
          })),
      }
    })

    // ── Map legacy leads ─────────────────────────────────────────────────────
    const legacyEntries = leadsLegacy.map((lead) => {
      const subs = lead.cadWorkSubmissions
      const firstDate = subs[0]?.createdAt ?? new Date()
      const mk = toMonthKey(firstDate)
      const isPostAgreementStage = POST_AGREEMENT_STAGES.has(lead.stage as string) || Boolean(lead.agreementType)

      return {
        leadId: lead.id,
        leadName: lead.name,
        phone: lead.phone,
        location: lead.location,
        stage: lead.stage as string,
        subStatus: lead.subStatus as string | null,
        budget: lead.budget,
        agreementType: lead.agreementType,
        firstQuotationDate: firstDate.toISOString(),
        monthKey: mk,
        isLegacy: true,
        srCrmAssignee: lead.assignments.find((a) => a.department === 'SR_CRM')?.user ?? null,
        quotationAssignee: lead.assignments.find((a) => a.department === 'QUOTATION')?.user ?? null,
        whenLead: isPostAgreementStage
          ? []
          : subs.map((s) => ({
              id: s.id,
              versionNumber: s.versionNumber,
              versionName: s.versionName ?? `Version ${s.versionNumber}`,
              note: s.note,
              grandTotal: null as number | null,
              productCount: null as number | null,
              changesSummary: null,
              createdAt: s.createdAt.toISOString(),
              isPostAgreement: false,
              quotationType: null,
              submittedBy: s.submittedBy,
              files: s.files.map((f) => ({ ...f, fileType: f.fileType ?? null, sizeBytes: f.sizeBytes ?? null })),
            })),
        afterAgreement: isPostAgreementStage
          ? subs.map((s) => ({
              id: s.id,
              versionNumber: s.versionNumber,
              versionName: s.versionName ?? `Revision ${s.versionNumber}`,
              note: s.note,
              grandTotal: null as number | null,
              productCount: null as number | null,
              changesSummary: null,
              createdAt: s.createdAt.toISOString(),
              isPostAgreement: true,
              quotationType: null,
              submittedBy: s.submittedBy,
              files: s.files.map((f) => ({ ...f, fileType: f.fileType ?? null, sizeBytes: f.sizeBytes ?? null })),
            }))
          : [],
      }
    })

    // ── Merge & filter by month ──────────────────────────────────────────────
    let allEntries = [...newEntries, ...legacyEntries]

    // Collect all available months before filtering
    const availableMonths = Array.from(new Set(allEntries.map((e) => e.monthKey))).sort().reverse()

    if (monthKey) {
      allEntries = allEntries.filter((e) => e.monthKey === monthKey)
    }

    // Sort: most recent first submission date first
    allEntries.sort(
      (a, b) => new Date(b.firstQuotationDate).getTime() - new Date(a.firstQuotationDate).getTime(),
    )

    const response = NextResponse.json({
      success: true,
      data: allEntries,
      availableMonths,
      metrics: {
        totalLeads: allEntries.length,
        totalVersions: allEntries.reduce(
          (sum, e) => sum + e.whenLead.length + e.afterAgreement.length,
          0,
        ),
        preAgreementCount: allEntries.reduce((sum, e) => sum + e.whenLead.length, 0),
        postAgreementCount: allEntries.reduce((sum, e) => sum + e.afterAgreement.length, 0),
      },
    })

    response.headers.set('Cache-Control', 'private, max-age=30, stale-while-revalidate=60')
    return response
  } catch (error) {
    console.error('[quotation/department][GET] Error:', error)
    return NextResponse.json({ success: false, error: 'Failed to load quotation department data' }, { status: 500 })
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: 'GET, OPTIONS' } })
}
