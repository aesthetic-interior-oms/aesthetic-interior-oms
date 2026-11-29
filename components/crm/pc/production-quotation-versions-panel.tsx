'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileDiff,
  GitBranch,
  History,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'
import {
  computeDetailedQuotationDiff,
  type AgreementImpactAnalysis,
  type DetailedQuotationDiff,
} from '@/lib/quotation-version-impact'

type VersionRecord = {
  id: string
  versionNumber: number
  versionName: string
  note: string | null
  isPostAgreement: boolean
  isActiveAgreement: boolean
  approvalStatus?: string
  submittedByRole?: string | null
  forwardedToAccountsAt?: string | null
  promotedToAgreementAt: string | null
  contentSnapshot: unknown
  grandTotal: number
  productCount: number
  changesSummary: DetailedQuotationDiff | null
  impactAnalysis: AgreementImpactAnalysis | null
  quotationType: string | null
  createdAt: string
  submittedBy: { id: string; fullName: string } | null
  promotedBy: { id: string; fullName: string } | null
  files: Array<{
    id: string
    fileName: string
    url: string
    fileType: string | null
    sizeBytes: number | null
  }>
}

type AgreementLogRecord = {
  id: string
  amount: number
  note: string | null
  versionTitle: string | null
  quotationSubmissionId: string | null
  createdAt: string
  createdBy: { id: string; fullName: string } | null
}

