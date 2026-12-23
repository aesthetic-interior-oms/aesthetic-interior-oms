'use server'

import prisma from '@/lib/prisma'
import { RequisitionWorkCategory, RequisitionStatus, LeadSubStatus, LeadAssignmentDepartment } from '@/generated/prisma/client'
import type { Prisma } from '@/generated/prisma/client'
import { requireDatabaseRoles } from '@/lib/authz'
import { hasBoqLeaderRole, isProjectCoordinator, canManageCeilingVendorWorkOrders } from '@/lib/boq-roles'
import { extractQuotationItems, type AgreementImpactAnalysis } from '@/lib/quotation-version-impact'

export type HistoricalRequisitionItem = {
  id: string
  requisitionId: string
  requisitionNo: string
  requisitionStatus: string
  workCategory: string
  materialName: string
  specifications: string | null
  netQuantity: number
  finalQuantity: number
  unit: string
  status: string
  purchasedQuantity: number
  receivedQuantity: number
  isQuotationDisabled: boolean
  quotationDisabledNote: string | null
  createdAt: string
}

export type AgreementSyncMeta = {
  hasActiveAgreementSubmission: boolean
  activeAgreementVersionName: string | null
  disabledItemIds: string[]
  disabledItemNotes: Record<string, string>
  newlyAddedItemIds: string[]
  historicalItemsByLineItemId: Record<string, HistoricalRequisitionItem[]>
}

type RequisitionVariantAttributes = Record<string, string | number | boolean | null | undefined>

export type RequisitionItemInput = {
  id?: string
  quotationLineItemId?: string
  workCategory: RequisitionWorkCategory
  materialName: string
  specifications?: string
  variantAttributes?: RequisitionVariantAttributes
  netQuantity: number
  wastagePercent: number
  finalQuantity: number
  unit: string
  productionPhase?: string
  remarks?: string
}

export async function getBoqDashboardStats() {
  try {
    const totalRequisitions = await prisma.materialRequisition.count()
    const draftCount = await prisma.materialRequisition.count({
      where: { status: 'DRAFT' },
    })
    const submittedCount = await prisma.materialRequisition.count({
      where: { status: 'SUBMITTED' },
    })
    const inProcurementCount = await prisma.materialRequisition.count({
      where: { status: 'IN_PROCUREMENT' },
    })
    const fulfilledCount = await prisma.materialRequisition.count({
      where: { status: 'FULFILLED' },
    })

    // Count leads with approved detail quotations
    const approvedQuotationsCount = await prisma.quotationDraft.count({
      where: {
        draftKey: 'detail',
      },
    })

    const recentRequisitions = await prisma.materialRequisition.findMany({
      take: 6,
      orderBy: { updatedAt: 'desc' },
      include: {
        lead: {
          select: {
            id: true,
            name: true,
            phone: true,
            location: true,
            stage: true,
          },
        },
        createdBy: {
          select: { fullName: true },
        },
        _count: {
          select: { items: true },
        },
      },
    })

    return {
      totalRequisitions,
      draftCount,
      submittedCount,
      inProcurementCount,
      fulfilledCount,
      approvedQuotationsCount,
      recentRequisitions,
    }
  } catch (error) {
    console.error('Error fetching BOQ dashboard stats:', error)
    return {
      totalRequisitions: 0,
      draftCount: 0,
      submittedCount: 0,
      inProcurementCount: 0,
      fulfilledCount: 0,
      approvedQuotationsCount: 0,
      recentRequisitions: [],
    }
  }
}

export type BoqAssignedTaskItem = {
  id: string
  name: string
  phone: string
  location: string
  stage: string
  subStatus: string | null
  agreementType: string | null
  accountStatus: string | null
  canAssign: boolean
  assigneeName: string
  boqAssignee: { id: string; fullName: string; email: string } | null
  boqAssignedAt: string | null
  quotationStatus: string
  quotationTotal: number
  requisitionStatus: string
  requisitionItemCount: number
  requisitionId: string | null
  requisitionCreatedBy: { id: string; fullName: string } | null
  requisitionUpdatedAt: string | null
  totalRequisitions: number
  requisitionBatches: Array<{
    id: string
    requisitionNo: string
    status: string
    notes: string | null
    itemCount: number
  }>
  updatedAt: string
}

const BOQ_ASSIGNABLE_SUBSTATUSES = new Set([
  'QUOTATION_APPROVED',
  'BOQ_ASSIGNED',
  'BOQ_WORKING',
  'BOQ_COMPLETED',
  'BOQ_CORRECTION',
])

