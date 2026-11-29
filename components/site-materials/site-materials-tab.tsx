'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Hammer,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MaterialStatusBadge } from '@/components/procurement/material-status-badge'
import { toast } from 'sonner'

export type AssignedSiteMember = {
  id: string
  fullName: string
  email: string | null
  phone: string | null
  department: 'SITE_ENGINEER' | 'ELECTRICIAN'
  assignedAt: string
}

export type MaterialReceiptRecord = {
  id: string
  quantityReceived: number
  deliveryMethod: 'VENDOR' | 'OWN_TEAM' | null
  deliveryDate: string
  condition: string
  notes: string | null
  createdAt: string
  receivedBy: { id: string; fullName: string }
  deliveryLog: { id: string; challanNo: string | null; vendorName: string | null } | null
}

export type TrackedMaterialItem = {
  id: string
  requisitionId: string
  requisitionNo: string
  requisitionStatus: string
  workCategory: string
  materialName: string
  specifications: string | null
  unit: string
  productionPhase: string | null
  remarks: string | null
  status: string
  orderedQuantity: number
  finalQuantity: number
  purchasedQuantity: number | null
  receivedQuantity: number
  pendingQuantity: number
  isFullyReceived: boolean
  purchasedAt: string | null
  deliveryDate: string | null
  deliveryMethod: 'VENDOR' | 'OWN_TEAM' | null
  deliveredAt: string | null
  receivedAt: string | null
  receivedBy: { id: string; fullName: string } | null
  appliedAt: string | null
  appliedBy: { id: string; fullName: string } | null
  responsibleMember: {
    id: string
    fullName: string
    email: string | null
    userDepartments?: unknown
  } | null
  vendorName: string | null
  indentNo: string | null
  poNo: string | null
  poStatus: string | null
  deliveryReceipts: MaterialReceiptRecord[]
}

const LIFECYCLE_FILTERS = [
  { key: 'PROCURED_AND_ONWARD', label: 'Billed / Approved / Purchased+' },
  { key: 'ALL', label: 'All Materials' },
  { key: 'BILLED', label: 'Billed' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'PURCHASED', label: 'Purchased' },
  { key: 'DELIVERED', label: 'Delivered / Partial' },
  { key: 'RECEIVED', label: 'Received / Verified' },
  { key: 'APPLIED', label: 'Applied' },
  { key: 'NOTED', label: 'Requisition Only' },
] as const

function formatShortDate(dateStr: string | null | undefined) {
  if (!dateStr) return 'Not scheduled'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return 'Not scheduled'
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function toInputDate(dateStr: string | null | undefined) {
  if (!dateStr) return new Date().toISOString().slice(0, 10)
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10)
  return d.toISOString().slice(0, 10)
}