function formatMoney(val: number | null | undefined) {
  if (val === null || val === undefined) return '—'
  return `৳${Number(val).toLocaleString('en-BD')}`
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function ProductionQuotationVersionsPanel({
  leadId,
  onAgreementChanged,
}: {
  leadId: string
  onAgreementChanged?: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [versions, setVersions] = useState<VersionRecord[]>([])
  const [agreementLogs, setAgreementLogs] = useState<AgreementLogRecord[]>([])
  const [activeAgreementSubmissionId, setActiveAgreementSubmissionId] = useState<string | null>(null)
  const [agreementValue, setAgreementValue] = useState<number | null>(null)

  // Compare modal
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareBaseId, setCompareBaseId] = useState<string>('')
  const [compareTargetId, setCompareTargetId] = useState<string>('')

  // Promote (New Agreement Quotation) modal
  const [promoteTarget, setPromoteTarget] = useState<VersionRecord | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [promoting, setPromoting] = useState(false)
  const [promoteNote, setPromoteNote] = useState('')
  const [impactPreview, setImpactPreview] = useState<AgreementImpactAnalysis | null>(null)

  const loadVersions = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/pc/projects/${leadId}/quotation-versions`, {
        cache: 'no-store',
      })
      const json = await res.json()
      if (json.success && json.data) {
        setVersions(json.data.versions ?? [])
        setAgreementLogs(json.data.agreementValueLogs ?? [])
        setActiveAgreementSubmissionId(json.data.activeAgreementSubmissionId ?? null)
        setAgreementValue(json.data.agreementValue ?? null)
      }
    } catch {
      // silent
    } finally {
      setLoading(false)
    }
  }, [leadId])

  useEffect(() => {
    void loadVersions()
  }, [loadVersions])

  const openCompareModal = () => {
    if (versions.length >= 2) {
      setCompareTargetId(versions[0].id)
      setCompareBaseId(versions[1].id)
    } else if (versions.length === 1) {
      setCompareTargetId(versions[0].id)
      setCompareBaseId(versions[0].id)
    }
    setCompareOpen(true)
  }

  const comparedDiff = useMemo(() => {
    const base = versions.find((v) => v.id === compareBaseId)
    const target = versions.find((v) => v.id === compareTargetId)
    if (!base || !target) return null
    return {
      base,
      target,
      diff: computeDetailedQuotationDiff(target.contentSnapshot, base.contentSnapshot),
    }
  }, [versions, compareBaseId, compareTargetId])

  const handleOpenPromotePreview = async (version: VersionRecord) => {
    setPromoteTarget(version)
    setPromoteNote('')
    setImpactPreview(null)
    setPreviewLoading(true)
    try {
      const res = await fetch(
        `/api/pc/projects/${leadId}/quotation-versions/${version.id}/promote`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dryRun: true }),
        },
      )
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error ?? 'Failed to analyze workflow impact')
      }
      setImpactPreview(json.data.impactAnalysis)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to preview impact')
      setPromoteTarget(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleConfirmPromote = async () => {
    if (!promoteTarget) return
    setPromoting(true)
    try {
      const res = await fetch(
        `/api/pc/projects/${leadId}/quotation-versions/${promoteTarget.id}/promote`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dryRun: false,
            note: promoteNote.trim() || undefined,
          }),
        },
      )
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error ?? 'Failed to set New Agreement Quotation')
      }
      toast.success(json.message ?? 'New Agreement Quotation updated')
      setPromoteTarget(null)
      setImpactPreview(null)
      await loadVersions()
      onAgreementChanged?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to promote version')
    } finally {
      setPromoting(false)
    }
  }

  return (
    <Card className="border-emerald-500/30 shadow-sm">
      <CardHeader className="pb-3 border-b">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-emerald-600" />
              Production Quotation Versions &amp; Agreement Control
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Modify quotations in the Quotation Builder, submit independent versions, compare diffs, and promote a New Agreement Quotation with full downstream impact tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {versions.length >= 2 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={openCompareModal}
                className="h-8 text-xs gap-1.5"
              >
                <FileDiff className="h-3.5 w-3.5" />
                Compare Versions
              </Button>
            )}
            <Button asChild size="sm" className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
              <Link href={`/quotation-team/leads/${leadId}`}>
                <ExternalLink className="h-3.5 w-3.5" />
                Open Quotation Builder
              </Link>
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : versions.length === 0 ? (
          <div className="rounded-lg border border-dashed p-5 text-center space-y-2">
            <p className="text-sm font-medium text-muted-foreground">
              No submitted production quotation versions yet.
            </p>
            <p className="text-xs text-muted-foreground">
              Open the Quotation Builder, make any required changes, and click <strong>Submit as New Version</strong> to create an immutable version.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {versions.map((v) => {
              const isActive =
                v.isActiveAgreement || v.id === activeAgreementSubmissionId
              const cs = v.changesSummary
              return (
                <div
                  key={v.id}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    isActive
                      ? 'border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-border bg-card'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[11px] font-bold">
                          V{v.versionNumber}
                        </Badge>
                        <span className="font-semibold text-sm text-foreground">
                          {v.versionName}
                        </span>
                        {isActive && (
                          <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Active Agreement Quotation
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            v.isPostAgreement
                              ? 'border-orange-300 text-orange-700 dark:text-orange-300'
                              : 'border-purple-300 text-purple-700 dark:text-purple-300'
                          }`}
                        >
                          {v.isPostAgreement ? 'After Agreement' : 'Lead Stage'}
                        </Badge>
                        {v.approvalStatus === 'PENDING_PC_REVIEW' && (
                          <Badge className="bg-amber-500 text-white text-[10px]">
                            Pending PC Review {v.submittedByRole === 'QT' ? '(QT Submission)' : ''}
                          </Badge>
                        )}
                        {v.approvalStatus === 'FORWARDED_TO_ACCOUNTS' && (
                          <Badge variant="outline" className="border-blue-400 text-blue-700 dark:text-blue-300 text-[10px]">
                            Forwarded to Accounts
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          Created by{' '}
                          <strong className="text-foreground">
                            {v.submittedBy?.fullName ?? 'Unknown'}
                          </strong>
                        </span>
                        <span>•</span>
                        <span>{formatDateTime(v.createdAt)}</span>
                        <span>•</span>
                        <span className="font-semibold text-foreground">
                          {formatMoney(v.grandTotal)}
                        </span>
                        <span>•</span>
                        <span>{v.productCount} products</span>
                      </div>

                      {cs && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          {(cs.added?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-medium">
                              +{cs.added.length} added
                            </span>
                          )}
                          {(cs.disabled?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300 font-medium">
                              {cs.disabled.length} disabled
                            </span>
                          )}
                          {(cs.removed?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 font-medium">
                              -{cs.removed.length} removed
                            </span>
                          )}
                          {(cs.modified?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-medium">
                              ~{cs.modified.length} field change{cs.modified.length !== 1 ? 's' : ''}
                            </span>
                          )}
                          {typeof cs.totalDiff === 'number' && cs.totalDiff !== 0 && (
                            <span className="text-muted-foreground font-medium">
                              Total Δ: {cs.totalDiff >= 0 ? '+' : ''}
                              {formatMoney(cs.totalDiff)}
                            </span>
                          )}
                        </div>
                      )}

                      {v.note && (
                        <p className="text-xs text-muted-foreground italic pt-0.5">
                          &ldquo;{v.note}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isActive && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                          onClick={() => void handleOpenPromotePreview(v)}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {v.approvalStatus === 'PENDING_PC_REVIEW'
                            ? 'Approve & Forward to Accounts'
                            : 'New Agreement Quotation'}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Accounts Agreement Value Log */}
        {agreementLogs.length > 0 && (
          <div className="pt-3 border-t space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Accounts Agreement Value History
              {agreementValue !== null && (
                <span className="ml-auto text-foreground normal-case">
                  Current Agreement Value: <strong>{formatMoney(agreementValue)}</strong>
                </span>
              )}
            </h4>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {agreementLogs.map((log) => (
                <div
                  key={log.id}
                  className="text-xs rounded border bg-muted/20 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold">{formatMoney(log.amount)}</span>
                    {log.versionTitle && (
                      <span className="ml-1.5 text-muted-foreground">
                        ({log.versionTitle})
                      </span>
                    )}
                    {log.note && (
                      <p className="text-[11px] text-muted-foreground truncate max-w-2xl">
                        {log.note}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">
                    {log.createdBy?.fullName ?? 'System'} • {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      {/* ── Compare Versions Dialog ── */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileDiff className="h-4 w-4 text-primary" />
              Compare Quotation Versions
            </DialogTitle>
            <DialogDescription>
              Inspect added, removed, and modified products (quantity, unit price, specification) and total amount changes.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Base (Previous) Version</label>
              <select
                value={compareBaseId}
                onChange={(e) => setCompareBaseId(e.target.value)}
                className="mt-1 w-full h-9 rounded-md border bg-background px-2.5 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    V{v.versionNumber} — {v.versionName} ({formatMoney(v.grandTotal)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Target (Newer) Version</label>
              <select
                value={compareTargetId}
                onChange={(e) => setCompareTargetId(e.target.value)}
                className="mt-1 w-full h-9 rounded-md border bg-background px-2.5 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    V{v.versionNumber} — {v.versionName} ({formatMoney(v.grandTotal)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {comparedDiff && (
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded border p-2.5 bg-muted/20">
                  <p className="text-[11px] text-muted-foreground">Base Total</p>
                  <p className="font-bold text-sm">{formatMoney(comparedDiff.diff.previousTotal)}</p>
                  <p className="text-[10px] text-muted-foreground">{comparedDiff.diff.previousCount} products</p>
                </div>
                <div className="rounded border p-2.5 bg-muted/20">
                  <p className="text-[11px] text-muted-foreground">Target Total</p>
                  <p className="font-bold text-sm">{formatMoney(comparedDiff.diff.newTotal)}</p>
                  <p className="text-[10px] text-muted-foreground">{comparedDiff.diff.newCount} products</p>
                </div>
                <div className="rounded border p-2.5 bg-muted/20">
                  <p className="text-[11px] text-muted-foreground">Net Difference</p>
                  <p className={`font-bold text-sm ${comparedDiff.diff.totalDiff >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {comparedDiff.diff.totalDiff >= 0 ? '+' : ''}
                    {formatMoney(comparedDiff.diff.totalDiff)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {comparedDiff.diff.productCountDiff >= 0 ? '+' : ''}
                    {comparedDiff.diff.productCountDiff} products
                  </p>
                </div>
              </div>

              {comparedDiff.diff.added.length > 0 && (
                <div className="space-y-1.5">
                  <h5 className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Added Products ({comparedDiff.diff.added.length})
                  </h5>
                  <div className="space-y-1">
                    {comparedDiff.diff.added.map((item, idx) => (
                      <div key={idx} className="rounded border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 px-2.5 py-1.5 flex justify-between">
                        <span>
                          <strong>{item.name}</strong> ({item.sectionName} / {item.areaName})
                        </span>
                        <span>
                          Qty {item.quantity} × {formatMoney(item.unitPrice)} = <strong>{formatMoney(item.total)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {comparedDiff.diff.removed.length > 0 && (
                <div className="space-y-1.5">
                  <h5 className="font-semibold text-red-700 dark:text-red-400">
                    Removed Products ({comparedDiff.diff.removed.length})
                  </h5>
                  <div className="space-y-1">
                    {comparedDiff.diff.removed.map((item, idx) => (
                      <div key={idx} className="rounded border border-red-200 bg-red-50/50 dark:bg-red-950/20 px-2.5 py-1.5 flex justify-between">
                        <span>
                          <strong>{item.name}</strong> ({item.sectionName} / {item.areaName})
                        </span>
                        <span>
                          Qty {item.quantity} × {formatMoney(item.unitPrice)} = <strong>{formatMoney(item.total)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {comparedDiff.diff.modified.length > 0 && (
                <div className="space-y-1.5">
                  <h5 className="font-semibold text-amber-700 dark:text-amber-400">
                    Modified Products ({comparedDiff.diff.modified.length})
                  </h5>
                  <div className="space-y-1">
                    {comparedDiff.diff.modified.map((mod, idx) => (
                      <div key={idx} className="rounded border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>{mod.name}</strong> — <span className="uppercase text-[10px] font-semibold">{mod.field}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="line-through text-muted-foreground">{String(mod.oldValue)}</span>
                          <ArrowRight className="h-3 w-3" />
                          <strong className="text-foreground">{String(mod.newValue)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {comparedDiff.diff.added.length === 0 &&
                comparedDiff.diff.removed.length === 0 &&
                comparedDiff.diff.modified.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">
                    No product-level differences detected between these two versions.
                  </p>
                )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCompareOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Promote to New Agreement Quotation Dialog (with Impact Analysis) ── */}
      <Dialog
        open={Boolean(promoteTarget)}
        onOpenChange={(open) => {
          if (!open && !promoting) {
            setPromoteTarget(null)
            setImpactPreview(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Set New Agreement Quotation — Workflow Impact Analysis
            </DialogTitle>
            <DialogDescription>
              Promoting <strong>{promoteTarget?.versionName}</strong> (V{promoteTarget?.versionNumber}) updates the project&apos;s active Agreement Quotation while preserving all historical requisitions, purchases, and financial logs.
            </DialogDescription>
          </DialogHeader>

          {previewLoading ? (
            <div className="flex items-center justify-center py-12 gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Analyzing impact across Requisition, Procurement, Accounts, and Project Progress...
            </div>
          ) : impactPreview ? (
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
              {/* Accounts Impact */}
              <div className="rounded-lg border p-3 space-y-1.5 bg-muted/20">
                <h5 className="font-semibold text-sm">1. Accounts &amp; Financial Impact</h5>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Previous Agreement</p>
                    <p className="font-bold">{formatMoney(impactPreview.accountsImpact.previousAgreementValue)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">New Agreement</p>
                    <p className="font-bold text-emerald-600">{formatMoney(impactPreview.accountsImpact.newAgreementValue)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Financial Delta</p>
                    <p className={`font-bold ${impactPreview.accountsImpact.valueDelta >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {impactPreview.accountsImpact.valueDelta >= 0 ? '+' : ''}
                      {formatMoney(impactPreview.accountsImpact.valueDelta)}
                      {impactPreview.accountsImpact.percentChange !== null && (
                        <span className="ml-1 text-[10px]">({impactPreview.accountsImpact.percentChange}%)</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Procurement & Requisition Impact */}
              <div className="rounded-lg border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h5 className="font-semibold text-sm">2. Requisition &amp; Procurement Dependency Impact</h5>
                  <Badge variant="outline" className="text-[10px] border-emerald-400 text-emerald-700">
                    Historical Records Preserved
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Existing Requisitions: <strong>{impactPreview.procurementImpact.totalExistingRequisitions}</strong> ({impactPreview.procurementImpact.totalExistingRequisitionItems} items) • Affected Items: <strong>{impactPreview.procurementImpact.affectedItemsCount}</strong> ({impactPreview.procurementImpact.affectedWithPurchasesCount} with purchases)
                </p>

                {impactPreview.procurementImpact.affectedItems.length > 0 ? (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {impactPreview.procurementImpact.affectedItems.map((item) => (
                      <div
                        key={item.itemId}
                        className="rounded border border-amber-300/70 bg-amber-50/60 dark:bg-amber-950/20 p-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold flex items-center gap-1">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            {item.materialName}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {item.requisitionNo}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{item.note}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    No existing requisition or purchase conflicts detected.
                  </p>
                )}
              </div>

              {/* Project Progress Impact */}
              <div className="rounded-lg border p-3 space-y-1">
                <h5 className="font-semibold text-sm">3. Project Progress Impact</h5>
                <p className="text-muted-foreground">
                  Scope Changes: <strong>+{impactPreview.projectProgressImpact.addedScopeCount} added</strong>,{' '}
                  <strong>-{impactPreview.projectProgressImpact.removedScopeCount} removed</strong>,{' '}
                  <strong>{impactPreview.projectProgressImpact.modifiedScopeCount} modified</strong> • Existing Site Completion Requests:{' '}
                  <strong>{impactPreview.projectProgressImpact.totalCompletionRequests}</strong> ({impactPreview.projectProgressImpact.approvedCompletionRequests} approved, {impactPreview.projectProgressImpact.pendingCompletionRequests} pending)
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Approval / Client Confirmation Note (optional)</label>
                <Input
                  value={promoteNote}
                  onChange={(e) => setPromoteNote(e.target.value)}
                  placeholder="e.g. Client approved updated scope on call..."
                  className="h-8 text-xs"
                />
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={promoting}
              onClick={() => {
                setPromoteTarget(null)
                setImpactPreview(null)
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={previewLoading || promoting || !impactPreview}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => void handleConfirmPromote()}
            >
              {promoting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Promoting...
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Confirm New Agreement Quotation
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
