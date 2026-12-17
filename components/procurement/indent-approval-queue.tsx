'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'

type IndentItemRow = {
  id: string
  quantity: string | number
  unitPrice: string | number
  total: string | number
  vendorName?: string | null
  requisitionItem: {
    id: string
    materialName: string
    specifications?: string | null
    workCategory: string
    unit: string
  }
}

type IndentApprovalRecord = {
  id: string
  indentNo: string
  requisitionId: string
  leadId: string
  status: string
  vendorName: string | null
  transportCost: string | number
  otherCosts: string | number
  subtotal: string | number
  total: string | number
  notes: string | null
  rejectionReason: string | null
  createdAt: string
  submittedAt: string | null
  approvedAt: string | null
  finalApprovedAt: string | null
  lead: {
    id: string
    name: string
    location: string | null
    phone: string | null
  }
  requisition: {
    id: string
    requisitionNo: string
    status: string
  }
  createdBy: { fullName: string }
  submittedBy?: { fullName: string } | null
  approvedBy?: { fullName: string } | null
  finalApprovedBy?: { fullName: string } | null
  rejectedBy?: { fullName: string } | null
  purchaseOrder?: {
    id: string
    poNo: string
    status: string
  } | null
  items: IndentItemRow[]
}

export function IndentApprovalQueue({
  title = 'Indent Approvals (Procurement Leader)',
  subtitle = 'Audit and approve indents submitted by procurement members before issuing Purchase Orders to Accounts.',
}: {
  title?: string
  subtitle?: string
}) {
  const [indents, setIndents] = useState<IndentApprovalRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_APPROVAL')
  const [searchQuery, setSearchQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const [finalApproveTarget, setFinalApproveTarget] = useState<IndentApprovalRecord | null>(null)
  const [approveNote, setApproveNote] = useState('')
  const [rejectTarget, setRejectTarget] = useState<IndentApprovalRecord | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')

  const fetchIndents = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)

      const res = await fetch('/api/procurement/indents?status=ALL', {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success?: boolean
        data?: IndentApprovalRecord[]
        error?: string
      }

      if (!res.ok) {
        throw new Error(json.error || 'Failed to load indents')
      }
      setIndents(Array.isArray(json.data) ? json.data : [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load indents')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void fetchIndents()
  }, [fetchIndents])

  const counts = useMemo(() => {
    let pending = 0
    let leaderApproved = 0
    let finalApproved = 0
    let draftOrRejected = 0

    for (const ind of indents) {
      if (ind.status === 'PENDING_APPROVAL') pending++
      else if (ind.status === 'LEADER_APPROVED') leaderApproved++
      else if (ind.status === 'FINAL_APPROVED' || ind.status === 'PURCHASED') finalApproved++
      else if (ind.status === 'DRAFT' || ind.status === 'CANCELLED') draftOrRejected++
    }
    return {
      pending,
      leaderApproved,
      finalApproved,
      draftOrRejected,
      total: indents.length,
    }
  }, [indents])

  const filtered = useMemo(() => {
    return indents.filter((ind) => {
      if (statusFilter === 'FINAL_APPROVED') {
        if (ind.status !== 'FINAL_APPROVED' && ind.status !== 'PURCHASED') return false
      } else if (statusFilter !== 'ALL' && ind.status !== statusFilter) {
        return false
      }
      const q = searchQuery.trim().toLowerCase()
      if (!q) return true
      return (
        ind.indentNo.toLowerCase().includes(q) ||
        ind.requisition.requisitionNo.toLowerCase().includes(q) ||
        ind.lead.name.toLowerCase().includes(q) ||
        (ind.vendorName ?? '').toLowerCase().includes(q) ||
        ind.createdBy.fullName.toLowerCase().includes(q) ||
        ind.items.some((it) => it.requisitionItem.materialName.toLowerCase().includes(q))
      )
    })
  }, [indents, statusFilter, searchQuery])

  const handleWorkflowAction = async (
    indent: IndentApprovalRecord,
    action: 'APPROVE' | 'FINAL_APPROVE' | 'REJECT',
    options?: { note?: string; rejectionReason?: string },
  ) => {
    setBusyId(indent.id)
    try {
      const res = await fetch(`/api/procurement/indents/${indent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(options?.note?.trim() ? { note: options.note.trim() } : {}),
          ...(options?.rejectionReason?.trim()
            ? { rejectionReason: options.rejectionReason.trim() }
            : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || 'Action failed')
      }

      if (action === 'APPROVE') {
        toast.success(`${indent.indentNo} marked Leader Approved`)
      } else if (action === 'FINAL_APPROVE') {
        toast.success(`${indent.indentNo} final approved & sent to Accounts!`)
        setFinalApproveTarget(null)
        setApproveNote('')
      } else {
        toast.success(`${indent.indentNo} returned to Draft`)
        setRejectTarget(null)
        setRejectionReason('')
      }
      await fetchIndents(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Action failed')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-none flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <section className="relative overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="absolute inset-y-0 left-0 w-1 bg-primary" />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-4">
            <div className="hidden size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
              <ShieldCheck className="size-6" />
            </div>
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Procurement Leader · Audit
                </Badge>
                <span className="text-xs text-muted-foreground">{counts.total} indents in system</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{title}</h1>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{subtitle}</p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0 gap-2 self-start rounded-lg px-4 sm:self-center"
            onClick={() => void fetchIndents(true)}
            disabled={refreshing}
          >
            <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh queue
          </Button>
        </div>

        <div className="grid grid-cols-2 divide-y border-t bg-muted/20 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {[
            { key: 'PENDING_APPROVAL', label: 'Pending Approval', value: counts.pending, icon: Clock, tone: 'amber' },
            { key: 'LEADER_APPROVED', label: 'Leader Approved', value: counts.leaderApproved, icon: FileCheck2, tone: 'indigo' },
            { key: 'FINAL_APPROVED', label: 'Final Approved', value: counts.finalApproved, icon: CheckCircle2, tone: 'emerald' },
            { key: 'ALL', label: 'All Indents', value: counts.total, icon: Package, tone: 'slate' },
          ].map((stat) => {
            const Icon = stat.icon
            const active = statusFilter === stat.key
            const toneStyles: Record<string, string> = {
              amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
              indigo: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
              emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
              slate: 'bg-muted text-muted-foreground',
            }
            return (
              <button
                key={stat.key}
                type="button"
                onClick={() => setStatusFilter(stat.key)}
                className={`group flex items-center justify-between gap-3 px-5 py-4 text-left transition-colors ${
                  active ? 'bg-background shadow-[inset_0_-2px_0_0_var(--primary)]' : 'hover:bg-background/60'
                }`}
              >
                <div>
                  <div className="text-xs font-medium text-muted-foreground">{stat.label}</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-foreground">{stat.value}</div>
                </div>
                <div className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${toneStyles[stat.tone]}`}>
                  <Icon className="size-4.5" />
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'PENDING_APPROVAL', label: 'Pending Approval' },
            { key: 'LEADER_APPROVED', label: 'Leader Approved' },
            { key: 'FINAL_APPROVED', label: 'Final Approved' },
            { key: 'DRAFT', label: 'Draft / Returned' },
            { key: 'ALL', label: 'All' },
          ].map((tab) => {
            const active = statusFilter === tab.key
            return (
              <Button
                key={tab.key}
                type="button"
                size="sm"
                variant={active ? 'default' : 'ghost'}
                className={`h-8 rounded-lg px-3 text-xs font-semibold ${active ? '' : 'text-muted-foreground'}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </Button>
            )
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search indent, REQ, client, material..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 bg-background pl-9 text-sm"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border bg-card py-20">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-16 text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Package className="size-6" />
          </div>
          <h3 className="text-base font-semibold text-foreground">No indents match this filter</h3>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {statusFilter === 'PENDING_APPROVAL'
              ? 'All submitted indents have already been audited.'
              : 'Try switching status tabs or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((ind) => {
            const isPending = ind.status === 'PENDING_APPROVAL'
            const isLeaderApproved = ind.status === 'LEADER_APPROVED'
            const canAct = isPending || isLeaderApproved
            const total = Number(ind.total || 0)
            const transport = Number(ind.transportCost || 0)
            const other = Number(ind.otherCosts || 0)

            return (
              <Card key={ind.id} className="overflow-hidden border shadow-sm">
                <CardHeader className="border-b bg-muted/20 px-5 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-foreground">{ind.indentNo}</span>
                        <Badge variant="outline" className="text-xs font-semibold">
                          {ind.status.replace(/_/g, ' ')}
                        </Badge>
                        <Link
                          href={`/procurement/requisitions?reqId=${ind.requisitionId}`}
                          className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          {ind.requisition.requisitionNo}
                          <ExternalLink className="size-3" />
                        </Link>
                        {ind.purchaseOrder && (
                          <Badge variant="secondary" className="font-mono text-xs">
                            {ind.purchaseOrder.poNo}
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <MapPin className="size-3.5 text-muted-foreground" />
                          {ind.lead.name}
                          {ind.lead.location ? ` (${ind.lead.location})` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <User className="size-3.5 text-muted-foreground" />
                          By: {ind.submittedBy?.fullName ?? ind.createdBy.fullName}
                        </span>
                        {ind.vendorName && (
                          <span>Vendor: <strong>{ind.vendorName}</strong></span>
                        )}
                      </CardDescription>
                    </div>

                    <div className="flex items-center gap-3 self-start sm:self-center">
                      <div className="text-right">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Indent Total
                        </div>
                        <div className="text-xl font-bold tabular-nums text-foreground">
                          ৳{total.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 p-5">
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-muted/40 text-[11px] uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Material</th>
                          <th className="px-3 py-2 font-semibold">Vendor</th>
                          <th className="px-3 py-2 text-right font-semibold">Qty</th>
                          <th className="px-3 py-2 text-right font-semibold">Unit Rate</th>
                          <th className="px-3 py-2 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {ind.items.map((item) => (
                          <tr key={item.id} className="hover:bg-muted/20">
                            <td className="px-3 py-2">
                              <div className="font-semibold text-foreground">
                                {item.requisitionItem.materialName}
                              </div>
                              {item.requisitionItem.specifications && (
                                <div className="text-[11px] text-muted-foreground">
                                  {item.requisitionItem.specifications}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {item.vendorName || ind.vendorName || '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                              {Number(item.quantity)} {item.requisitionItem.unit}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              ৳{Number(item.unitPrice).toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              ৳{Number(item.total).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {(transport > 0 || other > 0 || ind.notes || ind.rejectionReason) && (
                    <div className="flex flex-wrap items-center gap-4 rounded-lg bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                      {transport > 0 && <span>Transport: <strong className="text-foreground">৳{transport.toLocaleString()}</strong></span>}
                      {other > 0 && <span>Other Costs: <strong className="text-foreground">৳{other.toLocaleString()}</strong></span>}
                      {ind.notes && <span>Notes: <strong className="text-foreground">{ind.notes}</strong></span>}
                      {ind.rejectionReason && (
                        <span className="text-destructive">Rejection Reason: <strong>{ind.rejectionReason}</strong></span>
                      )}
                    </div>
                  )}

                  {canAct && (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={busyId === ind.id}
                        onClick={() => {
                          setRejectTarget(ind)
                          setRejectionReason('')
                        }}
                      >
                        <XCircle className="size-4" />
                        Reject to Draft
                      </Button>

                      {isPending && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="gap-1.5"
                          disabled={busyId === ind.id}
                          onClick={() => void handleWorkflowAction(ind, 'APPROVE')}
                        >
                          <Check className="size-4" />
                          Leader Approve
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        className="gap-1.5"
                        disabled={busyId === ind.id}
                        onClick={() => {
                          setFinalApproveTarget(ind)
                          setApproveNote('')
                        }}
                      >
                        <CheckCircle2 className="size-4" />
                        Final Approve & Send PO
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog open={Boolean(finalApproveTarget)} onOpenChange={(open) => !open && setFinalApproveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Final Approve {finalApproveTarget?.indentNo}</DialogTitle>
            <DialogDescription>
              This will finalize the indent and forward the Purchase Order to Accounts for approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="indent-approve-note">Leader Audit Note (optional)</Label>
            <Textarea
              id="indent-approve-note"
              placeholder="Add verification note for Accounts..."
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFinalApproveTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={!finalApproveTarget || busyId === finalApproveTarget.id}
              onClick={() =>
                finalApproveTarget &&
                void handleWorkflowAction(finalApproveTarget, 'FINAL_APPROVE', { note: approveNote })
              }
            >
              {busyId === finalApproveTarget?.id ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : null}
              Confirm Final Approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejectTarget)} onOpenChange={(open) => !open && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejectTarget?.indentNo}</DialogTitle>
            <DialogDescription>
              Return this indent to Draft so the procurement member can revise and resubmit it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="indent-reject-reason">Rejection Reason</Label>
            <Textarea
              id="indent-reject-reason"
              placeholder="Explain what needs to be corrected..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!rejectTarget || !rejectionReason.trim() || busyId === rejectTarget.id}
              onClick={() =>
                rejectTarget &&
                void handleWorkflowAction(rejectTarget, 'REJECT', { rejectionReason })
              }
            >
              {busyId === rejectTarget?.id ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : null}
              Reject to Draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
