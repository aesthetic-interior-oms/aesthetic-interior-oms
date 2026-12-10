/**
 * Stages that follow CAD_PHASE in the lead lifecycle.
 * Once a lead reaches CAD_APPROVED or moves into any of these later stages,
 * Jr. CRM and Visit Department can no longer inline-edit visit/client data.
 */
const POST_CAD_APPROVED_STAGES = new Set([
  'QUOTATION_PHASE',
  'PARTIAL_QUOTATION_PHASE',
  'BUDGET_PHASE',
  'VISUALIZATION_PHASE',
  'CONVERSION',
  'PROJECT_SETUP',
  'MATERIAL_PLANNING',
  'PROCUREMENT',
  'SITE_EXECUTION',
  'QUALITY_CHECK',
  'HANDOVER',
])

export function hasReachedCadApproved(
  stage?: string | null,
  subStatus?: string | null,
): boolean {
  if (subStatus === 'CAD_APPROVED') return true
  if (stage && POST_CAD_APPROVED_STAGES.has(stage)) return true
  return false
}

export function canInlineEditVisitRecord(params: {
  isAdmin: boolean
  isJrCrm: boolean
  isVisitDepartment: boolean
  leadStage?: string | null
  leadSubStatus?: string | null
}): { allowed: boolean; reason?: string } {
  if (params.isAdmin) {
    return { allowed: true }
  }
  if (!params.isJrCrm && !params.isVisitDepartment) {
    return {
      allowed: false,
      reason: 'Only Admin, Jr. CRM, or Visit Department can edit visit rows.',
    }
  }
  if (hasReachedCadApproved(params.leadStage, params.leadSubStatus)) {
    return {
      allowed: false,
      reason: 'Locked: CAD phase has reached CAD Approved. Only Admin can edit.',
    }
  }
  return { allowed: true }
}
