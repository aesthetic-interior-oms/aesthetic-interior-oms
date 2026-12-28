'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { DateRangePicker } from '@/components/ui/date-range-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { CONVEYANCE_MODES, getEffectiveConveyanceImageUrls } from '@/lib/conveyance-bills'
import type { ConveyanceProjectClientItem } from '@/lib/conveyance-project-clients'
import {
  EMPTY_PAYMENT_ACCOUNTS_CONFIG,
  formatPaymentMethodLabel,
  parseConveyancePaymentDetails,
  type ConveyancePaymentAccountsConfig,
  type ConveyancePaymentDetails,
} from '@/lib/conveyance-payment'
import { PaymentAccountsSettingsDialog } from '@/components/conveyance/payment-accounts-settings-dialog'
import {
  INITIAL_PAYMENT_FORM_STATE,
  PaymentMethodFields,
  type PaymentFormState,
} from '@/components/conveyance/payment-method-fields'
import {
  PaymentLogDialog,
  type PaymentLogItem,
} from '@/components/conveyance/payment-log-dialog'
import { ColumnLayoutDialog } from '@/components/conveyance/column-layout-dialog'
import {
  ALL_CONVEYANCE_COLUMNS,
  CONVEYANCE_COLUMNS,
  EMPTY_COLUMN_LAYOUT_CONFIG,
  coerceColumnLayoutConfig,
  type ConveyanceColumnKey,
  type ConveyanceColumnLayoutConfig,
} from '@/lib/conveyance-columns'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns3,
  CreditCard,
  Download,
  FileCheck2,
  FileDown,
  Filter,
  History,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MapPin,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  ShieldCheck,
  User,
  Wallet,
  XCircle,
} from 'lucide-react'

type ConveyanceBill = {
  id: string
  requestId: string
  date: string
  from: string
  to: string
  mode: string
  purpose: string
  amount: number
  clientName: string
  clientLocation: string
  submittedAt: string
  requester: {
    id: string
    fullName: string
    email: string
    userDepartments: Array<{ department: { name: string } }>
  }
  status: string
  voucherNo: string | null
  accountsNote: string | null
  reviewedBy: { fullName: string } | null
  note: string | null
  imageUrl: string | null
  imageUrls?: string[]
  companions?: Array<{ id?: string; userId: string | null; name: string }>
}

type ConveyanceRow = {
  id: string
  requesterId: string
  amount: number
  amountInWords: string
  clientName: string
  clientLocation: string
  createdAt: string
  approvedAt?: string | null
  approvedByName?: string | null
  paidAt?: string | null
  paymentDetails?: ConveyancePaymentDetails | null
  linkedSiteWork?: {
    tempProjectId: string
    tempProjectName: string
    tempClientName: string
    leadId: string
    leadName: string
    leadLocation: string | null
  } | null
  status: string
  voucherNo: string | null
  approvedAmount: number | null
  pcNote: string | null
  accountsNote: string | null
  note: string | null
  imageUrl: string | null
  imageUrls?: string[]
  companions?: Array<{ id?: string; userId: string | null; name: string }>
  bills: Array<{
    id: string
    date: string
    from: string
    to: string
    mode: string
    purpose: string
    amount: number
  }>
  requester: ConveyanceBill['requester'] & {
    userRoles?: Array<{ role: { name: string } }>
  }
  reviewedBy: { fullName: string } | null
}

type DateGroup = {
  date: string
  count: number
  requestCount: number
  amount: number
  approvedAmount: number
  paidAmount: number
  bills: ConveyanceBill[]
}

type Permissions = {
  canApprove: boolean
  canMarkPaid: boolean
  isAccounts: boolean
  isPc: boolean
  isBoqLeader: boolean
  isRequisitionLeader?: boolean
  isVisitTeamLeader?: boolean
  currentUserId: string
}

type Payload = {
  requests: ConveyanceRow[]
  users: Array<{ id: string; fullName: string }>
  totals: {
    count: number
    billCount: number
    amount: number
    approvedAmount: number
    paidAmount: number
  }
  userTotals: Array<{
    userId: string
    name: string
    count: number
    requestCount: number
    amount: number
    approvedAmount: number
    paidAmount: number
  }>
  dateGroups: DateGroup[]
  monthGroups: Array<{ month: string; dates: DateGroup[] }>
  statusCounts?: Record<string, number>
  paymentAccounts?: ConveyancePaymentAccountsConfig | null
  projectClients?: ConveyanceProjectClientItem[]
  permissions?: Permissions
}

const isoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`

const initialRange = () => {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - 14) // default last 14 days
  return { start: isoDate(start), end: isoDate(end) }
}

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

const formatDateTime = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const formatMonth = (month: string) =>
  new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

const money = (amount: number) =>
  `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`

const statusBadgeVariant = (status: string) => {
  switch (status) {
    case 'PENDING':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
    case 'APPROVED':
      return 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800'
    case 'PAID':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800'
    case 'REJECTED':
      return 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

const modeLabel = (mode: string) =>
  CONVEYANCE_MODES.find((option) => option.value === mode)?.label ?? mode

const parseInputDate = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const formatInputDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

interface ConveyanceVerificationModuleProps {
  roleTitle: string
  roleSubtitle?: string
  departmentBadgeText?: string
  initialStatus?: string
  initialViewMode?: 'cheque' | 'list'
  dateBy?: 'transportation' | 'submitted'
  defaultColumns?: ConveyanceColumnKey[]
  fullWidth?: boolean
}

export function ConveyanceVerificationModule({
  roleTitle,
  roleSubtitle = 'Review, verify, and approve/reject conveyance expense requests submitted across teams.',
  departmentBadgeText,
  initialStatus = 'PENDING',
  initialViewMode = 'cheque',
  dateBy = 'transportation',
  defaultColumns = ALL_CONVEYANCE_COLUMNS,
  fullWidth = false,
}: ConveyanceVerificationModuleProps) {
  const [range, setRange] = useState(initialRange)
  const [dateFilterBy, setDateFilterBy] = useState<'submitted' | 'approved' | 'paid' | 'transportation'>(dateBy)
  const [pickerRange, setPickerRange] = useState<{ from?: Date; to?: Date }>(() => {
    const initial = initialRange()
    return { from: parseInputDate(initial.start), to: parseInputDate(initial.end) }
  })
  const [receivedBy, setReceivedBy] = useState('ALL')
  const [voucher, setVoucher] = useState('')
  const [debouncedVoucher, setDebouncedVoucher] = useState('')
  const [status, setStatus] = useState(initialStatus)
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(50)
  const [projectFilter, setProjectFilter] = useState<string>('ALL')
  const [projectFilterOpen, setProjectFilterOpen] = useState(false)
  const [projectFilterQuery, setProjectFilterQuery] = useState('')
  const [assignProjectDialog, setAssignProjectDialog] = useState<{
    open: boolean
    request: ConveyanceRow | null
    selectedItemId: string
    query: string
    saving: boolean
  }>({
    open: false,
    request: null,
    selectedItemId: '',
    query: '',
    saving: false,
  })
  const [payload, setPayload] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [workingId, setWorkingId] = useState('')
  const [exporting, setExporting] = useState(false)
  const [downloadingImages, setDownloadingImages] = useState(false)
  const [viewMode, setViewMode] = useState<'cheque' | 'list'>(initialViewMode)
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, { approvedAmount: string; note: string }>>({})
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkPayOpen, setBulkPayOpen] = useState(false)
  const [bulkPayNote, setBulkPayNote] = useState('')
  const [bulkPaying, setBulkPaying] = useState(false)
  const [bulkPayForm, setBulkPayForm] = useState<PaymentFormState>(INITIAL_PAYMENT_FORM_STATE)
  const [singlePayForm, setSinglePayForm] = useState<PaymentFormState>(INITIAL_PAYMENT_FORM_STATE)
  const [accountsSettingsOpen, setAccountsSettingsOpen] = useState(false)
  const [paymentLogOpen, setPaymentLogOpen] = useState(false)
  const [columnLayoutOpen, setColumnLayoutOpen] = useState(false)
  const [visibleColumns, setVisibleColumns] = useState<ConveyanceColumnKey[]>(defaultColumns)
  const [layoutConfig, setLayoutConfig] = useState<ConveyanceColumnLayoutConfig>(EMPTY_COLUMN_LAYOUT_CONFIG)

  const getInlineDraft = (req: ConveyanceRow) =>
    inlineDrafts[req.id] ?? {
      approvedAmount: String(req.approvedAmount ?? req.amount),
      note: req.accountsNote ?? '',
    }

  const updateInlineDraft = (
    req: ConveyanceRow,
    patch: Partial<{ approvedAmount: string; note: string }>,
  ) => {
    setInlineDrafts((prev) => {
      const current = prev[req.id] ?? {
        approvedAmount: String(req.approvedAmount ?? req.amount),
        note: req.accountsNote ?? '',
      }
      return { ...prev, [req.id]: { ...current, ...patch } }
    })
  }

  const handleExcelKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colName: 'amount' | 'note',
  ) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return
    event.preventDefault()
    const step = event.key === 'ArrowUp' ? -1 : 1
    let targetRow = rowIndex + step
    while (targetRow >= 0 && targetRow < filteredRequests.length) {
      const nextEl = document.querySelector<HTMLInputElement>(
        `input[data-excel-row="${targetRow}"][data-excel-col="${colName}"]`,
      )
      if (nextEl) {
        nextEl.focus()
        nextEl.select()
        return
      }
      targetRow += step
    }
  }

  const toggleRowExpand = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const getStampBadge = (reqStatus: string) => {
    switch (reqStatus) {
      case 'APPROVED':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 border-2 border-dashed border-blue-600/80 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-mono text-[10px] sm:text-[11px] uppercase tracking-widest font-black rounded -rotate-2 shadow-xs">
            <CheckCircle2 className="w-3 h-3" /> APPROVED
          </div>
        )
      case 'PAID':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 border-2 border-double border-emerald-600/90 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] sm:text-[11px] uppercase tracking-widest font-black rounded -rotate-3 shadow-xs">
            <CheckCircle2 className="w-3 h-3" /> PAID & CLEARED
          </div>
        )
      case 'REJECTED':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 border-2 border-dashed border-rose-600/80 bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono text-[10px] sm:text-[11px] uppercase tracking-widest font-black rounded rotate-2 shadow-xs">
            <XCircle className="w-3 h-3" /> REJECTED
          </div>
        )
      case 'PENDING':
      default:
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 border-2 border-dashed border-amber-600/80 bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-mono text-[10px] sm:text-[11px] uppercase tracking-widest font-black rounded -rotate-1 shadow-xs">
            <Clock className="w-3 h-3" /> PENDING AUDIT
          </div>
        )
    }
  }

  // Review Dialog State
  const [reviewDialog, setReviewDialog] = useState<{
    open: boolean
    request: ConveyanceRow | null
    action: 'APPROVED' | 'REJECTED' | 'PAID' | null
    note: string
    approvedAmount: string
  }>({
    open: false,
    request: null,
    action: null,
    note: '',
    approvedAmount: '',
  })

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedVoucher(voucher)
    }, 350)
    return () => window.clearTimeout(handle)
  }, [voucher])

  const params = useMemo(
    () =>
      new URLSearchParams({
        view: 'verification',
        startDate: range.start,
        endDate: range.end,
        dateBy: dateFilterBy,
        status,
        ...(receivedBy !== 'ALL' ? { receivedBy } : {}),
        ...(debouncedVoucher.trim() ? { voucher: debouncedVoucher.trim() } : {}),
      }),
    [range, dateFilterBy, receivedBy, debouncedVoucher, status],
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch(`/api/conveyance?${params}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load conveyance bills')
      }
      setPayload(data)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not load conveyance bills',
      )
    } finally {
      setLoading(false)
    }
  }, [params])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    const applyConfig = (cfg: ConveyanceColumnLayoutConfig) => {
      setLayoutConfig(cfg)
      if (cfg.defaultLayoutId) {
        const matched = cfg.savedLayouts.find((l) => l.id === cfg.defaultLayoutId)
        if (matched) {
          setVisibleColumns(matched.columns)
          return
        }
      }
      if (cfg.defaultColumns && cfg.defaultColumns.length > 0) {
        setVisibleColumns(cfg.defaultColumns)
      }
    }

    try {
      const cached = localStorage.getItem('conveyance:column-layout')
      if (cached) {
        applyConfig(coerceColumnLayoutConfig(JSON.parse(cached)))
      }
    } catch {
      // ignore localStorage read errors
    }

    void (async () => {
      try {
        const res = await fetch('/api/conveyance/column-layout', { cache: 'no-store' })
        const data = await res.json().catch(() => null)
        if (!active || !res.ok || !data?.success) return
        const cfg = coerceColumnLayoutConfig(data.config)
        applyConfig(cfg)
        try {
          localStorage.setItem('conveyance:column-layout', JSON.stringify(cfg))
        } catch {
          // ignore localStorage write errors
        }
      } catch {
        // ignore network errors for optional layout preference
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const saveLayoutConfig = useCallback(async (next: ConveyanceColumnLayoutConfig) => {
    try {
      const res = await fetch('/api/conveyance/column-layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: next }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not save column layout')
      }
      const saved = coerceColumnLayoutConfig(data.config)
      setLayoutConfig(saved)
      try {
        localStorage.setItem('conveyance:column-layout', JSON.stringify(saved))
      } catch {
        // ignore localStorage write errors
      }
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save column layout')
      return false
    }
  }, [])

  const visibleColumnSet = useMemo(() => new Set(visibleColumns), [visibleColumns])

  const openActionDialog = (
    request: ConveyanceRow,
    action: 'APPROVED' | 'REJECTED' | 'PAID',
    noteOverride?: string,
  ) => {
    if (action === 'PAID') {
      setSinglePayForm(INITIAL_PAYMENT_FORM_STATE)
    }
    setReviewDialog({
      open: true,
      request,
      action,
      note: noteOverride ?? '',
      approvedAmount: action === 'APPROVED' ? String(request.amount) : '',
    })
  }

  const submitVerificationAction = async (
    request: ConveyanceRow,
    action: 'APPROVED' | 'REJECTED' | 'PAID',
    note: string,
    approvedAmount: string,
    paymentDetails?: ConveyancePaymentDetails,
  ) => {
    const canAdjustApprovedAmount = Boolean(permissions?.isPc || permissions?.isAccounts || permissions?.isRequisitionLeader || permissions?.isVisitTeamLeader)
    const bodyPayload: Record<string, unknown> = {
      status: action,
      accountsNote: note.trim() || undefined,
    }
    if (action === 'PAID' && paymentDetails) {
      bodyPayload.paymentDetails = paymentDetails
    }
    if (action === 'APPROVED' && canAdjustApprovedAmount) {
      const parsed = parseFloat(approvedAmount)
      if (isNaN(parsed) || parsed < 0 || parsed > request.amount) {
        toast.error(`Approved amount must be between 0 and ${money(request.amount)}.`)
        return false
      }
      bodyPayload.approvedAmount = parsed
    }

    setWorkingId(request.id)
    try {
      const response = await fetch(`/api/conveyance/${request.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not update request')
      }

      if (action === 'APPROVED') {
        toast.success(
          `Request approved! Assigned voucher: ${data.request.voucherNo ?? 'Generated'}`,
        )
      } else if (action === 'REJECTED') {
        toast.error('Conveyance request rejected.')
      } else if (action === 'PAID') {
        toast.success('Conveyance request marked as paid.')
      }

      setInlineDrafts((prev) => {
        if (!(request.id in prev)) return prev
        const next = { ...prev }
        delete next[request.id]
        return next
      })
      await load()
      return true
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not update request',
      )
      return false
    } finally {
      setWorkingId('')
    }
  }

  const savedPaymentAccounts = payload?.paymentAccounts ?? EMPTY_PAYMENT_ACCOUNTS_CONFIG

  const handleConfirmAction = async () => {
    if (!reviewDialog.request || !reviewDialog.action) return
    const { request, action, note, approvedAmount } = reviewDialog
    let resolvedPaymentDetails: ConveyancePaymentDetails | undefined
    if (action === 'PAID') {
      const parsed = parseConveyancePaymentDetails(singlePayForm, savedPaymentAccounts)
      if (!parsed.ok) {
        toast.error(parsed.error)
        return
      }
      resolvedPaymentDetails = parsed.details
    }
    setReviewDialog((prev) => ({ ...prev, open: false }))
    await submitVerificationAction(request, action, note, approvedAmount, resolvedPaymentDetails)
  }

  const handleBulkMarkPaid = async () => {
    if (selectedEligibleRequests.length === 0) return
    const parsedPayment = parseConveyancePaymentDetails(bulkPayForm, savedPaymentAccounts)
    if (!parsedPayment.ok) {
      toast.error(parsedPayment.error)
      return
    }
    setBulkPaying(true)
    try {
      const response = await fetch('/api/conveyance/bulk-pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: selectedEligibleRequests.map((r) => r.id),
          accountsNote: bulkPayNote.trim() || undefined,
          paymentDetails: parsedPayment.details,
        }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not mark selected requests as paid')
      }
      toast.success(
        `Marked ${data.updatedCount} conveyance ${data.updatedCount === 1 ? 'request' : 'requests'} as paid.`,
      )
      setSelectedIds([])
      setBulkPayNote('')
      setBulkPayOpen(false)
      await load()
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not mark selected requests as paid',
      )
    } finally {
      setBulkPaying(false)
    }
  }

  const exportPdf = async () => {
    setExporting(true)
    try {
      const response = await fetch(`/api/conveyance/report?${params}`)
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'Could not generate PDF')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `conveyance-verification-report-${range.start}-to-${range.end}.pdf`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not generate PDF',
      )
    } finally {
      setExporting(false)
    }
  }

  const buildImageDownloadUrl = (req: ConveyanceRow, targetUrl?: string, index?: number) => {
    const rawUrl = targetUrl || req.imageUrl
    if (!rawUrl) return ''
    const voucher = (req.voucherNo || `CHQ-${req.id.slice(-6).toUpperCase()}`).replace(/[^a-zA-Z0-9._-]+/g, '_')
    const employee = (req.requester.fullName || 'Employee').replace(/[^a-zA-Z0-9._-]+/g, '_')
    let ext = 'jpg'
    try {
      const match = new URL(rawUrl).pathname.match(/\.([a-zA-Z0-9]{2,5})$/)
      if (match) ext = match[1].toLowerCase()
    } catch {
      // keep default jpg
    }
    const suffix = typeof index === 'number' && index > 0 ? `_${index + 1}` : ''
    const fileName = `${voucher}_${employee}${suffix}.${ext}`
    return `/api/gcs/download?url=${encodeURIComponent(rawUrl)}&fileName=${encodeURIComponent(fileName)}`
  }

  const rawRequests = payload?.requests ?? []
  const permissions = payload?.permissions

  const requests = useMemo(() => {
    if (permissions?.isAccounts) return rawRequests
    return rawRequests.filter((r) => {
      if (permissions?.currentUserId && r.requesterId === permissions.currentUserId) {
        return false
      }
      const depts = (r.requester.userDepartments ?? []).map((d) =>
        d.department.name.trim().toUpperCase().replace(/[\s-]+/g, '_'),
      )
      const roles = (r.requester.userRoles ?? []).map((ur) =>
        ur.role.name.trim().toUpperCase().replace(/[\s-]+/g, '_'),
      )
      const isPc =
        depts.some((d) => d.includes('PROJECT_COORDINATOR') || d.includes('PROJECT_CORDINATOR')) ||
        roles.some((role) => role.includes('PROJECT_COORDINATOR') || role.includes('PROJECT_CORDINATOR'))
      const isBoqLeader =
        roles.includes('BOQ_TEAM_LEADER') ||
        roles.includes('BOQ_LEADER') ||
        (depts.some((d) => d === 'BOQ' || d === 'BOQ_TEAM' || d === 'BOQ_DEPARTMENT') &&
          roles.some((role) => role === 'LEADER' || role === 'TEAM_LEADER'))
      const isReqLeader =
        roles.includes('PROCUREMENT_TEAM_LEADER') ||
        roles.includes('PROCUREMENT_LEADER') ||
        roles.includes('REQUISITION_LEADER') ||
        roles.includes('REQUISITION_TEAM_LEADER') ||
        (depts.some((d) => d.includes('PROCUREMENT') || d === 'REQUISITION') &&
          roles.some((role) => role === 'LEADER' || role === 'TEAM_LEADER'))
      return !isPc && !isBoqLeader && !isReqLeader
    })
  }, [rawRequests, permissions?.isAccounts, permissions?.currentUserId])

  const projectClients = useMemo(
    () => payload?.projectClients ?? [],
    [payload?.projectClients],
  )

  const selectedProjectFilterItem = useMemo(
    () => projectClients.find((item) => item.id === projectFilter) ?? null,
    [projectClients, projectFilter],
  )

  const isMatchedToProjectList = useCallback(
    (req: ConveyanceRow) => {
      const pName = req.clientName.trim().toLowerCase()
      const cName = req.clientLocation.trim().toLowerCase()
      return projectClients.some(
        (item) =>
          item.projectName.trim().toLowerCase() === pName &&
          item.clientName.trim().toLowerCase() === cName,
      )
    },
    [projectClients],
  )

  const openAssignProjectDialog = (req: ConveyanceRow) => {
    const pName = req.clientName.trim().toLowerCase()
    const cName = req.clientLocation.trim().toLowerCase()
    const currentMatch = projectClients.find(
      (item) =>
        item.projectName.trim().toLowerCase() === pName &&
        item.clientName.trim().toLowerCase() === cName,
    )
    setAssignProjectDialog({
      open: true,
      request: req,
      selectedItemId: currentMatch?.id ?? '',
      query: '',
      saving: false,
    })
  }

  const submitAssignProject = async () => {
    if (!assignProjectDialog.request) return
    const selected = projectClients.find(
      (item) => item.id === assignProjectDialog.selectedItemId,
    )
    if (!selected) {
      toast.error('Please select a project from the list.')
      return
    }
    setAssignProjectDialog((prev) => ({ ...prev, saving: true }))
    try {
      const response = await fetch(
        `/api/conveyance/${assignProjectDialog.request.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'ASSIGN_PROJECT',
            clientName: selected.projectName,
            clientLocation: selected.clientName,
          }),
        },
      )
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'Could not connect conveyance request to project')
      }
      toast.success(
        `Connected to "${selected.projectName}" (${selected.clientName})`,
      )
      setAssignProjectDialog({
        open: false,
        request: null,
        selectedItemId: '',
        query: '',
        saving: false,
      })
      await load()
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not connect conveyance request to project',
      )
      setAssignProjectDialog((prev) => ({ ...prev, saving: false }))
    }
  }

  // Client-side project filter & text search
  const filteredRequests = useMemo(() => {
    let list = requests

    if (permissions?.isAccounts && projectFilter !== 'ALL') {
      if (projectFilter === 'UNASSIGNED') {
        list = list.filter((r) => !isMatchedToProjectList(r))
      } else if (selectedProjectFilterItem) {
        const targetProject = selectedProjectFilterItem.projectName.trim().toLowerCase()
        const targetClient = selectedProjectFilterItem.clientName.trim().toLowerCase()
        list = list.filter(
          (r) =>
            r.clientName.trim().toLowerCase() === targetProject &&
            r.clientLocation.trim().toLowerCase() === targetClient,
        )
      }
    }

    if (!searchQuery.trim()) return list
    const q = searchQuery.toLowerCase().trim()
    return list.filter(
      (r) =>
        r.requester.fullName.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.clientLocation.toLowerCase().includes(q) ||
        (r.linkedSiteWork?.leadName ?? '').toLowerCase().includes(q) ||
        (r.note ?? '').toLowerCase().includes(q) ||
        (r.companions ?? []).some((c) => c.name.toLowerCase().includes(q)) ||
        (r.voucherNo && r.voucherNo.toLowerCase().includes(q)) ||
        r.bills.some(
          (b) =>
            b.from.toLowerCase().includes(q) ||
            b.to.toLowerCase().includes(q) ||
            b.purpose.toLowerCase().includes(q),
        ),
    )
  }, [
    requests,
    permissions?.isAccounts,
    projectFilter,
    selectedProjectFilterItem,
    isMatchedToProjectList,
    searchQuery,
  ])

  const totalPages = useMemo(() => {
    if (pageSize <= 0) return 1
    return Math.max(1, Math.ceil(filteredRequests.length / pageSize))
  }, [filteredRequests.length, pageSize])

  const safePage = Math.min(currentPage, totalPages)

  const paginatedRequests = useMemo(() => {
    if (pageSize <= 0) return filteredRequests
    const start = (safePage - 1) * pageSize
    return filteredRequests.slice(start, start + pageSize)
  }, [filteredRequests, pageSize, safePage])

  useEffect(() => {
    setCurrentPage(1)
  }, [status, searchQuery, projectFilter, range.start, range.end, dateFilterBy, receivedBy, debouncedVoucher, pageSize])

  // Count pending items
  const pendingCount = useMemo(() => {
    return requests.filter((r) => r.status === 'PENDING').length
  }, [requests])

  const downloadableImageRequests = useMemo(() => {
    const selectedSet = new Set(selectedIds)
    const selectedWithImages =
      selectedIds.length > 0
        ? filteredRequests.filter((r) => selectedSet.has(r.id) && getEffectiveConveyanceImageUrls(r).length > 0)
        : []
    if (selectedWithImages.length > 0) return selectedWithImages
    return filteredRequests.filter((r) => getEffectiveConveyanceImageUrls(r).length > 0)
  }, [filteredRequests, selectedIds])

  const downloadAllImages = async () => {
    if (downloadableImageRequests.length === 0) {
      toast.error('No attached images found in the current list.')
      return
    }
    setDownloadingImages(true)
    try {
      const response = await fetch('/api/conveyance/download-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: downloadableImageRequests.map((r) => r.id),
        }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'Could not download images')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `conveyance-images-${range.start}-to-${range.end}.zip`
      anchor.click()
      URL.revokeObjectURL(url)
      toast.success(
        `Downloaded ${downloadableImageRequests.length} ${downloadableImageRequests.length === 1 ? 'image' : 'images'} as ZIP.`,
      )
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not download images',
      )
    } finally {
      setDownloadingImages(false)
    }
  }

  const eligiblePayRequests = useMemo(() => {
    if (!permissions?.canMarkPaid) return []
    return filteredRequests.filter((r) => r.status === 'APPROVED')
  }, [filteredRequests, permissions?.canMarkPaid])

  const selectedEligibleRequests = useMemo(() => {
    const selectedSet = new Set(selectedIds)
    return eligiblePayRequests.filter((r) => selectedSet.has(r.id))
  }, [eligiblePayRequests, selectedIds])

  const selectedTotalAmount = useMemo(() => {
    return selectedEligibleRequests.reduce(
      (sum, r) => sum + (r.approvedAmount ?? r.amount),
      0,
    )
  }, [selectedEligibleRequests])

  const allEligibleSelected =
    eligiblePayRequests.length > 0 &&
    selectedEligibleRequests.length === eligiblePayRequests.length

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleSelectAllEligible = () => {
    if (allEligibleSelected) {
      const eligibleSet = new Set(eligiblePayRequests.map((r) => r.id))
      setSelectedIds((prev) => prev.filter((id) => !eligibleSet.has(id)))
    } else {
      const next = new Set(selectedIds)
      for (const req of eligiblePayRequests) next.add(req.id)
      setSelectedIds([...next])
    }
  }

  return (
    <div className={fullWidth ? 'w-full max-w-none space-y-5 px-3 py-4 sm:space-y-6 sm:px-5 sm:py-5 lg:px-6' : 'mx-auto max-w-7xl space-y-6 p-4 md:p-8'}>
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4 border-b pb-4 sm:pb-5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl lg:text-3xl">
              Conveyance Verification
            </h1>
            {departmentBadgeText ? (
              <Badge variant="outline" className="text-xs font-semibold shrink-0">
                {departmentBadgeText}
              </Badge>
            ) : null}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">{roleSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {permissions?.canMarkPaid && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAccountsSettingsOpen(true)}
                className="h-9 gap-1.5 text-xs"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Manage Our Accounts</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPaymentLogOpen(true)}
                className="h-9 gap-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>Payment Log</span>
              </Button>
              <Link href="/crm/accounts/conveyance/project-clients">
                <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Project &amp; Client List</span>
                </Button>
              </Link>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="h-9 gap-1.5 text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void downloadAllImages()}
            disabled={downloadingImages || loading || downloadableImageRequests.length === 0}
            className="h-9 gap-1.5 text-xs"
            title={
              downloadableImageRequests.length > 0
                ? `Download ${downloadableImageRequests.length} attached ${downloadableImageRequests.length === 1 ? 'image' : 'images'} as ZIP`
                : 'No attached images in current view'
            }
          >
            {downloadingImages ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Download Images ({downloadableImageRequests.length})</span>
          </Button>

          <Button
            size="sm"
            onClick={() => void exportPdf()}
            disabled={exporting || loading}
            className="h-9 gap-1.5 text-xs font-semibold shadow-xs"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>Export PDF Report</span>
          </Button>
        </div>
      </div>

      {/* Metric KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          className={`border transition-all ${
            pendingCount > 0
              ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20'
              : ''
          }`}
        >
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Pending Verification
              </span>
              <AlertCircle
                className={`h-4 w-4 ${
                  pendingCount > 0 ? 'text-amber-600' : 'text-muted-foreground'
                }`}
              />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {pendingCount}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Requests awaiting leader review
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Requests
              </span>
              <FileCheck2 className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {payload?.totals?.count ?? 0}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {payload?.totals?.billCount ?? 0} total travel bill items
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Requested Total
              </span>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">
              {money(payload?.totals?.amount ?? 0)}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Across filtered period
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Approved & Paid
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {money(payload?.totals?.approvedAmount ?? 0)}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Paid: {money(payload?.totals?.paidAmount ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1.5 flex items-center gap-1">
                <Filter className="h-3 w-3" /> Status:
              </span>
              {[
                {
                  key: 'PENDING',
                  label: 'Pending',
                  count: payload?.statusCounts?.PENDING ?? pendingCount,
                  badgeClass: 'bg-amber-500 text-white',
                },
                {
                  key: 'APPROVED',
                  label: 'Approved (Ready to Pay)',
                  count: payload?.statusCounts?.APPROVED,
                  badgeClass: 'bg-blue-600 text-white',
                },
                {
                  key: 'ALL',
                  label: 'All Statuses',
                  count: payload?.statusCounts?.ALL,
                  badgeClass: 'bg-slate-500 text-white',
                },
                {
                  key: 'PAID',
                  label: 'Paid',
                  count: payload?.statusCounts?.PAID,
                  badgeClass: 'bg-emerald-600 text-white',
                },
                {
                  key: 'REJECTED',
                  label: 'Rejected',
                  count: payload?.statusCounts?.REJECTED,
                  badgeClass: 'bg-rose-500 text-white',
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatus(tab.key)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-all inline-flex items-center gap-1.5 ${
                    status === tab.key
                      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                      : 'bg-background hover:bg-muted text-foreground border-border'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && tab.count > 0 ? (
                    <span
                      className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${tab.badgeClass}`}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>

            {/* Live Search input */}
            <div className="relative w-full sm:w-auto sm:min-w-[220px] sm:max-w-xs sm:flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search employee, project, client, route..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>
          </div>

          <div
            className={`grid gap-3 pt-2 border-t sm:grid-cols-2 ${
              permissions?.isAccounts ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
            }`}
          >
            <label className="space-y-1 text-xs font-medium text-muted-foreground">
              <span>Date Filter By</span>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-xs text-foreground"
                value={dateFilterBy}
                onChange={(e) =>
                  setDateFilterBy(
                    e.target.value as 'submitted' | 'approved' | 'paid' | 'transportation',
                  )
                }
              >
                <option value="submitted">Request Date</option>
                <option value="approved">Approval Date</option>
                <option value="paid">Payment Date</option>
                <option value="transportation">Transportation Date</option>
              </select>
            </label>

            <div className="space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2">
              <span>
                {dateFilterBy === 'submitted'
                  ? 'Request Date Range'
                  : dateFilterBy === 'approved'
                    ? 'Approval Date Range'
                    : dateFilterBy === 'paid'
                      ? 'Payment Date Range'
                      : 'Transportation Date Range'}
              </span>
              <DateRangePicker
                value={pickerRange}
                onChange={(next) => {
                  if (!next) {
                    const reset = initialRange()
                    setPickerRange({ from: parseInputDate(reset.start), to: parseInputDate(reset.end) })
                    setRange(reset)
                    return
                  }
                  setPickerRange(next)
                  if (next.from && next.to) {
                    setRange({
                      start: formatInputDate(next.from),
                      end: formatInputDate(next.to),
                    })
                  }
                }}
                placeholder={
                  dateFilterBy === 'submitted'
                    ? 'Select request date range'
                    : dateFilterBy === 'approved'
                      ? 'Select approval date range'
                      : dateFilterBy === 'paid'
                        ? 'Select payment date range'
                        : 'Select transportation date range'
                }
                className="w-full"
              />
            </div>

            <label className="space-y-1 text-xs font-medium text-muted-foreground">
              <span>Submitted By</span>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-xs"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
              >
                <option value="ALL">All employees</option>
                {payload?.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs font-medium text-muted-foreground">
              <span>Voucher Number</span>
              <Input
                placeholder="CV-2026..."
                value={voucher}
                onChange={(e) => setVoucher(e.target.value)}
                className="h-9 text-xs"
              />
            </label>

            {permissions?.isAccounts && (
              <div className="space-y-1 text-xs font-medium text-muted-foreground">
                <span>Project</span>
                <Popover
                  open={projectFilterOpen}
                  onOpenChange={(next) => {
                    setProjectFilterOpen(next)
                    if (!next) setProjectFilterQuery('')
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-xs font-normal text-foreground hover:bg-muted/40"
                    >
                      <span className="truncate">
                        {projectFilter === 'ALL'
                          ? 'All projects'
                          : projectFilter === 'UNASSIGNED'
                            ? 'Unassigned (Old Requests)'
                            : selectedProjectFilterItem
                              ? `${selectedProjectFilterItem.projectName} (${selectedProjectFilterItem.clientName})`
                              : 'All projects'}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-[300px] p-0">
                    <div className="flex items-center gap-2 border-b px-3 py-2">
                      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <Input
                        value={projectFilterQuery}
                        onChange={(e) => setProjectFilterQuery(e.target.value)}
                        placeholder="Search project or client..."
                        className="h-7 border-0 bg-transparent p-0 text-xs shadow-none focus-visible:ring-0"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProjectFilter('ALL')
                          setProjectFilterOpen(false)
                        }}
                        className={`flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-xs hover:bg-muted ${
                          projectFilter === 'ALL' ? 'bg-muted font-semibold' : ''
                        }`}
                      >
                        <span>All projects</span>
                        {projectFilter === 'ALL' && (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProjectFilter('UNASSIGNED')
                          setProjectFilterOpen(false)
                        }}
                        className={`flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-xs hover:bg-muted ${
                          projectFilter === 'UNASSIGNED'
                            ? 'bg-muted font-semibold text-amber-700 dark:text-amber-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <span>Unassigned (Not in project list)</span>
                        {projectFilter === 'UNASSIGNED' && (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                      </button>
                      <div className="my-1 border-t" />
                      {projectClients
                        .filter((item) => {
                          const q = projectFilterQuery.trim().toLowerCase()
                          if (!q) return true
                          return (
                            item.projectName.toLowerCase().includes(q) ||
                            item.clientName.toLowerCase().includes(q)
                          )
                        })
                        .map((item) => {
                          const selected = projectFilter === item.id
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setProjectFilter(item.id)
                                setProjectFilterOpen(false)
                              }}
                              className={`flex w-full items-start justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs hover:bg-muted ${
                                selected ? 'bg-muted' : ''
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium text-foreground">
                                  {item.projectName}
                                </div>
                                <div className="truncate text-[11px] text-muted-foreground">
                                  Client: {item.clientName}
                                </div>
                              </div>
                              {selected && (
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              )}
                            </button>
                          )
                        })}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Tabs: Requests Queue vs Transactions vs Employee Totals */}
      <Tabs defaultValue="requests" className="space-y-4">
        <TabsList className="flex h-auto w-full flex-nowrap justify-start overflow-x-auto bg-muted p-1 sm:inline-flex sm:w-auto">
          <TabsTrigger value="requests" className="shrink-0 whitespace-nowrap text-xs font-medium">
            Verification Queue & Requests ({filteredRequests.length})
          </TabsTrigger>
          <TabsTrigger value="transactions" className="shrink-0 whitespace-nowrap text-xs font-medium">
            Bills by Travel Date
          </TabsTrigger>
          <TabsTrigger value="users" className="shrink-0 whitespace-nowrap text-xs font-medium">
            Employee Summaries
          </TabsTrigger>
        </TabsList>

        {/* Requests Tab */}
        <TabsContent value="requests" className="space-y-4">
          {/* Sub-toolbar: Request Count & View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <span className="text-xs font-mono text-muted-foreground">
              Showing <strong className="text-foreground">{filteredRequests.length}</strong> {filteredRequests.length === 1 ? 'request' : 'requests'}
            </span>

            {/* View Mode Toggle: Cheque View vs List View */}
            <div className="flex items-center gap-1 bg-muted/70 p-1 rounded-lg border text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cheque')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                  viewMode === 'cheque'
                    ? 'bg-background text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground font-medium'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>Cheque View</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                  viewMode === 'list'
                    ? 'bg-background text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground font-medium'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List View</span>
              </button>
            </div>
          </div>

          {loading ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-24 text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin mb-2" />
                <p className="text-sm">Loading conveyance requests...</p>
              </CardContent>
            </Card>
          ) : filteredRequests.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                <CheckCircle2 className="h-10 w-10 text-muted-foreground/60 mb-2" />
                <h3 className="text-base font-semibold text-foreground">
                  No requests found
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mt-1">
                  There are no conveyance expense requests matching the selected
                  filters or date range.
                </p>
              </CardContent>
            </Card>
          ) : viewMode === 'cheque' ? (
            /* ======================================================== */
            /* CHEQUE BOOK CARD VIEW (1 Card per Row)                   */
            /* ======================================================== */
            <div className="grid grid-cols-1 gap-6">
              {paginatedRequests.map((req) => {
                const isWorking = workingId === req.id
                const isOwnRequest =
                  req.requesterId === permissions?.currentUserId &&
                  !permissions?.isAccounts
                const deptName =
                  req.requester.userDepartments[0]?.department?.name?.replace(
                    /_/g,
                    ' ',
                  ) ?? 'Team Member'

                return (
                  <div
                    key={req.id}
                    className={`relative rounded-xl border-2 transition-all hover:shadow-lg flex flex-col md:flex-row overflow-hidden shadow-md ${
                      req.status === 'PENDING'
                        ? 'border-amber-300 dark:border-amber-800 bg-[#fdfbf7] dark:bg-zinc-900'
                        : req.status === 'APPROVED'
                        ? 'border-blue-300 dark:border-blue-800 bg-[#fbfdf9] dark:bg-zinc-900'
                        : req.status === 'PAID'
                        ? 'border-emerald-300 dark:border-emerald-800 bg-[#f7fbf8] dark:bg-zinc-900'
                        : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900'
                    }`}
                  >
                    {/* Top Security Edge Bar spanning whole leaf */}
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-800 via-teal-700 to-emerald-900 opacity-90 z-10" />

                    {/* LEFT: CHEQUE COUNTERFOIL / STUB RECORD (Desktop / Tablet) */}
                    <div className="hidden md:flex w-60 lg:w-72 shrink-0 border-r-2 border-dashed border-slate-300 dark:border-zinc-700 bg-amber-100/50 dark:bg-zinc-850/80 p-4 pt-5 flex-col justify-between relative">
                      {/* Perforation circle notch graphics on the right border */}
                      <div className="absolute -right-2 top-8 w-3.5 h-3.5 rounded-full bg-background border border-slate-300 dark:border-zinc-700" />
                      <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-background border border-slate-300 dark:border-zinc-700" />
                      <div className="absolute -right-2 bottom-8 w-3.5 h-3.5 rounded-full bg-background border border-slate-300 dark:border-zinc-700" />

                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-dashed border-slate-300 dark:border-zinc-700 pb-1.5">
                          <span className="text-[10px] font-mono font-bold tracking-widest text-slate-600 dark:text-zinc-400 uppercase">
                            COUNTERFOIL
                          </span>
                          <Scissors className="w-3 h-3 text-slate-400" />
                        </div>

                        <div className="space-y-2 text-xs font-mono">
                          <div>
                            <span className="text-[9px] text-slate-400 uppercase block">VOUCHER REF:</span>
                            <span className="font-bold text-slate-800 dark:text-zinc-200 text-[11px] break-all">
                              {req.voucherNo ? `№ ${req.voucherNo}` : `№ CHQ-${req.id.slice(-6).toUpperCase()}`}
                            </span>
                          </div>

                          <div>
                            <span className="text-[9px] text-slate-400 uppercase block">DATE ISSUED:</span>
                            <span className="font-semibold text-slate-700 dark:text-zinc-300 text-[11px]">
                              {formatDate(req.createdAt)}
                            </span>
                          </div>

                          <div>
                            <span className="text-[9px] text-slate-400 uppercase block">PAYEE:</span>
                            <span className="font-bold text-slate-900 dark:text-zinc-100 text-[11px] truncate block">
                              {req.requester.fullName}
                            </span>
                            <span className="text-[10px] text-slate-500 block truncate">{deptName}</span>
                          </div>

                          <div>
                            <span className="text-[9px] text-slate-400 uppercase block">PROJECT:</span>
                            <span className="font-semibold text-slate-800 dark:text-zinc-200 text-[11px] truncate block">
                              {req.clientName}
                            </span>
                          </div>

                          <div>
                            <span className="text-[9px] text-slate-400 uppercase block">TRANSIT SLIPS:</span>
                            <span className="font-semibold text-slate-700 dark:text-zinc-300 text-[11px]">
                              {req.bills.length} {req.bills.length === 1 ? 'Leg' : 'Legs'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Counterfoil Net Amount */}
                      <div className="border-t border-dashed border-slate-300 dark:border-zinc-700 pt-2 space-y-0.5">
                        <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 block">
                          RECORD AMOUNT
                        </span>
                        <div className="text-base font-mono font-black text-slate-900 dark:text-zinc-100">
                          {money(req.amount)}
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 block">
                          Disbursement stub
                        </span>
                      </div>
                    </div>

                    {/* RIGHT: MAIN CHEQUE LEAF */}
                    <div className="flex-1 p-4 sm:p-5 pt-5 space-y-4 flex flex-col justify-between">
                      {/* Cheque Header: Crossing + Brand + Voucher Ref + Status Stamp */}
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-slate-200 dark:border-zinc-800 pb-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {/* Double-line A/C Payee Only */}
                          <div className="border-t-2 border-b-2 border-slate-800 dark:border-zinc-200 py-0.5 px-2 transform -rotate-12 inline-block">
                            <span className="text-[9px] font-mono font-black tracking-wider text-slate-800 dark:text-zinc-200 uppercase">
                              {'// A/C PAYEE ONLY //'}
                            </span>
                          </div>

                          <div>
                            <div className="flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                              <span className="text-xs font-serif font-black tracking-wider text-slate-900 dark:text-zinc-100 uppercase">
                                AESTHETIC INTERIOR OMS
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                                VOUCHER:
                              </span>
                              <span className="font-mono text-xs font-bold text-slate-800 dark:text-zinc-200 bg-slate-200/70 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                                {req.voucherNo ? `№ ${req.voucherNo}` : `№ CHQ-${req.id.slice(-6).toUpperCase()}`}
                              </span>
                              <span className="text-slate-300 dark:text-zinc-700">•</span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {formatDateTime(req.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Status Stamp */}
                        <div>{getStampBadge(req.status)}</div>
                      </div>

                      {/* Payee Info & Location & Boxed Total */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-2 flex-1">
                          {/* Payee Line */}
                          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 text-xs">
                            <span className="font-serif font-bold text-slate-600 dark:text-zinc-400 min-w-[125px] uppercase">
                              Pay To (Employee):
                            </span>
                            <div className="flex items-center gap-2 flex-1 border-b border-dotted border-slate-400 dark:border-zinc-600 pb-0.5">
                              <span className="font-serif font-bold text-sm text-slate-900 dark:text-zinc-100">
                                {req.requester.fullName}
                              </span>
                              <Badge variant="outline" className="text-[10px] font-mono font-medium py-0">
                                {deptName}
                              </Badge>
                            </div>
                          </div>

                          {/* Project & Client Name */}
                          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 text-xs">
                            <span className="font-serif font-bold text-slate-600 dark:text-zinc-400 min-w-[125px] uppercase">
                              Project & Client:
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 flex-1 border-b border-dotted border-slate-400 dark:border-zinc-600 pb-0.5 min-w-0">
                              <strong className="text-slate-900 dark:text-zinc-100 font-medium break-words">
                                {req.clientName}
                              </strong>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-zinc-400 flex items-center gap-1 break-words">
                                <User className="h-3 w-3 text-slate-400 shrink-0" />
                                {req.clientLocation}
                              </span>
                              {permissions?.isAccounts && (
                                <button
                                  type="button"
                                  onClick={() => openAssignProjectDialog(req)}
                                  className={`ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors ${
                                    isMatchedToProjectList(req)
                                      ? 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                                      : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                  }`}
                                  title="Connect this conveyance request to a project from the Project & Client list"
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  <span>{isMatchedToProjectList(req) ? 'Change Project' : 'Connect Project'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Cheque Box Amount */}
                        <div className="bg-white dark:bg-zinc-950 border-2 border-slate-800 dark:border-zinc-300 rounded px-3 py-1.5 text-right shadow-inner min-w-[120px] self-start sm:self-auto">
                          {/* Show approved amount prominently when approved/paid and PC has set one */}
                          {(req.status === 'APPROVED' || req.status === 'PAID') && req.approvedAmount != null ? (
                            <>
                              <span className="text-[9px] font-mono uppercase text-emerald-600 dark:text-emerald-400 block font-bold">APPROVED SUM</span>
                              <span className="font-mono text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-300">
                                {money(req.approvedAmount)}
                              </span>
                              {req.approvedAmount < req.amount && (
                                <span className="text-[9px] font-mono text-slate-400 line-through block">
                                  {money(req.amount)}
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="text-[9px] font-mono uppercase text-slate-400 block">TOTAL SUM</span>
                              <span className="font-mono text-base sm:text-lg font-black text-slate-900 dark:text-zinc-100">
                                {money(req.amount)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {req.companions && req.companions.length > 0 && (
                        <div className="rounded border bg-muted/30 px-3 py-2 text-xs">
                          <strong>Accompanied by:</strong>{' '}
                          {req.companions.map((c) => (c.userId ? `${c.name} (Member)` : c.name)).join(', ')}
                        </div>
                      )}
                      {req.note && <div className="rounded border bg-muted/30 px-3 py-2 text-xs"><strong>Requester narration:</strong> {req.note}</div>}
                      {(() => {
                        const urls = getEffectiveConveyanceImageUrls(req)
                        if (urls.length === 0) return null
                        return (
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                              Attached Images ({urls.length})
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {urls.map((url, idx) => (
                                <div key={`${url}-${idx}`} className="inline-flex items-center gap-1.5 rounded border bg-background p-1.5">
                                  <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                                    <img src={url} alt={`Conveyance attachment ${idx + 1}`} className="h-12 w-16 rounded object-cover" />
                                  </a>
                                  <a href={buildImageDownloadUrl(req, url, idx)} download className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted" title={`Download image ${idx + 1}`}>
                                    <Download className="h-3 w-3" />
                                  </a>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      })()}

                      {/* Transit Leg Slips */}
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                          Transit Slips & Breakdown ({req.bills.length})
                        </span>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                          {req.bills.map((bill) => (
                            <div
                              key={bill.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 rounded bg-white/80 dark:bg-zinc-800/80 p-2 text-xs border border-slate-200 dark:border-zinc-750"
                            >
                              <div className="space-y-0.5">
                                <div className="font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-[11px] text-slate-500">{formatDate(bill.date)}</span>
                                  <span className="text-slate-300">•</span>
                                  <span>{bill.from}</span>
                                  <ArrowRight className="w-3 h-3 text-slate-400 inline" />
                                  <span>{bill.to}</span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                                    {modeLabel(bill.mode)}
                                  </span>
                                  {' — '}
                                  <span>{bill.purpose}</span>
                                </div>
                              </div>
                              <span className="font-mono font-bold text-slate-900 dark:text-zinc-100 sm:text-right">
                                {money(bill.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Amount in Words */}
                      {req.amountInWords ? (
                        <div className="bg-white/60 dark:bg-zinc-800/60 rounded px-3 py-1.5 border-l-2 border-slate-400 dark:border-zinc-600">
                          <span className="text-[10px] font-mono uppercase text-slate-400 block">Amount in Words:</span>
                          <p className="font-serif italic text-xs text-slate-700 dark:text-zinc-300">
                            {req.amountInWords}
                          </p>
                        </div>
                      ) : null}

                      {/* Prepared vs Approved breakdown — visible when PC has set an approvedAmount */}
                      {(req.status === 'APPROVED' || req.status === 'PAID') && req.approvedAmount != null && (
                        <div className={`rounded border px-3 py-2 space-y-1 ${
                          req.approvedAmount < req.amount
                            ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                            : 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                        }`}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">Prepared Value</span>
                            <span className="font-mono font-semibold text-slate-700 dark:text-zinc-300">{money(req.amount)}</span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-bold">Approved Value</span>
                            <span className="font-mono font-black text-emerald-800 dark:text-emerald-300 text-sm">{money(req.approvedAmount)}</span>
                          </div>
                          {req.approvedAmount < req.amount && req.pcNote && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 border-t border-amber-200 dark:border-amber-800 pt-1 flex items-start gap-1">
                              <Scissors className="h-3 w-3 shrink-0 mt-0.5" />
                              <span>{req.pcNote}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Reviewer / Accounts Note */}
                      {req.reviewedBy ? (
                        <div className="text-[11px] flex items-center gap-1 text-slate-600 dark:text-zinc-400 bg-slate-100/60 dark:bg-zinc-800/60 p-2 rounded">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Reviewed by <strong className="text-foreground">{req.reviewedBy.fullName}</strong>
                          </span>
                          {req.accountsNote ? <span>· Note: &quot;{req.accountsNote}&quot;</span> : null}
                        </div>
                      ) : null}

                      {isOwnRequest ? (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1 rounded border border-amber-200 dark:border-amber-900">
                          Self-approval policy: This request was submitted by you and must be reviewed by another coordinator.
                        </div>
                      ) : null}

                      {/* Cheque Footer: MICR Line + Verification Actions */}
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-dashed border-slate-300 dark:border-zinc-800">
                        <div className="font-mono text-[10px] tracking-widest text-slate-400 dark:text-zinc-500 hidden sm:block">
                          ⑈ {req.id.slice(0, 8)} ⑈ 020084012 ⑈
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                          {req.status === 'PENDING' && (
                            <>
                              <Button
                                size="sm"
                                disabled={isWorking || isOwnRequest}
                                onClick={() => openActionDialog(req, 'APPROVED')}
                                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-serif font-bold text-xs shadow-xs"
                                title={isOwnRequest ? 'You cannot approve your own request' : 'Approve this conveyance request'}
                              >
                                {isWorking ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                <span>Approve Cheque</span>
                              </Button>

                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isWorking || isOwnRequest}
                                onClick={() => openActionDialog(req, 'REJECTED')}
                                className="h-8 gap-1.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                title={isOwnRequest ? 'You cannot reject your own request' : 'Reject this conveyance request'}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </Button>
                            </>
                          )}

                          {req.status === 'APPROVED' && permissions?.canMarkPaid && (
                            <Button
                              size="sm"
                              disabled={isWorking}
                              onClick={() => openActionDialog(req, 'PAID')}
                              className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-serif font-bold shadow-xs"
                              title="Mark this approved conveyance request as paid"
                            >
                              <Wallet className="h-3.5 w-3.5" />
                              <span>Mark Paid</span>
                            </Button>
                          )}

                          {req.status === 'APPROVED' && (permissions?.isAccounts || permissions?.isPc) && !isOwnRequest && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isWorking}
                              onClick={() => openActionDialog(req, 'REJECTED')}
                              className="h-8 gap-1.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                              title="Reject this approved conveyance request so the employee can edit and resubmit"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </Button>
                          )}

                          {req.status === 'APPROVED' && !permissions?.canMarkPaid && (
                            <span className="text-[11px] font-mono font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-1 rounded border border-blue-200 dark:border-blue-900">
                              Approved · Awaiting Payment
                            </span>
                          )}

                          {req.status === 'PAID' && (
                            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100/70 dark:bg-emerald-950/50 px-2.5 py-1 rounded border border-emerald-300 dark:border-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Disbursed & Settled</span>
                            </div>
                          )}

                          {req.status === 'REJECTED' && (
                            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-rose-700 dark:text-rose-400 bg-rose-100/70 dark:bg-rose-950/50 px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800">
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Rejected</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            /* ======================================================== */
            /* EXCEL-STYLE SPREADSHEET LIST VIEW (Responsive)           */
            /* ======================================================== */
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                <span className="font-mono">
                  <span className="hidden md:inline">Excel Sheet View · </span>
                  Edit <strong>Approved (৳)</strong> &amp; <strong>Reviewer Note</strong> directly, then click Approve / Reject / Mark Paid
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {layoutConfig.savedLayouts.length > 0 && (
                    <select
                      aria-label="Apply saved column layout"
                      className="hidden md:inline-block h-7 rounded-md border bg-background px-2 text-[11px] text-foreground"
                      value={
                        layoutConfig.savedLayouts.find(
                          (l) =>
                            l.columns.length === visibleColumns.length &&
                            l.columns.every((c, i) => visibleColumns[i] === c),
                        )?.id ?? ''
                      }
                      onChange={(e) => {
                        const chosen = layoutConfig.savedLayouts.find(
                          (l) => l.id === e.target.value,
                        )
                        if (chosen) {
                          setVisibleColumns(chosen.columns)
                          toast.success(`Applied layout "${chosen.name}".`)
                        }
                      }}
                    >
                      <option value="">Custom / Default</option>
                      {layoutConfig.savedLayouts.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                          {layoutConfig.defaultLayoutId === l.id ? ' (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setColumnLayoutOpen(true)}
                    className="hidden md:inline-flex h-7 gap-1.5 px-2.5 text-[11px] text-foreground"
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    <span>
                      Columns ({visibleColumns.length}/{CONVEYANCE_COLUMNS.length})
                    </span>
                  </Button>
                  <span className="hidden lg:inline font-mono">
                    Keys: <kbd className="rounded border bg-muted px-1">Tab</kbd> next cell · <kbd className="rounded border bg-muted px-1">↑</kbd> <kbd className="rounded border bg-muted px-1">↓</kbd> <kbd className="rounded border bg-muted px-1">Enter</kbd> next row
                  </span>
                </div>
              </div>

              {permissions?.canMarkPaid && selectedEligibleRequests.length > 0 && (
                <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 dark:bg-primary/10 px-3 py-2 shadow-sm backdrop-blur">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="default" className="font-mono">
                      {selectedEligibleRequests.length} selected
                    </Badge>
                    <span className="font-medium text-foreground">
                      Approved total:{' '}
                      <strong className="font-mono text-primary">
                        {money(selectedTotalAmount)}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setSelectedIds([])}
                      disabled={bulkPaying}
                    >
                      Clear
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 px-3 text-xs"
                      onClick={() => {
                        setBulkPayNote('')
                        setBulkPayForm(INITIAL_PAYMENT_FORM_STATE)
                        setBulkPayOpen(true)
                      }}
                      disabled={bulkPaying}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      <span>Mark Selected as Paid ({selectedEligibleRequests.length})</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Mobile / Small Device Card List */}
              <div className="space-y-3 md:hidden">
                {paginatedRequests.map((req, rowIndex) => {
                  const isWorking = workingId === req.id
                  const isOwnRequest =
                    req.requesterId === permissions?.currentUserId &&
                    !permissions?.isAccounts
                  const isExpanded = !!expandedRows[req.id]
                  const canAdjustApprovedAmount = Boolean(permissions?.isPc || permissions?.isAccounts || permissions?.isRequisitionLeader || permissions?.isVisitTeamLeader)
                  const canEditAmountCell = req.status === 'PENDING' && canAdjustApprovedAmount && !isOwnRequest
                  const canEditNoteCell =
                    (req.status === 'PENDING' && !isOwnRequest) ||
                    (req.status === 'APPROVED' &&
                      (Boolean(permissions?.canMarkPaid) || Boolean(permissions?.isPc)) &&
                      !isOwnRequest)
                  const draft = getInlineDraft(req)
                  const parsedDraftAmount = parseFloat(draft.approvedAmount)
                  const isDeducted =
                    canEditAmountCell &&
                    !isNaN(parsedDraftAmount) &&
                    parsedDraftAmount >= 0 &&
                    parsedDraftAmount < req.amount
                  const deptName =
                    req.requester.userDepartments[0]?.department?.name?.replace(
                      /_/g,
                      ' ',
                    ) ?? 'Team Member'

                  return (
                    <div
                      key={req.id}
                      className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-3 shadow-xs space-y-2.5 text-xs"
                    >
                      {/* Top row: index + voucher + status */}
                      <div className="flex items-start justify-between gap-2 border-b pb-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {permissions?.canMarkPaid && req.status === 'APPROVED' && (
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(req.id)}
                                onChange={() => toggleSelectRow(req.id)}
                                aria-label={`Select request ${req.voucherNo ?? req.id}`}
                                className="h-4 w-4 rounded border-slate-300 accent-primary cursor-pointer"
                              />
                            )}
                            <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                              #{rowIndex + 1}
                            </span>
                            <span className="font-mono font-bold text-foreground text-[11px] truncate">
                              {req.voucherNo ? `№ ${req.voucherNo}` : `№ CHQ-${req.id.slice(-6).toUpperCase()}`}
                            </span>
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono mt-0.5 space-y-0.5">
                            <div>
                              Req: {formatDate(req.createdAt)} · {req.bills.length} {req.bills.length === 1 ? 'slip' : 'slips'}
                            </div>
                            <div>
                              Appr: {req.approvedAt ? formatDate(req.approvedAt) : '—'} · Paid: {req.paidAt ? formatDate(req.paidAt) : '—'}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0">{getStampBadge(req.status)}</div>
                      </div>

                      {/* Employee & Project */}
                      <div className="grid grid-cols-1 gap-1.5">
                        <div>
                          <div className="font-semibold text-foreground leading-tight">
                            {req.requester.fullName}
                          </div>
                          <div className="text-[10px] text-muted-foreground">{deptName}</div>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1">
                          <strong className="text-foreground font-medium">{req.clientName}</strong>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <User className="h-3 w-3 shrink-0" />
                            {req.clientLocation}
                          </span>
                        </div>
                      </div>

                      {/* Companions / Narration / Image */}
                      {req.companions && req.companions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] text-muted-foreground mr-0.5">With:</span>
                          {req.companions.map((c, idx) => (
                            <Badge
                              key={`${c.userId ?? 'manual'}-${idx}`}
                              variant="secondary"
                              className="px-1.5 py-0 text-[10px] font-normal"
                            >
                              {c.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {req.note && (
                        <p className="rounded bg-muted/40 px-2 py-1.5 text-[11px] text-foreground break-words">
                          <span className="font-semibold">Note:</span> {req.note}
                        </p>
                      )}
                      {(() => {
                        const urls = getEffectiveConveyanceImageUrls(req)
                        if (urls.length === 0) return null
                        return (
                          <div className="flex flex-wrap gap-1.5">
                            {urls.map((url, idx) => (
                              <div key={`${url}-${idx}`} className="inline-flex items-center gap-1 rounded border bg-background p-1">
                                <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline">
                                  <img src={url} alt={`Receipt ${idx + 1}`} className="h-8 w-12 rounded object-cover" />
                                </a>
                                <a href={buildImageDownloadUrl(req, url, idx)} download className="inline-flex items-center rounded border bg-background p-1 text-[11px] text-foreground hover:bg-muted" title={`Download image ${idx + 1}`}>
                                  <Download className="h-3 w-3" />
                                </a>
                              </div>
                            ))}
                          </div>
                        )
                      })()}

                      {/* Amounts & Inline Reviewer Inputs */}
                      <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/20 p-2">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            Prepared
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                            {money(req.amount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            Approved (৳)
                          </div>
                          {canEditAmountCell ? (
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span title="Not approved yet" className="shrink-0 flex items-center">
                                <XCircle className="h-4 w-4 text-rose-500" />
                              </span>
                              <Input
                                type="number"
                                min={0}
                                max={req.amount}
                                step="0.01"
                                value={draft.approvedAmount}
                                disabled={isWorking}
                                onChange={(e) =>
                                  updateInlineDraft(req, { approvedAmount: e.target.value })
                                }
                                className={`h-8 font-mono text-xs font-bold tabular-nums text-right ${
                                  isDeducted
                                    ? 'text-amber-700 dark:text-amber-300 border-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              />
                            </div>
                          ) : (req.status === 'APPROVED' || req.status === 'PAID') && req.approvedAmount != null ? (
                            <div className="mt-0.5">
                              <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {money(req.approvedAmount)}
                                {req.approvedAmount < req.amount && (
                                  <span className="ml-1 text-[10px] font-normal text-amber-600 dark:text-amber-400">
                                    (-{money(req.amount - req.approvedAmount)})
                                  </span>
                                )}
                              </div>
                              {req.approvedByName && (
                                <div className="text-[10px] text-muted-foreground truncate">
                                  by {req.approvedByName}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="mt-0.5 flex items-center gap-1 text-rose-500" title="Not approved yet">
                              <XCircle className="h-4 w-4" />
                              {req.status === 'REJECTED' && (
                                <span className="font-mono text-xs text-muted-foreground">৳0</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="col-span-2 pt-1 border-t">
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                            Reviewer Note
                          </div>
                          {canEditNoteCell ? (
                            <Input
                              type="text"
                              maxLength={500}
                              value={draft.note}
                              disabled={isWorking}
                              placeholder="Type remark..."
                              onChange={(e) =>
                                updateInlineDraft(req, { note: e.target.value })
                              }
                              className="h-8 text-xs bg-background"
                            />
                          ) : (
                            <div className="text-[11px] text-muted-foreground break-words">
                              {req.accountsNote || '—'}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Expandable Slips Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleRowExpand(req.id)}
                        className="flex w-full items-center justify-between rounded border bg-muted/30 px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted/60 transition-colors"
                      >
                        <span>
                          {isExpanded ? 'Hide' : 'View'} transit slips ({req.bills.length})
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="space-y-1.5 rounded-md border bg-muted/15 p-2">
                          {req.bills.map((bill) => (
                            <div
                              key={bill.id}
                              className="flex items-start justify-between gap-2 rounded bg-background p-2 border text-[11px]"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-mono text-[10px] text-muted-foreground">
                                  {formatDate(bill.date)} · {modeLabel(bill.mode)}
                                </div>
                                <div className="font-medium text-foreground break-words">
                                  {bill.from} <ArrowRight className="inline h-3 w-3 text-muted-foreground mx-0.5" /> {bill.to}
                                </div>
                                <div className="text-muted-foreground break-words">{bill.purpose}</div>
                              </div>
                              <div className="font-mono font-bold text-foreground shrink-0 tabular-nums">
                                {money(bill.amount)}
                              </div>
                            </div>
                          ))}
                          {req.amountInWords ? (
                            <p className="text-[10px] italic font-serif text-muted-foreground px-1">
                              {req.amountInWords}
                            </p>
                          ) : null}
                          {req.pcNote ? (
                            <p className="text-[10px] text-amber-700 dark:text-amber-300 px-1 flex items-center gap-1">
                              <Scissors className="h-3 w-3 shrink-0" /> {req.pcNote}
                            </p>
                          ) : null}
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t">
                        {req.status === 'PENDING' && (
                          <>
                            <Button
                              size="sm"
                              disabled={isWorking || isOwnRequest}
                              onClick={() =>
                                void submitVerificationAction(
                                  req,
                                  'APPROVED',
                                  draft.note,
                                  draft.approvedAmount,
                                )
                              }
                              className="h-8 flex-1 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs"
                            >
                              {isWorking ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              <span>Approve</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isWorking || isOwnRequest}
                              onClick={() =>
                                void submitVerificationAction(
                                  req,
                                  'REJECTED',
                                  draft.note,
                                  draft.approvedAmount,
                                )
                              }
                              className="h-8 flex-1 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </Button>
                          </>
                        )}

                        {req.status === 'APPROVED' && (permissions?.canMarkPaid || ((permissions?.isAccounts || permissions?.isPc) && !isOwnRequest)) && (
                          <div className="flex items-center gap-2 w-full">
                            {permissions?.canMarkPaid && (
                              <Button
                                size="sm"
                                disabled={isWorking}
                                onClick={() => openActionDialog(req, 'PAID', draft.note)}
                                className="h-8 flex-1 gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                              >
                                {isWorking ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Wallet className="h-3.5 w-3.5" />
                                )}
                                <span>Mark Paid</span>
                              </Button>
                            )}
                            {(permissions?.isAccounts || permissions?.isPc) && !isOwnRequest && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isWorking}
                                onClick={() => openActionDialog(req, 'REJECTED', draft.note)}
                                className="h-8 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                                title="Reject approved request"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </Button>
                            )}
                          </div>
                        )}

                        {req.status === 'APPROVED' && !permissions?.canMarkPaid && !(permissions?.isPc && !isOwnRequest) && (
                          <span className="text-[11px] text-blue-600 dark:text-blue-400 font-mono">
                            Approved · Awaiting Payment
                          </span>
                        )}

                        {req.status === 'PAID' && (
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold font-mono flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Disbursed
                          </span>
                        )}

                        {req.status === 'REJECTED' && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold font-mono flex items-center gap-1">
                            <XCircle className="h-3.5 w-3.5" />
                            Rejected
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Desktop / Tablet Spreadsheet Table */}
              <div className="hidden md:block overflow-x-auto rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 shadow-sm">
                <table className="w-full min-w-[1200px] border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-zinc-900 text-left font-semibold text-slate-700 dark:text-zinc-200">
                    <tr>
                      {permissions?.canMarkPaid && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={allEligibleSelected}
                            onChange={toggleSelectAllEligible}
                            disabled={eligiblePayRequests.length === 0}
                            title={
                              eligiblePayRequests.length > 0
                                ? `Select all ${eligiblePayRequests.length} approved requests`
                                : 'No approved requests available to select'
                            }
                            aria-label="Select all approved requests"
                            className="h-3.5 w-3.5 rounded border-slate-300 accent-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        </th>
                      )}
                      <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2 w-12 text-center">#</th>
                      {visibleColumnSet.has('status') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-28">Status</th>
                      )}
                      {visibleColumnSet.has('voucher') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-36">Voucher / Submit</th>
                      )}
                      {visibleColumnSet.has('dates') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-44">Dates</th>
                      )}
                      {visibleColumnSet.has('employee') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-40">Employee</th>
                      )}
                      {visibleColumnSet.has('project') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-44">Project / Client</th>
                      )}
                      {visibleColumnSet.has('companions') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-40">Accompanied By</th>
                      )}
                      {visibleColumnSet.has('narration') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 min-w-[180px]">Narration / Note</th>
                      )}
                      {visibleColumnSet.has('image') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2 text-center w-24">Image</th>
                      )}
                      {visibleColumnSet.has('slips') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2 text-center w-16">Slips</th>
                      )}
                      {visibleColumnSet.has('prepared') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 text-right w-28">Prepared (৳)</th>
                      )}
                      {visibleColumnSet.has('approved') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 text-right w-32 bg-emerald-50/70 dark:bg-emerald-950/30">Approved (৳)</th>
                      )}
                      {visibleColumnSet.has('reviewerNote') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 w-48 bg-amber-50/60 dark:bg-amber-950/20">Reviewer Note</th>
                      )}
                      {visibleColumnSet.has('action') && (
                        <th className="border border-slate-300 dark:border-zinc-700 py-2 px-2.5 text-right w-44">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRequests.map((req, rowIndex) => {
                      const isWorking = workingId === req.id
                      const isOwnRequest =
                        req.requesterId === permissions?.currentUserId &&
                        !permissions?.isAccounts
                      const isExpanded = !!expandedRows[req.id]
                      const canAdjustApprovedAmount = Boolean(permissions?.isPc || permissions?.isAccounts || permissions?.isRequisitionLeader || permissions?.isVisitTeamLeader)
                      const canEditAmountCell = req.status === 'PENDING' && canAdjustApprovedAmount && !isOwnRequest
                      const canEditNoteCell =
                        (req.status === 'PENDING' && !isOwnRequest) ||
                        (req.status === 'APPROVED' &&
                          (Boolean(permissions?.canMarkPaid) || Boolean(permissions?.isPc)) &&
                          !isOwnRequest)
                      const draft = getInlineDraft(req)
                      const parsedDraftAmount = parseFloat(draft.approvedAmount)
                      const isDeducted =
                        canEditAmountCell &&
                        !isNaN(parsedDraftAmount) &&
                        parsedDraftAmount >= 0 &&
                        parsedDraftAmount < req.amount
                      const deptName =
                        req.requester.userDepartments[0]?.department?.name?.replace(
                          /_/g,
                          ' ',
                        ) ?? 'Team Member'

                      return (
                        <React.Fragment key={req.id}>
                          <tr className="odd:bg-white even:bg-slate-50/50 dark:odd:bg-zinc-950 dark:even:bg-zinc-900/30 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors">
                            {permissions?.canMarkPaid && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-1.5 text-center bg-slate-50 dark:bg-zinc-900/70">
                                {req.status === 'APPROVED' ? (
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.includes(req.id)}
                                    onChange={() => toggleSelectRow(req.id)}
                                    aria-label={`Select request ${req.voucherNo ?? req.id}`}
                                    className="h-3.5 w-3.5 rounded border-slate-300 accent-primary cursor-pointer"
                                  />
                                ) : (
                                  <span className="text-[10px] text-slate-300 dark:text-zinc-700">—</span>
                                )}
                              </td>
                            )}
                            <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-1.5 text-center bg-slate-50 dark:bg-zinc-900/70 font-mono text-[11px] text-slate-500">
                              <div className="flex items-center justify-center gap-0.5">
                                <span>{rowIndex + 1}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleRowExpand(req.id)}
                                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-zinc-700 text-muted-foreground hover:text-foreground transition-colors"
                                  title={isExpanded ? 'Collapse bill details' : 'Expand bill details'}
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                            {visibleColumnSet.has('status') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                {getStampBadge(req.status)}
                              </td>
                            )}
                            {visibleColumnSet.has('voucher') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                <div className="font-mono font-semibold text-foreground text-[11px]">
                                  {req.voucherNo ? `№ ${req.voucherNo}` : `№ CHQ-${req.id.slice(-6).toUpperCase()}`}
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  {formatDate(req.createdAt)}
                                </div>
                              </td>
                            )}
                            {visibleColumnSet.has('dates') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                <div className="space-y-0.5 text-[10px] font-mono whitespace-nowrap">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Req:</span>
                                    <span className="text-foreground">{formatDate(req.createdAt)}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Appr:</span>
                                    <span className={req.approvedAt ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}>
                                      {req.approvedAt ? formatDate(req.approvedAt) : '—'}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Paid:</span>
                                    <span className={req.paidAt ? 'text-blue-700 dark:text-blue-400 font-medium' : 'text-muted-foreground'}>
                                      {req.paidAt ? formatDate(req.paidAt) : '—'}
                                    </span>
                                  </div>
                                </div>
                              </td>
                            )}
                            {visibleColumnSet.has('employee') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                <div className="font-semibold text-foreground leading-tight">
                                  {req.requester.fullName}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {deptName}
                                </div>
                              </td>
                            )}
                            {visibleColumnSet.has('project') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                <div className="font-medium text-foreground leading-tight">
                                  {req.clientName}
                                </div>
                                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                                  <User className="h-3 w-3 shrink-0" />
                                  <span className="truncate max-w-[150px]" title={req.clientLocation}>{req.clientLocation}</span>
                                </div>
                                {req.linkedSiteWork && (
                                  <div
                                    className="mt-1 inline-flex items-center gap-1 rounded bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300 max-w-[170px]"
                                    title={`Connected to Permanent Site Work: ${req.linkedSiteWork.leadName}`}
                                  >
                                    <span className="truncate">Site Work: {req.linkedSiteWork.leadName}</span>
                                  </div>
                                )}
                                {permissions?.isAccounts && (
                                  <div className="mt-1">
                                    <button
                                      type="button"
                                      onClick={() => openAssignProjectDialog(req)}
                                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors ${
                                        isMatchedToProjectList(req)
                                          ? 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                                          : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                      }`}
                                      title="Connect this conveyance request to a project from the Project & Client list"
                                    >
                                      <Link2 className="h-2.5 w-2.5" />
                                      <span>{isMatchedToProjectList(req) ? 'Change Project' : 'Connect Project'}</span>
                                    </button>
                                  </div>
                                )}
                              </td>
                            )}
                            {visibleColumnSet.has('companions') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2">
                                {req.companions && req.companions.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {req.companions.map((c, idx) => (
                                      <Badge
                                        key={`${c.userId ?? 'manual'}-${idx}`}
                                        variant="secondary"
                                        className="px-1.5 py-0 text-[10px] font-normal"
                                      >
                                        {c.name}
                                      </Badge>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground/50">—</span>
                                )}
                              </td>
                            )}
                            {visibleColumnSet.has('narration') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2 max-w-[220px]">
                                {req.note ? (
                                  <p className="line-clamp-2 text-[11px] text-foreground" title={req.note}>
                                    {req.note}
                                  </p>
                                ) : (
                                  <span className="text-muted-foreground/50">—</span>
                                )}
                              </td>
                            )}
                            {visibleColumnSet.has('image') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2 text-center">
                                {(() => {
                                  const urls = getEffectiveConveyanceImageUrls(req)
                                  if (urls.length === 0) {
                                    return <span className="text-muted-foreground/50">—</span>
                                  }
                                  return (
                                    <div className="inline-flex flex-col items-center gap-1">
                                      <a
                                        href={urls[0]}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="relative inline-flex flex-col items-center gap-0.5 text-[10px] text-primary hover:underline"
                                        title={`Open attached image${urls.length > 1 ? ` (1 of ${urls.length})` : ''}`}
                                      >
                                        <img
                                          src={urls[0]}
                                          alt="Receipt"
                                          className="h-8 w-12 rounded border object-cover"
                                        />
                                        {urls.length > 1 && (
                                          <span className="rounded bg-slate-900/80 px-1 text-[9px] font-bold text-white">
                                            +{urls.length - 1} more
                                          </span>
                                        )}
                                      </a>
                                      <a
                                        href={buildImageDownloadUrl(req, urls[0], 0)}
                                        download
                                        className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
                                        title="Download first image"
                                      >
                                        <Download className="h-2.5 w-2.5" />
                                        <span>Download</span>
                                      </a>
                                    </div>
                                  )
                                })()}
                              </td>
                            )}
                            {visibleColumnSet.has('slips') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggleRowExpand(req.id)}
                                  className="font-mono text-[11px] bg-muted px-1.5 py-0.5 rounded hover:bg-muted/80 text-foreground font-semibold inline-flex items-center gap-1"
                                >
                                  {req.bills.length}
                                </button>
                              </td>
                            )}
                            {visibleColumnSet.has('prepared') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2.5 text-right font-mono font-semibold text-foreground tabular-nums">
                                {money(req.amount)}
                              </td>
                            )}
                            {visibleColumnSet.has('approved') && (
                              <td className="border border-slate-300 dark:border-zinc-700 p-0 text-right bg-emerald-50/30 dark:bg-emerald-950/10">
                                {canEditAmountCell ? (
                                  <div className="flex items-center gap-1 px-1.5">
                                    <span title="Not approved yet" className="shrink-0 flex items-center">
                                      <XCircle className="h-3.5 w-3.5 text-rose-500" />
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={req.amount}
                                      step="0.01"
                                      data-excel-row={rowIndex}
                                      data-excel-col="amount"
                                      value={draft.approvedAmount}
                                      disabled={isWorking}
                                      onChange={(e) =>
                                        updateInlineDraft(req, { approvedAmount: e.target.value })
                                      }
                                      onKeyDown={(e) => handleExcelKeyDown(e, rowIndex, 'amount')}
                                      className={`h-9 w-full bg-transparent px-1 text-right font-mono text-xs font-bold tabular-nums outline-none focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-inset focus:ring-emerald-600 ${
                                        isDeducted ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    />
                                  </div>
                                ) : (req.status === 'APPROVED' || req.status === 'PAID') && req.approvedAmount != null ? (
                                  <div className="px-2.5 py-1.5 text-right">
                                    <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                      {money(req.approvedAmount)}
                                    </div>
                                    {req.approvedAmount < req.amount && (
                                      <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400 font-normal">
                                        -{money(req.amount - req.approvedAmount)}
                                      </div>
                                    )}
                                    {req.approvedByName && (
                                      <div
                                        className="text-[10px] text-muted-foreground truncate max-w-[125px] ml-auto"
                                        title={`Approved by ${req.approvedByName}`}
                                      >
                                        by {req.approvedByName}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div
                                    className="px-2.5 py-1.5 flex items-center justify-end gap-1 text-rose-500"
                                    title="Not approved yet"
                                  >
                                    <XCircle className="h-4 w-4" />
                                    {req.status === 'REJECTED' && (
                                      <span className="font-mono text-xs text-muted-foreground">৳0</span>
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                            {visibleColumnSet.has('reviewerNote') && (
                              <td className="border border-slate-300 dark:border-zinc-700 p-0 bg-amber-50/20 dark:bg-amber-950/10">
                                {canEditNoteCell ? (
                                  <input
                                    type="text"
                                    maxLength={500}
                                    data-excel-row={rowIndex}
                                    data-excel-col="note"
                                    value={draft.note}
                                    disabled={isWorking}
                                    placeholder="Type remark..."
                                    onChange={(e) =>
                                      updateInlineDraft(req, { note: e.target.value })
                                    }
                                    onKeyDown={(e) => handleExcelKeyDown(e, rowIndex, 'note')}
                                    className="h-9 w-full bg-transparent px-2.5 text-xs outline-none focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-inset focus:ring-blue-600"
                                  />
                                ) : (
                                  <div className="px-2.5 py-1.5 text-[11px] text-muted-foreground truncate max-w-[190px]" title={req.accountsNote ?? ''}>
                                    {req.accountsNote || '—'}
                                  </div>
                                )}
                              </td>
                            )}
                            {visibleColumnSet.has('action') && (
                              <td className="border border-slate-300 dark:border-zinc-700 py-1.5 px-2 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  {req.status === 'PENDING' && (
                                    <>
                                      <Button
                                        size="sm"
                                        disabled={isWorking || isOwnRequest}
                                        onClick={() =>
                                          void submitVerificationAction(
                                            req,
                                            'APPROVED',
                                            draft.note,
                                            draft.approvedAmount,
                                          )
                                        }
                                        className="h-7 px-2 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px]"
                                        title={isOwnRequest ? 'Cannot approve own request' : 'Approve with inline amount & note'}
                                      >
                                        {isWorking ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <CheckCircle2 className="h-3 w-3" />
                                        )}
                                        <span>Approve</span>
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={isWorking || isOwnRequest}
                                        onClick={() =>
                                          void submitVerificationAction(
                                            req,
                                            'REJECTED',
                                            draft.note,
                                            draft.approvedAmount,
                                          )
                                        }
                                        className="h-7 px-2 gap-1 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                                        title={isOwnRequest ? 'Cannot reject own request' : 'Reject with inline note'}
                                      >
                                        <XCircle className="h-3 w-3" />
                                        <span>Reject</span>
                                      </Button>
                                    </>
                                  )}

                                  {req.status === 'APPROVED' && permissions?.canMarkPaid && (
                                    <Button
                                      size="sm"
                                      disabled={isWorking}
                                      onClick={() => openActionDialog(req, 'PAID', draft.note)}
                                      className="h-7 px-2.5 gap-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                    >
                                      {isWorking ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Wallet className="h-3 w-3" />
                                      )}
                                      <span>Mark Paid</span>
                                    </Button>
                                  )}

                                  {req.status === 'APPROVED' && (permissions?.isAccounts || permissions?.isPc) && !isOwnRequest && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={isWorking}
                                      onClick={() => openActionDialog(req, 'REJECTED', draft.note)}
                                      className="h-7 px-2 gap-1 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                                      title="Reject approved request so employee can edit and resubmit"
                                    >
                                      <XCircle className="h-3 w-3" />
                                      <span>Reject</span>
                                    </Button>
                                  )}

                                  {req.status === 'APPROVED' && !permissions?.canMarkPaid && (
                                    <span className="text-[11px] text-blue-600 dark:text-blue-400 font-mono">
                                      Awaiting Payment
                                    </span>
                                  )}

                                  {req.status === 'PAID' && (
                                    <div className="flex flex-col items-end gap-0.5">
                                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold font-mono flex items-center gap-1">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Disbursed
                                      </span>
                                      {req.paymentDetails && (
                                        <span
                                          className="text-[10px] font-mono text-muted-foreground max-w-[150px] truncate"
                                          title={formatPaymentMethodLabel(req.paymentDetails)}
                                        >
                                          {formatPaymentMethodLabel(req.paymentDetails)}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {req.status === 'REJECTED' && (
                                    <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold font-mono flex items-center gap-1">
                                      <XCircle className="h-3 w-3" />
                                      Rejected
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>

                          {/* Expandable Breakdown Drawer */}
                          {isExpanded ? (
                            <tr className="bg-muted/15">
                              <td colSpan={(permissions?.canMarkPaid ? 1 : 0) + 1 + visibleColumns.length} className="border border-slate-300 dark:border-zinc-700 p-3 sm:px-6">
                              <div className="rounded-lg border bg-background/80 p-3 space-y-2 shadow-inner">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono font-semibold text-muted-foreground border-b pb-1.5">
                                  <span>Itemized Transit Details for Voucher № {req.voucherNo ?? req.id.slice(0, 8)}</span>
                                  <span>Amount in words: <em className="text-foreground font-serif">{req.amountInWords}</em></span>
                                </div>
                                <div className="overflow-x-auto">
                                <table className="w-full min-w-[600px] text-xs">
                                  <thead>
                                    <tr className="text-muted-foreground border-b text-left">
                                      <th className="py-1.5 px-2">Date</th>
                                      <th className="py-1.5 px-2">From → To</th>
                                      <th className="py-1.5 px-2">Transport Mode</th>
                                      <th className="py-1.5 px-2">Official Purpose</th>
                                      <th className="py-1.5 px-2 text-right">Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border/40">
                                    {req.bills.map((bill) => (
                                      <tr key={bill.id} className="hover:bg-muted/10">
                                        <td className="py-1.5 px-2 font-mono text-[11px] whitespace-nowrap">
                                          {formatDate(bill.date)}
                                        </td>
                                        <td className="py-1.5 px-2 font-medium">
                                          {bill.from} <ArrowRight className="inline h-3 w-3 text-muted-foreground mx-1" /> {bill.to}
                                        </td>
                                        <td className="py-1.5 px-2">
                                          <Badge variant="secondary" className="text-[10px] font-normal py-0">
                                            {modeLabel(bill.mode)}
                                          </Badge>
                                        </td>
                                        <td className="py-1.5 px-2 text-muted-foreground">
                                          {bill.purpose}
                                        </td>
                                        <td className="py-1.5 px-2 text-right font-mono font-bold">
                                          {money(bill.amount)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                                </div>
                                {req.accountsNote ? (
                                  <div className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 p-2 rounded border border-blue-100">
                                    <strong>Accounts Note:</strong> {req.accountsNote}
                                  </div>
                                ) : null}
                                {req.companions && req.companions.length > 0 && (
                                  <div className="rounded bg-muted/40 p-2 text-xs">
                                    <strong>Accompanied by:</strong>{' '}
                                    {req.companions.map((c) => (c.userId ? `${c.name} (Member)` : c.name)).join(', ')}
                                  </div>
                                )}
                                {req.note && <div className="rounded bg-muted/40 p-2 text-xs"><strong>Requester narration:</strong> {req.note}</div>}
                                {(() => {
                                  const urls = getEffectiveConveyanceImageUrls(req)
                                  if (urls.length === 0) return null
                                  return (
                                    <div className="flex flex-wrap gap-2">
                                      {urls.map((url, idx) => (
                                        <div key={`${url}-${idx}`} className="inline-flex items-center gap-1.5 rounded border bg-background p-1">
                                          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                                            <img src={url} alt={`Conveyance attachment ${idx + 1}`} className="h-10 w-14 rounded object-cover" />
                                          </a>
                                          <a href={buildImageDownloadUrl(req, url, idx)} download className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted" title={`Download image ${idx + 1}`}>
                                            <Download className="h-3 w-3" />
                                          </a>
                                        </div>
                                      ))}
                                    </div>
                                  )
                                })()}
                                {/* Prepared vs Approved summary in list expanded row */}
                                {(req.status === 'APPROVED' || req.status === 'PAID') && req.approvedAmount != null && (
                                  <div className={`text-[11px] p-2 rounded border flex flex-wrap items-center gap-3 ${
                                    req.approvedAmount < req.amount
                                      ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                                      : 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                                  }`}>
                                    <span><strong>Prepared:</strong> {money(req.amount)}</span>
                                    <span>→</span>
                                    <span><strong>Approved:</strong> {money(req.approvedAmount)}</span>
                                    {req.pcNote && <span className="text-[10px] opacity-80 flex items-center gap-1"><Scissors className="h-3 w-3 inline" /> {req.pcNote}</span>}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {filteredRequests.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-xs">
              <div className="text-muted-foreground">
                Showing{' '}
                <strong className="text-foreground">
                  {pageSize <= 0 ? 1 : (safePage - 1) * pageSize + 1}
                </strong>
                –
                <strong className="text-foreground">
                  {pageSize <= 0
                    ? filteredRequests.length
                    : Math.min(safePage * pageSize, filteredRequests.length)}
                </strong>{' '}
                of <strong className="text-foreground">{filteredRequests.length}</strong> requests
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span>Per page</span>
                  <select
                    className="h-7 rounded border bg-background px-2 text-xs text-foreground"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={0}>All</option>
                  </select>
                </label>
                {pageSize > 0 && totalPages > 1 && (
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="px-1 font-mono text-[11px] text-muted-foreground">
                      {safePage} / {totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </TabsContent>

        {/* Transactions Tab */}
        <TabsContent value="transactions">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                <span>Bills Grouped by Travel Date</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : payload?.dateGroups.length ? (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2.5 sm:hidden">
                    {payload.dateGroups.map((group) => (
                      <div
                        key={group.date}
                        className="rounded-md border bg-background p-3 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 border-b pb-1.5">
                          <span className="font-semibold text-foreground">
                            {formatDate(group.date)}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            {group.count} trips · {group.requestCount} req
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <div className="text-muted-foreground">Requested</div>
                            <div className="font-medium tabular-nums">{money(group.amount)}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Approved</div>
                            <div className="font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {money(group.approvedAmount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Paid</div>
                            <div className="font-medium tabular-nums">{money(group.paidAmount)}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop / tablet table */}
                  <div className="hidden sm:block overflow-x-auto rounded-md border">
                    <table className="w-full min-w-[540px] text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40 text-left font-semibold text-muted-foreground">
                          <th className="p-3 whitespace-nowrap">
                            {dateFilterBy === 'submitted'
                              ? 'Request Date'
                              : dateFilterBy === 'approved'
                                ? 'Approval Date'
                                : dateFilterBy === 'paid'
                                  ? 'Payment Date'
                                  : 'Bill Date'}
                          </th>
                          <th className="p-3 whitespace-nowrap">Trips Count</th>
                          <th className="p-3 whitespace-nowrap">Requests</th>
                          <th className="p-3 text-right whitespace-nowrap">Requested</th>
                          <th className="p-3 text-right whitespace-nowrap">Approved</th>
                          <th className="p-3 text-right whitespace-nowrap">Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {payload.dateGroups.map((group) => (
                          <tr key={group.date} className="hover:bg-muted/20">
                            <td className="p-3 font-semibold text-foreground whitespace-nowrap">
                              {formatDate(group.date)}
                            </td>
                            <td className="p-3 whitespace-nowrap">{group.count}</td>
                            <td className="p-3 whitespace-nowrap">{group.requestCount}</td>
                            <td className="p-3 text-right font-medium tabular-nums whitespace-nowrap">
                              {money(group.amount)}
                            </td>
                            <td className="p-3 text-right font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                              {money(group.approvedAmount)}
                            </td>
                            <td className="p-3 text-right font-medium tabular-nums whitespace-nowrap">
                              {money(group.paidAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No conveyance bills in this period.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* User Summaries Tab */}
        <TabsContent value="users">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Wallet className="h-4 w-4 text-muted-foreground" />
                <span>Employee Totals for Filtered Period</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : payload?.userTotals.length ? (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2.5 sm:hidden">
                    {payload.userTotals.map((user) => (
                      <div
                        key={user.userId}
                        className="rounded-md border bg-background p-3 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 border-b pb-1.5">
                          <span className="font-semibold text-foreground truncate">
                            {user.name}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                            {user.count} trips · {user.requestCount} req
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <div className="text-muted-foreground">Requested</div>
                            <div className="font-medium tabular-nums">{money(user.amount)}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Approved</div>
                            <div className="font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {money(user.approvedAmount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Paid</div>
                            <div className="font-medium tabular-nums">{money(user.paidAmount)}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop / tablet table */}
                  <div className="hidden sm:block overflow-x-auto rounded-md border">
                    <table className="w-full min-w-[540px] text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40 text-left font-semibold text-muted-foreground">
                          <th className="p-3 whitespace-nowrap">Employee Name</th>
                          <th className="p-3 whitespace-nowrap">Trip Count</th>
                          <th className="p-3 whitespace-nowrap">Requests Count</th>
                          <th className="p-3 text-right whitespace-nowrap">Total Requested</th>
                          <th className="p-3 text-right whitespace-nowrap">Total Approved</th>
                          <th className="p-3 text-right whitespace-nowrap">Total Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {payload.userTotals.map((user) => (
                          <tr key={user.userId} className="hover:bg-muted/20">
                            <td className="p-3 font-semibold text-foreground whitespace-nowrap">
                              {user.name}
                            </td>
                            <td className="p-3 whitespace-nowrap">{user.count}</td>
                            <td className="p-3 whitespace-nowrap">{user.requestCount}</td>
                            <td className="p-3 text-right font-medium tabular-nums whitespace-nowrap">
                              {money(user.amount)}
                            </td>
                            <td className="p-3 text-right font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                              {money(user.approvedAmount)}
                            </td>
                            <td className="p-3 text-right font-medium tabular-nums whitespace-nowrap">
                              {money(user.paidAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No employee totals in this period.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Action Review Confirmation Dialog */}
      <Dialog
        open={reviewDialog.open}
        onOpenChange={(open) =>
          setReviewDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {reviewDialog.action === 'APPROVED' ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <span>Approve Conveyance Request</span>
                </>
              ) : reviewDialog.action === 'REJECTED' ? (
                <>
                  <XCircle className="h-5 w-5 text-rose-600" />
                  <span>Reject Conveyance Request</span>
                </>
              ) : (
                <>
                  <Wallet className="h-5 w-5 text-primary" />
                  <span>Mark Conveyance as Paid</span>
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {reviewDialog.action === 'APPROVED'
                ? permissions?.isPc || permissions?.isAccounts || permissions?.isRequisitionLeader || permissions?.isVisitTeamLeader
                  ? 'Review and set the approved amount. If you reduce it, both the prepared and approved values will be shown with a deduction note.'
                  : 'Approving will verify this conveyance expense and assign an official voucher ready for Accounts disbursement.'
                : reviewDialog.action === 'REJECTED'
                ? 'Are you sure you want to reject this request? The employee will see this request marked as rejected.'
                : 'Confirm that this approved conveyance bill has been paid/disbursed to the employee.'}
            </DialogDescription>
          </DialogHeader>

          {reviewDialog.request && (
            <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1.5 border">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Employee:</span>
                <strong className="text-foreground">
                  {reviewDialog.request.requester.fullName}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Project / Client:</span>
                <span className="text-foreground">
                  {reviewDialog.request.clientName} (
                  {reviewDialog.request.clientLocation})
                </span>
              </div>
              <div className="flex justify-between border-t pt-1">
                <span className="text-muted-foreground">Prepared Amount:</span>
                <strong className="text-primary font-bold">
                  {money(reviewDialog.request.amount)}
                </strong>
              </div>
              {reviewDialog.request.companions && reviewDialog.request.companions.length > 0 && (
                <div className="border-t pt-1.5">
                  <span className="text-muted-foreground">Accompanied by: </span>
                  <span className="font-medium text-foreground">
                    {reviewDialog.request.companions
                      .map((c) => (c.userId ? `${c.name} (Member)` : c.name))
                      .join(', ')}
                  </span>
                </div>
              )}
              {reviewDialog.request.note && (
                <div className="border-t pt-1.5">
                  <span className="text-muted-foreground">Requester narration: </span>
                  <span className="text-foreground">{reviewDialog.request.note}</span>
                </div>
              )}
              {(() => {
                const urls = getEffectiveConveyanceImageUrls(reviewDialog.request)
                if (urls.length === 0) return null
                return (
                  <div className="border-t pt-1.5 space-y-1.5">
                    <div className="text-[11px] text-muted-foreground">
                      Attached images ({urls.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {urls.map((url, idx) => (
                        <div key={`${url}-${idx}`} className="inline-flex items-center gap-1 rounded border bg-background p-1">
                          <a href={url} target="_blank" rel="noreferrer">
                            <img
                              src={url}
                              alt={`Conveyance attachment ${idx + 1}`}
                              className="h-10 w-14 rounded border object-cover"
                            />
                          </a>
                          <a
                            href={buildImageDownloadUrl(reviewDialog.request!, url, idx)}
                            download
                            className="inline-flex items-center rounded border bg-background p-1 text-[11px] text-foreground hover:bg-muted"
                            title={`Download image ${idx + 1}`}
                          >
                            <Download className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}
            </div>
          )}

          {/* PC / Accounts: Approved Amount Input */}
          {reviewDialog.action === 'APPROVED' && (permissions?.isPc || permissions?.isAccounts || permissions?.isRequisitionLeader || permissions?.isVisitTeamLeader) && reviewDialog.request && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                Approved Amount (BDT)
              </label>
              <Input
                type="number"
                min={0}
                max={reviewDialog.request.amount}
                step="0.01"
                value={reviewDialog.approvedAmount}
                onChange={(e) =>
                  setReviewDialog((prev) => ({ ...prev, approvedAmount: e.target.value }))
                }
                className="text-sm font-mono"
                placeholder={String(reviewDialog.request.amount)}
              />
              {(() => {
                const parsed = parseFloat(reviewDialog.approvedAmount)
                const original = reviewDialog.request?.amount ?? 0
                if (!isNaN(parsed) && parsed < original && parsed >= 0) {
                  const deducted = Math.round((original - parsed + Number.EPSILON) * 100) / 100
                  return (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <Scissors className="h-3 w-3 shrink-0" />
                      Deducting {money(deducted)} from prepared amount. Both prepared and approved amounts will be recorded.
                    </p>
                  )
                }
                if (!isNaN(parsed) && parsed === original) {
                  return (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      ✓ Full amount approved.
                    </p>
                  )
                }
                return null
              })()}
            </div>
          )}

          {reviewDialog.action === 'PAID' && (
            <PaymentMethodFields
              value={singlePayForm}
              onChange={setSinglePayForm}
              accounts={savedPaymentAccounts}
              onOpenSettings={() => setAccountsSettingsOpen(true)}
            />
          )}

          <div className="space-y-1.5 py-1">
            <label className="text-xs font-medium text-foreground">
              {reviewDialog.action === 'REJECTED'
                ? 'Rejection Reason / Note (Optional)'
                : 'Reviewer Note (Optional)'}
            </label>
            <Textarea
              placeholder={
                reviewDialog.action === 'REJECTED'
                  ? 'State reason for rejection...'
                  : 'Add any remarks or verification note...'
              }
              value={reviewDialog.note}
              onChange={(e) =>
                setReviewDialog((prev) => ({ ...prev, note: e.target.value }))
              }
              className="text-xs resize-none h-20"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setReviewDialog((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                reviewDialog.action === 'REJECTED' ? 'destructive' : 'default'
              }
              onClick={() => void handleConfirmAction()}
              className={
                reviewDialog.action === 'APPROVED'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : ''
              }
            >
              {reviewDialog.action === 'APPROVED'
                ? 'Confirm Approval'
                : reviewDialog.action === 'REJECTED'
                ? 'Confirm Rejection'
                : 'Confirm Paid'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Mark Paid Confirmation Dialog */}
      <Dialog
        open={bulkPayOpen}
        onOpenChange={(open) => {
          if (!bulkPaying) setBulkPayOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              <span>Mark {selectedEligibleRequests.length} Requests as Paid</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Confirm disbursement for all selected approved conveyance requests.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-lg border bg-muted/40 p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Selected requests:</span>
                <strong className="font-mono text-foreground">
                  {selectedEligibleRequests.length}
                </strong>
              </div>
              <div className="flex justify-between border-t pt-1.5">
                <span className="text-muted-foreground">Total approved payout:</span>
                <strong className="font-mono text-primary">
                  {money(selectedTotalAmount)}
                </strong>
              </div>
            </div>

            <PaymentMethodFields
              value={bulkPayForm}
              onChange={setBulkPayForm}
              accounts={savedPaymentAccounts}
              onOpenSettings={() => setAccountsSettingsOpen(true)}
              disabled={bulkPaying}
            />

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                Accounts Note (optional, applied to selected)
              </label>
              <Textarea
                rows={2}
                value={bulkPayNote}
                onChange={(e) => setBulkPayNote(e.target.value)}
                placeholder="e.g., Disbursed via cash/bank batch..."
                maxLength={500}
                disabled={bulkPaying}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBulkPayOpen(false)}
              disabled={bulkPaying}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleBulkMarkPaid()}
              disabled={bulkPaying || selectedEligibleRequests.length === 0}
              className="gap-1.5"
            >
              {bulkPaying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Confirm Mark Paid</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PaymentAccountsSettingsDialog
        open={accountsSettingsOpen}
        onOpenChange={setAccountsSettingsOpen}
        initialAccounts={savedPaymentAccounts}
        onSaved={(accounts) => {
          setPayload((prev) => (prev ? { ...prev, paymentAccounts: accounts } : prev))
        }}
      />

      <PaymentLogDialog
        open={paymentLogOpen}
        onOpenChange={setPaymentLogOpen}
        items={requests
          .filter((r) => r.status === 'PAID')
          .map(
            (r): PaymentLogItem => ({
              id: r.id,
              voucherNo: r.voucherNo,
              requesterName: r.requester.fullName,
              clientName: r.clientName,
              amount: r.approvedAmount ?? r.amount,
              paidAt: r.paidAt ?? null,
              reviewedByName: r.reviewedBy?.fullName ?? null,
              accountsNote: r.accountsNote,
              paymentDetails: r.paymentDetails ?? null,
            }),
          )}
        formatDate={(v) => (v ? formatDate(v) : '—')}
        formatMoney={money}
      />

      <ColumnLayoutDialog
        open={columnLayoutOpen}
        onOpenChange={setColumnLayoutOpen}
        visibleColumns={visibleColumns}
        onChangeVisibleColumns={setVisibleColumns}
        softwareDefaultColumns={defaultColumns}
        layoutConfig={layoutConfig}
        onSaveLayoutConfig={saveLayoutConfig}
      />

      <Dialog
        open={assignProjectDialog.open}
        onOpenChange={(open) => {
          if (!open && !assignProjectDialog.saving) {
            setAssignProjectDialog({
              open: false,
              request: null,
              selectedItemId: '',
              query: '',
              saving: false,
            })
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Link2 className="h-4 w-4 text-primary" />
              <span>Connect Conveyance to Project</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select a project from the Project & Client list to organize this conveyance request.
            </DialogDescription>
          </DialogHeader>

          {assignProjectDialog.request && (
            <div className="space-y-3">
              <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {assignProjectDialog.request.requester.fullName}
                  </span>
                  <span className="font-mono font-bold text-foreground">
                    {money(assignProjectDialog.request.approvedAmount ?? assignProjectDialog.request.amount)}
                  </span>
                </div>
                <div className="text-muted-foreground">
                  Current: <strong className="text-foreground">{assignProjectDialog.request.clientName}</strong> · {assignProjectDialog.request.clientLocation}
                </div>
              </div>

              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={assignProjectDialog.query}
                    onChange={(e) =>
                      setAssignProjectDialog((prev) => ({
                        ...prev,
                        query: e.target.value,
                      }))
                    }
                    placeholder="Search project or client name..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto rounded-md border p-1 space-y-0.5">
                  {projectClients.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      No active projects in the Project & Client list.
                    </div>
                  ) : (
                    projectClients
                      .filter((item) => {
                        const q = assignProjectDialog.query.trim().toLowerCase()
                        if (!q) return true
                        return (
                          item.projectName.toLowerCase().includes(q) ||
                          item.clientName.toLowerCase().includes(q)
                        )
                      })
                      .map((item) => {
                        const isSelected = assignProjectDialog.selectedItemId === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              setAssignProjectDialog((prev) => ({
                                ...prev,
                                selectedItemId: item.id,
                              }))
                            }
                            className={`flex w-full items-start justify-between gap-2 rounded-sm px-2.5 py-2 text-left text-xs transition-colors ${
                              isSelected
                                ? 'bg-primary/10 text-foreground ring-1 ring-primary/30'
                                : 'hover:bg-muted'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-foreground">
                                {item.projectName}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                Client: {item.clientName}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                            )}
                          </button>
                        )
                      })
                  )}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={assignProjectDialog.saving}
              onClick={() =>
                setAssignProjectDialog({
                  open: false,
                  request: null,
                  selectedItemId: '',
                  query: '',
                  saving: false,
                })
              }
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={assignProjectDialog.saving || !assignProjectDialog.selectedItemId}
              onClick={() => void submitAssignProject()}
              className="gap-1.5"
            >
              {assignProjectDialog.saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Connecting...</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Connect Project</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
