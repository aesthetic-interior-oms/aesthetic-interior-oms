import { hasProcurementRole, isProcurementLeader, isProjectCoordinator } from '@/lib/procurement-roles'

export const INDENT_STATUSES = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending Leader / PC Approval',
  LEADER_APPROVED: 'Approved (Leader / PC Editable)',
  FINAL_APPROVED: 'Final Approved (Sent to Accounts)',
  PURCHASED: 'Purchased',
  ISSUED: 'Issued (Legacy)',
  CANCELLED: 'Cancelled',
} as const

export type MaterialIndentStatusKey = keyof typeof INDENT_STATUSES

export function isIndentApprover(
  roles?: string[] | null,
  departments?: string[] | null,
): boolean {
  return isProcurementLeader(roles, departments) || isProjectCoordinator(roles, departments)
}

export function canAccessIndents(
  roles?: string[] | null,
  departments?: string[] | null,
): boolean {
  return hasProcurementRole(roles, departments) || isProjectCoordinator(roles, departments)
}

const HARD_LOCKED_INDENT_STATUSES = new Set([
  'FINAL_APPROVED',
  'PURCHASED',
  'CANCELLED',
])

const LOCKED_PO_STATUSES = new Set([
  'PENDING_ACCOUNTS_APPROVAL',
  'APPROVED',
  'FULFILLED',
])

export function isIndentHardLocked(
  indentStatus: string,
  poStatus?: string | null,
): boolean {
  if (HARD_LOCKED_INDENT_STATUSES.has(indentStatus)) return true
  if (poStatus && LOCKED_PO_STATUSES.has(poStatus)) return true
  return false
}

export function canEditIndent(params: {
  indentStatus: string
  poStatus?: string | null
  isApprover: boolean
  isOwnerOrAssignee: boolean
}): boolean {
  const { indentStatus, poStatus, isApprover, isOwnerOrAssignee } = params
  if (isIndentHardLocked(indentStatus, poStatus)) return false
  if (!isApprover && !isOwnerOrAssignee) return false

  if (indentStatus === 'LEADER_APPROVED') {
    return isApprover
  }

  return (
    indentStatus === 'DRAFT' ||
    indentStatus === 'PENDING_APPROVAL' ||
    indentStatus === 'ISSUED'
  )
}

export function canDeleteIndent(params: {
  indentStatus: string
  poStatus?: string | null
  isApprover: boolean
  isOwnerOrAssignee: boolean
}): boolean {
  const { indentStatus, poStatus, isApprover, isOwnerOrAssignee } = params
  if (isIndentHardLocked(indentStatus, poStatus)) return false
  if (!isApprover && !isOwnerOrAssignee) return false

  return indentStatus === 'DRAFT' || indentStatus === 'PENDING_APPROVAL'
}

export type IndentPermissions = {
  canEdit: boolean
  canDelete: boolean
  canSubmitForApproval: boolean
  canApprove: boolean
  canFinalApprove: boolean
  canReject: boolean
  canCompletePurchase: boolean
  isHardLocked: boolean
}

export function getIndentPermissions(params: {
  indentStatus: string
  poStatus?: string | null
  itemCount: number
  isApprover: boolean
  isOwnerOrAssignee: boolean
}): IndentPermissions {
  const { indentStatus, poStatus, itemCount, isApprover, isOwnerOrAssignee } = params
  const hardLocked = isIndentHardLocked(indentStatus, poStatus)

  return {
    canEdit: canEditIndent({ indentStatus, poStatus, isApprover, isOwnerOrAssignee }),
    canDelete: canDeleteIndent({ indentStatus, poStatus, isApprover, isOwnerOrAssignee }),
    canSubmitForApproval:
      indentStatus === 'DRAFT' && itemCount > 0 && (isApprover || isOwnerOrAssignee),
    canApprove: isApprover && indentStatus === 'PENDING_APPROVAL',
    canFinalApprove:
      isApprover &&
      itemCount > 0 &&
      (indentStatus === 'PENDING_APPROVAL' || indentStatus === 'LEADER_APPROVED'),
    canReject:
      isApprover &&
      !hardLocked &&
      (indentStatus === 'PENDING_APPROVAL' || indentStatus === 'LEADER_APPROVED'),
    canCompletePurchase:
      itemCount > 0 &&
      (indentStatus === 'FINAL_APPROVED' || indentStatus === 'ISSUED') &&
      poStatus === 'APPROVED',
    isHardLocked: hardLocked,
  }
}
