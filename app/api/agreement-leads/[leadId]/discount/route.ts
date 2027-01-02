import { AccountStatus, LeadAssignmentDepartment, LeadStage, Prisma } from '@/generated/prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { calculateQuotationTotals, normalizeQuotationContent } from '@/lib/quotation-calculations'
import { isDetailQuotationContent } from '@/lib/quotation-document'
import type { QuotationDraftContent } from '@/lib/quotation-types'

const PRODUCTION_STAGES = new Set<LeadStage>([
  LeadStage.PROJECT_SETUP,
  LeadStage.MATERIAL_PLANNING,
  LeadStage.PROCUREMENT,
  LeadStage.SITE_EXECUTION,
  LeadStage.QUALITY_CHECK,
  LeadStage.HANDOVER,
])

function isLockedForSrCrm(lead: { stage: LeadStage; accountStatus: AccountStatus | null }) {
  if (lead.accountStatus === AccountStatus.PARTIAL_PAID || lead.accountStatus === AccountStatus.FULL_PAID) {
    return 'Discount is locked for SR CRM because payment has already started (Partial/Full Paid). Only Admin can modify it.'
  }
  if (PRODUCTION_STAGES.has(lead.stage)) {
    return 'Discount is locked for SR CRM because this project is already in Production. Only Admin can modify it.'
  }
  return null
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const auth = await requireDatabaseRoles([])
    if (!auth.ok) return auth.response

    const departments = new Set(auth.actor.userDepartments ?? [])
    const actorRoleNames = (auth.actorRoles ?? []).map((r) => r.trim().toUpperCase())
    const isAdmin = departments.has('ADMIN') || actorRoleNames.includes('ADMIN')
    const isSenior = departments.has('SR_CRM')

    if (!isAdmin && !isSenior) {
      return NextResponse.json(
        { success: false, error: 'Only Admin or Senior CRM can manage discount values.' },
        { status: 403 },
      )
    }

    const { leadId } = await params
    const lead = await prisma.lead.findFirst({
      where: {
        id: leadId,
        OR: [
          { stage: LeadStage.CONVERSION },
          { stage: { in: Array.from(PRODUCTION_STAGES) } },
          { agreementType: { not: null } },
        ],
        ...(isSenior && !isAdmin
          ? {
              assignments: {
                some: {
                  department: LeadAssignmentDepartment.SR_CRM,
                  userId: auth.actorUserId,
                },
              },
            }
          : {}),
      },
      include: {
        agreementDocument: true,
        quotationDrafts: {
          orderBy: { updatedAt: 'desc' },
          select: { id: true, content: true, status: true, grandTotal: true, draftKey: true },
        },
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Agreement lead not found' }, { status: 404 })
    }

    if (!isAdmin) {
      const lockReason = isLockedForSrCrm(lead)
      if (lockReason) {
        return NextResponse.json({ success: false, error: lockReason }, { status: 403 })
      }
    }

    const body = await request.json()
    const mode = body?.mode === 'SETTLED' ? 'SETTLED' : 'DISCOUNT'
    const discountType = body?.discountType === 'PERCENTAGE' ? 'PERCENTAGE' : 'FIXED'
    const note = typeof body?.note === 'string' ? body.note.trim() : ''

    const nonVersionDrafts = lead.quotationDrafts.filter((d) => !d.draftKey.includes('version:'))
    const detailDraft =
      nonVersionDrafts.find((d) => d.status === 'FINALIZED' && isDetailQuotationContent(d.content)) ??
      nonVersionDrafts.find((d) => isDetailQuotationContent(d.content)) ??
      lead.quotationDrafts.find((d) => d.status === 'FINALIZED' && isDetailQuotationContent(d.content)) ??
      lead.quotationDrafts.find((d) => isDetailQuotationContent(d.content)) ??
      null

    if (!detailDraft || !isDetailQuotationContent(detailDraft.content)) {
      return NextResponse.json(
        { success: false, error: 'A detail quotation is required before managing discount or settled value.' },
        { status: 400 },
      )
    }

    const normalizedContent = normalizeQuotationContent(detailDraft.content as QuotationDraftContent)
    const preDiscountTotals = calculateQuotationTotals({
      ...normalizedContent,
      discountAmount: 0,
      discountPercent: 0,
    })
    const originalQuotationTotal = Math.max(0, Math.round(preDiscountTotals.subtotal))

    if (originalQuotationTotal <= 0) {
      return NextResponse.json(
        { success: false, error: 'Original quotation total must be greater than 0.' },
        { status: 400 },
      )
    }

    let finalDiscountAmount = 0
    let finalDiscountPercent = 0
    let finalSettledValue = originalQuotationTotal

    if (mode === 'SETTLED') {
      const rawSettled = Number(body?.settledValue)
      if (!Number.isFinite(rawSettled) || rawSettled < 0 || rawSettled > originalQuotationTotal) {
        return NextResponse.json(
          {
            success: false,
            error: `Settled value must be between 0 and ৳ ${originalQuotationTotal.toLocaleString()}.`,
          },
          { status: 400 },
        )
      }
      finalSettledValue = Math.round(rawSettled)
      finalDiscountAmount = Math.max(0, originalQuotationTotal - finalSettledValue)
      finalDiscountPercent = Number(((finalDiscountAmount / originalQuotationTotal) * 100).toFixed(2))
    } else if (discountType === 'PERCENTAGE') {
      const rawPercent = Number(body?.discountValue)
      if (!Number.isFinite(rawPercent) || rawPercent < 0 || rawPercent > 100) {
        return NextResponse.json(
          { success: false, error: 'Discount percentage must be between 0% and 100%.' },
          { status: 400 },
        )
      }
      finalDiscountPercent = Number(rawPercent.toFixed(2))
      finalDiscountAmount = Math.min(
        originalQuotationTotal,
        Math.max(0, Math.round((originalQuotationTotal * finalDiscountPercent) / 100)),
      )
      finalSettledValue = Math.max(0, originalQuotationTotal - finalDiscountAmount)
    } else {
      const rawAmount = Number(body?.discountValue)
      if (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > originalQuotationTotal) {
        return NextResponse.json(
          {
            success: false,
            error: `Discount amount must be between 0 and ৳ ${originalQuotationTotal.toLocaleString()}.`,
          },
          { status: 400 },
        )
      }
      finalDiscountAmount = Math.round(rawAmount)
      finalDiscountPercent = Number(((finalDiscountAmount / originalQuotationTotal) * 100).toFixed(2))
      finalSettledValue = Math.max(0, originalQuotationTotal - finalDiscountAmount)
    }

    const updatedQuotationContent: QuotationDraftContent = {
      ...normalizedContent,
      discountAmount: finalDiscountAmount,
      discountPercent: discountType === 'PERCENTAGE' && mode === 'DISCOUNT' ? finalDiscountPercent : 0,
    }
    const updatedTotals = calculateQuotationTotals(updatedQuotationContent)
    const newGrandTotal = Math.max(0, Math.round(updatedTotals.grandTotal))
    finalSettledValue = newGrandTotal
    finalDiscountAmount = Math.max(0, originalQuotationTotal - finalSettledValue)

    const previousSettled = lead.agreementValue ?? detailDraft.grandTotal ?? originalQuotationTotal
    const deltaAmount = finalSettledValue - previousSettled
    const initialAgreementValue = lead.initialAgreementValue ?? previousSettled

    const logNote =
      note ||
      `Honored / Discount updated to ৳ ${finalDiscountAmount.toLocaleString()} (${finalDiscountPercent}%). Settled value: ৳ ${finalSettledValue.toLocaleString()}.`

    await prisma.$transaction(async (tx) => {
      await tx.quotationDraft.update({
        where: { id: detailDraft.id },
        data: {
          content: updatedQuotationContent as unknown as Prisma.InputJsonValue,
          grandTotal: newGrandTotal,
          updatedById: auth.actorUserId,
        },
      })

      await tx.lead.update({
        where: { id: leadId },
        data: {
          agreementValue: finalSettledValue,
          initialAgreementValue,
        },
      })

      if (lead.agreementDocument && typeof lead.agreementDocument.content === 'object' && lead.agreementDocument.content !== null) {
        const existingDoc = lead.agreementDocument.content as Record<string, unknown>
        await tx.agreementDocument.update({
          where: { leadId },
          data: {
            content: {
              ...existingDoc,
              agreementValue: String(finalSettledValue),
            } as Prisma.InputJsonValue,
            updatedById: auth.actorUserId,
          },
        })
      }

      await tx.agreementValueLog.create({
        data: {
          leadId,
          quotationDraftId: detailDraft.id,
          amount: deltaAmount,
          note: logNote,
          createdById: auth.actorUserId,
        },
      })

      await tx.activityLog.create({
        data: {
          leadId,
          userId: auth.actorUserId,
          type: 'NOTE',
          description: logNote,
        },
      })
    })

    return NextResponse.json({
      success: true,
      data: {
        leadId,
        originalQuotationTotal,
        discountApplied: finalDiscountAmount,
        discountPercent: finalDiscountPercent,
        settledAgreementValue: finalSettledValue,
      },
    })
  } catch (error) {
    console.error('[agreement-leads][discount][PATCH]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update discount value' },
      { status: 500 },
    )
  }
}