export async function getBoqAssignedTasksPageData(): Promise<{
  tasks: BoqAssignedTaskItem[]
  canAssignBoq: boolean
  currentUserId: string | null
}> {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return { tasks: [], canAssignBoq: false, currentUserId: null }
    const currentUserId = authResult.actorUserId
    const actorDepartments = new Set(authResult.actor.userDepartments ?? [])
    const actorRoles = new Set(authResult.actorRoles.map((r) => r.trim().toLowerCase()))
    const isAdmin = actorDepartments.has('ADMIN') || actorRoles.has('admin')
    const isBoqLeader =
      isAdmin ||
      hasBoqLeaderRole(authResult.actorRoles) ||
      actorRoles.has('boq_team_leader') ||
      actorDepartments.has('boq_team_leader')

    // BOQ Team Leader & Admin see all production / agreement projects & BOQ assignments
    // Downstream BOQ members only see projects explicitly assigned to them
    const leads = await prisma.lead.findMany({
      where: isBoqLeader
        ? {
            OR: [
              {
                assignments: {
                  some: {
                    department: LeadAssignmentDepartment.BOQ,
                  },
                },
              },
              {
                stage: {
                  in: [
                    'CONVERSION' as any,
                    'PROJECT_SETUP' as any,
                    'MATERIAL_PLANNING' as any,
                    'PROCUREMENT' as any,
                    'SITE_EXECUTION' as any,
                    'QUALITY_CHECK' as any,
                    'HANDOVER' as any,
                  ],
                },
              },
              {
                agreementType: { not: null },
              },
            ],
          }
        : {
            assignments: {
              some: {
                department: LeadAssignmentDepartment.BOQ,
                userId: currentUserId,
              },
            },
          },
      orderBy: { updated_at: 'desc' },
      include: {
        assignee: {
          select: { id: true, fullName: true, email: true },
        },
        assignments: {
          where: { department: LeadAssignmentDepartment.BOQ },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { user: { select: { id: true, fullName: true, email: true } } },
        },
        quotationDrafts: {
          where: { draftKey: { startsWith: 'detail' } },
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            grandTotal: true,
            updatedAt: true,
          },
        },
        materialRequisitions: {
          orderBy: { createdAt: 'desc' },
          include: {
            createdBy: {
              select: { id: true, fullName: true },
            },
            _count: { select: { items: true } },
          },
        },
      },
    })

    const tasks: BoqAssignedTaskItem[] = leads.map((lead) => {
      const quotation = lead.quotationDrafts[0] || null
      const requisition = lead.materialRequisitions[0] || null
      const boqAssignment = lead.assignments[0] || null
      const canAssign =
        BOQ_ASSIGNABLE_SUBSTATUSES.has(String(lead.subStatus)) ||
        lead.stage === 'CONVERSION' ||
        lead.agreementType !== null ||
        lead.accountStatus !== null

      return {
        id: lead.id,
        name: lead.name,
        phone: lead.phone || 'N/A',
        location: lead.location || 'N/A',
        stage: lead.stage,
        subStatus: lead.subStatus ?? null,
        agreementType: lead.agreementType ?? null,
        accountStatus: lead.accountStatus ?? null,
        canAssign,
        assigneeName: lead.assignee?.fullName || 'Unassigned',
        boqAssignee: boqAssignment?.user ?? null,
        boqAssignedAt: boqAssignment?.createdAt ? boqAssignment.createdAt.toISOString() : null,
        quotationStatus: quotation?.status || 'NO_QUOTATION',
        quotationTotal: quotation?.grandTotal || 0,
        requisitionStatus: requisition?.status || 'NOT_STARTED',
        requisitionItemCount: requisition?._count.items || 0,
        requisitionId: requisition?.id || null,
        requisitionCreatedBy: requisition?.createdBy ?? null,
        requisitionUpdatedAt: requisition?.updatedAt ? requisition.updatedAt.toISOString() : null,
        totalRequisitions: lead.materialRequisitions.length,
        requisitionBatches: lead.materialRequisitions.map((r) => ({
          id: r.id,
          requisitionNo: r.requisitionNo,
          status: r.status,
          notes: r.notes,
          itemCount: r._count.items,
        })),
        updatedAt: lead.updated_at.toISOString(),
      }
    })

    return { tasks, canAssignBoq: isBoqLeader, currentUserId }
  } catch (error) {
    console.error('Error fetching BOQ assigned tasks:', error)
    return { tasks: [], canAssignBoq: false, currentUserId: null }
  }
}

