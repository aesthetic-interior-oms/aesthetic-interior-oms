import { AccountStatus, LeadAssignmentDepartment, LeadStage, Prisma } from '@/generated/prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'
import { calculateQuotationTotals, normalizeQuotationContent } from '@/lib/quotation-calculations'
import { isDetailQuotationContent, isShortQuotationContent } from '@/lib/quotation-document'
import { buildShortQuotationSummary, normalizeShortQuotationContent } from '@/lib/short-quotation-calculations'
import { recalculatePaymentScheduleAmounts, type AgreementPaymentStage } from '@/lib/agreement-template'
import type { QuotationDraftContent } from '@/lib/quotation-types'
import type { ShortQuotationContent } from '@/lib/short-quotation-types'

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
        { success: false, error: 'Only Admin or Senior CRM can manage agreement value and discount.' },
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
    const requestedDraftId =
      typeof body?.selectedDraftId === 'string' && body.selectedDraftId.trim() && body.selectedDraftId !== 'NONE'
        ? body.selectedDraftId.trim()
        : null

    const nonVersionDrafts = lead.quotationDrafts.filter((d) => !d.draftKey.includes('version:'))
    const targetDraft =
      (requestedDraftId ? lead.quotationDrafts.find((d) => d.id === requestedDraftId) ?? null : null) ||
      (body?.selectedDraftId === 'NONE'
        ? null
        : nonVersionDrafts.find((d) => d.status === 'FINALIZED' && isDetailQuotationContent(d.content)) ??
          nonVersionDrafts.find((d) => isDetailQuotationContent(d.content)) ??
          lead.quotationDrafts.find((d) => d.status === 'FINALIZED') ??
          lead.quotationDrafts[0] ??
          null)

    let originalQuotationTotal = 0
    let finalDiscountAmount = 0
    let finalDiscountPercent = 0
    let finalSettledValue = 0
    let updatedDraftContent: Prisma.InputJsonValue | null = null
    let slotIndex = 1

    if (targetDraft) {
      if (targetDraft.draftKey.includes('slot:2')) slotIndex = 2
      else if (targetDraft.draftKey.includes('slot:3')) slotIndex = 3

      const raw = targetDraft.content as Record<string, unknown> | null
      const isDetail = isDetailQuotationContent(raw)
      const isShort = isShortQuotationContent(raw)

      if (isDetail) {
        const normalized = normalizeQuotationContent(raw as QuotationDraftContent)
        const preDiscount = calculateQuotationTotals({
          ...normalized,
          discountAmount: 0,
          discountPercent: 0,
        })
        originalQuotationTotal = Math.max(0, Math.round(preDiscount.subtotal))
      } else if (isShort) {
        const normalizedShort = normalizeShortQuotationContent(raw as ShortQuotationContent)
        const preDiscount = buildShortQuotationSummary({ ...normalizedShort, discountAmount: 0 })
        originalQuotationTotal = Math.max(0, Math.round(preDiscount.grandTotal))
      } else {
        originalQuotationTotal = Math.max(0, Math.round(targetDraft.grandTotal ?? 0))
      }

      if (originalQuotationTotal <= 0) {
        return NextResponse.json(
          { success: false, error: 'Selected quotation total must be greater than 0.' },
          { status: 400 },
        )
      }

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

      if (isDetail) {
        const normalized = normalizeQuotationContent(raw as QuotationDraftContent)
        const updated: QuotationDraftContent = {
          ...normalized,
          discountAmount: finalDiscountAmount,
          discountPercent: discountType === 'PERCENTAGE' && mode === 'DISCOUNT' ? finalDiscountPercent : 0,
        }
        const totals = calculateQuotationTotals(updated)
        finalSettledValue = Math.max(0, Math.round(totals.grandTotal))
        finalDiscountAmount = Math.max(0, originalQuotationTotal - finalSettledValue)
        updatedDraftContent = updated as unknown as Prisma.InputJsonValue
      } else if (isShort) {
        const normalizedShort = normalizeShortQuotationContent(raw as ShortQuotationContent)
        const updatedShort: ShortQuotationContent = {
          ...normalizedShort,
          discountAmount: finalDiscountAmount,
        }
        const summary = buildShortQuotationSummary(updatedShort)
        finalSettledValue = Math.max(0, Math.round(summary.grandTotal))
        finalDiscountAmount = Math.max(0, originalQuotationTotal - finalSettledValue)
        updatedDraftContent = updatedShort as unknown as Prisma.InputJsonValue
      }
    } else {
      // Manual agreement value + honored amount without a quotation draft
      const rawBase = Number(body?.baseValue)
      const hasBase = Number.isFinite(rawBase) && rawBase >= 0
      const rawSettled = Number(body?.settledValue)

      if (mode === 'DISCOUNT' && hasBase) {
        const baseVal = Math.round(rawBase)
        if (discountType === 'PERCENTAGE') {
          const pct = Number(body?.discountValue)
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            return NextResponse.json(
              { success: false, error: 'Discount percentage must be between 0% and 100%.' },
              { status: 400 },
            )
          }
          finalDiscountPercent = Number(pct.toFixed(2))
          finalDiscountAmount = Math.min(baseVal, Math.max(0, Math.round((baseVal * finalDiscountPercent) / 100)))
        } else {
          const amt = Number(body?.discountValue)
          if (!Number.isFinite(amt) || amt < 0 || amt > baseVal) {
            return NextResponse.json(
              { success: false, error: `Honored amount must be between 0 and ৳ ${baseVal.toLocaleString()}.` },
              { status: 400 },
            )
          }
          finalDiscountAmount = Math.round(amt)
          finalDiscountPercent = baseVal > 0 ? Number(((finalDiscountAmount / baseVal) * 100).toFixed(2)) : 0
        }
        originalQuotationTotal = baseVal
        finalSettledValue = Math.max(0, baseVal - finalDiscountAmount)
      } else {
        if (!Number.isFinite(rawSettled) || rawSettled < 0) {
          return NextResponse.json(
            { success: false, error: 'Please enter a valid agreement value (0 or greater).' },
            { status: 400 },
          )
        }
        finalSettledValue = Math.round(rawSettled)
        if (hasBase && Math.round(rawBase) >= finalSettledValue) {
          originalQuotationTotal = Math.round(rawBase)
          finalDiscountAmount = Math.max(0, originalQuotationTotal - finalSettledValue)
          finalDiscountPercent =
            originalQuotationTotal > 0
              ? Number(((finalDiscountAmount / originalQuotationTotal) * 100).toFixed(2))
              : 0
        } else {
          const rawHonored = Number(body?.discountValue)
          finalDiscountAmount = Number.isFinite(rawHonored) && rawHonored > 0 ? Math.round(rawHonored) : 0
          originalQuotationTotal = finalSettledValue + finalDiscountAmount
          finalDiscountPercent =
            originalQuotationTotal > 0
              ? Number(((finalDiscountAmount / originalQuotationTotal) * 100).toFixed(2))
              : 0
        }
      }
    }

    const previousSettled = lead.agreementValue ?? targetDraft?.grandTotal ?? originalQuotationTotal
    const deltaAmount = finalSettledValue - previousSettled
    const initialAgreementValue = lead.initialAgreementValue ?? previousSettled

    const logNote =
      note ||
      (targetDraft
        ? `Quotation linked & Honored / Discount updated to ৳ ${finalDiscountAmount.toLocaleString()} (${finalDiscountPercent}%). Agreement value settled at ৳ ${finalSettledValue.toLocaleString()}.`
        : `Manual agreement value set to ৳ ${originalQuotationTotal.toLocaleString()} with Honored Amount ৳ ${finalDiscountAmount.toLocaleString()}. Settled: ৳ ${finalSettledValue.toLocaleString()}.`)

    await prisma.$transaction(async (tx) => {
      if (targetDraft) {
        await tx.quotationDraft.update({
          where: { id: targetDraft.id },
          data: {
            ...(updatedDraftContent ? { content: updatedDraftContent } : {}),
            grandTotal: finalSettledValue,
            status: 'FINALIZED',
            updatedById: auth.actorUserId,
          },
        })
      }

      await tx.lead.update({
        where: { id: leadId },
        data: {
          agreementValue: finalSettledValue,
          initialAgreementValue,
        },
      })

      if (targetDraft && lead.agreementDocument && typeof lead.agreementDocument.content === 'object' && lead.agreementDocument.content !== null) {
        const existingDoc = lead.agreementDocument.content as Record<string, unknown>
        const existingSchedule = Array.isArray(existingDoc.paymentSchedule)
          ? (existingDoc.paymentSchedule as AgreementPaymentStage[])
          : null
        await tx.agreementDocument.update({
          where: { leadId },
          data: {
            content: {
              ...existingDoc,
              agreementValue: String(finalSettledValue),
              ...(existingSchedule
                ? { paymentSchedule: recalculatePaymentScheduleAmounts(existingSchedule, finalSettledValue) }
                : {}),
            } as Prisma.InputJsonValue,
            updatedById: auth.actorUserId,
          },
        })
      }

      await tx.agreementValueLog.create({
        data: {
          leadId,
          quotationDraftId: targetDraft?.id ?? null,
          versionTitle: targetDraft ? null : `MANUAL:${originalQuotationTotal}:${finalDiscountAmount}`,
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
        selectedQuotationDraftId: targetDraft?.id ?? null,
        slotIndex,
        detailQuotationAvailable: Boolean(targetDraft && isDetailQuotationContent(targetDraft.content)),
        originalQuotationTotal,
        discountApplied: finalDiscountAmount,
        discountPercent: finalDiscountPercent,
        settledAgreementValue: finalSettledValue,
      },
    })
  } catch (error) {
    console.error('[agreement-leads][discount][PATCH]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update agreement value and discount' },
      { status: 500 },
    )
  }
}