export function SiteMaterialsTab({
  leadId,
  onUpdated,
}: {
  leadId: string
  onUpdated?: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [items, setItems] = useState<TrackedMaterialItem[]>([])
  const [assignedMembers, setAssignedMembers] = useState<AssignedSiteMember[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('PROCURED_AND_ONWARD')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Single-item verify modal
  const [verifyItem, setVerifyItem] = useState<TrackedMaterialItem | null>(null)
  const [verifyQty, setVerifyQty] = useState('')
  const [verifyMethod, setVerifyMethod] = useState<'VENDOR' | 'OWN_TEAM'>('VENDOR')
  const [verifyDate, setVerifyDate] = useState(toInputDate(null))
  const [verifyChallan, setVerifyChallan] = useState('')
  const [verifyNotes, setVerifyNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Delivery schedule edit modal
  const [scheduleItem, setScheduleItem] = useState<TrackedMaterialItem | null>(null)
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleMethod, setScheduleMethod] = useState<'VENDOR' | 'OWN_TEAM'>('VENDOR')
  const [scheduleResponsibleId, setScheduleResponsibleId] = useState('')
  const [markDeliveredNow, setMarkDeliveredNow] = useState(false)

  const fetchMaterials = useCallback(async () => {
    try {
      setRefreshing(true)
      const res = await fetch(`/api/site-materials/${leadId}`)
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to load materials')
      setItems(json.data.items || [])
      setAssignedMembers(json.data.assignedMembers || [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load materials')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [leadId])

  useEffect(() => {
    fetchMaterials()
  }, [fetchMaterials])

  const stats = useMemo(() => {
    const billed = items.filter((i) => i.status === 'BILLED').length
    const approved = items.filter((i) => i.status === 'APPROVED').length
    const purchased = items.filter((i) => i.status === 'PURCHASED').length
    const delivered = items.filter((i) => i.status === 'DELIVERED').length
    const received = items.filter((i) => i.status === 'RECEIVED').length
    const applied = items.filter((i) => i.status === 'APPLIED').length
    const pendingCheckoff = items.filter(
      (i) => ['APPROVED', 'PURCHASED', 'DELIVERED'].includes(i.status) && i.pendingQuantity > 0.0001,
    ).length
    return { billed, approved, purchased, delivered, received, applied, pendingCheckoff }
  }, [items])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter === 'PROCURED_AND_ONWARD') {
        if (item.status === 'NOTED') return false
      } else if (statusFilter !== 'ALL') {
        if (item.status !== statusFilter) return false
      }

      if (!q) return true
      return (
        item.materialName.toLowerCase().includes(q) ||
        (item.specifications && item.specifications.toLowerCase().includes(q)) ||
        item.requisitionNo.toLowerCase().includes(q) ||
        (item.poNo && item.poNo.toLowerCase().includes(q)) ||
        (item.vendorName && item.vendorName.toLowerCase().includes(q)) ||
        (item.responsibleMember?.fullName.toLowerCase().includes(q) ?? false)
      )
    })
  }, [items, search, statusFilter])

  const openVerifyModal = (item: TrackedMaterialItem) => {
    setVerifyItem(item)
    setVerifyQty(String(item.pendingQuantity > 0 ? item.pendingQuantity : item.orderedQuantity))
    setVerifyMethod(item.deliveryMethod ?? 'VENDOR')
    setVerifyDate(toInputDate(item.deliveryDate))
    setVerifyChallan('')
    setVerifyNotes('')
  }

  const handleConfirmVerify = async () => {
    if (!verifyItem) return
    const qty = Number(verifyQty)
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Please enter a valid received quantity')
      return
    }
    try {
      setSubmitting(true)
      const res = await fetch(`/api/site-materials/${leadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requisitionItemId: verifyItem.id,
          quantityReceived: qty,
          deliveryMethod: verifyMethod,
          deliveryDate: verifyDate,
          challanNo: verifyChallan.trim() || undefined,
          notes: verifyNotes.trim() || undefined,
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to verify material')
      toast.success(`Verified ${qty} ${verifyItem.unit} of ${verifyItem.materialName}`)
      setVerifyItem(null)
      await fetchMaterials()
      onUpdated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error verifying material')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBatchVerifySelected = async () => {
    const targets = items.filter(
      (i) => selectedIds.has(i.id) && i.pendingQuantity > 0.0001,
    )
    if (targets.length === 0) {
      toast.error('Select at least one pending material to verify')
      return
    }
    try {
      setSubmitting(true)
      const res = await fetch(`/api/site-materials/${leadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: targets.map((t) => ({
            requisitionItemId: t.id,
            quantityReceived: t.pendingQuantity,
            deliveryMethod: t.deliveryMethod ?? 'VENDOR',
          })),
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Batch verification failed')
      toast.success(`Verified ${targets.length} material${targets.length === 1 ? '' : 's'} as received`)
      setSelectedIds(new Set())
      await fetchMaterials()
      onUpdated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error verifying materials')
    } finally {
      setSubmitting(false)
    }
  }

  const openScheduleModal = (item: TrackedMaterialItem) => {
    setScheduleItem(item)
    setScheduleDate(toInputDate(item.deliveryDate))
    setScheduleMethod(item.deliveryMethod ?? 'VENDOR')
    setScheduleResponsibleId(item.responsibleMember?.id ?? assignedMembers[0]?.id ?? '')
    setMarkDeliveredNow(false)
  }

  const handleSaveSchedule = async () => {
    if (!scheduleItem) return
    try {
      setSubmitting(true)
      const res = await fetch(`/api/site-materials/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: markDeliveredNow ? 'MARK_DELIVERED' : 'UPDATE_DELIVERY_INFO',
          requisitionItemId: scheduleItem.id,
          deliveryDate: scheduleDate || null,
          deliveryMethod: scheduleMethod,
          responsibleUserId: scheduleResponsibleId || null,
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to update delivery details')
      toast.success(
        markDeliveredNow
          ? `${scheduleItem.materialName} marked as Delivered`
          : `Delivery details updated for ${scheduleItem.materialName}`,
      )
      setScheduleItem(null)
      await fetchMaterials()
      onUpdated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update delivery details')
    } finally {
      setSubmitting(false)
    }
  }

  const handleMarkApplied = async (item: TrackedMaterialItem) => {
    try {
      setSubmitting(true)
      const res = await fetch(`/api/site-materials/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'MARK_APPLIED',
          requisitionItemId: item.id,
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to mark as applied')
      toast.success(`${item.materialName} marked as Applied on site`)
      await fetchMaterials()
      onUpdated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading project materials & delivery tracking...</span>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Assigned Site Members & Summary Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Assigned Site Receiving Team
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchMaterials}
                disabled={refreshing}
                className="h-7 text-xs gap-1.5"
              >
                <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
            <CardDescription className="text-xs">
              Assigned Site Engineers and Electricians responsible for verifying material deliveries on site.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {assignedMembers.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No Site Engineer or Electrician explicitly assigned yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {assignedMembers.map((m) => (
                  <div
                    key={m.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border bg-muted/40 text-xs"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-medium">{m.fullName}</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                      {m.department === 'SITE_ENGINEER' ? 'Site Engineer' : 'Electrician'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-emerald-600" />
              Receiving Progress
            </CardTitle>
            <CardDescription className="text-xs">
              Individual material lifecycle summary
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-2">
              <div className="text-lg font-bold text-amber-700 dark:text-amber-300">
                {stats.pendingCheckoff}
              </div>
              <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80 font-medium">
                Pending Check-off
              </div>
            </div>
            <div className="rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 p-2">
              <div className="text-lg font-bold text-green-700 dark:text-green-300">
                {stats.received}
              </div>
              <div className="text-[10px] text-green-700/80 dark:text-green-300/80 font-medium">
                Received / Verified
              </div>
            </div>
            <div className="rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900 p-2">
              <div className="text-lg font-bold text-purple-700 dark:text-purple-300">
                {stats.applied}
              </div>
              <div className="text-[10px] text-purple-700/80 dark:text-purple-300/80 font-medium">
                Applied
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Batch Verify Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-card p-3 rounded-xl border">
        <div className="flex flex-wrap items-center gap-1.5">
          {LIFECYCLE_FILTERS.map((f) => (
            <Button
              key={f.key}
              variant={statusFilter === f.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStatusFilter(f.key)}
              className="h-7 text-xs px-2.5"
            >
              {f.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search material, PO #, vendor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs"
            />
          </div>
          {selectedIds.size > 0 && (
            <Button
              size="sm"
              onClick={handleBatchVerifySelected}
              disabled={submitting}
              className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verify Selected ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

      {/* Materials List */}
      {filteredItems.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <Package className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
            <p className="text-sm font-medium">No materials match this filter</p>
            <p className="text-xs text-muted-foreground mt-1">
              Materials appear here once requisitioned, billed in an Indent, approved, or purchased.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const pct =
              item.orderedQuantity > 0
                ? Math.min(100, Math.round((item.receivedQuantity / item.orderedQuantity) * 100))
                : 0
            const canCheckOff =
              ['BILLED', 'APPROVED', 'PURCHASED', 'DELIVERED'].includes(item.status) &&
              item.pendingQuantity > 0.0001
            const canApply = ['DELIVERED', 'RECEIVED'].includes(item.status) && item.receivedQuantity > 0

            return (
              <Card
                key={item.id}
                className={`transition-colors ${
                  item.isFullyReceived
                    ? 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-emerald-950/10'
                    : ''
                }`}
              >
                <CardContent className="p-3.5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Left: Checkbox + Material Info */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="pt-0.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                          checked={item.isFullyReceived || selectedIds.has(item.id)}
                          disabled={item.isFullyReceived || !canCheckOff}
                          onChange={() => toggleSelect(item.id)}
                          aria-label={`Select ${item.materialName}`}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-foreground">
                            {item.materialName}
                          </span>
                          <MaterialStatusBadge
                            status={item.status}
                            purchasedQuantity={item.purchasedQuantity}
                            unit={item.unit}
                          />
                          {item.deliveryMethod && (
                            <Badge variant="outline" className="text-[10px] gap-1 px-1.5 py-0">
                              <Truck className="w-2.5 h-2.5" />
                              {item.deliveryMethod === 'VENDOR' ? 'Vendor Delivery' : 'Own Team'}
                            </Badge>
                          )}
                          {item.pendingQuantity > 0.0001 && item.receivedQuantity > 0 && (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                            >
                              <Clock className="w-2.5 h-2.5 mr-1" />
                              {item.pendingQuantity} {item.unit} pending
                            </Badge>
                          )}
                        </div>

                        {item.specifications && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {item.specifications}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="font-mono">REQ: {item.requisitionNo}</span>
                          {item.poNo && <span className="font-mono">PO: {item.poNo}</span>}
                          {item.vendorName && <span>Vendor: {item.vendorName}</span>}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            Delivery Date:{' '}
                            <strong className="text-foreground">
                              {formatShortDate(item.deliveryDate)}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3 h-3" />
                            Responsible:{' '}
                            <strong className="text-foreground">
                              {item.responsibleMember?.fullName || 'Unassigned'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Ordered vs Received + Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                      <div className="w-40 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Received</span>
                          <span className="font-mono font-semibold">
                            {item.receivedQuantity} / {item.orderedQuantity} {item.unit}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              item.isFullyReceived ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openScheduleModal(item)}
                          className="h-8 text-xs gap-1"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Delivery Info
                        </Button>

                        {canCheckOff && (
                          <Button
                            size="sm"
                            onClick={() => openVerifyModal(item)}
                            className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Check & Receive
                          </Button>
                        )}

                        {canApply && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleMarkApplied(item)}
                            disabled={submitting}
                            className="h-8 text-xs gap-1"
                          >
                            <Hammer className="w-3.5 h-3.5" />
                            Mark Applied
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Receipt History Strip (when any receipts exist) */}
                  {item.deliveryReceipts.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t flex flex-wrap gap-2">
                      {item.deliveryReceipts.map((r) => (
                        <span
                          key={r.id}
                          className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded bg-muted/60 text-muted-foreground"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>
                            {r.quantityReceived} {item.unit} verified by{' '}
                            <strong className="text-foreground">{r.receivedBy.fullName}</strong> on{' '}
                            {formatShortDate(r.deliveryDate)}
                            {r.deliveryLog?.challanNo ? ` (Challan: ${r.deliveryLog.challanNo})` : ''}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Checkmark & Receive Modal */}
      <Dialog open={!!verifyItem} onOpenChange={(open) => !open && setVerifyItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Verify & Receive Material
            </DialogTitle>
            <DialogDescription>
              {verifyItem?.materialName} — Ordered: {verifyItem?.orderedQuantity} {verifyItem?.unit},
              Already Received: {verifyItem?.receivedQuantity} {verifyItem?.unit}, Pending:{' '}
              {verifyItem?.pendingQuantity} {verifyItem?.unit}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Quantity Received Now ({verifyItem?.unit})</Label>
                <Input
                  type="number"
                  step="any"
                  min="0.001"
                  max={verifyItem?.pendingQuantity}
                  value={verifyQty}
                  onChange={(e) => setVerifyQty(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Delivery Date</Label>
                <Input
                  type="date"
                  value={verifyDate}
                  onChange={(e) => setVerifyDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Delivered By</Label>
                <Select
                  value={verifyMethod}
                  onValueChange={(v) => setVerifyMethod(v as 'VENDOR' | 'OWN_TEAM')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="VENDOR">Vendor</SelectItem>
                    <SelectItem value="OWN_TEAM">Our Own Team</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Challan / Slip No. (Optional)</Label>
                <Input
                  placeholder="e.g. CH-1024"
                  value={verifyChallan}
                  onChange={(e) => setVerifyChallan(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Notes (Optional)</Label>
              <Textarea
                rows={2}
                placeholder="Condition, partial delivery remarks..."
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyItem(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmVerify}
              disabled={submitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Confirm Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delivery Schedule & Responsible Person Modal */}
      <Dialog open={!!scheduleItem} onOpenChange={(open) => !open && setScheduleItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-primary" />
              Delivery Date & Responsibility
            </DialogTitle>
            <DialogDescription>{scheduleItem?.materialName}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Delivery Date</Label>
                <Input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Delivered By</Label>
                <Select
                  value={scheduleMethod}
                  onValueChange={(v) => setScheduleMethod(v as 'VENDOR' | 'OWN_TEAM')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="VENDOR">Vendor</SelectItem>
                    <SelectItem value="OWN_TEAM">Our Own Team</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Responsible for Receiving</Label>
              <Select value={scheduleResponsibleId} onValueChange={setScheduleResponsibleId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select assigned Site Engineer / Electrician" />
                </SelectTrigger>
                <SelectContent>
                  {assignedMembers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.fullName} ({m.department === 'SITE_ENGINEER' ? 'Site Engineer' : 'Electrician'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {scheduleItem && ['BILLED', 'APPROVED', 'PURCHASED'].includes(scheduleItem.status) && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="mark-delivered-now"
                  className="h-4 w-4 rounded border-input accent-emerald-600 cursor-pointer"
                  checked={markDeliveredNow}
                  onChange={(e) => setMarkDeliveredNow(e.target.checked)}
                />
                <Label htmlFor="mark-delivered-now" className="text-xs cursor-pointer">
                  Mark status as Delivered to project site
                </Label>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setScheduleItem(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveSchedule} disabled={submitting}>
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