export async function getBoqAssignedTasks() {
  const { tasks } = await getBoqAssignedTasksPageData()
  return tasks
}

export async function getLeadRequisitionData(
  leadId: string,
  requisitionId?: string,
  isNewBatch?: boolean
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return null
    const actorDepartments = new Set(authResult.actor.userDepartments ?? [])
    const actorRoles = new Set(authResult.actorRoles.map((r) => r.trim().toLowerCase()))
    const actorIsAdmin = actorDepartments.has('ADMIN') || actorRoles.has('admin')
    const isBoqLeader =
      actorRoles.has('boq_team_leader') ||
      actorDepartments.has('boq_team_leader') ||
      hasBoqLeaderRole(authResult.actorRoles)
    const isPc =
      actorDepartments.has('PROJECT_COORDINATOR') ||
      actorDepartments.has('PROJECT_CORDINATOR') ||
      actorRoles.has('project_coordinator') ||
      authResult.actorRoles.some((r) => r.toUpperCase().includes('PROJECT_COORDINATOR'))

    const isAssignedPc = Boolean(
      await prisma.leadAssignment.findFirst({
        where: {
          leadId,
          userId: authResult.actorUserId,
          department: LeadAssignmentDepartment.PROJECT_COORDINATOR,
        },
        select: { id: true },
      })
    )

    if (!actorIsAdmin && !isBoqLeader && !isPc && !isAssignedPc) {
      const assigned = await prisma.leadAssignment.findFirst({
        where: { leadId, department: LeadAssignmentDepartment.BOQ, userId: authResult.actorUserId },
        select: { id: true },
      })
      if (!assigned) return null
    }
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        quotationDrafts: {
          where: {
            AND: [
              {
                OR: [
                  { draftKey: { startsWith: 'detail' } },
                  { draftKey: { startsWith: 'pc:slot:' } },
                ],
              },
              { NOT: { draftKey: { contains: 'version:' } } },
            ],
          },
          orderBy: { updatedAt: 'desc' },
        },
        materialRequisitions: {
          orderBy: { createdAt: 'desc' },
          include: {
            items: {
              orderBy: { id: 'asc' },
            },
            amendments: {
              orderBy: { requestedAt: 'desc' },
              include: {
                requestedBy: { select: { fullName: true } },
              },
            },
            _count: {
              select: { items: true },
            },
          },
        },
      },
    })

    if (!lead) return null

    const detailQuotation =
      lead.quotationDrafts.find((d) => d.status === 'FINALIZED') ??
      lead.quotationDrafts[0] ??
      null

    // Load active Agreement Quotation submission (if any) so Requisition Builder stays synced
    const activeAgreementSubmission = lead.activeAgreementSubmissionId
      ? await prisma.quotationWorkSubmission.findFirst({
          where: { id: lead.activeAgreementSubmissionId, leadId },
          select: {
            id: true,
            versionName: true,
            contentSnapshot: true,
            impactAnalysis: true,
          },
        })
      : await prisma.quotationWorkSubmission.findFirst({
          where: { leadId, isActiveAgreement: true },
          orderBy: { promotedToAgreementAt: 'desc' },
          select: {
            id: true,
            versionName: true,
            contentSnapshot: true,
            impactAnalysis: true,
          },
        })

    const effectiveQuotationContent =
      activeAgreementSubmission?.contentSnapshot ?? detailQuotation?.content ?? null

    // Build cross-batch historical requisition map and disabled/newly-added sync metadata
    const disabledItemIdSet = new Set<string>()
    const disabledItemNotes: Record<string, string> = {}
    const historicalItemsByLineItemId: Record<string, HistoricalRequisitionItem[]> = {}

    for (const req of lead.materialRequisitions) {
      for (const item of req.items) {
        if (item.quotationLineItemId) {
          if (!historicalItemsByLineItemId[item.quotationLineItemId]) {
            historicalItemsByLineItemId[item.quotationLineItemId] = []
          }
          historicalItemsByLineItemId[item.quotationLineItemId].push({
            id: item.id,
            requisitionId: req.id,
            requisitionNo: req.requisitionNo,
            requisitionStatus: req.status,
            workCategory: item.workCategory,
            materialName: item.materialName,
            specifications: item.specifications ?? null,
            netQuantity: Number(item.netQuantity ?? 0),
            finalQuantity: Number(item.finalQuantity ?? 0),
            unit: item.unit,
            status: item.status,
            purchasedQuantity: Number(item.purchasedQuantity ?? 0),
            receivedQuantity: Number(item.receivedQuantity ?? 0),
            isQuotationDisabled: Boolean(item.isQuotationDisabled),
            quotationDisabledNote: item.quotationDisabledNote ?? null,
            createdAt: req.createdAt.toISOString(),
          })
          if (item.isQuotationDisabled) {
            disabledItemIdSet.add(item.quotationLineItemId)
            if (item.quotationDisabledNote && !disabledItemNotes[item.quotationLineItemId]) {
              disabledItemNotes[item.quotationLineItemId] = item.quotationDisabledNote
            }
          }
        }
      }
    }

    const extractedSnapshotItems = extractQuotationItems(effectiveQuotationContent)
    for (const snapItem of extractedSnapshotItems) {
      if (!snapItem.included && snapItem.id) {
        disabledItemIdSet.add(snapItem.id)
        if (!disabledItemNotes[snapItem.id] && activeAgreementSubmission?.versionName) {
          disabledItemNotes[snapItem.id] = `Disabled in Agreement Quotation "${activeAgreementSubmission.versionName}"`
        }
      }
    }

    const newlyAddedItemIdSet = new Set<string>()
    const impact = activeAgreementSubmission?.impactAnalysis as AgreementImpactAnalysis | null | undefined
    if (impact?.diff?.added && (impact.diff.previousCount ?? 0) > 0) {
      const addedIds = new Set(
        impact.diff.added.map((a) => a.id).filter((id): id is string => Boolean(id)),
      )
      const addedNames = new Set(
        impact.diff.added.map((a) => a.name.trim().toLowerCase()).filter(Boolean),
      )
      for (const snapItem of extractedSnapshotItems) {
        if (!snapItem.included || !snapItem.id) continue
        if (
          addedIds.has(snapItem.id) ||
          addedNames.has(snapItem.name.trim().toLowerCase())
        ) {
          newlyAddedItemIdSet.add(snapItem.id)
        }
      }
    }

    const agreementSyncMeta: AgreementSyncMeta = {
      hasActiveAgreementSubmission: Boolean(activeAgreementSubmission),
      activeAgreementVersionName: activeAgreementSubmission?.versionName ?? null,
      disabledItemIds: Array.from(disabledItemIdSet),
      disabledItemNotes,
      newlyAddedItemIds: Array.from(newlyAddedItemIdSet),
      historicalItemsByLineItemId,
    }

    const floorRequisitions = lead.materialRequisitions.filter(
      (r) => !(r.notes || '').startsWith('[SIMPLE_REQUISITION]'),
    )
    const allRequisitions = floorRequisitions.map((r) => ({
      id: r.id,
      requisitionNo: r.requisitionNo,
      status: r.status,
      notes: r.notes,
      itemCount: r._count?.items ?? r.items?.length ?? 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }))

    let activeRequisition = null
    if (isNewBatch) {
      activeRequisition = null
    } else if (requisitionId) {
      activeRequisition = lead.materialRequisitions.find((r) => r.id === requisitionId) || null
    } else {
      // Pick the most relevant floor-based batch:
      // Prefer latest DRAFT, then SUBMITTED, then latest overall
      activeRequisition =
        floorRequisitions.find((r) => r.status === 'DRAFT') ||
        floorRequisitions.find((r) => r.status === 'SUBMITTED') ||
        floorRequisitions[0] ||
        null
    }

    const canManageCeilingWorkOrder =
      actorIsAdmin || isBoqLeader || isPc || isAssignedPc

    const rawAgreements = await prisma.vendorAgreement.findMany({
      where: { leadId },
      include: {
        vendor: {
          select: {
            id: true,
            vendorId: true,
            vendorName: true,
            vendorCompanyName: true,
            vendorType: true,
            primaryPhone: true,
            primaryEmail: true,
          },
        },
        createdBy: {
          select: { id: true, fullName: true },
        },
        milestones: {
          orderBy: { createdAt: 'asc' },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          include: {
            milestone: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    const vendorAgreements = rawAgreements.map((ag) => {
      const totalPaid = ag.payments.reduce((sum, p) => sum + p.amount, 0)
      const balance = ag.agreementValue - totalPaid
      const paidPercent = ag.agreementValue > 0 ? (totalPaid / ag.agreementValue) * 100 : 0
      const retentionHeld = ag.retentionReleased ? 0 : (ag.agreementValue * ag.retentionPercent) / 100
      return {
        id: ag.id,
        workOrderNo: ag.workOrderNo,
        workCategory: ag.workCategory,
        quotationLineItemId: ag.quotationLineItemId,
        agreementValue: ag.agreementValue,
        workScope: ag.workScope,
        workStatus: ag.workStatus,
        retentionPercent: ag.retentionPercent,
        retentionReleased: ag.retentionReleased,
        notes: ag.notes,
        createdAt: ag.createdAt.toISOString(),
        vendor: ag.vendor,
        createdBy: ag.createdBy,
        totalPaid,
        balance,
        paidPercent,
        retentionHeld,
        milestones: ag.milestones.map((m) => ({
          id: m.id,
          title: m.title,
          amount: m.amount,
          dueDate: m.dueDate ? m.dueDate.toISOString() : null,
          isPaid: m.isPaid,
          paidAt: m.paidAt ? m.paidAt.toISOString() : null,
          notes: m.notes,
        })),
        payments: ag.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          paymentDate: p.paymentDate.toISOString(),
          paymentMethod: p.paymentMethod,
          voucherNo: p.voucherNo,
          note: p.note,
          milestone: p.milestone,
        })),
      }
    })

    return {
      lead: {
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        location: lead.location,
        budget: lead.budget,
        stage: lead.stage,
        subStatus: lead.subStatus,
      },
      detailQuotation: detailQuotation || effectiveQuotationContent
        ? {
            id: detailQuotation?.id ?? activeAgreementSubmission?.id ?? 'agreement-snapshot',
            grandTotal: detailQuotation?.grandTotal ?? 0,
            projectSqft: detailQuotation?.projectSqft ?? null,
            status: detailQuotation?.status ?? 'APPROVED',
            content: effectiveQuotationContent,
          }
        : null,
      agreementSyncMeta,
      requisition: activeRequisition
        ? {
            id: activeRequisition.id,
            requisitionNo: activeRequisition.requisitionNo,
            status: activeRequisition.status,
            notes: activeRequisition.notes,
            rejectionReason: activeRequisition.rejectionReason,
            cancellationReason: activeRequisition.cancellationReason,
            items: activeRequisition.items,
            amendments: activeRequisition.amendments,
          }
        : null,
      allRequisitions,
      vendorAgreements,
      canManageCeilingWorkOrder,
      isBoqLeader,
      isPc: isPc || isAssignedPc,
    }
  } catch (error) {
    console.error('Error fetching lead requisition data:', error)
    return null
  }
}

