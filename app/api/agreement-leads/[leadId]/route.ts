import { AccountStatus, LeadAssignmentDepartment, LeadStage, Prisma } from '@/generated/prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { calculateQuotationTotals, normalizeQuotationContent } from '@/lib/quotation-calculations'
import { isDetailQuotationContent, isShortQuotationContent } from '@/lib/quotation-document'
import { buildShortQuotationSummary, normalizeShortQuotationContent } from '@/lib/short-quotation-calculations'
import { getDetailVersionTitle } from '@/lib/detail-quotation-format'
import { defaultAgreementContent, parseAgreementContent } from '@/lib/agreement-template'
import { ensureDepartmentAssignment } from '@/lib/lead-handoff'
import { promoteLeadToProduction } from '@/lib/production-workflow'
import { isProjectCoordinatorHead } from '@/lib/production-module'
import type { QuotationDraftContent } from '@/lib/quotation-types'
import type { ShortQuotationContent } from '@/lib/short-quotation-types'

async function authorizedLead(leadId: string) {
  const auth = await requireDatabaseRoles([])
  if (!auth.ok) return { response: auth.response } as const
  const departments = new Set(auth.actor.userDepartments ?? [])
  const actorRoleNames = auth.actorRoles ?? []
  const isAdmin = departments.has('ADMIN')
  const isSenior = departments.has('SR_CRM')
  const isBoqLeader = actorRoleNames.some((r) => r.trim().toUpperCase() === 'BOQ_TEAM_LEADER')
  const isPc = isProjectCoordinatorHead({ departments, roles: actorRoleNames })
  const isAccounts =
    departments.has('ACCOUNTS') ||
    actorRoleNames.some((r) => r.toUpperCase().includes('ACCOUNTS'))

  if (!isAdmin && !isSenior && !isBoqLeader && !isPc && !isAccounts) {
    return { response: NextResponse.json({ success: false, error: 'Only Admin, Senior CRM, Accounts, Project Coordinator, or BOQ Team Leader can access Agreement Leads' }, { status: 403 }) } as const
  }
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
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
      ],
      ...(isSenior && !isAdmin && !isAccounts ? { assignments: { some: { department: LeadAssignmentDepartment.SR_CRM, userId: auth.actorUserId } } } : {}),
    },
    include: {
      agreementDocument: true,
      quotationDrafts: { orderBy: { updatedAt: 'desc' }, select: { id: true, content: true, status: true, grandTotal: true, draftKey: true } },
      agreementValueLogs: { orderBy: { createdAt: 'desc' }, take: 1, select: { quotationDraftId: true, versionTitle: true } },
      assignments: { where: { department: LeadAssignmentDepartment.SR_CRM }, orderBy: { createdAt: 'desc' }, take: 1, include: { user: { select: { fullName: true } } } },
    },
  })
  if (!lead) return { response: NextResponse.json({ success: false, error: 'Agreement lead not found' }, { status: 404 }) } as const
  const isLockedForSr =
    isSenior &&
    !isAdmin &&
    (lead.accountStatus === AccountStatus.PARTIAL_PAID ||
      lead.accountStatus === AccountStatus.FULL_PAID ||
      lead.stage !== LeadStage.CONVERSION)
  const lockReason = isLockedForSr
    ? lead.accountStatus === AccountStatus.PARTIAL_PAID || lead.accountStatus === AccountStatus.FULL_PAID
      ? 'Locked after payment started (Admin only)'
      : 'Locked in Production (Admin only)'
    : null
  return {
    auth,
    lead,
    financialAccess: {
      canEdit: isAdmin || (isSenior && !isLockedForSr),
      lockReason,
    },
  } as const
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const { leadId } = await params
    const access = await authorizedLead(leadId)
    if ('response' in access) return access.response

    const quotationOptions = access.lead.quotationDrafts.map((item) => {
      const raw = item.content as Record<string, unknown> | null
      const isShort = isShortQuotationContent(raw)
      const isDetail = isDetailQuotationContent(raw)
      let subtotal = item.grandTotal ?? 0
      let discountAmount = 0
      let grandTotal = item.grandTotal ?? 0

      if (isDetail) {
        const content = normalizeQuotationContent(raw as QuotationDraftContent)
        const calc = calculateQuotationTotals(content)
        subtotal = Math.round(calc.subtotal)
        discountAmount = Math.max(0, Math.round(Number(content.discountAmount) || 0))
        grandTotal = Math.round(calc.grandTotal)
      } else if (isShort) {
        const shortContent = normalizeShortQuotationContent(raw as ShortQuotationContent)
        const pre = buildShortQuotationSummary({ ...shortContent, discountAmount: 0 })
        const post = buildShortQuotationSummary(shortContent)
        subtotal = Math.round(pre.grandTotal)
        discountAmount = Math.max(0, Math.round(Number(shortContent.discountAmount) || 0))
        grandTotal = Math.round(post.grandTotal)
      }

      let draftSlot = 1
      if (item.draftKey.includes('slot:2')) draftSlot = 2
      else if (item.draftKey.includes('slot:3')) draftSlot = 3

      const title =
        typeof raw?.versionTitle === 'string' && raw.versionTitle.trim()
          ? raw.versionTitle.trim()
          : isShort
            ? 'Short Quotation'
            : getDetailVersionTitle(draftSlot)

      return {
        id: item.id,
        draftKey: item.draftKey,
        quotationType: isShort ? ('SHORT' as const) : ('DETAIL' as const),
        label: `${title}${item.status === 'FINALIZED' ? ' (Finalized)' : ''}`,
        status: item.status,
        subtotal,
        discountAmount,
        grandTotal,
        slotIndex: draftSlot,
      }
    })

    const latestLog = access.lead.agreementValueLogs[0] ?? null
    const isExplicitManual = Boolean(
      !latestLog?.quotationDraftId && latestLog?.versionTitle?.startsWith('MANUAL:'),
    )
    const loggedDraftId = latestLog?.quotationDraftId ?? null
    const nonVersionDrafts = access.lead.quotationDrafts.filter((item) => !item.draftKey.includes('version:'))
    const selectedDraft = isExplicitManual
      ? null
      : (loggedDraftId ? access.lead.quotationDrafts.find((item) => item.id === loggedDraftId) : null) ??
        nonVersionDrafts.find((item) => item.status === 'FINALIZED' && isDetailQuotationContent(item.content)) ??
        nonVersionDrafts.find((item) => isDetailQuotationContent(item.content)) ??
        access.lead.quotationDrafts.find((item) => item.status === 'FINALIZED' && isDetailQuotationContent(item.content)) ??
        access.lead.quotationDrafts.find((item) => isDetailQuotationContent(item.content)) ??
        nonVersionDrafts.find((item) => item.status === 'FINALIZED') ??
        access.lead.quotationDrafts[0] ??
        null
    const hasQuotation = Boolean(selectedDraft)

    const selectedOpt = selectedDraft
      ? quotationOptions.find((o) => o.id === selectedDraft.id) ?? null
      : null

    const detailDraft =
      (selectedDraft && isDetailQuotationContent(selectedDraft.content) ? selectedDraft : null) ??
      nonVersionDrafts.find((item) => item.status === 'FINALIZED' && isDetailQuotationContent(item.content)) ??
      nonVersionDrafts.find((item) => isDetailQuotationContent(item.content)) ??
      null

    const quotation = detailDraft ? normalizeQuotationContent(detailDraft.content as QuotationDraftContent) : null
    const totals = quotation ? calculateQuotationTotals(quotation) : null

    const effectiveSettled =
      access.lead.agreementValue ?? selectedOpt?.grandTotal ?? totals?.grandTotal ?? null

    const quotationSummary = selectedOpt
      ? {
          draftId: selectedOpt.id,
          type: selectedOpt.quotationType,
          title: selectedOpt.label,
          subtotal: selectedOpt.subtotal,
          discountAmount: selectedOpt.discountAmount,
          grandTotal: effectiveSettled ?? selectedOpt.grandTotal,
        }
      : {
          draftId: null,
          type: 'NONE' as const,
          title: 'Manual Agreement Value',
          subtotal: effectiveSettled ?? 0,
          discountAmount: 0,
          grandTotal: effectiveSettled ?? 0,
        }

    const agreement = parseAgreementContent(access.lead.agreementDocument?.content) ?? defaultAgreementContent({
      leadId,
      name: access.lead.name,
      location: access.lead.location,
      srCrmName: access.lead.assignments[0]?.user.fullName,
      agreementValue: effectiveSettled,
    })
    if (!agreement.agreementValue && effectiveSettled != null) {
      agreement.agreementValue = String(effectiveSettled)
    }

    return NextResponse.json({
      success: true,
      data: {
        agreement,
        quotation,
        totals,
        hasQuotation,
        quotationSummary,
        quotationOptions,
        selectedQuotationDraftId: selectedDraft?.id ?? null,
        financialAccess: access.financialAccess,
        client: {
          id: leadId,
          name: access.lead.name,
          phone: access.lead.phone,
          email: access.lead.email,
          location: access.lead.location,
        },
        updatedAt: access.lead.agreementDocument?.updatedAt ?? null,
      },
    })
  } catch (error) {
    console.error('[agreement-leads][detail][GET]', error)
    return NextResponse.json({ success: false, error: 'Failed to load agreement' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const { leadId } = await params
    const access = await authorizedLead(leadId)
    if ('response' in access) return access.response
    const latestLog = access.lead.agreementValueLogs[0] ?? null
    const isExplicitManual = Boolean(
      !latestLog?.quotationDraftId && latestLog?.versionTitle?.startsWith('MANUAL:'),
    )
    if (isExplicitManual || access.lead.quotationDrafts.length === 0) {
      return NextResponse.json(
        { success: false, error: 'A quotation is required before saving an Agreement Paper.' },
        { status: 400 },
      )
    }
    const payload = await request.json()
    const content = parseAgreementContent(payload?.agreement)
    if (!content) return NextResponse.json({ success: false, error: 'Agreement content is invalid' }, { status: 400 })
    const saved = await prisma.agreementDocument.upsert({
      where: { leadId },
      create: { leadId, content: content as Prisma.InputJsonValue, createdById: access.auth.actorUserId },
      update: { content: content as Prisma.InputJsonValue, updatedById: access.auth.actorUserId },
      select: { updatedAt: true },
    })
    return NextResponse.json({ success: true, updatedAt: saved.updatedAt })
  } catch (error) {
    console.error('[agreement-leads][detail][PUT]', error)
    return NextResponse.json({ success: false, error: 'Failed to save agreement' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const { leadId } = await params
    const access = await authorizedLead(leadId)
    if ('response' in access) return access.response
    const body = await request.json()
    const { agreementType } = body
    if (!agreementType || typeof agreementType !== 'string') {
      return NextResponse.json({ success: false, error: 'Valid agreementType is required' }, { status: 400 })
    }

    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: { agreementType },
      select: { id: true, agreementType: true },
    })

    // Promote to Production Level (auto-assigns Project Coordinator and BOQ Team oversight)
    await promoteLeadToProduction({
      leadId,
      actorUserId: access.auth.actorUserId,
      note: `Agreement type set to ${agreementType.replace(/_/g, ' ')}`,
    }).catch((err) => {
      console.error('[agreement-leads][PATCH] Failed to promote lead to production:', err)
    })

    await prisma.activityLog.create({
      data: {
        leadId,
        userId: access.auth.actorUserId,
        type: 'STATUS_CHANGE',
        description: `Agreement type changed to ${agreementType.replace(/_/g, ' ')}`,
      },
    }).catch(() => null)

    return NextResponse.json({ success: true, data: updated })
  } catch (error) {
    console.error('[agreement-leads][detail][PATCH]', error)
    return NextResponse.json({ success: false, error: 'Failed to update agreement type' }, { status: 500 })
  }
}
