import { formatPaymentMethodLabel, extractPaymentDetails } from '@/lib/conveyance-payment'

export type AuditFieldDiff = {
  field: string
  from: string
  to: string
}

export type EnrichedConveyanceAuditLog = {
  id: string
  requestId: string
  action: string
  createdAt: string
  actor: { id: string; fullName: string }
  title: string
  summary: string
  category: 'STATUS' | 'EDIT' | 'DELETE' | 'SETTINGS'
  voucherNo: string | null
  clientName: string | null
  amount: number | null
  changes: AuditFieldDiff[]
  beforeData: Record<string, unknown>
  afterData: Record<string, unknown> | null
}

function asObj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asStr(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value.trim() || '—'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return '—'
}

function asMoney(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `৳${value.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
  }
  return '—'
}

function billCount(obj: Record<string, unknown> | null): number | null {
  if (!obj) return null
  return Array.isArray(obj.bills) ? obj.bills.length : null
}

export function enrichConveyanceAuditLog(raw: {
  id: string
  requestId: string
  action: string
  createdAt: Date | string
  actor: { id: string; fullName: string }
  beforeData: unknown
  afterData: unknown
}): EnrichedConveyanceAuditLog {
  const before = asObj(raw.beforeData) ?? {}
  const after = asObj(raw.afterData)
  const createdAt =
    raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt)

  const voucherNo =
    (after && typeof after.voucherNo === 'string' && after.voucherNo) ||
    (typeof before.voucherNo === 'string' && before.voucherNo) ||
    null
  const clientName =
    (after && typeof after.clientName === 'string' && after.clientName) ||
    (typeof before.clientName === 'string' && before.clientName) ||
    null
  const amount =
    (after && typeof after.approvedAmount === 'number' && after.approvedAmount) ||
    (after && typeof after.amount === 'number' && after.amount) ||
    (typeof before.amount === 'number' ? before.amount : null)

  // Settings / Config logs
  if (raw.action === 'PAYMENT_ACCOUNTS_CONFIG') {
    const prevMobile = Array.isArray(before.mobileBanking) ? before.mobileBanking.length : 0
    const nextMobile = after && Array.isArray(after.mobileBanking) ? after.mobileBanking.length : 0
    const prevBank = Array.isArray(before.bankAccounts) ? before.bankAccounts.length : 0
    const nextBank = after && Array.isArray(after.bankAccounts) ? after.bankAccounts.length : 0
    return {
      id: raw.id,
      requestId: raw.requestId,
      action: raw.action,
      createdAt,
      actor: raw.actor,
      title: 'Updated Payment Accounts',
      summary: `${raw.actor.fullName} updated company payment accounts (Mobile Banking: ${prevMobile} → ${nextMobile}, Bank: ${prevBank} → ${nextBank}).`,
      category: 'SETTINGS',
      voucherNo: null,
      clientName: null,
      amount: null,
      changes: [
        { field: 'Mobile Banking Accounts', from: String(prevMobile), to: String(nextMobile) },
        { field: 'Bank Accounts', from: String(prevBank), to: String(nextBank) },
      ],
      beforeData: before,
      afterData: after,
    }
  }

  if (raw.action === 'PROJECT_CLIENTS_CONFIG') {
    const prevCount = Array.isArray(raw.beforeData) ? raw.beforeData.length : 0
    const nextCount = Array.isArray(raw.afterData) ? raw.afterData.length : 0
    return {
      id: raw.id,
      requestId: raw.requestId,
      action: raw.action,
      createdAt,
      actor: raw.actor,
      title: 'Updated Project & Client List',
      summary: `${raw.actor.fullName} updated the temporary Project & Client list (${prevCount} → ${nextCount} entries).`,
      category: 'SETTINGS',
      voucherNo: null,
      clientName: null,
      amount: null,
      changes: [{ field: 'Total Entries', from: String(prevCount), to: String(nextCount) }],
      beforeData: before,
      afterData: after,
    }
  }

  if (raw.action === 'COLUMN_LAYOUT_CONFIG') {
    return {
      id: raw.id,
      requestId: raw.requestId,
      action: raw.action,
      createdAt,
      actor: raw.actor,
      title: 'Updated Table Column Layout',
      summary: `${raw.actor.fullName} updated their saved conveyance table column layout.`,
      category: 'SETTINGS',
      voucherNo: null,
      clientName: null,
      amount: null,
      changes: [],
      beforeData: before,
      afterData: after,
    }
  }

  // Conveyance request logs
  const changes: AuditFieldDiff[] = []
  const label = voucherNo ? `Voucher ${voucherNo}` : clientName ? `"${clientName}"` : `Request ${raw.requestId.slice(-6)}`

  if (raw.action === 'DELETED' || !after) {
    return {
      id: raw.id,
      requestId: raw.requestId,
      action: raw.action,
      createdAt,
      actor: raw.actor,
      title: 'Deleted Conveyance Request',
      summary: `${raw.actor.fullName} deleted ${label} (${asMoney(before.amount)}, status: ${asStr(before.status)}).`,
      category: 'DELETE',
      voucherNo,
      clientName,
      amount: typeof before.amount === 'number' ? before.amount : null,
      changes: [
        { field: 'Status', from: asStr(before.status), to: 'DELETED' },
        { field: 'Amount', from: asMoney(before.amount), to: 'Removed' },
      ],
      beforeData: before,
      afterData: null,
    }
  }

  const prevStatus = asStr(before.status)
  const nextStatus = asStr(after.status)
  if (prevStatus !== nextStatus) {
    changes.push({ field: 'Status', from: prevStatus, to: nextStatus })
  }
  if (before.amount !== after.amount) {
    changes.push({ field: 'Prepared Amount', from: asMoney(before.amount), to: asMoney(after.amount) })
  }
  if (before.approvedAmount !== after.approvedAmount) {
    changes.push({
      field: 'Approved Amount',
      from: asMoney(before.approvedAmount),
      to: asMoney(after.approvedAmount),
    })
  }
  if (asStr(before.voucherNo) !== asStr(after.voucherNo)) {
    changes.push({ field: 'Voucher No', from: asStr(before.voucherNo), to: asStr(after.voucherNo) })
  }
  if (asStr(before.clientName) !== asStr(after.clientName)) {
    changes.push({ field: 'Project / Client', from: asStr(before.clientName), to: asStr(after.clientName) })
  }
  if (asStr(before.clientLocation) !== asStr(after.clientLocation)) {
    changes.push({ field: 'Location', from: asStr(before.clientLocation), to: asStr(after.clientLocation) })
  }
  if (asStr(before.note) !== asStr(after.note)) {
    changes.push({ field: 'Requester Note', from: asStr(before.note), to: asStr(after.note) })
  }
  if (asStr(before.accountsNote) !== asStr(after.accountsNote)) {
    changes.push({ field: 'Reviewer Note', from: asStr(before.accountsNote), to: asStr(after.accountsNote) })
  }
  const prevBills = billCount(before)
  const nextBills = billCount(after)
  if (prevBills !== null && nextBills !== null && prevBills !== nextBills) {
    changes.push({ field: 'Transit Slips', from: String(prevBills), to: String(nextBills) })
  }

  const paymentDetails = extractPaymentDetails(after)
  if (paymentDetails) {
    changes.push({
      field: 'Payment Method',
      from: '—',
      to: formatPaymentMethodLabel(paymentDetails),
    })
  }

  let title = 'Updated Conveyance Request'
  let summary = `${raw.actor.fullName} updated ${label}.`
  let category: EnrichedConveyanceAuditLog['category'] = 'EDIT'

  if (raw.action === 'STATUS_CHANGED') {
    category = 'STATUS'
    if (nextStatus === 'APPROVED') {
      title = 'Approved Conveyance'
      summary = `${raw.actor.fullName} approved ${label} for ${asMoney(after.approvedAmount ?? after.amount)} (Prepared: ${asMoney(before.amount)}).`
    } else if (nextStatus === 'PAID') {
      title = 'Marked Conveyance as Paid'
      const methodStr = paymentDetails ? ` via ${formatPaymentMethodLabel(paymentDetails)}` : ''
      summary = `${raw.actor.fullName} marked ${label} (${asMoney(after.approvedAmount ?? after.amount)}) as PAID${methodStr}.`
    } else if (nextStatus === 'REJECTED') {
      title = prevStatus === 'APPROVED' ? 'Rejected Approved Conveyance' : 'Rejected Conveyance'
      summary = `${raw.actor.fullName} rejected ${label} (was ${prevStatus})${after.accountsNote ? ` — Note: "${asStr(after.accountsNote)}"` : ''}.`
    }
  } else if (raw.action === 'CORRECTED') {
    title = 'Resubmitted Rejected Conveyance'
    summary = `${raw.actor.fullName} edited and resubmitted ${label} (${asMoney(before.amount)} → ${asMoney(after.amount)}) for re-review.`
  } else if (raw.action === 'EDITED') {
    title = 'Edited Conveyance Details'
    summary = `${raw.actor.fullName} edited ${label}${changes.length > 0 ? ` (${changes.map((c) => c.field).join(', ')})` : ''}.`
  }

  return {
    id: raw.id,
    requestId: raw.requestId,
    action: raw.action,
    createdAt,
    actor: raw.actor,
    title,
    summary,
    category,
    voucherNo,
    clientName,
    amount,
    changes,
    beforeData: before,
    afterData: after,
  }
}