export async function saveMaterialRequisition(input: {
  leadId: string
  requisitionId?: string | null
  isNewBatch?: boolean
  batchTitle?: string
  quotationDraftId?: string
  status?: RequisitionStatus
  notes?: string
  items: RequisitionItemInput[]
  requisitionKind?: 'FLOOR_BASED' | 'SIMPLE'
}) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return { success: false, error: 'Unauthorized' }
    const actorDepartments = new Set(authResult.actor.userDepartments ?? [])
    const actorRoles = new Set(authResult.actorRoles.map((r) => r.trim().toLowerCase()))
    const actorIsAdmin = actorDepartments.has('ADMIN') || actorRoles.has('admin')
    const isBoqLeader =
      actorRoles.has('boq_team_leader') ||
      actorDepartments.has('boq_team_leader') ||
      hasBoqLeaderRole(authResult.actorRoles)
    const isPc =
      actorDepartments.has('PROJECT_COORDINATOR') ||
      actorDepartments.has('PROJECT_CORDINATOR') ||
      actorRoles.has('project_coordinator') ||
      authResult.actorRoles.some((r) => r.toUpperCase().includes('PROJECT_COORDINATOR'))

    const isAssignedPc = Boolean(
      await prisma.leadAssignment.findFirst({
        where: {
          leadId: input.leadId,
          userId: authResult.actorUserId,
          department: LeadAssignmentDepartment.PROJECT_COORDINATOR,
        },
        select: { id: true },
      })
    )

    if (!actorIsAdmin && !isBoqLeader && !isPc && !isAssignedPc) {
      const assigned = await prisma.leadAssignment.findFirst({
        where: { leadId: input.leadId, department: LeadAssignmentDepartment.BOQ, userId: authResult.actorUserId },
        select: { id: true },
      })
      if (!assigned) return { success: false, error: 'This project is not assigned to you.' }
    }

    const requisitionNo = `REQ-${Date.now().toString().slice(-6)}`

    const isSimpleKind = input.requisitionKind === 'SIMPLE'
    const normalizedNotes = isSimpleKind
      ? `[SIMPLE_REQUISITION]${input.notes ? ` ${input.notes.replace(/^\[SIMPLE_REQUISITION\]\s*/i, '')}` : ''}`
      : input.notes

    let targetRequisition = null

    if (input.requisitionId && !input.isNewBatch) {
      targetRequisition = await prisma.materialRequisition.findUnique({
        where: { id: input.requisitionId },
      })
    } else if (!input.isNewBatch) {
      // Find an editable draft or rejected requisition for this lead matching the kind
      targetRequisition = await prisma.materialRequisition.findFirst({
        where: {
          leadId: input.leadId,
          status: { in: ['DRAFT', 'REJECTED'] },
          ...(isSimpleKind
            ? { notes: { startsWith: '[SIMPLE_REQUISITION]' } }
            : {
                OR: [
                  { notes: null },
                  { NOT: { notes: { startsWith: '[SIMPLE_REQUISITION]' } } },
                ],
              }),
        },
        orderBy: { updatedAt: 'desc' },
      })
    }

    let requisitionId: string
    let finalRequisitionNo = requisitionNo

    let lockedItems: Array<{
      materialName: string
      workCategory: string
      quotationLineItemId: string | null
    }> = []

    if (targetRequisition) {
      // If target batch is in procurement or fulfilled and user tried to overwrite it in-place:
      if (targetRequisition.status === 'IN_PROCUREMENT' || targetRequisition.status === 'FULFILLED') {
        // Auto-create as new supplemental batch so ongoing site work/procurement NEVER blocks new requisitions!
        const newReq = await prisma.materialRequisition.create({
          data: {
            leadId: input.leadId,
            quotationDraftId: input.quotationDraftId,
            requisitionNo,
            status: input.status || 'DRAFT',
            notes: normalizedNotes || `Supplemental: ${input.batchTitle || 'Batch'}`,
            createdById: authResult.actorUserId,
          },
        })
        requisitionId = newReq.id
        finalRequisitionNo = newReq.requisitionNo
      } else {
        // Update existing editable requisition
        await prisma.materialRequisition.update({
          where: { id: targetRequisition.id },
          data: {
            status: input.status || targetRequisition.status,
            notes: normalizedNotes !== undefined ? normalizedNotes : targetRequisition.notes,
            quotationDraftId: input.quotationDraftId || targetRequisition.quotationDraftId,
            ...(input.status === 'SUBMITTED' ? { rejectionReason: null } : {}),
          },
        })
        // Preserve materials that are already PURCHASED (or DELIVERED/APPLIED/STORED) or disabled in Agreement Quotation so BOQ cannot modify or delete them
        const lockedStatuses = ['PURCHASED', 'DELIVERED', 'APPLIED', 'STORED'] as const
        lockedItems = await prisma.materialRequisitionItem.findMany({
          where: {
            requisitionId: targetRequisition.id,
            OR: [
              { status: { in: [...lockedStatuses] } },
              { isQuotationDisabled: true },
            ],
          },
          select: {
            materialName: true,
            workCategory: true,
            quotationLineItemId: true,
          },
        })

        // Clear only unlocked & active items
        await prisma.materialRequisitionItem.deleteMany({
          where: {
            requisitionId: targetRequisition.id,
            status: { notIn: [...lockedStatuses] },
            isQuotationDisabled: false,
          },
        })
        requisitionId = targetRequisition.id
        finalRequisitionNo = targetRequisition.requisitionNo
      }
    } else {
      // Create new header (new batch or supplemental)
      const newReq = await prisma.materialRequisition.create({
        data: {
          leadId: input.leadId,
          quotationDraftId: input.quotationDraftId,
          requisitionNo,
          status: input.status || 'DRAFT',
          notes: normalizedNotes || input.batchTitle || null,
          createdById: authResult.actorUserId,
        },
      })
      requisitionId = newReq.id
      finalRequisitionNo = newReq.requisitionNo
    }

    // Non-blocking decoupled state update:
    // Only advance lead subStatus if it's still in initial BOQ intake.
    // NEVER downgrade or block if site work is already underway!
    const lead = await prisma.lead.findUnique({
      where: { id: input.leadId },
      select: { subStatus: true, stage: true },
    })

    if (lead) {
      const isEarlyBoqPhase = [
        LeadSubStatus.BOQ_ASSIGNED,
        LeadSubStatus.BOQ_WORKING,
        LeadSubStatus.BOQ_CORRECTION,
      ].includes(lead.subStatus as any)

      if (isEarlyBoqPhase) {
        const nextSubStatus =
          input.status === RequisitionStatus.SUBMITTED
            ? LeadSubStatus.BOQ_COMPLETED
            : LeadSubStatus.BOQ_WORKING
        await prisma.lead.update({
          where: { id: input.leadId },
          data: { subStatus: nextSubStatus },
        })
      }
    }

    // Block adding new requisition rows for products disabled in the active Agreement Quotation
    const activeAgreementForSave = await prisma.quotationWorkSubmission.findFirst({
      where: { leadId: input.leadId, isActiveAgreement: true },
      orderBy: { promotedToAgreementAt: 'desc' },
      select: { contentSnapshot: true },
    })
    const disabledSnapshotLineIds = new Set(
      extractQuotationItems(activeAgreementForSave?.contentSnapshot)
        .filter((i) => !i.included && i.id)
        .map((i) => i.id as string),
    )

    // Insert unlocked line items (skipping any locked PURCHASED+ / disabled items that were preserved)
    const lockedKeys = new Set(
      lockedItems.map(
        (li) => `${li.workCategory}::${li.materialName}::${li.quotationLineItemId ?? ''}`,
      ),
    )
    const itemsToInsert = input.items.filter(
      (item) =>
        !(item.quotationLineItemId && disabledSnapshotLineIds.has(item.quotationLineItemId)) &&
        !lockedKeys.has(
          `${item.workCategory}::${item.materialName}::${item.quotationLineItemId ?? ''}`,
        ),
    )

    if (requisitionId && itemsToInsert.length > 0) {
      await prisma.materialRequisitionItem.createMany({
        data: itemsToInsert.map((item) => {
          const parsedNetQuantity = Number(item.netQuantity)
          const netQuantity = Number.isFinite(parsedNetQuantity) ? parsedNetQuantity : 1
          const parsedWastagePercent = Number(item.wastagePercent)
          const parsedFinalQuantity = Number(item.finalQuantity)
          return {
            requisitionId,
            quotationLineItemId: item.quotationLineItemId,
            workCategory: item.workCategory,
            materialName: item.materialName,
            specifications: item.specifications,
            variantAttributes: (item.variantAttributes || {}) as Prisma.InputJsonValue,
            netQuantity,
            wastagePercent: Number.isFinite(parsedWastagePercent) ? parsedWastagePercent : 0,
            finalQuantity: Number.isFinite(parsedFinalQuantity) ? parsedFinalQuantity : netQuantity,
            unit: item.unit || 'Pcs',
            productionPhase: item.productionPhase,
            remarks: item.remarks,
          }
        }),
      })
    }

    return {
      success: true,
      requisitionId,
      requisitionNo: finalRequisitionNo,
      status: input.status || 'DRAFT',
    }
  } catch (error) {
    console.error('Error saving material requisition:', error)
    return { success: false, error: String(error) }
  }
}

export async function pushPartialRequisition(input: {
  leadId: string
  batchTitle?: string
  notes?: string
  quotationDraftId?: string
  items: RequisitionItemInput[]
}) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return { success: false, error: 'Unauthorized' }
    if (!input.items || input.items.length === 0) {
      return { success: false, error: 'No items selected to push into Purchase pipeline.' }
    }

    const requisitionNo = `REQ-P-${Date.now().toString().slice(-6)}`
    const newReq = await prisma.materialRequisition.create({
      data: {
        leadId: input.leadId,
        quotationDraftId: input.quotationDraftId,
        requisitionNo,
        status: RequisitionStatus.SUBMITTED,
        notes: input.batchTitle || input.notes || 'Partial Requisition Batch',
        createdById: authResult.actorUserId,
      },
    })

    await prisma.materialRequisitionItem.createMany({
      data: input.items.map((item) => {
        const parsedNetQuantity = Number(item.netQuantity)
        const netQuantity = Number.isFinite(parsedNetQuantity) ? parsedNetQuantity : 1
        const parsedWastagePercent = Number(item.wastagePercent)
        const parsedFinalQuantity = Number(item.finalQuantity)
        return {
          requisitionId: newReq.id,
          quotationLineItemId: item.quotationLineItemId,
          workCategory: item.workCategory,
          materialName: item.materialName,
          specifications: item.specifications,
          variantAttributes: (item.variantAttributes || {}) as Prisma.InputJsonValue,
          netQuantity,
          wastagePercent: Number.isFinite(parsedWastagePercent) ? parsedWastagePercent : 0,
          finalQuantity: Number.isFinite(parsedFinalQuantity) ? parsedFinalQuantity : netQuantity,
          unit: item.unit || 'Pcs',
          productionPhase: item.productionPhase,
          remarks: item.remarks,
        }
      }),
    })

    return {
      success: true,
      requisitionId: newReq.id,
      requisitionNo: newReq.requisitionNo,
      message: `Pushed ${input.items.length} items to Purchase as ${newReq.requisitionNo}`,
    }
  } catch (error) {
    console.error('Error pushing partial requisition:', error)
    return { success: false, error: String(error) }
  }
}

import { DEFAULT_CABINET_CATALOG, type CabinetCatalogConfig } from '@/lib/boq-cabinet-catalog'
export type { CabinetCatalogConfig }

export async function getBoqCabinetCatalog(): Promise<CabinetCatalogConfig> {
  try {
    const items = await prisma.boqBoardFinishItem.findMany({
      where: { isActive: true },
      orderBy: [{ serialNo: 'asc' }, { name: 'asc' }],
    })

    if (items.length > 0) {
      const baseMaterials = items.filter((i) => i.type === 'BOARD').map((i) => i.name)
      const solidShades = items.filter((i) => i.type === 'PRELAMINATED').map((i) => i.name)
      const hplBrands = items.filter((i) => i.type === 'HPL').map((i) => i.name)
      const docuOptions = items.filter((i) => i.type === 'DOCU').map((i) => i.name)

      return {
        ...DEFAULT_CABINET_CATALOG,
        baseMaterials: baseMaterials.length > 0 ? baseMaterials : DEFAULT_CABINET_CATALOG.baseMaterials,
        solidShades: solidShades.length > 0 ? solidShades : DEFAULT_CABINET_CATALOG.solidShades,
        hplBrands: hplBrands.length > 0 ? hplBrands : DEFAULT_CABINET_CATALOG.hplBrands,
        docuOptions: docuOptions.length > 0 ? docuOptions : (DEFAULT_CABINET_CATALOG.docuOptions || ['Glossy', 'Soft matt', 'White Duco']),
      }
    }
  } catch (error) {
    console.error('Error fetching dynamic BOQ catalog:', error)
  }
  return DEFAULT_CABINET_CATALOG
}

export async function createBoqAmendment(leadId: string, changeDescription: string) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return { success: false, error: 'Unauthorized' }

    if (!changeDescription.trim()) {
      return { success: false, error: 'Change description is required.' }
    }

    const requisition = await prisma.materialRequisition.findFirst({
      where: { leadId },
      select: { id: true },
    })

    if (!requisition) {
      return { success: false, error: 'No requisition found for this project.' }
    }

    const amendment = await prisma.requisitionAmendment.create({
      data: {
        requisitionId: requisition.id,
        changeDescription: changeDescription.trim(),
        requestedById: authResult.actorUserId,
        status: 'PENDING',
      },
    })

    return { success: true, data: amendment }
  } catch (error) {
    console.error('Error creating BOQ amendment:', error)
    return { success: false, error: 'Failed to submit amendment request.' }
  }
}

export async function getLeadTotalRequisitionData(leadId: string) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return null

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        materialRequisitions: {
          include: {
            items: { orderBy: { id: 'asc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
        quotationDrafts: {
          where: { draftKey: { startsWith: 'detail' } },
          orderBy: { updatedAt: 'desc' },
          take: 1,
        },
      },
    })

    if (!lead) return null

    const simpleRequisitions = lead.materialRequisitions.filter((r) =>
      (r.notes || '').startsWith('[SIMPLE_REQUISITION]'),
    )
    const floorRequisitions = lead.materialRequisitions.filter(
      (r) => !(r.notes || '').startsWith('[SIMPLE_REQUISITION]'),
    )

    const activeSimpleReq =
      simpleRequisitions.find((r) => r.status === 'DRAFT') ||
      simpleRequisitions[0] ||
      null

    const detailQuotation = lead.quotationDrafts[0] || null

    return {
      lead: {
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        location: lead.location,
      },
      detailQuotation: detailQuotation
        ? {
            id: detailQuotation.id,
            content: detailQuotation.content as Record<string, unknown> | null,
          }
        : null,
      simpleRequisition: activeSimpleReq
        ? {
            id: activeSimpleReq.id,
            requisitionNo: activeSimpleReq.requisitionNo,
            status: activeSimpleReq.status,
            notes: (activeSimpleReq.notes || '').replace(/^\[SIMPLE_REQUISITION\]\s*/i, ''),
            items: activeSimpleReq.items,
          }
        : null,
      floorRequisitions: floorRequisitions.map((r) => ({
        id: r.id,
        requisitionNo: r.requisitionNo,
        status: r.status,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
        items: r.items,
      })),
    }
  } catch (error) {
    console.error('Error fetching lead total requisition data:', error)
    return null
  }
}

